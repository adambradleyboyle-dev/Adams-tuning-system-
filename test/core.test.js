import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemo, DEMO_LABEL } from '../src/core/demo.js';
import { Project } from '../src/core/project.js';
import { LAYOUTS, checkLayout, detectLayout, fixChecksums, regionChecksum } from '../src/core/checksum.js';
import { cellAddr, cellRaw, findEdc15, findEdc16, toRaw, toReal } from '../src/core/finder.js';
import { writeS16 } from '../src/core/binary.js';
import { heat } from '../src/surface.js';

/** The demo image relabelled, so it counts as an ordinary file. */
function sampleImage() {
  const b = buildDemo();
  const at = Buffer.from(b).indexOf(DEMO_LABEL);
  b.set(Buffer.from('TEST'), at);
  fixChecksums(b, LAYOUTS[0]);
  return b;
}

test('demo image is identified and its maps are named', () => {
  const p = new Project('demo.bin', buildDemo());
  assert.equal(p.info.family, 'EDC15P');
  assert.equal(p.info.layout.id, 'edc15p-a');
  assert.deepEqual(p.info.maps.map((m) => m.name), [
    'Driver wish', 'Torque limiter', 'Boost target', 'Boost limiter', 'N75 duty cycle', 'Smoke limiter (pressure)', 'Injection duration',
  ]);
});

test('checksum matches vectors from an independent implementation', () => {
  const b = Uint8Array.from({ length: 4096 }, (_, i) => (i * 167 + (i >> 3) * 29 + 11) & 255);
  const got = [[0, 4092, [0, 0]], [0, 4096], [16, 1000]].map((a) => regionChecksum(b, ...a));
  assert.deepEqual(got, [2007594415, 1883286104, 2705091707]);
});

test('any corrupted byte breaks the layout check', () => {
  const b = buildDemo();
  b[0x51234] ^= 1;
  assert.equal(detectLayout(b), null);
});

test('edit, undo, redo', () => {
  const p = new Project('demo.bin', buildDemo());
  const m = p.info.maps[0];
  const before = cellRaw(p.bytes, m, 3, 4);
  p.edit([{ addr: cellAddr(m, 3, 4), value: before + 50, big: m.big }]);
  assert.equal(cellRaw(p.bytes, m, 3, 4), before + 50);
  assert.ok(p.mapChanged(m));
  p.undo();
  assert.deepEqual(p.bytes, p.original);
  p.redo();
  assert.equal(cellRaw(p.bytes, m, 3, 4), before + 50);
});

test('export corrects checksums and leaves the original alone', () => {
  const p = new Project('sample.bin', sampleImage());
  const m = p.info.maps[2];
  p.edit([{ addr: cellAddr(m, 0, 0), value: 1111, big: false }]);
  const out = p.export();
  assert.equal(out.safe, true);
  assert.equal(out.fixed, 1);
  assert.ok(checkLayout(out.bytes, LAYOUTS[0]).every((r) => r.state !== 'bad'));
  assert.deepEqual(p.original, sampleImage());
});

test('export is flagged unsafe when no checksum method matches', () => {
  const b = sampleImage();
  b[0x12000] ^= 0xff;
  assert.equal(new Project('x.bin', b).export().safe, false);
});

test('export is flagged unsafe for edits no checksum protects', () => {
  // 0x7d000 is past the last region; 0x61000 is in a region the ECU leaves unused.
  for (const addr of [0x7d000, 0x61000]) {
    const p = new Project('sample.bin', sampleImage());
    p.edit([{ addr, value: 1, big: false }]);
    assert.equal(p.export().safe, false, addr.toString(16));
  }
});

test('the demo can be exported but is never called safe', () => {
  const p = new Project('demo.bin', buildDemo());
  assert.equal(p.export().safe, false);
  assert.equal(new Project('renamed.bin', p.export().bytes).export().safe, false);
});

test('EDC16 maps are found in big-endian images', () => {
  const b = new Uint8Array(0x2000);
  const words = [3, 4, 700, 850, 1000, 1000, 2000, 3000, 4000, ...Array.from({ length: 12 }, (_, i) => 100 + i)];
  words.forEach((w, i) => writeS16(b, 0x400 + i * 2, w, true));
  const maps = findEdc16(b);
  assert.equal(maps.length, 1);
  assert.equal(cellRaw(b, maps[0], 2, 3), 111);
});

