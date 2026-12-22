import { Project } from './core/project.js';
import { buildDemo } from './core/demo.js';
import { hex, readAxis } from './core/binary.js';
import { cellAddr, cellRaw, decimals, toRaw, toReal } from './core/finder.js';
import { Surface, heat } from './surface.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const surface = new Surface($('surface'));
const MAX_SIZE = 8 * 1024 * 1024;

let project = null;
let map = null;
let sel = { i0: 0, j0: 0, i1: 0, j1: 0 };
let typed = '';
let dirty = false;

const say = (text, bad = false) => {
  $('status').textContent = text;
  $('status').classList.toggle('bad', bad);
};

async function openFile(file) {
  if (!file) return;
  if (file.size > MAX_SIZE) return say(`${file.name} is too large to be an ECU file (limit 8 MB).`, true);
  load(file.name, new Uint8Array(await file.arrayBuffer()));
}

function load(name, bytes) {
  if (dirty && !confirm('Discard your unsaved changes?')) return;
  project = new Project(name, bytes);
  dirty = false;
  map = null;
  $('all').checked = false;
  $('search').value = '';
  $('welcome').hidden = true;
  $('editor').hidden = false;
  const { info } = project;
  const rows = [
    ['File', name], ['ECU', info.family], ['VW part', info.part ?? 'Not found'], ['Bosch no.', info.bosch ?? 'Not found'],
    ['Size', `${bytes.length / 1024} KB`], ['Checksums', info.layout ? 'Verified' : 'Not verified'],
  ];
  $('info').replaceChildren(...rows.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
  select(info.maps.find((m) => m.known) ?? info.maps[0] ?? null);

  const known = info.maps.filter((m) => m.known).length;
  if (!info.maps.length) say('No maps found. This ECU may not be supported yet, or the file may be encrypted or incomplete.', true);
  else if (!info.layout) say(`${known} maps named. This file's checksums could not be verified, so do not flash an export.`, true);
  else if (info.demo) say(`Made-up demo with ${known} maps. Edit anything you like, but never flash it.`);
  else {
    const copies = info.maps.filter((m) => m.name === 'Driver wish').length;
    const note = copies > 1 ? ` This file holds ${copies} copies of each main map. Your car uses one, so make the same edit in every copy.` : '';
    say(`${known} maps named, ${info.maps.length - known} unidentified. Checksums verified.${note}`);
  }
}

function select(m) {
  map = m;
  sel = { i0: 0, j0: 0, i1: 0, j1: 0 };
  render();
}

function title(m) {
  if (m.repeats === 1) return m.name;
  return `${m.name} ${m.when ? `at ${m.when}` : m.index + 1}${m.used ? '' : ', unused'}`;
}

function renderList() {
  const q = $('search').value.trim().toLowerCase();
  const groups = new Map();
  for (const m of project.info.maps) {
    if (!m.known && !$('all').checked) continue;
    if (q && !`${m.name} ${hex(m.addr)}`.toLowerCase().includes(q)) continue;
    if (!groups.has(m.category)) groups.set(m.category, []);
    groups.get(m.category).push(m);
  }
  const nodes = [];
  for (const [cat, list] of groups) {
    nodes.push(el('h3', { textContent: cat }));
    for (const m of list) {
      const label = title(m);
      const pick = () => {
        select(m);
        $('name').scrollIntoView(); // on a phone the map is below the list
      };
      const b = el('button', { onclick: pick }, el('span', { textContent: label }), el('small', { textContent: hex(m.addr) }));
      b.setAttribute('aria-current', m === map);
      b.classList.toggle('edited', project.mapChanged(m));
      nodes.push(b);
    }
  }
  $('maps').replaceChildren(...(nodes.length ? nodes : [el('p', { textContent: 'No maps to show.' })]));
}

const box = () => ({
  top: Math.min(sel.i0, sel.i1), bottom: Math.max(sel.i0, sel.i1),
  left: Math.min(sel.j0, sel.j1), right: Math.max(sel.j0, sel.j1),
});

function renderGrid() {
  const { xAxis, yAxis, zAxis, nx, ny } = map;
  const xs = readAxis(project.bytes, map.xAddr, nx, map.big);
  const ys = readAxis(project.bytes, map.yAddr, ny, map.big);
  const real = xs.map((_, i) => ys.map((_, j) => toReal(cellRaw(project.bytes, map, i, j), zAxis)));
  const flat = real.flat();
  const lo = Math.min(...flat);
  const span = Math.max(...flat) - lo || 1;
  const diff = $('diff').checked;
  const fmt = (raw, ax) => toReal(raw, ax).toFixed(decimals(ax));
  const heading = (key, n, textContent) => {
    const th = el('th', { textContent });
    th.dataset[key] = n;
    return th;
  };

  const head = el('tr', {}, el('th', { textContent: `${xAxis.unit || 'raw'} \\ ${yAxis.unit || 'raw'}` }), ...ys.map((y, j) => heading('j', j, fmt(y, yAxis))));
  const rows = xs.map((x, i) => el('tr', {}, heading('i', i, fmt(x, xAxis)), ...ys.map((_, j) => {
    const before = toReal(cellRaw(project.original, map, i, j), zAxis);
    const v = real[i][j];
    const td = el('td', { textContent: (diff ? v - before : v).toFixed(decimals(zAxis)) });
    td.style.background = heat((v - lo) / span);
    td.classList.toggle('edited', v !== before);
    td.dataset.i = i;
    td.dataset.j = j;
    return td;
  })));
  $('grid').replaceChildren(el('table', {}, head, ...rows));
  surface.show(real);
  renderSelection();
}

function renderSelection() {
  const s = box();
  for (const td of $('grid').querySelectorAll('td')) {
    const { i, j } = td.dataset;
    td.classList.toggle('sel', +i >= s.top && +i <= s.bottom && +j >= s.left && +j <= s.right);
  }
}

function render() {
  renderList();
  $('undo').disabled = !project.done.length;
  $('redo').disabled = !project.undone.length;
  $('save').disabled = !project.bytes.length;
  for (const b of document.querySelectorAll('[data-op]')) b.disabled = !map;
  if (!map) {
    $('name').textContent = 'No map selected';
    $('desc').textContent = '';
    $('grid').replaceChildren();
    return surface.show([]);
  }
  const unit = (a) => (a.unit ? `${a.label} (${a.unit})` : a.label);
  $('name').textContent = title(map);
  $('desc').textContent = `${unit(map.zAxis)}. Rows: ${unit(map.xAxis)}. Columns: ${unit(map.yAxis)}. Address ${hex(map.addr)}, ${map.nx} × ${map.ny}.`;
  renderGrid();
}

function apply(op, amount) {
  if (!map) return;
  if (['set', 'add', 'percent'].includes(op) && !Number.isFinite(amount)) return say('Enter a number first.', true);
  const s = box();
  const at = (i, j) => toReal(cellRaw(project.bytes, map, i, j), map.zAxis);
  const changes = [];
  for (let i = s.top; i <= s.bottom; i++) {
    for (let j = s.left; j <= s.right; j++) {
      let value;
      if (op === 'revert') value = cellRaw(project.original, map, i, j);
      else {
        let v = at(i, j);
        if (op === 'set') v = amount;
        if (op === 'add') v += amount;
        if (op === 'percent') v *= 1 + amount / 100;
        if (op === 'smooth') {
          const near = [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < map.nx && b < map.ny);
          v = (v + near.reduce((t, [a, b]) => t + at(a, b), 0) / near.length) / 2;
        }
        value = toRaw(v, map.zAxis);
      }
      changes.push({ addr: cellAddr(map, i, j), value, big: map.big });
    }
  }
  if (project.edit(changes)) {
    dirty = true;
    say(`${changes.length} cell${changes.length > 1 ? 's' : ''} updated.`);
  }
  render();
}

function step(kind) {
  if (project?.[kind]()) {
    dirty = true;
    render();
    say(kind === 'undo' ? 'Undone.' : 'Redone.');
  }
}

function exportFile() {
  let out;
  try {
    out = project.export();
  } catch (e) {
    return say(`Export stopped: ${e.message}. No file was written.`, true);
  }
  if (!out.safe && !confirm(`${out.reason}\n\nFlashing this file could stop the engine starting. Export it anyway, for viewing only?`)) return;
  const base = project.name.replace(/\.[^.]*$/, '');
  const name = `${base}${out.safe ? '_edited' : '_DO-NOT-FLASH'}.bin`;
  const url = URL.createObjectURL(new Blob([out.bytes]));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  dirty = false;
  say(out.safe ? `Exported ${name}. ${out.fixed} checksums corrected and verified.` : `Exported ${name}. ${out.reason}`, !out.safe);
}

$('open').onclick = () => $('file').click();
$('file').onchange = (e) => {
  openFile(e.target.files[0]);
  e.target.value = '';
};
$('demo').onclick = () => load('demo.bin', buildDemo());
$('undo').onclick = () => step('undo');
$('redo').onclick = () => step('redo');
$('save').onclick = exportFile;
$('search').oninput = renderList;
$('all').onchange = renderList;
$('diff').onchange = () => map && renderGrid();
for (const b of document.querySelectorAll('[data-op]')) b.onclick = () => apply(b.dataset.op, $('amount').valueAsNumber);

const cellOf = (e) => e.target.closest?.('td');
$('grid').addEventListener('pointerdown', (e) => {
  const td = cellOf(e);
  if (!td) return;
  sel.i1 = +td.dataset.i;
  sel.j1 = +td.dataset.j;
  if (!e.shiftKey) [sel.i0, sel.j0] = [sel.i1, sel.j1];
  typed = '';
  renderSelection();
});
$('grid').addEventListener('pointerover', (e) => {
  const td = cellOf(e);
  if (!td || !e.buttons) return;
  sel.i1 = +td.dataset.i;
  sel.j1 = +td.dataset.j;
  renderSelection();
});
// A heading selects its row or column; the corner selects the whole map.
$('grid').addEventListener('click', (e) => {
  const th = e.target.closest?.('th');
  if (!th) return;
  const { i, j } = th.dataset;
  sel = { i0: +(i ?? 0), i1: +(i ?? map.nx - 1), j0: +(j ?? 0), j1: +(j ?? map.ny - 1) };
  typed = '';
  renderSelection();
});
$('grid').addEventListener('keydown', (e) => {
  if (!map || e.ctrlKey || e.metaKey) return;
  const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (move) {
    sel.i1 = Math.max(0, Math.min(map.nx - 1, sel.i1 + move[0]));
    sel.j1 = Math.max(0, Math.min(map.ny - 1, sel.j1 + move[1]));
    if (!e.shiftKey) [sel.i0, sel.j0] = [sel.i1, sel.j1];
    typed = '';
    renderSelection();
  } else if (/^[\d.-]$/.test(e.key)) {
    typed += e.key;
    say(`Set selection to ${typed} (Enter to apply, Esc to cancel)`);
  } else if (e.key === 'Enter' && typed) {
    const v = Number(typed);
    typed = '';
    apply('set', v);
  } else if (e.key === 'Escape') {
    typed = '';
    say('Cancelled.');
  } else return;
  e.preventDefault();
});
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.target.matches('input')) return;
  const k = e.key.toLowerCase();
  if (k === 'z' || k === 'y') {
    e.preventDefault();
    step(k === 'y' || e.shiftKey ? 'redo' : 'undo');
  }
});
document.addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('drop');
});
document.addEventListener('dragleave', () => document.body.classList.remove('drop'));
document.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('drop');
  openFile(e.dataTransfer.files[0]);
});
window.addEventListener('beforeunload', (e) => {
  if (dirty) e.preventDefault();
});
