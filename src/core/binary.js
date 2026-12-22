// 16-bit access to an ECU image. EDC15 is little-endian, EDC16 is big-endian.
export const u16 = (b, a, big = false) => (big ? (b[a] << 8) | b[a + 1] : b[a] | (b[a + 1] << 8));

export const s16 = (b, a, big = false) => (u16(b, a, big) << 16) >> 16;

export function writeS16(b, a, value, big = false) {
  const lo = value & 0xff;
  const hi = (value >> 8) & 0xff;
  b[a] = big ? hi : lo;
  b[a + 1] = big ? lo : hi;
}

export const u32le = (b, a) => (b[a] | (b[a + 1] << 8) | (b[a + 2] << 16) | (b[a + 3] << 24)) >>> 0;

export function writeU32le(b, a, v) {
  for (let i = 0; i < 4; i++) b[a + i] = (v >>> (8 * i)) & 0xff;
}

export const hex = (n, width = 5) => n.toString(16).toUpperCase().padStart(width, '0');

/** Read `n` signed words. */
export const readAxis = (b, a, n, big) => Array.from({ length: n }, (_, i) => s16(b, a + i * 2, big));

export const isRising = (v) => v.every((x, i) => i === 0 || x > v[i - 1]);
