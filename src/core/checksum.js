// EDC15P ("TDI V4.1") flash checksums.
//
// The image is split into regions; the last 4 bytes of each hold a 32-bit
// checksum. Which region layout applies depends on the software version, so we
// never guess: a layout is only used to correct a file if it already verifies
// on the file as it was opened. Anything else is reported as unsupported.
//
// The algorithm comes from vag-checksum-fix, Copyright 2008-2012 MTX Electronics,
// GPL-3.0-or-later.
import { u16, u32le, writeU32le } from './binary.js';

const SEED = [0x8631, 0xefcd];
const SKIP = 0xc3c3c3c3; // filler: region is unused
const rol = (v, n) => ((v << n) | (v >>> (16 - n))) & 0xffff;
const ror = (v, n) => ((v >>> n) | (v << (16 - n))) & 0xffff;

/** Run the mixing loop over [start, end). Length must be a multiple of 4. */
function mix(b, start, end, [seedA, seedB]) {
  let a = seedA;
  let c = seedB;
  let p = start;
  while (p < end) {
    a ^= u16(b, p);
    const left = c & 15;
    if (left) a = rol(a, left);
    c = (c - u16(b, p + 2) - (left ? a & 1 : 0)) & 0xffff;
    c ^= a;
    p += 4;
    if (p >= end) break;
    a = (a - u16(b, p) + 0xdaac) & 0xffff;
    c ^= u16(b, p + 2);
    const right = a & 15;
    if (right) c = ror(c, right);
    p += 4;
  }
  return [a, c];
}

/** 32-bit checksum of [start, end). */
export function regionChecksum(b, start, end, seed = SEED, final = SEED) {
  const [a, c] = mix(b, start, end, seed);
  const lo = (a - final[0] + 0xdaac) & 0xffff;
  const hi = c ^ rol(final[1], final[0] & 15);
  return ((hi << 16) | lo) >>> 0;
}

/** Consecutive regions, each ending in its own checksum. */
const chain = (bounds) => () =>
  bounds.slice(0, -1).map((start, i) => ({ start, end: bounds[i + 1], seed: i ? SEED : [0, 0], final: SEED }));

const BANKS = [0x4c000, 0x5c000, 0x6c000];
const hasBank = (b, bank) => String.fromCharCode(...b.subarray(bank + 0x4008, bank + 0x400c)) === 'V4.1';

/** 2002-on software: program code is folded into the seeds of later regions. */
function regions2002(b) {
  const code = mix(b, 0x14000, 0x4c000, SEED);
  const [a, c] = mix(b, 0, 0x8000, [0, 0]);
  const boot = [((a - 0x79cf) & 0xffff) ^ 0xd565, (c - 0x1033 + 0x308a) & 0xffff];
  return [
    { start: 0x8000, end: 0x10000, seed: boot, final: [0x4531, 0x3550] },
    { start: 0x10000, end: 0x14000, seed: [0, 0], final: SEED },
    ...BANKS.filter((bank) => hasBank(b, bank)).flatMap((bank) =>
      [[0, 0x4000], [0x4000, 0x4b80], [0x4b80, 0x10000]].map(([s, e]) => ({ start: bank + s, end: bank + e, seed: code, final: code }))),
    { start: 0x7c000, end: 0x7ec00, seed: SEED, final: SEED },
  ];
}

// `seeds` are ranges with no checksum of their own that feed into the others.
export const LAYOUTS = [
  {
    id: 'edc15p-a', name: 'EDC15P layout A', seeds: [],
    regions: chain([0x10000, 0x14000, 0x4c000, 0x50000, 0x50b80, 0x5c000, 0x60000, 0x60b80, 0x6c000, 0x70000, 0x70b80, 0x7c000]),
  },
  {
    id: 'edc15p-b', name: 'EDC15P layout B', seeds: [],
    regions: chain([0x10000, 0x14000, 0x58000, 0x58b80, 0x64000, 0x70000, 0x70b80, 0x7c000]),
  },
  { id: 'edc15p-2002', name: 'EDC15P 2002', seeds: [[0, 0x8000], [0x14000, 0x4c000]], regions: regions2002 },
];

/** Status of every region, or null if the image is not 512 KB. */
export function checkLayout(b, layout) {
  if (b.length !== 0x80000) return null;
  return layout.regions(b).map(({ start, end, seed, final }) => {
    const slot = end - 4;
    const stored = u32le(b, slot);
    if (b.subarray(start, slot).every((x) => x === 0xc3)) return { start, end, slot, stored, state: 'empty' };
    const calculated = regionChecksum(b, start, slot, seed, final);
    const state = stored === calculated ? 'ok' : stored === SKIP ? 'unused' : 'bad';
    return { start, end, slot, stored, calculated, state };
  });
}

const verifies = (regions) =>
  !!regions && regions.every((r) => r.state !== 'bad') && regions.filter((r) => r.state === 'ok').length >= 3;

/** The layout that verifies on this image, or null if none does. */
export const detectLayout = (b) => LAYOUTS.find((l) => verifies(checkLayout(b, l))) ?? null;

/** Correct every checksum in place. Throws if the result does not verify. */
export function fixChecksums(b, layout) {
  let fixed = 0;
  for (const r of checkLayout(b, layout)) {
    if (r.state !== 'bad') continue;
    writeU32le(b, r.slot, r.calculated);
    fixed++;
  }
  if (!verifies(checkLayout(b, layout))) throw new Error('Checksum correction did not verify');
  return fixed;
}

/** Ranges [start, end) where an edit is caught by a checksum we can correct. */
export const protectedRanges = (b, layout) => [
  ...checkLayout(b, layout).filter((r) => r.state === 'ok').map((r) => [r.start, r.slot]),
  ...layout.seeds,
];
