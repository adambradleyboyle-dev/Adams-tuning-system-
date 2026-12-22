// Builds a made-up EDC15P-style image so people can try the editor, and so the
// tests need no copyrighted firmware. It is not runnable ECU software.
import { writeS16 } from './binary.js';
import { LAYOUTS, fixChecksums } from './checksum.js';

export const DEMO_LABEL = 'DEMO 038906019ZZ 1,9l R4 EDC  0281000000';

const steps = (from, to, n) => Array.from({ length: n }, (_, i) => Math.round(from + ((to - from) * i) / (n - 1)));

export function buildDemo() {
  const b = new Uint8Array(0x80000).fill(0xc3);
  for (let i = 0; i < 0x14000; i++) b[i] = (i * 73 + (i >> 5)) & 0x7f;

  let p = 0;
  const word = (v) => {
    writeS16(b, p, v);
    p += 2;
  };
  const axis = (id, values) => [id, values.length, ...values].forEach(word);
  const map = (xId, xs, yId, ys, fn) => {
    axis(xId, xs);
    axis(yId, ys);
    xs.forEach((x) => ys.forEach((y) => word(Math.round(fn(x, y)))));
    p += 8;
  };

  const bank = 0x51000;
  for (let i = 0x4c000; i < 0x5c000; i++) b[i] = 0;
  for (let i = 0; i < DEMO_LABEL.length; i++) b[bank - 0x100 + i] = DEMO_LABEL.charCodeAt(i);

  p = bank;
  const rpm = steps(800, 5000, 16);
  const torque = (r) => 5200 * Math.exp(-(((r - 2300) / 2600) ** 2));
  map(0xec00, rpm, 0xc002, steps(0, 10000, 8), (r, t) => (t / 10000) * 5800 * (1 - Math.max(0, r - 3800) / 2400));
  map(0xc010, [700, 850, 1000], 0xec00, steps(700, 5200, 20), (a, r) => torque(r) * (0.7 + (0.3 * (a - 700)) / 300));
  map(0xec00, rpm, 0xc004, steps(0, 5200, 10), (r, q) => 1000 + 1250 * (q / 5200) * Math.min(1, r / 1900) * (1 - Math.max(0, r - 3500) / 5000));
  map(0xc010, steps(600, 1000, 10), 0xec00, steps(1000, 5000, 10), (a, r) => 1500 + (a - 600) * 1.9 - Math.max(0, r - 3500) * 0.15);
  map(0xec00, rpm, 0xea30, steps(0, 5200, 13), (r, q) => 7800 - (q / 5200) * 3500 + r * 0.25);
  map(0xec00, rpm, 0xda20, steps(1000, 2500, 13), (r, m) => 1800 + (m - 1000) * 2.4 + Math.min(r, 2500) * 0.2);
  map(0xc502, steps(0, 6000, 15), 0xec00, steps(500, 5000, 15), (q, r) => 60 + q * 0.12 * (0.55 + r / 7000));

  fixChecksums(b, LAYOUTS[0]);
  return b;
}
