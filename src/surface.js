// Rotatable 3D view of a map on a plain canvas.

// Low (blue) to high (red), kept dark enough for white numbers to be readable on all of it.
const STOPS = [[67, 101, 179], [0, 118, 160], [0, 128, 115], [46, 124, 53], [117, 108, 0], [154, 85, 0], [167, 70, 62]];

/** Colour for `t` from 0 to 1. */
export function heat(t) {
  const x = t * (STOPS.length - 1);
  const i = Math.min(Math.floor(x), STOPS.length - 2);
  const mix = STOPS[i].map((v, k) => Math.round(v + (STOPS[i + 1][k] - v) * (x - i)));
  return `rgb(${mix.join(', ')})`;
}

export class Surface {
  constructor(canvas) {
    this.canvas = canvas;
    this.turn = -0.7;
    this.tilt = 0.55;
    this.z = [];
    canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId));
    canvas.addEventListener('pointermove', (e) => {
      if (!e.buttons) return;
      this.turn += e.movementX * 0.01;
      this.tilt = Math.max(0.1, Math.min(1.4, this.tilt + e.movementY * 0.01));
      this.draw();
    });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  show(z) {
    this.z = z;
    this.draw();
  }

  draw() {
    const { canvas, z } = this;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const g = canvas.getContext('2d');
    g.scale(dpr, dpr);
    if (z.length < 2) return;

    const flat = z.flat();
    const lo = Math.min(...flat);
    const span = Math.max(...flat) - lo || 1;
    const [ct, st] = [Math.cos(this.turn), Math.sin(this.turn)];
    const [ck, sk] = [Math.cos(this.tilt), Math.sin(this.tilt)];
    const size = Math.min(w * 0.55, h * 0.8);
    const pts = z.map((row, i) => row.map((v, j) => {
      const x = j / (row.length - 1) - 0.5;
      const y = i / (z.length - 1) - 0.5;
      const up = ((v - lo) / span - 0.5) * 0.6;
      const depth = x * st + y * ct;
      return { sx: w / 2 + (x * ct - y * st) * size, sy: h / 2 + (depth * sk - up * ck) * size, depth, t: (v - lo) / span };
    }));

    const faces = [];
    for (let i = 0; i < pts.length - 1; i++) {
      for (let j = 0; j < pts[i].length - 1; j++) {
        const q = [pts[i][j], pts[i][j + 1], pts[i + 1][j + 1], pts[i + 1][j]];
        faces.push({ q, depth: q.reduce((s, p) => s + p.depth, 0), t: q.reduce((s, p) => s + p.t, 0) / 4 });
      }
    }
    faces.sort((a, b) => a.depth - b.depth);
    g.strokeStyle = 'rgba(223,230,255,.35)';
    for (const f of faces) {
      g.beginPath();
      f.q.forEach((p, k) => (k ? g.lineTo(p.sx, p.sy) : g.moveTo(p.sx, p.sy)));
      g.closePath();
      g.fillStyle = heat(f.t);
      g.fill();
      g.stroke();
    }
  }
}
