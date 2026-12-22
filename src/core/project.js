// An open file: pristine copy, working copy, and undo history.
import { s16, writeS16 } from './binary.js';
import { analyse } from './identify.js';
import { fixChecksums, protectedRanges } from './checksum.js';

export class Project {
  constructor(name, bytes) {
    this.name = name;
    this.original = Uint8Array.from(bytes);
    this.bytes = Uint8Array.from(bytes);
    this.info = analyse(this.original);
    this.done = [];
    this.undone = [];
  }

  /** Apply [{addr, value, big}] as a single undo step. */
  edit(changes) {
    const step = changes
      .map((c) => ({ ...c, before: s16(this.bytes, c.addr, c.big) }))
      .filter((c) => c.before !== c.value);
    if (!step.length) return false;
    for (const c of step) writeS16(this.bytes, c.addr, c.value, c.big);
    this.done.push(step);
    this.undone = [];
    return true;
  }

  undo() {
    const step = this.done.pop();
    if (!step) return false;
    for (const c of step) writeS16(this.bytes, c.addr, c.before, c.big);
    this.undone.push(step);
    return true;
  }

  redo() {
    const step = this.undone.pop();
    if (!step) return false;
    for (const c of step) writeS16(this.bytes, c.addr, c.value, c.big);
    this.done.push(step);
    return true;
  }

  changedAddresses() {
    const out = [];
    for (let i = 0; i < this.bytes.length; i++) if (this.bytes[i] !== this.original[i]) out.push(i);
    return out;
  }

  mapChanged(m) {
    const end = m.addr + m.nx * m.ny * 2;
    for (let i = m.addr; i < end; i++) if (this.bytes[i] !== this.original[i]) return true;
    return false;
  }

  /** Finished image. `safe` is false, with a `reason`, unless every edit is under a corrected checksum. */
  export() {
    const bytes = Uint8Array.from(this.bytes);
    const { layout, demo } = this.info;
    const unsafe = (reason, fixed = 0) => ({ bytes, safe: false, fixed, reason });
    if (!layout) return unsafe('The checksums in this file did not match a known method when it was opened.');

    const ranges = protectedRanges(this.original, layout);
    const stray = this.changedAddresses().some((a) => !ranges.some(([start, end]) => a >= start && a < end));
    const fixed = fixChecksums(bytes, layout);
    if (demo) return unsafe('This is the made-up demo, not real ECU software.', fixed);
    if (stray) return unsafe('Some edits are outside the area the known checksums protect.', fixed);
    return { bytes, safe: true, fixed };
  }
}