test('scaling round-trips and clamps', () => {
  const soi = { scale: -0.023437, offset: 78 };
  assert.equal(toRaw(toReal(2500, soi), soi), 2500);
  assert.equal(toRaw(1e9, { scale: 1, offset: 0 }), 32767);
});

test('white numbers are readable on every heat colour', () => {
  const linear = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  for (let t = 0; t <= 100; t++) {
    const [r, g, b] = heat(t / 100).match(/\d+/g).map(Number).map(linear);
    const contrast = 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
    assert.ok(contrast >= 4.5, `${heat(t / 100)} is only ${contrast.toFixed(2)}:1`);
  }
});

test('empty, tiny and random files do not crash', () => {
  for (const n of [0, 1, 7, 100]) assert.equal(new Project('x', new Uint8Array(n)).info.maps.length, 0);
  let s = 1;
  const noise = Uint8Array.from({ length: 0x20000 }, () => (s = (s * 48271) % 2147483647) & 255);
  assert.equal(new Project('x', noise).export().safe, false);
});

const put = (b, at, words) => words.forEach((w, i) => writeS16(b, at + i * 2, w));
const run = (n, from, by = 1) => Array.from({ length: n }, (_, i) => from + i * by);

test('EDC15 switched maps start after the index table', () => {
  const b = new Uint8Array(0x4000);
  put(b, 0x100, [0xec00, 2, 10, 20, 0xda00, 3, 1, 2, 3, 0xc100, 2, 2531, 2931, 0, 256, ...run(12, 500)]);
  const maps = findEdc15(b);
  assert.equal(maps.length, 2);
  assert.equal(cellRaw(b, maps[0], 0, 0), 500);
  assert.equal(cellRaw(b, maps[1], 0, 0), 506);
  assert.deepEqual(maps.map((m) => m.when), ['-20 °C', '20 °C']);
});

test('maps the selector never uses are marked', () => {
  const b = new Uint8Array(0x4000);
  put(b, 0x100, [0xec00, 2, 10, 20, 0xda00, 3, 1, 2, 3, 0xc100, 2, 2531, 2931, 0, 0, ...run(12, 500)]);
  assert.deepEqual(findEdc15(b).map((m) => m.used), [true, false]);
});

test('maps the selector blends through are used, at the temperature in between', () => {
  const b = new Uint8Array(0x4000);
  const temps = [2531, 2731, 2931, 3131];
  // Index 0, 2, 2.5, 2.5: map 1 is reached half-way to 2, and map 3 only ever as part of a blend.
  put(b, 0x100, [0xec00, 2, 10, 20, 0xda00, 3, 1, 2, 3, 0xc100, 4, ...temps, 0, 512, 640, 640, ...run(24, 500)]);
  assert.deepEqual(findEdc15(b).map((m) => [m.used, m.when]), [[true, '-20 °C'], [true, '-10 °C'], [true, '0 °C'], [true, '']]);
});

test('EDC15 four-axis groups are split into their sets', () => {
  const b = new Uint8Array(0x4000);
  put(b, 0x100, [
    0xf900, 2, 10, 20, 0xeb00, 3, 1, 2, 3, 0xc500, 2, 5, 6, 0xf900, 4, 1, 2, 3, 4,
    ...run(12, 500), 0xc500, 2, 2531, 2931, 0, 256,
    ...run(16, 700), 0xc000, 2, 700, 900, 0, 256,
  ]);
  const maps = findEdc15(b);
  assert.deepEqual(maps.map((m) => [m.nx, m.ny, cellRaw(b, m, 0, 0), m.when]), [
    [2, 3, 500, '-20 °C'], [2, 3, 506, '20 °C'], [2, 4, 700, '700 mbar'], [2, 4, 708, '900 mbar'],
  ]);
});

test('2002 checksum layout can be written, verified and detected', () => {
  const b = Uint8Array.from({ length: 0x80000 }, (_, i) => (i * 31 + (i >> 7)) & 0xff);
  for (const bank of [0x4c000, 0x6c000]) [...'V4.1'].forEach((ch, i) => (b[bank + 0x4008 + i] = ch.charCodeAt(0)));
  const layout = LAYOUTS.find((l) => l.id === 'edc15p-2002');
  assert.equal(fixChecksums(b, layout), 9);
  assert.equal(detectLayout(b).id, 'edc15p-2002');
});
