// How raw maps are recognised and scaled.
//
// `first` is the axis stored first in the file, `second` the one stored after
// it. EDC15 axes carry an ID; its high byte says what is being measured.
// Entries are checked in order and the first match wins.

const RPM = { label: 'Engine speed', unit: 'rpm', scale: 1, offset: 0 };
const IQ = { label: 'Injection quantity', unit: 'mg/st', scale: 0.01, offset: 0 };
const PEDAL = { label: 'Pedal position', unit: '%', scale: 0.01, offset: 0 };
const ATM = { label: 'Atmospheric pressure', unit: 'mbar', scale: 1, offset: 0 };
const MAP = { label: 'Manifold pressure', unit: 'mbar', scale: 1, offset: 0 };
const AIR = { label: 'Air mass', unit: 'mg/st', scale: 0.1, offset: 0 };
const TEMP = { label: 'Temperature', unit: '°C', scale: 0.1, offset: -273.1 };

const maxIQ = { ...IQ, label: 'Maximum injection quantity' };
const wantIQ = { ...IQ, label: 'Requested injection quantity' };
const boost = { label: 'Boost pressure (absolute)', unit: 'mbar', scale: 1, offset: 0 };
const duration = { label: 'Injection duration', unit: '°CA', scale: 0.023437, offset: 0 };
const soi = { label: 'Start of injection', unit: '°BTDC', scale: -0.023437, offset: 78 };
const n75 = { label: 'N75 duty cycle', unit: '%', scale: -0.01, offset: 100 };

const between = (n, lo, hi) => n >= lo && n <= hi;

export const EDC15 = [
  {
    name: 'Torque limiter', category: 'Limiters',
    test: (m) => m.nx === 3 && between(m.ny, 20, 25) && m.xMax <= 1200 && m.yMax > 3000,
    first: ATM, second: RPM, value: maxIQ,
  },
  {
    name: 'Driver wish', category: 'Fuelling',
    test: (m) => m.x === 0xec && m.y === 0xc0 && ['16x8', '13x11', '12x10', '12x9', '12x8'].includes(m.size) && m.yMax >= 9000 && m.yMax <= 10200,
    first: RPM, second: PEDAL, value: wantIQ,
  },
  {
    name: 'Boost target', category: 'Boost',
    test: (m) => (m.x === 0xec || m.x === 0xea) && m.y === 0xc0 && ['16x10', '14x10', '10x14'].includes(m.size) && m.zMax > 1200 && m.zMax < 4000,
    first: RPM, second: IQ, value: boost,
  },
  {
    name: 'Boost limiter', category: 'Limiters',
    test: (m) => m.x === 0xc0 && (m.y === 0xec || m.y === 0xea) && m.ny === 10 && between(m.nx, 9, 10) && m.zMax > 1200 && m.zMax < 4000,
    first: ATM, second: RPM, value: { ...boost, label: 'Maximum boost pressure (absolute)' },
  },
  {
    name: 'N75 duty cycle', category: 'Boost',
    test: (m) => (m.x === 0xec || m.x === 0xea) && (m.y === 0xea || m.yId === 0xe9d4) && ['16x13', '16x11'].includes(m.size) && m.repeats === 1 && m.zMax <= 10000 && m.zMin >= 0,
    first: RPM, second: IQ, value: n75,
  },
  {
    name: 'Start of injection', category: 'Injection',
    test: (m) => m.repeats === 10 && m.size === '16x14',
    first: RPM, second: IQ, value: soi,
  },
  {
    name: 'Smoke limiter (pressure)', category: 'Limiters',
    test: (m) => (m.x === 0xec || m.x === 0xea) && m.y === 0xda && between(m.nx, 13, 16) && m.ny >= 10 && between(m.yMax, 1200, 4000) && m.zMax < 9000,
    first: RPM, second: MAP, value: maxIQ,
  },
  {
    name: 'Smoke limiter (air mass)', category: 'Limiters',
    test: (m) => (m.x === 0xec || m.x === 0xea || m.x === 0xf9) && m.y === 0xda && between(m.nx, 13, 16) && m.ny >= 10 && m.yMax > 4000 && m.zMax < 9000,
    first: RPM, second: AIR, value: maxIQ,
  },
  {
    name: 'Injection duration', category: 'Injection',
    test: (m) => (m.x === 0xc5 || m.x === 0xc4) && (m.y === 0xec || m.y === 0xea) && m.nx >= 8 && m.ny >= 9,
    first: IQ, second: RPM, value: duration,
  },
  {
    name: 'EGR air mass target', category: 'Air',
    test: (m) => (m.x === 0xec || m.x === 0xea) && [0xc0, 0xe9].includes(m.y) && m.nx >= 13 && m.ny >= 11,
    first: RPM, second: IQ, value: { ...AIR, label: 'Requested air mass' },
  },
  {
    name: 'Start quantity', category: 'Fuelling',
    test: (m) => m.x === 0xec && m.y === 0xc1 && between(m.nx, 8, 9) && between(m.ny, 9, 10),
    first: RPM, second: TEMP, value: wantIQ,
  },
];

// EDC16 axes have no IDs, so these are matched on shape and value range only.
export const EDC16 = [
  {
    name: 'Torque limiter', category: 'Limiters',
    test: (m) => between(m.nx, 3, 4) && between(m.ny, 20, 21) && m.xMax <= 1200 && m.yMax > 3000,
    first: ATM, second: RPM, value: null,
  },
  {
    name: 'Boost limiter', category: 'Limiters',
    test: (m) => between(m.nx, 9, 12) && between(m.ny, 8, 12) && m.zMin > 900 && between(m.zMax, 1800, 4000) && (m.xMax <= 1200 || m.yMax <= 1200),
    first: null, second: null, value: boost,
  },
  {
    name: 'Boost target', category: 'Boost',
    test: (m) => m.nx >= 10 && m.ny >= 10 && m.zMin >= 900 && between(m.zMax, 1800, 3500) && m.xMax > 3500 && m.xMax < 6500,
    first: RPM, second: IQ, value: boost,
  },
];

const RAW = { label: 'Raw', unit: '', scale: 1, offset: 0 };

export function applySignature(map, stats, table) {
  const s = table.find((e) => e.test(stats));
  return Object.assign(map, {
    name: s?.name ?? 'Unidentified',
    category: s?.category ?? 'Unidentified',
    known: !!s,
    xAxis: s?.first ?? RAW,
    yAxis: s?.second ?? RAW,
    zAxis: s?.value ?? RAW,
  });
}
