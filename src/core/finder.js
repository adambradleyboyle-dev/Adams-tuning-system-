// Locates maps in an ECU image by structure. No per-car definition files.
import { u16, s16, readAxis, isRising } from './binary.js';
import { applySignature, EDC15, EDC16 } from './signatures.js';

const AXIS_IDS = new Set([
  0xc0, 0xc1, 0xc2, 0xc4, 0xc5, 0xda, 0xdb, 0xdd, 0xde, 0xe0, 0xe4, 0xe5, 0xe8, 0xe9, 0xea, 0xeb, 0xec, 0xf9, 0xfe,
]);

function makeMap(b, big, table, f) {
  const z = readAxis(b, f.addr, f.nx * f.ny, big);
  const zMin = Math.min(...z);
  const zMax = Math.max(...z);
  const xs = readAxis(b, f.xAddr, f.nx, big);
  const ys = readAxis(b, f.yAddr, f.ny, big);
  const stats = {
    nx: f.nx, ny: f.ny, size: `${f.nx}x${f.ny}`, repeats: f.repeats ?? 1,
    x: (f.xId ?? 0) >> 8, y: (f.yId ?? 0) >> 8, yId: f.yId,
    xMax: xs.at(-1), yMax: ys.at(-1), zMin, zMax,
  };
  return applySignature({ id: f.addr, big, repeats: 1, index: 0, used: true, when: '', ...f }, stats, table);
}

/** EDC15 axis: [id][length][values...], little-endian. */
function edc15Axis(b, t) {
  if (t + 4 > b.length || !AXIS_IDS.has(b[t + 1])) return null;
  const n = u16(b, t + 2);
  if (n < 1 || n > 32 || t + 4 + n * 2 > b.length) return null;
  const values = readAxis(b, t + 4, n, false);
  return isRising(values) ? { id: u16(b, t), n, addr: t + 4, end: t + 4 + n * 2, values } : null;
}

/** Selector index table: 256 per map, never falling. */
function readIndex(b, t, n) {
  if (t + n * 2 > b.length) return null;
  const v = Array.from({ length: n }, (_, i) => u16(b, t + i * 2));
  return v.every((x, i) => x >> 8 < n && (i === 0 || x >= v[i - 1])) ? v : null;
}

/**
 * When map `k` of a switched set applies. The index is continuous (real files
 * hold values such as 2.25 maps), so a map the table jumps over is still blended
 * in part-way. Returns null if the index never reaches the map, and '' if it is
 * only ever part of a blend or the set is not really switched.
 */
function condition(sel, index, k) {
  const target = k * 256;
  const last = index.at(-1);
  if (k < Math.floor(index[0] / 256) || k > Math.ceil(last / 256)) return null;
  if (index[0] === last || target < index[0] || target > last) return '';
  const i = index.findIndex((v) => v >= target);
  const part = i ? (target - index[i - 1]) / (index[i] - index[i - 1]) : 1;
  const v = i ? sel.values[i - 1] + part * (sel.values[i] - sel.values[i - 1]) : sel.values[0];
  return sel.id >> 8 === 0xc0 ? `${Math.round(v)} mbar` : `${Math.round(v / 10 - 273.1)} °C`;
}

/**
 * EDC15 maps come in three shapes, all little-endian:
 *   2 axes:  [x][y][data]
 *   3 axes:  [x][y][selector][index table][data per selector entry]
 *   4 axes:  [x][y][v][w] then sets of [data...][selector][index table],
 *            each set using either x/y or v/w
 */
export function findEdc15(b) {
  const maps = [];
  const add = (x, y, start, sel, index) => {
    const n = sel?.n ?? 1;
    for (let i = 0; i < n; i++) {
      const when = sel ? condition(sel, index, i) : '';
      maps.push(makeMap(b, false, EDC15, {
        addr: start + i * x.n * y.n * 2, xAddr: x.addr, yAddr: y.addr, nx: x.n, ny: y.n, xId: x.id, yId: y.id,
        repeats: n, index: i, used: when !== null, when: when ?? '',
      }));
    }
    return start + n * x.n * y.n * 2;
  };

  let t = 0;
  while (t < b.length - 16) {
    const axes = [];
    for (let a = edc15Axis(b, t); a && axes.length < 5; a = edc15Axis(b, a.end)) axes.push(a);
    const [x, y, third, fourth] = axes;
    if (axes.length < 2 || x.n < 2 || y.n < 2) {
      t += 2;
      continue;
    }
    const data = axes.at(-1).end;
    if (axes.length === 2) {
      const end = data + x.n * y.n * 2;
      t = end <= b.length ? add(x, y, data) : t + 2;
    } else if (axes.length === 3) {
      const index = readIndex(b, data, third.n);
      const start = data + third.n * 2;
      const end = start + third.n * x.n * y.n * 2;
      t = index && end <= b.length ? add(x, y, start, third, index) : data;
    } else if (axes.length === 4) {
      t = data;
      for (let set = nextSet(b, t, [[x, y], [third, fourth]]); set; set = nextSet(b, t, [[x, y], [third, fourth]])) {
        add(...set.pair, t, set.sel, set.index);
        t = set.end;
      }
    } else t = data;
  }
  return maps;
}

/** Find the selector that closes a run of maps starting at `t`. */
function nextSet(b, t, pairs) {
  for (const pair of pairs) {
    for (let n = 2; n <= 16; n++) {
      const sel = edc15Axis(b, t + n * pair[0].n * pair[1].n * 2);
      const index = sel?.n === n ? readIndex(b, sel.end, n) : null;
      if (index) return { pair, sel, index, end: sel.end + n * 2 };
    }
  }
  return null;
}

/** EDC16: [n first][n second][first axis][second axis][data], big-endian. */
export function findEdc16(b) {
  const maps = [];
  let t = 0;
  while (t < b.length - 32) {
    const nx = u16(b, t, true);
    const ny = u16(b, t + 2, true);
    const xAddr = t + 4;
    const yAddr = xAddr + nx * 2;
    const addr = yAddr + ny * 2;
    const end = addr + nx * ny * 2;
    if (
      nx >= 3 && nx <= 32 && ny >= 3 && ny <= 32 && end <= b.length &&
      isRising(readAxis(b, xAddr, nx, true)) && isRising(readAxis(b, yAddr, ny, true))
    ) {
      maps.push(makeMap(b, true, EDC16, { addr, xAddr, yAddr, nx, ny }));
      t = end;
    } else t += 2;
  }
  return maps;
}

export const cellAddr = (m, i, j) => m.addr + (i * m.ny + j) * 2;
export const cellRaw = (b, m, i, j) => s16(b, cellAddr(m, i, j), m.big);
export const toReal = (raw, ax) => raw * ax.scale + ax.offset;
export const toRaw = (real, ax) => Math.max(-32768, Math.min(32767, Math.round((real - ax.offset) / ax.scale)));
export const decimals = (ax) => (Math.abs(ax.scale) >= 1 ? 0 : Math.abs(ax.scale) >= 0.1 ? 1 : 2);
