// Works out which ECU family an image belongs to.
import { findEdc15, findEdc16 } from './finder.js';
import { detectLayout } from './checksum.js';
import { DEMO_LABEL } from './demo.js';

const FAMILIES = [
  { re: /^038906019/, family: 'EDC15P', finder: 'edc15' },
  { re: /^0(38|45)9060(12|18|19)/, family: 'EDC15V / VM+', finder: 'edc15' },
  { re: /^03G9060/, family: 'EDC16', finder: 'edc16' },
  { re: /^03L9060/, family: 'EDC17', finder: null },
  { re: /^028906021/, family: 'MSA15 / early EDC', finder: null },
];

function text(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return s;
}

export function analyse(b) {
  const s = text(b);
  const part = s.match(/0(?:28|38|45|3G|3L)906\d{3} ?[A-Z]{0,3}/)?.[0].replace(' ', '') ?? null;
  const bosch = s.match(/0281\d{6}/)?.[0] ?? null;
  const known = FAMILIES.find((f) => part && f.re.test(part));

  let family = known?.family ?? 'Unknown';
  let maps = [];
  if (known?.finder === 'edc15') maps = findEdc15(b);
  else if (known?.finder === 'edc16') maps = findEdc16(b);
  else if (!known) {
    const [a, c] = [findEdc15(b), findEdc16(b)];
    const score = (list) => list.filter((m) => m.known).length;
    if (score(a) || score(c)) {
      const is15 = score(a) >= score(c);
      maps = is15 ? a : c;
      family = is15 ? 'EDC15 (by structure)' : 'EDC16 (by structure)';
    }
  }
  return { part, bosch, family, maps, layout: detectLayout(b), demo: s.includes(DEMO_LABEL) };
}
