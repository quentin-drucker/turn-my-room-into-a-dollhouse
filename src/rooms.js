// Three sample rooms, each with a story, built the way a hobbyist would at 1:24.
import * as THREE from 'three';
import { Kit, board, planar, box, TAU } from './craft.js';
import { book, bookRow, bookPile, mug, plate, pot, plant, chair, tinyHouse } from './props.js';

const { PI, sin, cos, abs, min, max, hypot, atan2 } = Math;
const THICK = 0.1; // walls

// ---------- the shell ----------

// Walls are drawn as seen from inside: x runs along the wall, y is up, +z points into the room.
function shell({ w, h, d }, { paper, floor, trim, holes = {}, doors = {}, knee }) {
  const group = new THREE.Group(), furniture = new THREE.Group(), kits = {}, walls = {}, x0 = w / 2 - THICK, z0 = d / 2 - THICK;
  furniture.name = 'furniture';
  const base = board([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], [], 0.08, floor);
  base.name = 'floor'; base.rotation.x = -PI / 2; group.add(base, furniture);
  for (const [side, x, z, turn, len] of [['north', 0, -z0, 0, w], ['south', 0, z0, PI, w], ['east', x0, 0, -PI / 2, 2 * z0], ['west', -x0, 0, PI / 2, 2 * z0]]) {
    const L = len / 2, low = knee ?? h, gable = knee && turn % PI;
    const wall = board([[-L, 0], [L, 0], [L, low], ...(gable ? [[0, h]] : []), [-L, low]], holes[side] ?? [], THICK, paper);
    wall.name = `wall-${side}`; wall.position.set(x, 0, z); wall.rotation.y = turn; group.add(wall);
    const k = new Kit(len * 10 + turn), inside = side === 'north' || side === 'south' ? x0 : z0;
    const run = (y, height, depth, color) => {
      const gaps = [...(holes[side] ?? []).filter((o) => o.w && y < o.y + o.h && y + height > o.y), ...(doors[side] ?? []).filter((o) => y < o.h)].map((o) => [o.x - o.w / 2 - 0.05, o.x + o.w / 2 + 0.05]).sort((a, b) => a[0] - b[0]);
      let from = -inside;
      for (const [a, b] of [...gaps, [inside, inside]]) { if (a - from > 0.02) k.box([a - from, height, depth], 'paint', color, [(from + a) / 2, y, depth / 2]); from = b; }
    };
    run(0, 0.13, 0.024, trim); run(0.13, 0.02, 0.014, trim);
    kits[side] = Object.assign(k, { run }); walls[side] = wall;
  }
  const put = (name, [x, z, turn = 0, y = 0], make, options) => {
    const k = new Kit(furniture.children.length * 13 + name.length); make(k);
    const piece = k.build(name, options); piece.position.set(x, y, z); piece.rotation.y = turn; furniture.add(piece);
  };
  const finish = (lamps) => {
    for (const side in walls) walls[side].add(...kits[side].build(`${side}-fittings`).children);
    return { group, size: { w, h, d }, lamps };
  };
  return { ...kits, put, finish };
}

function windowFrame(k, { x, y, w, h }, color, glass = 'glass', [cols, rows] = [2, 3]) {
  for (const s of [-1, 1]) k.box([0.07, h + 0.02, 0.03], 'paint', color, [x + s * (w / 2 + 0.03), y - 0.01, 0.012]);
  k.box([w + 0.18, 0.085, 0.036], 'paint', color, [x, y + h, 0.015]);
  k.box([w + 0.2, 0.035, 0.24], 'paint', color, [x, y - 0.03, 0.02]); k.box([w + 0.1, 0.06, 0.022], 'paint', color, [x, y - 0.09, 0.01]);
  for (const s of [-1, 1]) { k.box([0.045, h, 0.05], 'paint', color, [x + s * (w / 2 - 0.022), y, -0.055]); k.box([w - 0.09, 0.045, 0.05], 'paint', color, [x, s > 0 ? y + h - 0.045 : y + 0.005, -0.055]); }
  for (let i = 1; i < cols; i++) k.box([0.028, h - 0.09, 0.036], 'paint', color, [x - w / 2 + (i * w) / cols, y + 0.045, -0.055]);
  for (let i = 1; i < rows; i++) k.box([w - 0.09, 0.028, 0.032], 'paint', color, [x, y + (i * h) / rows, -0.055]);
  k.add(planar(box([w - 0.08, h - 0.08, 0.008], 0)), glass, '#fff', [x, y + 0.04, -0.055]);
}

function curtain(k, [x, y, w, h], mat, color, folds = 6, tie = 0) {
  k.sheet([folds * 6, 12], (u, v) => {
    const pinch = 1 - tie * sin(PI * min(1, v * 1.45)) ** 2; // gathered by a ribbon
    return [x + (u - (tie ? 0 : 0.5)) * w * pinch, y - v * h, 0.115 + sin(u * folds * TAU) * (0.018 + 0.022 * v) * (0.4 + 0.6 * pinch) + 0.01 * sin(u * 9)];
  }, 0.012, [w * 1.5, h], mat, color);
}

function rod(k, x, y, w, color) {
  k.rod(0.013, 0.013, w, 'metal', color, [x - w / 2, y, 0.115], [0, 0, -PI / 2], 10);
  for (const s of [-1, 1]) { k.ball(0.028, 'metal', color, [x + (s * w) / 2, y, 0.115], undefined, 12); k.box([0.02, 0.03, 0.12], 'metal', color, [x + s * (w / 2 - 0.05), y - 0.015, 0.058]); }
}

function door(k, x, w, h, color, trim, panes) {
  for (const s of [-1, 1]) k.box([0.085, h + 0.02, 0.04], 'paint', trim, [x + s * (w / 2 + 0.02), 0, 0.02]);
  k.box([w + 0.18, 0.1, 0.05], 'paint', trim, [x, h + 0.01, 0.025]);
  k.box([w - 0.05, h - 0.005, 0.03], 'paint', color, [x, 0.008, 0.015]);
  const pw = (w - 0.05) / 2 - 0.09;
  for (const s of [-1, 1]) for (const [y, ph] of panes ? [[0.14, 0.62]] : [[0.14, 0.62], [0.9, 0.86]]) { k.box([pw, ph, 0.012], 'paint', color, [x + s * (pw / 2 + 0.035), y, 0.033], undefined, 0.005); k.box([pw - 0.09, ph - 0.09, 0.014], 'paint', color, [x + s * (pw / 2 + 0.035), y + 0.045, 0.041], undefined, 0.006); }
  if (panes) for (let i = 0; i < 6; i++) k.box([pw, 0.29, 0.012], 'glaze', ['#8fc0c4', '#9fcbc8', '#7fb3bd'][i % 3], [x + (i % 2 ? 1 : -1) * (pw / 2 + 0.035), 0.9 + (i >> 1) * 0.325, 0.032], undefined, 0.004);
  k.rod(0.012, 0.012, 0.05, 'metal', '#c89a3c', [x + w / 2 - 0.1, 0.83, 0.03], [PI / 2, 0, 0], 10); k.ball([0.03, 0.03, 0.022], 'metal', '#d9aa48', [x + w / 2 - 0.1, 0.83, 0.085], undefined, 14);
}

function framed(k, print, x, y, [w, h], color, tilt = 0) {
  k.at([x, y, 0.012], [0, 0, tilt], () => {
    k.print(print, [w, h, 0.012], [0, 0, 0]);
    for (const s of [-1, 1]) { k.box([0.034, h + 0.05, 0.028], 'paint', color, [s * (w / 2 + 0.004), -0.025, 0.004]); k.box([w + 0.03, 0.034, 0.028], 'paint', color, [0, s > 0 ? h - 0.01 : -0.024, 0.004]); }
  });
}

function wallShelf(k, x, y, w, color, depth = 0.2) {
  k.box([w, 0.032, depth], 'wood', color, [x, y, depth / 2]);
  for (const s of [-1, 1]) k.cutout([[0, 0], [0, -0.15], [0.03, -0.15], [depth - 0.05, -0.02], [depth - 0.05, 0]], 0.024, 'wood', color, [x + s * (w / 2 - 0.09), y, 0], [0, -PI / 2, 0]);
}

// ---------- shared furniture ----------

const legs = (k, w, d, h, r, mat, color, lean = 0.06) => { for (const x of [-1, 1]) for (const z of [-1, 1]) k.rod(r * 0.7, r, h, mat, color, [x * (w / 2 + lean * h * 0.5), 0, z * (d / 2 + lean * h * 0.5)], [-z * lean, 0, x * lean], 10); };

function stool(k, color, seat, h = 0.46) {
  legs(k, 0.17, 0.17, h - 0.02, 0.017, 'wood', '#a86a3a', 0.16);
  k.rod(0.15, 0.155, 0.035, 'paint', color, [0, h - 0.035, 0], undefined, 24); if (seat) k.pad([0.3, 0.05, 0.3], 'cloth', seat, [0, h - 0.008, 0]);
  for (const a of [0, PI / 2]) k.rod(0.009, 0.009, 0.25, 'wood', '#a86a3a', [cos(a) * -0.125, 0.17 + a * 0.02, sin(a) * -0.125], [a ? PI / 2 : 0, 0, a ? 0 : -PI / 2], 8);
}

function armchair(k, color, cushion) {
  legs(k, 0.56, 0.54, 0.13, 0.026, 'wood', '#6b3d20', 0.1);
  k.soft([0.76, 0.22, 0.7], 'cloth', color, [0, 0.12, 0]); k.soft([0.54, 0.15, 0.58], 'cloth', color, [0, 0.32, 0.06], [0.05, 0, 0], 0.06);
  k.soft([0.74, 0.62, 0.17], 'cloth', color, [0, 0.3, -0.29], [-0.2, 0, 0], 0.08);
  for (const s of [-1, 1]) { k.soft([0.15, 0.4, 0.68], 'cloth', color, [s * 0.35, 0.18, 0.03], undefined, 0.07); k.soft([0.13, 0.3, 0.2], 'cloth', color, [s * 0.32, 0.55, -0.28], [-0.2, 0, 0], 0.06); }
  for (const x of [-0.16, 0, 0.16]) for (const y of [0.62, 0.76]) k.ball(0.014, 'cloth', '#2a1a22', [x, y, -0.275 - (y - 0.62) * 0.2], undefined, 8);
  k.pad([0.38, 0.13, 0.34], 'cloth', cushion, [0.05, 0.47, -0.13], [1.15, 0.2, 0.1]);
}

function rugPiece(k, print, [w, d], fringe) {
  if (print === 'rugBraid') return k.add(planar(new THREE.CylinderGeometry(w / 2, w / 2 + 0.008, 0.014, 56).translate(0, 0.007, 0), 'y'), print);
  k.sheet([30, 14], (u, v) => [(u - 0.5) * w, 0.007 + (u > 0.93 && v > 0.8 ? (u - 0.93) * (v - 0.8) * 3 : 0), (v - 0.5) * d], 0.012, [1, 1], print, '#fff');
  for (const s of [-1, 1]) for (let i = 0; i < d / 0.04; i++) k.box([0.06, 0.006, 0.013], 'cloth', fringe, [s * (w / 2 + 0.025), 0.001, -d / 2 + 0.02 + i * 0.04], [0, (k.rnd() - 0.5) * 0.7, 0], 0);
}

function crate(k, [w, h, d], color, label) {
  k.box([w - 0.03, 0.02, d - 0.03], 'wood', color);
  for (let i = 0; i < 3; i++) { const y = 0.01 + (i * h) / 3; for (const s of [-1, 1]) { k.box([w, h / 3 - 0.018, 0.016], 'wood', color, [0, y, s * (d / 2 - 0.01)]); k.box([0.016, h / 3 - 0.018, d - 0.03], 'wood', color, [s * (w / 2 - 0.01), y, 0]); } }
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([0.03, h + 0.01, 0.03], 'wood', color, [x * (w / 2 - 0.035), 0, z * (d / 2 - 0.035)]);
  if (label) k.print('label', [0.15, 0.11, 0.004], [0, h * 0.28, d / 2 + 0.001]);
}

function boot(k, color, x, z, turn, fallen) {
  k.at([x, fallen ? 0.055 : 0, z], [0, turn, fallen ? PI / 2 : 0], () => {
    k.limb([[0, 0.33, -0.02], [0, 0.2, -0.02], [0, 0.085, -0.015], [0, 0.058, 0.06], [0, 0.056, 0.15]], [0.06, 0.054, 0.052, 0.052, 0.05, 0.026], 'glaze', color, undefined, undefined, 24, 14);
    k.rod(0.05, 0.05, 0.006, 'felt', '#2b1a1a', [0, 0.327, -0.02], undefined, 14); k.lathe([[0.058, 0], [0.066, 0.004], [0.066, 0.03], [0.058, 0.034]], 'glaze', '#f3e6c6', [0, 0.3, -0.02], undefined, 16);
    k.soft([0.1, 0.022, 0.24], 'felt', '#3a2a26', [0, 0, 0.05], undefined, 0.01);
  });
}

// ---------- 1. bedroom ----------

function bedroom() {
  const win = { x: 0.82, y: 0.98, w: 1.2, h: 1.25 }, size = { w: 4.4, h: 2.6, d: 3.6 };
  const r = shell(size, { paper: 'wallFern', floor: 'floorOak', trim: '#efe0b8', holes: { north: [win] }, doors: { east: [{ x: 0.75, w: 0.86, h: 2 }] } });
  const { north, south, east, west, put } = r;
  for (const k of [north, south, east, west]) k.run(2.36, 0.045, 0.034, '#efe0b8');

  windowFrame(north, win, '#efe0b8', 'rainGlass'); rod(north, 0.82, 2.33, 1.75, '#c89a3c');
  curtain(north, [0.0, 2.32, 0.42, 1.62], 'cloth', '#e0a526', 5); curtain(north, [1.63, 2.32, 0.42, 1.62], 'cloth', '#e0a526', 5);
  pot(north, 0.055, 0.09, '#c9402c', [0.45, 0.955, 0.14]); plant(north, 'herb', [0.45, 1.03, 0.14]); mug(north, '#5f86b8', [1.12, 0.955, 0.13], [0, 0.6, 0]);
  wallShelf(north, -1.15, 1.72, 1.15, '#a86a3a'); bookRow(north, 0.52, [-1.62, 1.752, 0.1], 0.25, 2);
  pot(north, 0.075, 0.12, '#efe1bd', [-0.78, 1.752, 0.11]); plant(north, 'trailing', [-0.78, 1.85, 0.11]);
  framed(west, 'fern', 0.62, 1.42, [0.42, 0.56], '#c89a3c'); framed(west, 'moon', 0.05, 1.5, [0.36, 0.46], '#5b2b52', 0.03); framed(west, 'pear', 0.08, 1.14, [0.24, 0.26], '#c9402c', -0.02);
  door(east, 0.75, 0.86, 2, '#5b2b52', '#efe0b8');
  east.box([0.95, 0.09, 0.025], 'wood', '#a86a3a', [-0.55, 1.62, 0.013]);
  for (const x of [-0.9, -0.55, -0.2]) east.limb([[x, 1.66, 0.02], [x, 1.63, 0.07], [x, 1.68, 0.09]], 0.009, 'metal', '#c89a3c', undefined, undefined, 8, 6);
  // A raincoat still dripping, and a hat.
  east.at([-0.9, 0.86, 0.085], undefined, (k) => {
    k.lathe([[0.2, 0], [0.185, 0.03], [0.15, 0.4], [0.145, 0.62], [0.06, 0.75], [0.055, 0.79]], 'cloth', '#eeb62c', undefined, undefined, 26, [1, 1, 0.42]);
    for (const s of [-1, 1]) k.limb([[s * 0.1, 0.69, 0], [s * 0.19, 0.5, 0.02], [s * 0.21, 0.2, 0.03]], [0.05, 0.052, 0.045], 'cloth', '#eeb62c', undefined, undefined, 14, 10);
    k.box([0.02, 0.66, 0.012], 'cloth', '#d39a1c', [0, 0.03, 0.074], [-0.03, 0, 0]); for (let i = 0; i < 4; i++) k.ball([0.014, 0.014, 0.008], 'glaze', '#7a4a1c', [0.03, 0.14 + i * 0.14, 0.079 - i * 0.004], undefined, 8);
  });
  east.lathe([[0.17, 0], [0.165, 0.012], [0.1, 0.03], [0.092, 0.12], [0.05, 0.14], [0, 0.142]], 'felt', '#7a2348', [-0.2, 1.62, 0.09], [1.2, 0, 0], 24);
  framed(south, 'drawing', -0.4, 1.35, [0.5, 0.4], '#c89a3c'); framed(south, 'map', 0.9, 1.3, [0.7, 0.55], '#efe0b8', -0.015);

  put('bed', [-1.2, -0.66], (k) => {
    k.box([1.42, 0.16, 2], 'wood', '#8a4f2a', [0, 0.14, 0]); legs(k, 1.28, 1.86, 0.16, 0.034, 'wood', '#8a4f2a', 0);
    k.cutout([[-0.72, 0.12], [0.72, 0.12], [0.72, 0.82], [0.55, 0.98], [0.25, 1.06], [-0.25, 1.06], [-0.55, 0.98], [-0.72, 0.82]], 0.05, 'wood', '#8a4f2a', [0, 0, -1.0]);
    k.box([1.44, 0.46, 0.05], 'wood', '#8a4f2a', [0, 0.1, 1]);
    k.soft([1.34, 0.22, 1.92], 'cloth', '#f1e6cf', [0, 0.28, 0], undefined, 0.06);
    k.pad([0.6, 0.2, 0.42], 'cloth', '#f6ecd6', [-0.33, 0.47, -0.72], [0.35, 0.12, 0]); k.pad([0.58, 0.2, 0.42], 'cloth', '#e0a526', [0.32, 0.47, -0.66], [0.12, -0.35, 0.05]);
    // Thrown back on the side somebody got out of.
    k.sheet([44, 36], (u, v) => {
      const X = (u - 0.5) * 1.95, start = -0.42 + 0.75 * max(0, u - 0.45) ** 0.8, Z = start + v * (0.955 - start), over = max(0, abs(X) - 0.7), lump = 0.03 + 0.028 * sin(X * 9 + Z * 5) * sin(Z * 8 - X * 3) + 0.014 * sin(X * 19 - Z * 13), roll = 0.09 * sin(PI * min(1, v / 0.17));
      return [over ? Math.sign(X) * (0.715 + 0.018 * sin(Z * 15) * min(1, over * 6)) : X, 0.535 + (lump + roll) * max(0.2, 1 - over * 4) - over * (0.95 + 0.12 * sin(Z * 5)), Z];
    }, 0.035, [2, 1.6], 'cloth', (x, y, z) => ((z + 0.42 - max(0, x) * 0.7) < 0.09 ? '#f1e6cf' : '#74304f'));
    k.sheet([20, 14], (u, v) => { const X = (u - 0.5) * 1.62, over = max(0, abs(X) - 0.735); return [over ? Math.sign(X) * (0.765 + 0.012 * sin(v * 9)) : X, 0.622 + 0.012 * sin(X * 7 + v * 5) - over * 1.2, 0.48 + v * 0.42 + 0.03 * sin(X * 3)]; }, 0.024, [1.6, 0.42], 'knit', '#2e6b5c');
    // An open book, face down to keep the page.
    k.at([0.12, 0.592, 0.2], [0, 0.5, 0], () => { for (const s of [-1, 1]) { k.box([0.13, 0.008, 0.19], 'paper', '#c9402c', [s * 0.06, 0.022, 0], [0, 0, -s * 0.3]); k.box([0.12, 0.014, 0.18], 'paper', '#f0e4c6', [s * 0.058, 0.006, 0], [0, 0, -s * 0.3], 0); } });
  });
  put('nightstand', [-0.22, -1.45], (k) => {
    legs(k, 0.3, 0.26, 0.2, 0.018, 'wood', '#a86a3a'); k.box([0.42, 0.34, 0.36], 'paint', '#2e6b5c', [0, 0.18, 0]); k.box([0.46, 0.03, 0.4], 'wood', '#a86a3a', [0, 0.52, 0]);
    for (const y of [0.2, 0.36]) { k.box([0.36, 0.14, 0.016], 'paint', '#3a7d6b', [0, y, 0.182]); k.ball(0.016, 'metal', '#d9aa48', [0, y + 0.07, 0.2], undefined, 10); }
    k.rod(0.045, 0.045, 0.035, 'paint', '#c9402c', [-0.12, 0.573, 0.08], [PI / 2, 0, 0], 18); k.dial('clock', 0.037, [-0.12, 0.573, 0.1155]);
    for (const s of [-1, 1]) { k.ball(0.017, 'metal', '#d9aa48', [-0.12 + s * 0.026, 0.625, 0.098], undefined, 10); k.rod(0.004, 0.006, 0.025, 'metal', '#d9aa48', [-0.12 + s * 0.03, 0.549, 0.098], undefined, 6); }
    k.box([0.15, 0.003, 0.11], 'paper', '#f8f1de', [0.12, 0.55, 0.11], [0, 0.4, 0], 0);
  });
  put('record-cabinet', [0.82, -1.42], (k) => {
    legs(k, 0.96, 0.3, 0.2, 0.021, 'wood', '#7a4524');
    const c = '#b8743c'; k.box([1.14, 0.03, 0.44], 'wood', c, [0, 0.18, 0]); k.box([1.14, 0.035, 0.46], 'wood', c, [0, 0.6, 0]); k.box([1.1, 0.42, 0.02], 'wood', '#7a4524', [0, 0.19, -0.2]);
    for (const x of [-0.555, 0.05, 0.555]) k.box([0.03, 0.42, 0.43], 'wood', c, [x, 0.195, 0]);
    for (let i = 0, x = -0.52; x < 0.0; i++) { const t = 0.009 + k.rnd() * 0.007; k.box([t, 0.31 + k.rnd() * 0.01, 0.31], 'paper', ['#c9402c', '#e0a526', '#27489a', '#efe1bd', '#7a2348', '#2e6b5c', '#d9763a', '#1d2f55'][(i * 5) % 8], [x, 0.21, 0.03 + k.rnd() * 0.04], undefined, 0); x += t + 0.0025; }
    k.box([0.45, 0.17, 0.02], 'paint', '#2e6b5c', [0.3, 0.215, 0.205]); k.box([0.45, 0.17, 0.02], 'paint', '#2e6b5c', [0.3, 0.41, 0.205]); for (const y of [0.3, 0.5]) k.rod(0.013, 0.018, 0.025, 'metal', '#d9aa48', [0.3, y, 0.215], [PI / 2, 0, 0], 10);
    // The record player, lid up, arm down.
    k.at([-0.24, 0.635, 0.01], undefined, () => {
      k.box([0.46, 0.09, 0.36], 'paint', '#c9402c'); k.box([0.44, 0.01, 0.34], 'paint', '#efe0b8', [0, 0.086, 0]);
      k.rod(0.148, 0.148, 0.012, 'metal', '#55565c', [-0.05, 0.095, 0], undefined, 32);
      k.lathe([[0, 0.008], [0.143, 0.008], [0.145, 0.005], ...[0.14, 0.13, 0.12, 0.11, 0.1, 0.09, 0.08, 0.07].map((q, i) => [q, 0.0075 + (i % 2) * 0.0018]), [0, 0.009]].slice(1), 'glaze', '#15131a', [-0.05, 0.104, 0], undefined, 36);
      k.rod(0.047, 0.047, 0.004, 'paper', '#e0a526', [-0.05, 0.112, 0], undefined, 20); k.rod(0.004, 0.004, 0.02, 'metal', '#ddd', [-0.05, 0.112, 0], undefined, 6);
      k.rod(0.022, 0.022, 0.035, 'metal', '#8a8c92', [0.165, 0.095, -0.11], undefined, 14); k.limb([[0.165, 0.135, -0.13], [0.165, 0.135, 0.02], [0.05, 0.122, 0.075]], 0.006, 'metal', '#d8d8dc', undefined, undefined, 18, 6); k.box([0.025, 0.012, 0.035], 'paint', '#2b2624', [0.045, 0.113, 0.078], [0, -0.9, 0], 0.003);
      for (const z of [0.07, 0.13]) k.rod(0.016, 0.014, 0.014, 'metal', '#d9aa48', [0.18, 0.095, z], undefined, 12);
      k.box([0.46, 0.34, 0.014], 'glass', '#d9e8ea', [0, 0.1, -0.175], [-0.25, 0, 0]);
    });
    pot(k, 0.075, 0.13, '#27489a', [0.42, 0.635, -0.04]); plant(k, 'snake', [0.42, 0.74, -0.04], 0.62);
    k.print('sleeveA', [0.3, 0.3], [0.21, 0.636, -0.15], [-0.12, 0.15, 0]);
  });
  put('rug', [0.45, 0.35], (k) => rugPiece(k, 'rugPlum', [2.15, 1.5], '#efe0b8'));
  put('record-sleeves', [0.72, -0.35, 0.4, 0.012], (k) => { ['sleeveB', 'sleeveC', 'sleeveA'].forEach((s, i) => k.at([i * 0.17 - 0.12, 0.004 + i * 0.006, i % 2 ? 0.16 : 0], [-PI / 2, 0, 0.5 - i * 0.55], () => k.print(s, [0.31, 0.31], [0, -0.155, 0]))); k.lathe([[0.143, 0.001], [0.145, 0.004], [0.1, 0.007], [0.05, 0.007], [0.046, 0.008], [0, 0.008]], 'glaze', (x, y, z) => (hypot(x, z) < 0.048 ? '#c9402c' : '#15131a'), [0.12, 0.022, -0.07], [0.02, 0, 0], 30); });
  put('armchair', [1.42, 0.05, -0.95], (k) => { armchair(k, '#2f5fa8', '#e0a526'); k.sheet([16, 26], (u, v) => { const s = v * 1.05; return [-0.2 + u * 0.36 + 0.02 * sin(v * 9), s < 0.42 ? 0.5 + s : s < 0.55 ? 0.93 - (s - 0.42) * 0.2 : 0.905 - (s - 0.55) * 0.95, s < 0.42 ? -0.175 - s * 0.24 : s < 0.55 ? -0.275 - (s - 0.42) * 1.35 : -0.455 - 0.01 * sin(u * 16)]; }, 0.02, [0.36, 1.05], 'knit', '#d9582f'); });
  put('big-fern', [1.66, -1.25], (k) => { legs(k, 0.18, 0.18, 0.3, 0.016, 'wood', '#a86a3a', 0.12); k.rod(0.15, 0.15, 0.03, 'wood', '#a86a3a', [0, 0.29, 0], undefined, 22); pot(k, 0.14, 0.2, '#efe1bd', [0, 0.32, 0]); plant(k, 'fern', [0, 0.49, 0], 0.8); });
  put('umbrella', [1.3, 1.12, -0.7], (k) => k.at([0, 0.3, 0], [1.02, 0, 0.25], () => {
    const at = (a, v) => { const q = abs(((a / TAU) * 8) % 1 - 0.5) * 2, rr = 0.5 * sin(v * 1.2) * (1 - 0.1 * (1 - q * q) * v) / sin(1.2); return [cos(a) * rr, 0.3 * cos(v * 1.35) - 0.018 * (1 - q * q) * v, sin(a) * rr]; };
    for (let i = 0; i < 8; i++) k.sheet([6, 8], (u, v) => at(((i + min(0.9999, u)) / 8) * TAU, v), 0.008, [0.3, 0.5], 'cloth', i % 2 ? '#d8452c' : '#f3e2b8');
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; k.limb([0.05, 0.5, 1].map((v) => { const [x, y, z] = at(a, v); return [x, y - 0.012, z]; }), 0.004, 'metal', '#4a4a50', undefined, undefined, 8, 5); }
    k.rod(0.008, 0.008, 0.72, 'wood', '#6b3d20', [0, -0.38, 0], undefined, 10); k.rod(0.012, 0.004, 0.05, 'metal', '#c89a3c', [0, 0.3, 0], undefined, 8); k.limb([[0, -0.36, 0], [0, -0.44, 0], [0.04, -0.47, 0], [0.075, -0.43, 0]], 0.013, 'wood', '#a86a3a', undefined, undefined, 14, 8);
  }), { ground: true });
  put('rain-boots', [1.78, 0.95, -1.35], (k) => { boot(k, '#d8452c', -0.08, 0, 0.15); boot(k, '#d8452c', 0.16, 0.08, -0.7, true); }, { ground: true });
  put('puddle', [1.45, 0.62], (k) => {
    k.sheet([30, 3], (u, v) => { const a = u * TAU, R = 0.23 + 0.045 * sin(a * 3) + 0.03 * sin(a * 5 + 1); return [cos(a) * R * v * 1.2, 0.004, sin(a) * R * v]; }, 0.005, [1, 1], 'water', '#a9c8d6');
    // Someone made the best of the weather: a paper boat.
    k.at([0.02, 0.008, 0], [0, 0.6, 0.05], () => { const c = '#f8f1de'; for (const s of [-1, 1]) k.sheet([8, 2], (u, v) => { const x = (u - 0.5) * 2; return [x * (0.05 + 0.045 * v), v * (0.035 + 0.03 * x * x), s * (0.032 * (1 - x * x) * (0.3 + v * 0.7) + 0.001)]; }, 0.003, [0.2, 0.05], 'paper', c); k.cutout([[-0.036, 0.004], [0.036, 0.004], [0, 0.085]], 0.004, 'paper', c); });
  });
  put('bookcase', [-1.9, 1.08, PI / 2], (k) => {
    const c = '#c9402c'; for (const s of [-1, 1]) k.box([0.03, 0.98, 0.26], 'paint', c, [s * 0.475, 0, 0]); k.box([0.94, 0.96, 0.016], 'paint', '#a83222', [0, 0.01, -0.115]);
    [0.05, 0.36, 0.67, 0.96].forEach((y, i) => { k.box([i === 3 ? 1.02 : 0.93, 0.03, i === 3 ? 0.29 : 0.25], 'paint', c, [0, y, 0]); });
    bookRow(k, 0.72, [-0.45, 0.08, 0.02], 0.27, 4); bookRow(k, 0.42, [-0.45, 0.39, 0.02], 0.26, 9); bookRow(k, 0.6, [-0.3, 0.7, 0.02], 0.25, 13);
    k.box([0.28, 0.16, 0.18], 'cloth', '#e0a526', [0.28, 0.39, 0.02], undefined, 0.012); k.box([0.3, 0.035, 0.2], 'cloth', '#c98f1c', [0.28, 0.55, 0.02], undefined, 0.01);
    k.at([-0.2, 0.99, 0], [0, -0.25, 0], () => tinyHouse(k), 0.5); bookPile(k, 3, [0.28, 0.99, 0], 6);
  });
  put('floor-books', [-0.36, -0.52, 0.3], (k) => { const y = bookPile(k, 4, [0, 0, 0], 3); mug(k, '#e0a526', [0, y - 0.001, 0]); });
  put('slippers', [-0.28, 0.12, 1.2], (k) => { for (const [x, z, a] of [[-0.07, 0, 0.1], [0.09, 0.06, -0.35]]) k.at([x, 0, z], [0, a, 0], () => { k.soft([0.1, 0.022, 0.25], 'felt', '#efe1bd', undefined, undefined, 0.01); k.sheet([10, 8], (u, v) => { const q = (u - 0.5) * PI; return [sin(q) * 0.05, 0.018 + cos(q) * (0.05 - 0.022 * v), 0.01 + v * 0.115 * (0.75 + 0.25 * cos(q))]; }, 0.008, [0.12, 0.12], 'felt', '#7a2348'); k.ball(0.019, 'felt', '#e0a526', [0, 0.066, 0.055], undefined, 10); }); });
  put('laundry-basket', [-1.28, 1.36], (k) => {
    for (let i = 0; i < 9; i++) { const R = 0.17 + i * 0.006, c = []; for (let j = 0; j <= 20; j++) c.push([cos((j / 20) * TAU) * R, 0.02 + i * 0.036, sin((j / 20) * TAU) * R]); k.limb(c, 0.02, 'cloth', i % 3 === 1 ? '#c98f3c' : '#e2bd78', undefined, undefined, 28, 7); }
    k.rod(0.16, 0.16, 0.02, 'cloth', '#c98f3c', [0, 0.01, 0]);
    k.sheet([18, 18], (u, v) => { const x = (u - 0.5) * 0.5, z = (v - 0.5) * 0.44, q = hypot(x, z), out = max(0, q - 0.19); return [x * (out ? 0.93 : 1), 0.36 + 0.03 * sin(x * 22) * cos(z * 19) - out * 1.9, z * (out ? 0.93 : 1)]; }, 0.014, [0.5, 0.5], 'ticking', '#fff');
    k.limb([[0.1, 0.36, 0.05], [0.19, 0.4, 0.08], [0.23, 0.28, 0.1], [0.24, 0.2, 0.1]], [0.034, 0.03, 0.028], 'knit', '#c9402c');
  });
  put('guitar', [-0.42, 1.46, PI], (k) => k.at([0, 0.012, 0], [-0.2, 0, 0.06], () => {
    const body = [[0, 0], [0.15, 0.03], [0.185, 0.14], [0.13, 0.26], [0.125, 0.33], [0.135, 0.42], [0.06, 0.48], [-0.06, 0.48], [-0.135, 0.42], [-0.125, 0.33], [-0.13, 0.26], [-0.185, 0.14], [-0.15, 0.03]];
    k.cutout(body, 0.09, 'wood', '#7a3f1e', undefined, undefined, true); k.cutout(body.map(([x, y]) => [x * 0.95, 0.012 + y * 0.95]), 0.012, 'wood', '#dc9a48', [0, 0, 0.045], undefined, true);
    k.rod(0.045, 0.045, 0.004, 'paper', '#1c1210', [0, 0.3, 0.05], [PI / 2, 0, 0], 22); k.box([0.046, 0.52, 0.025], 'wood', '#4a2a18', [0, 0.38, 0.052]); k.box([0.066, 0.15, 0.02], 'wood', '#7a3f1e', [0, 0.89, 0.045], [-0.12, 0, 0]); k.box([0.12, 0.02, 0.014], 'wood', '#4a2a18', [0, 0.14, 0.051]);
    for (let i = 0; i < 5; i++) k.box([0.0025, 0.76, 0.002], 'metal', '#f3e6c6', [-0.014 + i * 0.007, 0.15, 0.0785], undefined, 0); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.ball(0.011, 'metal', '#d9aa48', [s * 0.043, 0.92 + i * 0.04, 0.05], undefined, 8);
  }), { ground: true });
  put('suitcase', [0.5, 1.42, 2.9], (k) => { k.soft([0.62, 0.42, 0.17], 'paint', '#a05a2c', undefined, undefined, 0.03); for (const x of [-0.2, 0.2]) { k.box([0.045, 0.43, 0.18], 'cloth', '#5a2f18', [x, 0, 0]); k.box([0.05, 0.035, 0.012], 'metal', '#d9aa48', [x, 0.32, 0.092]); } k.limb([[-0.07, 0.41, 0], [-0.05, 0.46, 0], [0.05, 0.46, 0], [0.07, 0.41, 0]], 0.012, 'cloth', '#5a2f18', undefined, undefined, 14, 8); k.print('moon', [0.11, 0.12, 0.004], [0.02, 0.2, 0.085], [0, 0, 0.15]); k.print('map', [0.14, 0.1, 0.004], [-0.06, 0.06, 0.085], [0, 0, -0.12]); });
  return r.finish([{ x: -0.14, y: 0.55, z: -1.5 }, { x: 0.35, y: 0.015, z: 0.75 }]);
}

// ---------- 2. kitchen ----------

function kitchen() {
  const win = { x: 0.1, y: 1.12, w: 0.95, h: 0.95 }, size = { w: 3.8, h: 2.7, d: 2.3 };
  const r = shell(size, { paper: 'wallLemon', floor: 'floorCheck', trim: '#c9402c', holes: { north: [win] }, doors: { west: [{ x: -0.35, w: 0.8, h: 2 }] } });
  const { north, south, east, west, put } = r, cream = '#f1e2ba', sun = '#e6a92c', red = '#cf432c';

  windowFrame(north, win, cream, 'glass', [2, 2]); rod(north, 0.1, 1.68, 1.06, '#c89a3c');
  curtain(north, [-0.17, 1.68, 0.46, 0.5], 'gingham', '#fff', 5); curtain(north, [0.38, 1.68, 0.42, 0.5], 'gingham', '#fff', 5);
  for (const [x, c] of [[-0.24, red], [-0.02, sun], [0.42, '#efe1bd']]) { pot(north, 0.05, 0.08, c, [x, 1.095, 0.17]); plant(north, 'herb', [x, 1.16, 0.17], 0.95); }
  // Plate shelf and jars on the left, pan rail and hood on the right.
  for (const [i, y] of [1.62, 2.02].entries()) {
    wallShelf(north, -0.93, y, 0.82, '#a86a3a', 0.2);
    for (let j = 0; j < 5; j++) {
      const x = -1.24 + j * 0.155;
      if (i) { north.lathe([[0, 0], [0.05, 0], [0.085, 0.012], [0.08, 0.016], [0, 0.008]], 'glaze', [cream, '#3a63b8', sun, cream, red][j], [x, y + 0.115, 0.045], [PI / 2 - 0.2, 0, 0], 22); mug(north, [red, cream, '#3a63b8', sun, '#2e6b5c'][j], [x + 0.02, y + 0.032, 0.145], [0, j, 0]); }
      else { north.rod(0.05, 0.05, 0.13, 'glaze', ['#7a4a24', '#e8cf8c', '#b04a2c', '#efe1bd', '#4d7a44'][j], [x, y + 0.032, 0.1], undefined, 16); north.rod(0.053, 0.053, 0.03, 'wood', '#a86a3a', [x, y + 0.158, 0.1], undefined, 16); north.box([0.05, 0.05, 0.004], 'paper', '#f8f1de', [x, y + 0.07, 0.15]); }
    }
  }
  north.cutout([[-0.3, 0], [0.3, 0], [0.3, 0.09], [0.12, 0.42], [0.12, 0.98], [-0.12, 0.98], [-0.12, 0.42], [-0.3, 0.09]], 0.36, 'paint', red, [1.42, 1.68, 0.19]); north.box([0.64, 0.05, 0.4], 'metal', '#d9aa48', [1.42, 1.66, 0.2]);
  north.rod(0.009, 0.009, 0.42, 'metal', '#c89a3c', [0.7, 1.72, 0.05], [0, 0, -PI / 2], 8);
  [['#3a63b8', 0.085], ['#b8622c', 0.07], ['#2b2b30', 0.06]].forEach(([c, R], i) => north.at([0.77 + i * 0.145, 1.71, 0.06], undefined, (k) => { k.limb([[0, 0.02, 0], [0, -0.06, 0.004], [0, -0.17, 0.004]], [0.007, 0.01], 'metal', c, undefined, undefined, 8, 6); k.lathe([[0, 0], [R * 0.86, 0], [R, 0.035], [R * 0.95, 0.036], [R * 0.8, 0.008], [0, 0.008]], 'metal', c, [0, -0.17 - R, -0.012 + 0.004 * i], [PI / 2, 0, 0], 20); }));
  north.rod(0.15, 0.15, 0.035, 'paint', red, [0.86, 2.2, 0.0], [PI / 2, 0, 0], 32); north.dial('clock', 0.13, [0.86, 2.2, 0.0365]);
  door(west, -0.35, 0.8, 2, '#2e6b5c', cream, true); framed(west, 'calendar', 0.29, 1.36, [0.26, 0.38], '#a86a3a', -0.03);
  framed(east, 'pear', -0.42, 1.45, [0.42, 0.54], cream); framed(east, 'fern', 0.18, 1.5, [0.34, 0.44], red, 0.02);
  wallShelf(south, -0.5, 1.5, 1, '#a86a3a'); bookRow(south, 0.5, [-0.95, 1.532, 0.1], 0.26, 5); pot(south, 0.07, 0.11, '#27489a', [-0.14, 1.532, 0.1]); plant(south, 'trailing', [-0.14, 1.62, 0.1], 0.9);
  // The coat hook is empty; only the scarf was forgotten.
  south.box([0.5, 0.08, 0.025], 'wood', '#a86a3a', [0.95, 1.6, 0.013]); for (const x of [0.8, 1.1]) south.limb([[x, 1.64, 0.02], [x, 1.61, 0.07], [x, 1.66, 0.09]], 0.009, 'metal', '#c89a3c', undefined, undefined, 8, 6);
  for (const s of [0, 1]) south.sheet([6, 14], (u, v) => [1.05 + s * 0.05 + u * 0.1, 1.65 - v * (0.62 - s * 0.14), 0.05 + s * 0.02 + 0.012 * sin(u * 8 + v * 5)], 0.014, [0.1, 0.6], 'knit', (x, y) => (sin(y * 40) > 0.6 ? cream : '#27489a'));

  put('fridge', [-1.45, -0.72], (k) => {
    legs(k, 0.46, 0.42, 0.09, 0.02, 'metal', '#55565c', 0); k.soft([0.62, 1.52, 0.52], 'paint', red, [0, 0.07, -0.02], undefined, 0.075); k.soft([0.6, 1.02, 0.06], 'paint', red, [0, 0.12, 0.25], undefined, 0.028); k.soft([0.6, 0.4, 0.06], 'paint', red, [0, 1.16, 0.25], undefined, 0.028);
    for (const y of [0.95, 1.22]) { k.limb([[0.22, y, 0.275], [0.22, y + 0.02, 0.315], [0.22, y + 0.14, 0.315], [0.22, y + 0.16, 0.275]], 0.012, 'metal', '#e8dcc0', undefined, undefined, 14, 8); }
    k.print('note', [0.17, 0.17, 0.004], [-0.06, 1.24, 0.281], [0, 0, -0.08]); k.print('drawing', [0.25, 0.27, 0.004], [-0.1, 0.72, 0.281], [0, 0, 0.05]); for (const [x, y, c] of [[-0.05, 1.395, '#27489a'], [-0.1, 0.975, sun], [0.1, 0.8, '#2e6b5c'], [0.13, 0.62, cream]]) k.rod(0.018, 0.016, 0.012, 'glaze', c, [x, y, 0.283], [PI / 2, 0, 0], 12);
    k.box([0.3, 0.14, 0.22], 'paint', '#efe1bd', [-0.1, 1.585, -0.05]); k.box([0.305, 0.03, 0.225], 'paint', '#27489a', [-0.1, 1.64, -0.05]); k.at([0.18, 1.585, -0.02], undefined, () => { k.lathe([[0, 0], [0.07, 0], [0.085, 0.05], [0.05, 0.12], [0.03, 0.16], [0.04, 0.18]], 'glaze', '#2e6b5c', undefined, undefined, 18); for (let i = 0; i < 5; i++) { const a = i * 1.26; k.limb([[0, 0.1, 0], [cos(a) * 0.03, 0.24, sin(a) * 0.03], [cos(a) * 0.08, 0.32 + 0.02 * (i % 3), sin(a) * 0.08]], 0.004, 'paper', '#4b7a44', undefined, undefined, 8, 5); k.ball([0.028, 0.02, 0.028], 'felt', [sun, cream][i % 2], [cos(a) * 0.08, 0.33 + 0.02 * (i % 3), sin(a) * 0.08], undefined, 10); } });
  });
  const cabinet = (k, w, fronts, body = 0.74) => { k.box([w - 0.04, 0.09, 0.44], 'paint', '#7a2a1e', [0, 0, -0.02]); k.box([w, body, 0.5], 'paint', sun, [0, 0.08, 0]); for (const [x, y, fw, fh] of fronts) { k.box([fw, fh, 0.024], 'paint', sun, [x, y, 0.256]); k.box([fw - 0.1, fh - 0.09, 0.012], 'paint', '#efbd4a', [x, y + 0.045, 0.27], undefined, 0.005); k.rod(0.014, 0.018, 0.028, 'metal', '#8a5a24', [x, y + fh * 0.72, 0.274], [PI / 2, 0, 0], 10); } };
  put('sink-cabinet', [-0.05, -0.77], (k) => {
    cabinet(k, 1.2, [[-0.39, 0.12, 0.38, 0.66], [0, 0.12, 0.38, 0.66], [0.39, 0.12, 0.38, 0.66]], 0.6);
    for (const s of [-1, 1]) { k.box([1.2, 0.17, 0.03], 'paint', sun, [0, 0.65, s * 0.235]); k.box([0.03, 0.17, 0.46], 'paint', sun, [s * 0.585, 0.65, 0]); }
    // The counter is four strips around a real basin.
    const c = '#b8743c'; k.box([0.28, 0.045, 0.56], 'wood', c, [-0.48, 0.82, 0.02]); k.box([0.42, 0.045, 0.56], 'wood', c, [0.41, 0.82, 0.02]); k.box([0.55, 0.045, 0.12], 'wood', c, [-0.07, 0.82, -0.2]); k.box([0.55, 0.045, 0.1], 'wood', c, [-0.07, 0.82, 0.25]);
    k.box([0.55, 0.01, 0.37], 'glaze', '#dfe5df', [-0.07, 0.705, 0.025], undefined, 0); for (const s of [-1, 1]) { k.box([0.03, 0.176, 0.38], 'glaze', '#f4eee0', [-0.07 + s * 0.27, 0.7, 0.025]); k.box([0.56, 0.176, 0.03], 'glaze', '#f4eee0', [-0.07, 0.7, 0.025 + s * 0.172]); }
    k.limb([[-0.07, 0.86, -0.2], [-0.07, 1.06, -0.2], [-0.07, 1.11, -0.13], [-0.07, 1.08, -0.05], [-0.07, 1.03, -0.045]], 0.012, 'metal', '#d9aa48', undefined, undefined, 20, 8); for (const s of [-1, 1]) k.box([0.06, 0.014, 0.014], 'metal', '#d9aa48', [-0.07 + s * 0.07, 0.885, -0.2]);
    plate(k, 0.11, cream, [-0.14, 0.715, 0.03]); k.at([-0.12, 0.731, 0.03], [0.12, 0, 0.1], () => plate(k, 0.08, sun, [0, 0, 0]));
    k.rod(0.05, 0.06, 0.13, 'glaze', '#27489a', [0.5, 0.865, -0.12], undefined, 16); for (let i = 0; i < 5; i++) k.limb([[0.5, 0.95, -0.12], [0.5 + 0.05 * sin(i * 2), 1.09 + 0.02 * (i % 3), -0.12 + 0.05 * cos(i * 2)]], [0.005, 0.005, 0.016], 'wood', ['#a86a3a', '#dcb57c'][i % 2], undefined, undefined, 8, 6);
    k.at([0.36, 0.865, 0.1], [0, 0.35, 0], () => { k.box([0.3, 0.02, 0.2], 'wood', '#dcb57c'); for (let i = 0; i < 4; i++) k.soft([0.03, 0.1, 0.11], 'felt', '#c98540', [0.02 + i * 0.035, 0.02, 0], [0, 0, i === 0 ? 0.6 : 0.05], 0.014); k.box([0.19, 0.003, 0.02], 'metal', '#cfd0d4', [-0.06, 0.02, 0.07], [0, 0.3, 0], 0); });
    k.rod(0.022, 0.026, 0.12, 'glaze', '#4f9a5e', [0.27, 0.865, -0.19], undefined, 12); k.rod(0.008, 0.01, 0.03, 'paint', cream, [0.27, 0.985, -0.19], undefined, 8);
    k.sheet([8, 10], (u, v) => [-0.42 + u * 0.2, 0.62 - v * 0.24, 0.305 + 0.008 * sin(u * 14)], 0.01, [0.2, 0.3], 'ticking', '#fff');
  });
  put('drawer-cabinet', [0.82, -0.77], (k) => {
    cabinet(k, 0.52, [[0, 0.57, 0.46, 0.22], [0, 0.34, 0.46, 0.21], [0, 0.12, 0.46, 0.2]]); k.box([0.53, 0.045, 0.56], 'wood', '#b8743c', [0, 0.82, 0.02]);
    k.soft([0.27, 0.17, 0.15], 'glaze', '#3a63b8', [-0.06, 0.875, -0.02], undefined, 0.045); for (const z of [-0.055, 0.015]) k.box([0.19, 0.012, 0.026], 'paper', '#1c1418', [-0.06, 1.037, z], undefined, 0); k.soft([0.14, 0.1, 0.022], 'felt', '#b8702c', [-0.06, 0.99, 0.015], [0, 0, 0.05], 0.01); k.ball(0.014, 'paint', cream, [0.085, 0.97, -0.02], undefined, 8);
    k.at([0.17, 0.865, 0.13], undefined, () => { k.lathe([[0, 0], [0.042, 0], [0.045, 0.06], [0.04, 0.066]], 'glaze', '#c9402c', undefined, undefined, 16); k.rod(0.04, 0.04, 0.006, 'paper', '#f0dfb4', [0, 0.062, 0]); });
  });
  put('stove', [1.4, -0.77], (k) => {
    k.box([0.56, 0.8, 0.5], 'paint', cream, [0, 0.06, 0], undefined, 0.02, 2); legs(k, 0.42, 0.38, 0.08, 0.022, 'metal', '#3a3a40', 0); k.box([0.59, 0.03, 0.55], 'metal', '#2f2f36', [0, 0.855, 0.01]); k.box([0.58, 0.17, 0.03], 'paint', cream, [0, 0.87, -0.245]);
    k.box([0.48, 0.42, 0.028], 'paint', cream, [0, 0.2, 0.258]); k.box([0.32, 0.18, 0.012], 'glaze', '#33201c', [0, 0.3, 0.272]); k.rod(0.012, 0.012, 0.4, 'metal', '#c89a3c', [-0.2, 0.575, 0.3], [0, 0, -PI / 2], 10); for (const x of [-0.17, 0.17]) k.box([0.016, 0.016, 0.04], 'metal', '#c89a3c', [x, 0.568, 0.282]);
    for (let i = 0; i < 4; i++) { k.rod(0.022, 0.018, 0.024, 'paint', red, [-0.18 + i * 0.12, 0.745, 0.25], [PI / 2, 0, 0], 12); for (const q of [0.06, 0.09]) { const x = i % 2 ? 0.14 : -0.14, z = i < 2 ? -0.1 : 0.14, c = []; for (let j = 0; j <= 14; j++) c.push([x + cos((j / 14) * TAU) * q, 0.888, z + sin((j / 14) * TAU) * q]); k.limb(c, 0.007, 'metal', '#1c1c22', undefined, undefined, 18, 5); } }
    k.at([-0.14, 0.895, 0.14], [0, -0.5, 0], () => { k.lathe([[0, 0], [0.095, 0], [0.12, 0.034], [0.113, 0.034], [0.09, 0.008], [0, 0.008]], 'metal', '#26262c', undefined, undefined, 26); k.limb([[0.11, 0.028, 0], [0.18, 0.045, 0], [0.27, 0.05, 0]], [0.009, 0.013], 'wood', '#6b3d20', undefined, undefined, 10, 8); k.sheet([24, 3], (u, v) => { const a = u * TAU, q = (0.066 + 0.012 * sin(a * 3)) * v; return [cos(a) * q, 0.015 + 0.004 * (1 - v), sin(a) * q]; }, 0.006, [1, 1], 'glaze', '#fbf5e4'); k.ball([0.026, 0.015, 0.026], 'glaze', '#f0a51e', [0.008, 0.02, 0.005], undefined, 14); });
    // The coffee pot, still hot.
    k.at([0.14, 0.895, -0.1], undefined, () => { k.lathe([[0, 0], [0.052, 0], [0.038, 0.085], [0.042, 0.095], [0.056, 0.19], [0.03, 0.215], [0, 0.22]], 'metal', '#c4c6cc', undefined, undefined, 8); k.ball(0.012, 'paint', '#231a18', [0, 0.226, 0], undefined, 8); k.limb([[0.05, 0.18, 0], [0.1, 0.175, 0], [0.095, 0.1, 0]], 0.01, 'paint', '#231a18', undefined, undefined, 10, 6); });
  });
  put('breakfast-table', [0.35, 0.42], (k) => {
    legs(k, 0.8, 0.4, 0.71, 0.026, 'paint', '#27489a', 0.05); k.box([0.98, 0.07, 0.54], 'paint', '#27489a', [0, 0.65, 0]); k.box([1.12, 0.038, 0.66], 'paint', cream, [0, 0.715, 0], undefined, 0.012, 2);
    const Y = 0.753; k.sheet([24, 16], (u, v) => { const x = (u - 0.5) * 0.62, z = (v - 0.5) * 0.86, over = max(0, abs(z) - 0.335); return [x + over * 0.05 * sin(v * 20), Y + 0.004 - over * 1.0, over ? Math.sign(z) * (0.342 + 0.012 * abs(sin(u * 14))) : z]; }, 0.007, [0.6, 0.8], 'gingham', '#fff');
    k.at([-0.16, Y + 0.008, 0.12], undefined, () => {
      plate(k, 0.115, '#f6eedc', [0, 0, 0]);
      // Toast with one bite gone.
      const slice = [[-0.05, 0], [0.05, 0], [0.052, 0.05], [0.036, 0.058], [0.03, 0.072], [0.036, 0.086], [0.02, 0.1], [-0.045, 0.1], [-0.06, 0.082], [-0.052, 0.062]];
      k.cutout(slice, 0.022, 'felt', '#a8602a', [-0.01, 0.022, 0.045], [-PI / 2, 0, 0.35]); k.cutout(slice.map(([x, y]) => [x * 0.84, 0.007 + y * 0.84]), 0.006, 'glaze', '#b3261e', [-0.01, 0.034, 0.045], [-PI / 2, 0, 0.35]);
      for (let i = 0; i < 9; i++) k.box([0.007, 0.004, 0.006], 'felt', '#a8602a', [0.06 + k.rnd() * 0.14, i < 4 ? 0.02 - 0.02 * (i > 1) : 0.0, -0.06 + k.rnd() * 0.16], [0, i, 0], 0);
    });
    mug(k, '#2e6b5c', [0.05, Y + 0.008, 0.02], [0, -0.6, 0]);
    k.at([-0.33, Y, 0.08], undefined, () => { k.lathe([[0, 0], [0.026, 0], [0.012, 0.02], [0.028, 0.05], [0.025, 0.05], [0.01, 0.03]], 'glaze', sun, undefined, undefined, 16); k.lathe([[0.012, 0.028], [0.0265, 0.055], [0.022, 0.075], [0.016, 0.071], [0, 0.068]], 'paper', (x, y, z) => (hypot(x, z) < 0.017 && y > 0.06 ? '#f0a51e' : '#e2b58c'), undefined, undefined, 16); });
    k.at([0.3, Y + 0.004, 0.05], [-PI / 2, 0, -0.3], () => k.print('news', [0.27, 0.36, 0.008], [0, -0.18, 0])); k.at([0.34, Y + 0.016, 0.04], [0, 0.4, 0], () => { for (const s of [-1, 1]) { const c = []; for (let j = 0; j <= 12; j++) c.push([s * 0.03 + cos((j / 12) * TAU) * 0.024, 0, sin((j / 12) * TAU) * 0.021]); k.limb(c, 0.0032, 'paint', '#2a1a20', undefined, undefined, 14, 5); k.limb([[s * 0.054, 0, 0], [s * 0.04, 0.004, -0.09]], 0.003, 'paint', '#2a1a20', undefined, undefined, 6, 5); } k.box([0.014, 0.005, 0.005], 'paint', '#2a1a20', [0, -0.002, 0], undefined, 0); });
    k.at([0.1, Y + 0.006, -0.17], undefined, () => { k.lathe([[0, 0], [0.05, 0], [0.1, 0.045], [0.104, 0.05], [0.095, 0.05], [0.05, 0.012], [0, 0.012]], 'glaze', '#3a63b8', undefined, undefined, 22); [['#e88a1f', -0.04, 0.05, 0.01], ['#e88a1f', 0.035, 0.05, -0.025], ['#efb92e', 0.02, 0.055, 0.04], ['#c9402c', 0, 0.095, 0]].forEach(([c, x, y, z]) => k.ball([0.038, 0.036, 0.038], 'felt', c, [x, y, z], undefined, 12)); });
    k.at([-0.14, Y + 0.006, -0.2], undefined, () => { k.lathe([[0, 0], [0.034, 0], [0.034, 0.1], [0.016, 0.13], [0.018, 0.155], [0.014, 0.155]], 'glaze', '#f8f2e2', undefined, undefined, 16); k.rod(0.019, 0.019, 0.012, 'metal', '#3a63b8', [0, 0.153, 0], undefined, 12); }); k.at([-0.27, Y, -0.16], undefined, () => { k.rod(0.03, 0.03, 0.05, 'glaze', '#b3261e', undefined, undefined, 14); k.rod(0.032, 0.032, 0.014, 'cloth', sun, [0, 0.05, 0], undefined, 14); });
    k.limb([[-0.02, Y + 0.014, 0.2], [-0.02, Y + 0.012, 0.28]], [0.008, 0.003], 'metal', '#d8d8dc', undefined, undefined, 6, 6);
  });
  put('chair', [-0.38, 0.42, 1.95], (k) => chair(k, red, '#2e6b5c'));
  put('stool-knocked-over', [1.16, 0.52, 0.5], (k) => k.at([0, 0.2, 0], [PI / 2, 0, 0.4], () => stool(k, '#2e6b5c')), { ground: true });
  put('runner', [-0.2, -0.22], (k) => rugPiece(k, 'rugRunner', [1.65, 0.46], '#efe0b8'));
  // One shoe: the other one left with its owner.
  put('lost-shoe', [-0.95, 0.02, 0.9], (k) => { k.soft([0.095, 0.02, 0.27], 'felt', '#efe1bd', undefined, undefined, 0.009); k.limb([[0, 0.055, -0.115], [0, 0.05, -0.05], [0, 0.042, 0.04], [0, 0.036, 0.115]], [0.035, 0.044, 0.045, 0.043, 0.028], 'cloth', '#27489a', undefined, undefined, 18, 14); k.rod(0.033, 0.036, 0.007, 'felt', '#1c1418', [0, 0.085, -0.06], undefined, 14); for (let i = 0; i < 4; i++) k.limb([[-0.03, 0.074 - i * 0.004, i * 0.02], [0, 0.093 - i * 0.004, i * 0.02 + 0.006], [0.03, 0.074 - i * 0.004, i * 0.02 + 0.01]], 0.004, 'cloth', '#f6ecd6', undefined, undefined, 8, 5); k.limb([[0.01, 0.09, 0], [0.06, 0.06, 0.02], [0.08, 0.006, 0.05], [0.11, 0.005, 0.03]], 0.0035, 'cloth', '#f6ecd6', undefined, undefined, 12, 5); });
  put('keys', [-1.2, 0.42, 0.7], (k) => { const c = []; for (let j = 0; j <= 12; j++) c.push([cos((j / 12) * TAU) * 0.03, 0.005, sin((j / 12) * TAU) * 0.03]); k.limb(c, 0.004, 'metal', '#c4c6cc', undefined, undefined, 16, 5); for (const a of [0.2, 1, 1.9]) k.at([cos(a) * 0.03, 0.002, sin(a) * 0.03], [0, -a, 0], () => { k.rod(0.016, 0.016, 0.005, 'metal', '#d9aa48', [0.012, 0, 0], undefined, 10); k.box([0.05, 0.005, 0.009], 'metal', '#d9aa48', [0.045, 0, 0], undefined, 0.001); }); k.box([0.045, 0.008, 0.03], 'felt', red, [-0.05, 0, 0], [0, 0.4, 0]); });
  put('orange-crate', [-1.52, 0.86, 0.12], (k) => { crate(k, [0.42, 0.2, 0.3], '#d6a05c'); for (let i = 0; i < 15; i++) k.ball([0.05, 0.047, 0.05], 'felt', ['#e8861c', '#ee9a2a', '#df7418'][i % 3], [-0.14 + (i % 4) * 0.092 + (i > 11 ? 0.04 : 0), i > 11 ? 0.2 : 0.14, -0.09 + ((i >> 2) % 3) * 0.088], undefined, 12); });
  put('trash-can', [1.58, -0.22], (k) => { k.lathe([[0, 0], [0.11, 0], [0.13, 0.3], [0.138, 0.31], [0.128, 0.312], [0.105, 0.06], [0, 0.05]], 'paint', '#2e6b5c', undefined, undefined, 24); k.ball([0.1, 0.03, 0.1], 'paper', '#efe1bd', [0, 0.26, 0], undefined, 10); for (let i = 0; i < 4; i++) { const a = i * 1.5 + 0.4; k.limb([[0.02, 0.315, 0], [cos(a) * 0.06, 0.335, sin(a) * 0.06], [cos(a) * 0.12, 0.33, sin(a) * 0.12], [cos(a) * 0.155, 0.27 - 0.02 * i, sin(a) * 0.155]], [0.014, 0.017, 0.006], 'paper', '#f0c22e', undefined, undefined, 10, 6); } });
  put('broom', [1.62, 0.82, -PI / 2], (k) => k.at([0, 0, 0.05], [-0.09, 0, 0.05], () => { k.rod(0.011, 0.012, 1.25, 'wood', '#b8743c', [0, 0.2, 0], undefined, 10); k.box([0.26, 0.05, 0.05], 'paint', red, [0, 0.16, 0]); for (let i = 0; i < 26; i++) k.limb([[-0.12 + (i % 13) * 0.02, 0.17, i > 12 ? 0.012 : -0.012], [-0.14 + (i % 13) * 0.0235, 0.0, (i > 12 ? 0.02 : -0.02) + 0.008 * sin(i * 3)]], [0.009, 0.007], 'cloth', '#e2bd62', undefined, undefined, 4, 5); }), { ground: true });
  put('milk-bottles', [-1.6, 0.2], (k) => { for (const [x, z, f] of [[0, 0, 1], [0.1, 0.04, 0], [0.03, 0.1, 1]]) { k.lathe([[0, 0], [0.04, 0], [0.042, 0.14], [0.02, 0.19], [0.022, 0.22], [0.016, 0.22]], 'glaze', f ? '#fbf5e6' : '#b9d2cc', [x, 0, z], undefined, 16); k.rod(0.024, 0.024, 0.012, 'metal', f ? red : '#27489a', [x, 0.218, z], undefined, 12); } });
  put('rubber-plant', [1.5, 0.35], (k) => { pot(k, 0.13, 0.22, sun); plant(k, 'monstera', [0, 0.17, 0], 0.58); });
  return r.finish([{ x: 0.86, y: 0.77, z: 0.2 }, { x: 0.9, y: 0.866, z: -0.62 }]);
}

// ---------- 3. attic ----------

// Engines and wagons run along +x with the rails at y = 0.
function wheels(k, xs, r = 0.02) { for (const x of xs) for (const s of [-1, 1]) k.rod(r, r, 0.008, 'metal', '#2a2a30', [x, r, s * 0.026 - 0.004], [PI / 2, 0, 0], 12); }
function engine(k, color, bare) {
  wheels(k, [-0.07, -0.025, 0.02, 0.065]); k.box([0.21, 0.014, 0.062], 'paint', '#231d22', [0, 0.024, 0], undefined, 0.003);
  k.rod(0.03, 0.03, 0.13, 'paint', color, [-0.03, 0.068, 0], [0, 0, -PI / 2], 18); k.rod(0.032, 0.032, 0.016, 'paint', '#231d22', [0.095, 0.068, 0], [0, 0, -PI / 2], 18);
  k.box([0.065, 0.078, 0.068], 'paint', bare ? '#dcb57c' : color, [-0.065, 0.036, 0], undefined, 0.004); k.box([0.08, 0.01, 0.084], 'paint', bare ? '#dcb57c' : '#231d22', [-0.067, 0.114, 0], undefined, 0.003);
  for (const s of [-1, 1]) { k.box([0.03, 0.028, 0.003], 'paper', '#f3dc9a', [-0.065, 0.074, s * 0.0345], undefined, 0); k.box([0.12, 0.007, 0.004], 'metal', '#d9aa48', [0, 0.021, s * 0.034], undefined, 0); }
  if (!bare) { k.lathe([[0.01, 0], [0.01, 0.03], [0.018, 0.045], [0.014, 0.046]], 'paint', '#231d22', [0.072, 0.094, 0], undefined, 12); k.ball([0.014, 0.016, 0.014], 'metal', '#d9aa48', [0.02, 0.1, 0], undefined, 10); }
  k.cutout([[0, 0], [0.026, 0], [0, 0.03]], 0.06, 'paint', '#c9402c', [0.103, 0.004, 0], undefined);
}
function wagon(k, color, kind) {
  wheels(k, [-0.05, 0.05], 0.016); k.box([0.16, 0.012, 0.058], 'paint', '#231d22', [0, 0.02, 0], undefined, 0.003);
  if (kind === 'coach') { k.box([0.155, 0.062, 0.06], 'paint', color, [0, 0.031, 0], undefined, 0.005); k.box([0.165, 0.012, 0.068], 'paint', '#efe1bd', [0, 0.092, 0], undefined, 0.005); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.box([0.022, 0.024, 0.003], 'paper', '#f3dc9a', [-0.054 + i * 0.036, 0.058, s * 0.0305], undefined, 0); }
  else { for (const s of [-1, 1]) { k.box([0.155, 0.034, 0.006], 'paint', color, [0, 0.03, s * 0.027], undefined, 0.002); k.box([0.006, 0.034, 0.05], 'paint', color, [s * 0.075, 0.03, 0], undefined, 0.002); } for (let i = 0; i < 9; i++) k.ball([0.018, 0.014, 0.015], 'felt', kind === 'coal' ? '#1c1a20' : ['#e8861c', '#c9402c'][i % 2], [-0.055 + (i % 5) * 0.027, 0.058, i > 4 ? -0.011 : 0.012], undefined, 7); }
}
function house(k, [x, z], turn, color, roof, y = 0, s = 1) {
  k.at([x, y, z], [0, turn, 0], () => {
    k.cutout([[-0.05, 0], [0.05, 0], [0.05, 0.07], [0, 0.115], [-0.05, 0.07]], 0.12, 'paint', color, undefined, undefined); for (const q of [-1, 1]) k.box([0.082, 0.009, 0.142], 'paint', roof, [q * 0.0295, 0.089, 0], [0, 0, -q * 0.733], 0.002);
    k.box([0.022, 0.04, 0.004], 'paint', '#6b2a52', [0, 0, 0.061], undefined, 0); for (const [a, b] of [[-0.03, 0.036], [0.03, 0.036], [0, 0.066]]) k.box([0.017, 0.02, 0.004], 'paper', '#f3dc9a', [a, b, 0.061], undefined, 0);
    for (const q of [-1, 1]) for (const b of [-0.03, 0.03]) k.box([0.004, 0.022, 0.02], 'paper', '#f3dc9a', [q * 0.0505, 0.03, b], undefined, 0); k.box([0.016, 0.045, 0.016], 'paint', '#8f3a28', [0.026, 0.085, -0.03], undefined, 0.002);
  }, s);
}
const tree = (k, x, y, z, s, c = '#2f6e44') => { k.rod(0.006 * s, 0.004 * s, 0.035 * s, 'wood', '#6b3d20', [x, y, z], undefined, 6); for (let i = 0; i < 3; i++) k.rod((0.04 - i * 0.01) * s, 0.003, 0.05 * s, 'felt', c, [x, y + (0.025 + i * 0.028) * s, z], undefined, 9); };

function railway(k) {
  const W = 2.5, D = 1.1, H = 0.74, A = 0.93, B = 0.38, cx = -0.18, on = (t) => [cx + A * cos(t), B * sin(t)];
  // Trestles, frame and plywood top.
  for (const x of [-0.95, 0.95]) { for (const s of [-1, 1]) k.at([x, 0, s * 0.38], [-s * 0.12, 0, 0], () => k.box([0.055, 0.66, 0.045], 'wood', '#c08a4d')); k.box([0.05, 0.06, 0.8], 'wood', '#c08a4d', [x, 0.25, 0]); k.box([0.07, 0.06, 0.9], 'wood', '#c08a4d', [x, H - 0.09, 0]); }
  k.box([W, 0.032, D], 'wood', '#dcb57c', [0, H - 0.032, 0]); for (const s of [-1, 1]) k.box([W, 0.075, 0.03], 'paint', '#27489a', [0, H - 0.055, s * (D / 2)]);
  // The scenery stops where the evenings ran out; beyond it is bare board.
  const edge = (z) => 0.84 + 0.05 * sin(z * 17) + 0.03 * sin(z * 41), river = (z) => -0.02 + 0.16 * sin(z * 3.2 + 0.6);
  k.sheet([116, 58], (u, v) => { const z = (v - 0.5) * (D - 0.05), x = -W / 2 + 0.03 + u * (edge(z) + W / 2 - 0.03); return [x, H + 0.012 - 0.012 * Math.exp(-(((x - river(z)) / 0.05) ** 2)), z]; }, 0.012, [2, 1], 'felt', (x, y, z) => (abs(x - river(z)) < 0.05 ? '#3f86a8' : abs(x - river(z)) < 0.075 ? '#d8c07a' : (abs(z + 0.02 - 0.04 * sin(x * 9)) < 0.028 && x < 0.62 && x > -0.75) ? '#d8b878' : sin(x * 7) * sin(z * 11) > 0.3 ? '#5f9a4e' : '#4a8648'));
  k.at([0, H + 0.02, 0], undefined, () => {
    for (let i = 0; i < 84; i++) { const t = (i / 84) * TAU, [x, z] = on(t); k.box([0.014, 0.008, 0.085], 'wood', '#5a3520', [x, 0, z], [0, -atan2(B * cos(t), -A * sin(t)), 0], 0); }
    for (const s of [-1, 1]) { const c = []; for (let i = 0; i <= 72; i++) { const t = (i / 72) * TAU, n = hypot(B * cos(t), A * sin(t)); c.push([on(t)[0] + (s * 0.026 * B * cos(t)) / n, 0.011, on(t)[1] + (s * 0.026 * A * sin(t)) / n]); } k.limb(c, 0.0042, 'metal', '#c9b28a', undefined, undefined, 110, 5); }
    [0, 1, 2, 3].forEach((i) => { const t = 1.02 + i * 0.205, [x, z] = on(t); k.at([x, 0.015, z], [0, -atan2(-B * cos(t), A * sin(t)), 0], () => (i ? wagon(k, ['', '#e0a526', '#6b2a52', '#27489a'][i], ['', 'coach', 'coach', 'coal'][i]) : engine(k, '#c9402c'))); });
    // A hill with a tunnel; the track simply passes underneath.
    const hill = (x, z) => { const q = hypot((x + 0.84) / 0.36, (z + 0.27) / 0.235); return 0.3 * max(0, 1 - q ** 3.2) * (0.86 + 0.14 * sin(x * 13) * cos(z * 17)); };
    k.sheet([34, 28], (u, v) => { const a = u * TAU, x = -0.84 + cos(a) * 0.36 * v, z = -0.27 + sin(a) * 0.235 * v; return [x, hill(x, z), z]; }, 0.012, [1.6, 0.5], 'felt', (x, y, z) => (y > 0.255 ? '#f3ecd8' : y > 0.17 + 0.03 * sin(x * 40 + z * 30) ? '#8d8268' : '#3f7a44'));
    for (const t of [3.5, 4.27]) { const [x, z] = on(t); k.at([x, 0, z], [0, -atan2(B * cos(t), -A * sin(t)) + PI / 2, 0], () => { const arch = []; for (let i = 0; i <= 12; i++) arch.push([0.062 * cos((i / 12) * PI), 0.075 + 0.062 * sin((i / 12) * PI)]); k.cutout([[-0.062, 0], [-0.1, 0], [-0.1, 0.18], [0.1, 0.18], [0.1, 0], [0.062, 0], ...arch], 0.045, 'paint', '#a89478'); k.box([0.125, 0.14, 0.006], 'paper', '#120d10', [0, 0, 0], undefined, 0); k.box([0.22, 0.02, 0.06], 'paint', '#8d7a60', [0, 0.178, 0]); }); }
    house(k, [-0.48, 0.13], 0.2, '#f1e2ba', '#c9402c'); house(k, [-0.3, 0.14], -0.15, '#e6a92c', '#27489a'); house(k, [-0.62, -0.0], 1.1, '#d88a78', '#5b2b52'); house(k, [0.3, 0.14], 0.1, '#7fb0b8', '#c9402c'); house(k, [0.48, -0.12], -0.7, '#f1e2ba', '#2e6b5c');
    k.at([0.33, 0, -0.2], undefined, () => { k.box([0.1, 0.13, 0.1], 'paint', '#efe1bd'); k.box([0.075, 0.09, 0.075], 'paint', '#efe1bd', [0, 0.13, 0]); k.rod(0.062, 0.002, 0.1, 'paint', '#c9402c', [0, 0.215, 0], [0, PI / 4, 0], 4); k.rod(0.022, 0.022, 0.006, 'paper', '#fff7e0', [0, 0.175, 0.036], [PI / 2, 0, 0], 14); });
    k.at([-0.05, 0, 0.485], undefined, () => { k.box([0.42, 0.02, 0.07], 'paint', '#cbb48a'); k.box([0.16, 0.06, 0.045], 'paint', '#d9582f', [-0.08, 0.02, -0.004]); k.box([0.2, 0.01, 0.075], 'paint', '#2e6b5c', [-0.08, 0.08, 0], undefined, 0.003); for (const [x, c] of [[0.06, '#27489a'], [0.09, '#e0a526'], [0.15, '#c9402c']]) { k.rod(0.007, 0.005, 0.022, 'paint', c, [x, 0.02, 0], undefined, 7); k.ball(0.006, 'paint', '#e8b890', [x, 0.047, 0], undefined, 7); } });
    k.sheet([14, 2], (u, v) => [-0.11 + u * 0.26, 0.004 + 0.036 * sin(u * PI), -0.045 + v * 0.06], 0.012, [0.26, 0.06], 'wood', '#c08a4d');
    const planted = []; for (let i = 0; i < 160; i++) { const x = -1.17 + k.rnd() * 1.9, z = (k.rnd() - 0.5) * 0.98, e = hypot((x - cx) / A, z / B); if (abs(e - 1) > 0.2 && abs(x - river(z)) > 0.12 && (e > 1.2 || z < -0.13) && hill(x, z) < 0.02 && !(abs(x - 0.38) < 0.17 && z < 0) && !(z > 0.4 && abs(x) < 0.35) && !(x < -0.38 && z > -0.1 && z < 0.24) && planted.every(([a, b]) => hypot(a - x, b - z) > 0.13) && planted.push([x, z])) tree(k, x, -0.004, z, 0.9 + k.rnd() * 0.7, ['#2f6e44', '#3f8a4c', '#c98a28'][i % 3]); }
  });
  // Unfinished corner: houses waiting, glue, pencil lines.
  k.at([1.05, H, 0], undefined, () => { house(k, [0.02, 0.3], 0.5, '#dcb57c', '#dcb57c'); house(k, [0.1, 0.12], -0.4, '#dcb57c', '#c9402c'); k.lathe([[0, 0], [0.026, 0], [0.026, 0.07], [0.008, 0.09], [0.005, 0.12]], 'paint', '#f8f2e2', [0.1, 0, -0.1], undefined, 14); k.rod(0.0265, 0.0265, 0.03, 'paper', '#27489a', [0.1, 0.02, -0.1], undefined, 14); k.at([-0.02, 0.002, -0.24], [-PI / 2, 0, 0.3], () => k.print('blueprint', [0.26, 0.22, 0.003], [0, -0.11, 0])); k.box([0.13, 0.008, 0.008], 'paint', '#e0a526', [0, 0.004, -0.02], [0, 0.6, 0], 0.002); });
}

function attic() {
  const size = { w: 5.2, h: 3, d: 3.8 }, eye = { x: 0, y: 1.95, r: 0.42 }, tall = { x: -0.72, y: 0.75, w: 0.72, h: 1.05 };
  const r = shell(size, { paper: 'wallPlum', floor: 'floorPine', trim: '#e0a526', knee: 1.3, holes: { west: [eye], east: [tall] }, doors: { east: [{ x: 0.42, w: 0.8, h: 1.95 }] } });
  const { north, south, east, west, put } = r, wood = '#b8743c';

  // Round window with a spoked frame.
  west.at([0, 1.95, 0.012], undefined, (k) => {
    const ring = []; for (let i = 0; i <= 32; i++) ring.push([cos((i / 32) * TAU) * 0.45, sin((i / 32) * TAU) * 0.45, 0]); k.limb(ring, 0.045, 'paint', '#efe0b8', undefined, undefined, 56, 10);
    for (const a of [0, PI / 4, PI / 2, -PI / 4]) k.at([0, 0, -0.06], [0, 0, a], () => k.box([0.86, 0.03, 0.034], 'paint', '#efe0b8', [0, -0.015, 0])); k.rod(0.04, 0.04, 0.05, 'paint', '#e0a526', [0, 0, -0.085], [PI / 2, 0, 0], 20); k.rod(0.42, 0.42, 0.006, 'glass', '#fff', [0, 0, -0.063], [PI / 2, 0, 0], 32);
  });
  framed(west, 'blueprint', -0.95, 1.12, [0.58, 0.42], wood, 0.02); framed(west, 'map', 0.95, 1.08, [0.6, 0.46], '#e0a526', -0.015);
  west.box([1.1, 0.03, 0.12], 'wood', wood, [0, 1.24, 0.06]); west.at([-0.28, 1.27, 0.065], undefined, (k) => engine(k, '#2e6b5c'), 1.25); west.at([0.02, 1.27, 0.065], undefined, (k) => wagon(k, '#c9402c', 'coach'), 1.25); west.at([0.27, 1.27, 0.065], undefined, (k) => wagon(k, '#e0a526', 'fruit'), 1.25);
  windowFrame(east, tall, '#efe0b8', 'glass', [2, 3]); door(east, 0.42, 0.8, 1.95, '#2e6b5c', '#efe0b8');
  east.box([0.6, 0.28, 0.03], 'paint', '#efe0b8', [0.1, 2.24, 0.015]); east.print('timetable', [0.54, 0.24, 0.008], [0.1, 2.26, 0.033]);
  north.box([1.5, 0.028, 0.16], 'wood', wood, [1.45, 1.02, 0.08]); for (const x of [0.85, 1.45, 2.05]) north.box([0.024, 0.12, 0.13], 'wood', wood, [x, 0.91, 0.065]);
  for (let i = 0; i < 11; i++) { const c = ['#c9402c', '#e0a526', '#27489a', '#efe1bd', '#2e6b5c', '#d88a78', '#1c1a20'][i % 7], x = 0.8 + i * 0.075; north.rod(0.027, 0.027, 0.055, 'metal', '#b9bbc2', [x, 1.048, 0.08], undefined, 14); north.rod(0.0285, 0.0285, 0.014, 'paint', c, [x, 1.1, 0.08], undefined, 14); north.box([0.03, 0.03, 0.003], 'paper', c, [x, 1.06, 0.106], undefined, 0); }
  bookRow(north, 0.38, [1.66, 1.048, 0.08], 0.2, 3);
  // Pennants along the low wall.
  const sag = (u) => 1.16 - 0.16 * sin(u * PI); south.limb([0, 0.25, 0.5, 0.75, 1].map((u) => [-1.7 + u * 2.6, sag(u), 0.02]), 0.005, 'cloth', '#efe1bd', undefined, undefined, 24, 5);
  for (let i = 0; i < 13; i++) { const u = (i + 0.5) / 13; south.cutout([[-0.075, 0], [0.075, 0], [0, -0.17]], 0.008, 'felt', ['#c9402c', '#e0a526', '#efe1bd', '#3f7f86', '#d88a78'][i % 5], [-1.7 + u * 2.6, sag(u), 0.024], [0, 0, -0.16 * cos(u * PI)]); }
  framed(south, 'pear', 1.6, 0.72, [0.34, 0.42], '#e0a526', 0.02);

  put('model-railway', [-1.0, -0.98], railway);
  put('workbench', [1.6, -1.34], (k) => {
    for (const x of [-0.6, 0.6]) for (const z of [-0.22, 0.22]) k.box([0.07, 0.72, 0.07], 'wood', '#a5672f', [x, 0, z]); k.box([1.2, 0.05, 0.42], 'wood', '#a5672f', [0, 0.16, 0]); k.box([1.42, 0.06, 0.6], 'wood', '#cf9a55', [0, 0.72, 0]); k.box([1.24, 0.12, 0.02], 'paint', '#27489a', [0, 0.59, 0.25]); for (const x of [-0.3, 0.3]) k.ball(0.018, 'metal', '#d9aa48', [x, 0.65, 0.27], undefined, 10);
    const Y = 0.78; k.box([0.62, 0.007, 0.42], 'paper', '#2c6a55', [-0.05, Y, 0.04], [0, 0.03, 0], 0.002); for (let i = 0; i < 7; i++) k.box([0.002, 0.0015, 0.4], 'paper', '#8fc0a4', [-0.32 + i * 0.09, Y + 0.0065, 0.04], [0, 0.03, 0], 0);
    // Number seven, half painted.
    k.at([-0.04, Y + 0.008, 0.06], [0, 0.35, 0], () => { k.box([0.3, 0.012, 0.07], 'wood', '#dcb57c'); k.at([0, 0.012, 0], undefined, () => engine(k, '#2f5fa8', true), 1.3); });
    k.rod(0.04, 0.04, 0.075, 'glaze', '#efe1bd', [0.3, Y, -0.1], undefined, 16); for (let i = 0; i < 6; i++) { const a = i * 1.05, x = 0.3 + cos(a) * 0.045, z = -0.1 + sin(a) * 0.045; k.limb([[0.3, Y + 0.03, -0.1], [x, Y + 0.2, z]], 0.0045, 'wood', ['#c9402c', '#e0a526', '#27489a'][i % 3], undefined, undefined, 6, 5); k.ball([0.007, 0.018, 0.007], 'felt', ['#27489a', '#231d22', '#c9402c'][i % 3], [x + cos(a) * 0.003, Y + 0.215, z], undefined, 7); }
    for (const [x, z, c] of [[0.2, 0.16, '#2f5fa8'], [0.31, 0.12, '#c9402c'], [0.38, 0.2, '#e0a526']]) { k.rod(0.03, 0.03, 0.05, 'metal', '#b9bbc2', [x, Y, z], undefined, 14); k.rod(0.026, 0.026, 0.004, 'glaze', c, [x, Y + 0.048, z], undefined, 14); }
    k.limb([[0.12, Y + 0.012, 0.22], [0.24, Y + 0.012, 0.25]], 0.004, 'wood', '#c9402c', undefined, undefined, 5, 5); k.sheet([12, 2], (u, v) => { const a = u * TAU; return [0.1 + cos(a) * 0.035 * v, Y + 0.009, 0.215 + sin(a) * 0.022 * v]; }, 0.003, [1, 1], 'glaze', '#2f5fa8');
    // Vise, magnifier, drawers of tiny parts.
    k.at([-0.52, Y, 0.18], undefined, () => { k.box([0.13, 0.05, 0.1], 'metal', '#3f7f86'); k.box([0.13, 0.06, 0.03], 'metal', '#3f7f86', [0, 0.05, -0.035]); k.box([0.13, 0.06, 0.03], 'metal', '#3f7f86', [0, 0.05, 0.05]); k.rod(0.012, 0.012, 0.09, 'metal', '#b9bbc2', [0, 0.05, 0.06], [PI / 2, 0, 0], 10); k.rod(0.006, 0.006, 0.12, 'metal', '#b9bbc2', [-0.06, 0.05, 0.14], [0, 0, -PI / 2], 8); });
    k.at([-0.47, Y, -0.17], undefined, () => { k.box([0.34, 0.25, 0.17], 'paint', '#c9402c'); for (let i = 0; i < 12; i++) { const x = -0.12 + (i % 4) * 0.08, y = 0.02 + (i >> 2) * 0.075; k.box([0.07, 0.065, 0.01], 'paint', '#efe1bd', [x, y, 0.085], undefined, 0.003); k.ball(0.007, 'metal', '#8a5a24', [x, y + 0.03, 0.093], undefined, 6); } });
    k.at([0.55, Y, -0.12], undefined, () => { k.rod(0.07, 0.06, 0.025, 'paint', '#e0a526', undefined, undefined, 18); k.limb([[0, 0.02, 0], [0.03, 0.2, -0.02], [-0.02, 0.36, 0.02], [-0.14, 0.4, 0.08]], 0.009, 'metal', '#d9aa48', undefined, undefined, 20, 7); k.lathe([[0.025, 0.07], [0.035, 0.055], [0.085, 0], [0.079, 0], [0.03, 0.05]], 'paint', '#e0a526', [-0.16, 0.34, 0.1], [0.3, 0, -0.3], 20); });
    k.at([0.3, 0.21, 0], undefined, () => crate(k, [0.42, 0.24, 0.32], '#d6a05c', true)); k.at([-0.28, 0.21, 0.02], undefined, () => { k.box([0.36, 0.15, 0.28], 'paper', '#3f7f86'); k.box([0.375, 0.05, 0.295], 'paper', '#2f6670', [0, 0.13, 0]); });
  });
  put('work-stool', [1.5, -0.72, 0.4], (k) => stool(k, '#27489a', '#e0a526', 0.5));
  put('round-rug', [0.35, 0.55], (k) => rugPiece(k, 'rugBraid', [1.75]));
  put('armchair', [1.05, 0.95, -2.35, 0.004], (k) => { armchair(k, '#e0a02c', '#c9402c'); k.at([0.02, 0.485, 0.17], [0, 0.5, 0], () => { for (const s of [-1, 1]) k.box([0.13, 0.014, 0.19], 'paper', '#f6efdc', [s * 0.063, 0.004, 0], [0, 0, s * 0.12], 0.003); k.box([0.27, 0.006, 0.2], 'paper', '#2e6b5c', [0, 0, 0]); }); });
  // A real semaphore, rescued from a closed branch line.
  put('signal', [-2.3, 1.48, 0.35], (k) => {
    k.box([0.3, 0.06, 0.3], 'wood', '#5a3520'); k.box([0.075, 1.72, 0.075], 'paint', '#f3e8cf', [0, 0.05, 0]); k.box([0.08, 0.3, 0.08], 'paint', '#231d22', [0, 0.055, 0]); k.lathe([[0.05, 0], [0.055, 0.02], [0.03, 0.05], [0.012, 0.12], [0, 0.17]], 'paint', '#c9402c', [0, 1.77, 0], undefined, 14);
    k.at([0, 1.55, 0.05], [0, 0, 0.5], () => { k.box([0.56, 0.11, 0.018], 'paint', '#d8412a', [0.31, -0.055, 0]); k.box([0.055, 0.112, 0.02], 'paint', '#f8f2e2', [0.48, -0.056, 0]); k.rod(0.055, 0.055, 0.02, 'metal', '#231d22', [0, 0, -0.01], [PI / 2, 0, 0], 16); for (const [x, y, c] of [[-0.08, 0.05, '#c9402c'], [-0.09, -0.05, '#2e8a5c']]) k.rod(0.04, 0.04, 0.02, 'glaze', c, [x, y, -0.01], [PI / 2, 0, 0], 16); });
    for (let i = 0; i < 6; i++) k.box([0.2, 0.014, 0.014], 'metal', '#231d22', [0, 0.3 + i * 0.19, -0.044]); k.rod(0.006, 0.006, 1.3, 'metal', '#231d22', [0.05, 0.2, 0.045], undefined, 6); k.limb([[0, 0.24, 0.04], [0, 0.3, 0.09], [0, 0.46, 0.13]], [0.012, 0.012], 'metal', '#c9402c', undefined, undefined, 8, 7);
  });
  put('parts-shelf', [-2.33, 0.42, PI / 2], (k) => {
    const c = '#2e6b5c'; for (const s of [-1, 1]) k.box([0.03, 0.82, 0.28], 'paint', c, [s * 0.735, 0, 0]); k.box([1.46, 0.8, 0.014], 'paint', '#1f4f43', [0, 0.01, -0.125]); [0.05, 0.42, 0.8].forEach((y, i) => k.box([i === 2 ? 1.54 : 1.45, 0.03, i === 2 ? 0.31 : 0.27], 'paint', c, [0, y, 0])); k.box([0.028, 0.73, 0.26], 'paint', c, [0.1, 0.07, 0]);
    [['#c9402c', -0.55, 0.08], ['#e0a526', -0.24, 0.08], ['#3f7f86', 0.3, 0.08], ['#efe1bd', 0.56, 0.08], ['#6b3557', -0.52, 0.45]].forEach(([col, x, y]) => { k.box([0.25, 0.19, 0.22], 'paper', col, [x, y, 0]); k.box([0.262, 0.05, 0.232], 'paper', col, [x, y + 0.17, 0]); k.box([0.1, 0.05, 0.004], 'paper', '#f8f1de', [x, y + 0.06, 0.111], undefined, 0); });
    k.box([0.24, 0.1, 0.2], 'paper', '#d9763a', [-0.52, 0.67, 0], [0, 0.1, 0]); bookRow(k, 0.32, [-0.3, 0.45, 0], 0.27, 7); bookRow(k, 0.44, [0.14, 0.45, 0], 0.28, 1);
    k.at([-0.4, 0.83, 0], [0, 0.15, 0], () => tinyHouse(k), 0.55); k.at([0.12, 0.83, 0.02], [0, -0.3, 0], () => engine(k, '#6b2a52'), 1.35); pot(k, 0.07, 0.11, '#efe1bd', [0.56, 0.83, 0]); plant(k, 'snake', [0.56, 0.92, 0], 0.55);
  });
  put('step-ladder', [2.1, 1.15, -0.9], (k) => {
    for (const s of [-1, 1]) { k.at([s * 0.2, 0, 0.24], [-0.24, 0, 0], () => k.box([0.03, 0.95, 0.05], 'wood', '#cf9a55')); k.at([s * 0.17, 0, -0.24], [0.27, 0, 0], () => k.box([0.026, 0.93, 0.04], 'wood', '#a5672f')); }
    for (let i = 1; i < 4; i++) k.box([0.38, 0.026, 0.12], 'wood', '#cf9a55', [0, i * 0.22, 0.24 - i * 0.053]); k.box([0.46, 0.035, 0.22], 'paint', '#c9402c', [0, 0.92, 0]);
    // The stationmaster's cap.
    k.at([-0.02, 0.955, 0], [0, 0.4, 0], () => { k.lathe([[0, 0], [0.09, 0], [0.092, 0.05], [0.12, 0.085], [0.11, 0.1], [0, 0.105]], 'felt', '#1d2f55', undefined, undefined, 24); k.lathe([[0.0935, 0.012], [0.0945, 0.04]], 'felt', '#c9402c', undefined, undefined, 24); k.ball([0.012, 0.012, 0.006], 'metal', '#d9aa48', [0, 0.05, 0.1], undefined, 8); k.sheet([12, 3], (u, v) => { const a = PI * (0.2 + u * 0.6); return [cos(a) * (0.09 + v * 0.03), 0.012 - v * 0.012, sin(a) * (0.088 + v * 0.055)]; }, 0.006, [0.2, 0.05], 'glaze', '#15131a'); });
  }, { ground: true });
  put('track-crate', [-0.72, 0.42, 0.35], (k) => { crate(k, [0.52, 0.26, 0.34], '#d6a05c', true); for (let i = 0; i < 6; i++) k.at([-0.17 + i * 0.065, 0.05, 0], [0, 0, (k.rnd() - 0.5) * 0.24], () => { for (const s of [-1, 1]) k.box([0.007, 0.34 + (i % 3) * 0.05, 0.008], 'metal', '#c9b28a', [0, 0, s * 0.03]); for (let j = 0; j < 7; j++) k.box([0.008, 0.014, 0.09], 'wood', '#5a3520', [0.004, 0.02 + j * 0.048, 0], undefined, 0); }); });
  put('engine-on-the-floor', [0.12, 0.4, 0.5, 0.013], (k) => k.at([0, 0, 0], undefined, () => { engine(k, '#c9402c'); k.at([-0.215, 0, 0.006], [0, 0.06, 0], () => wagon(k, '#27489a', 'coach')); }, 1.9));
  put('rolled-plans', [2.2, -0.62], (k) => { k.lathe([[0, 0], [0.12, 0], [0.13, 0.32], [0.137, 0.33], [0.127, 0.33], [0.112, 0.05], [0, 0.04]], 'metal', '#3f7f86', undefined, undefined, 22); [['#f6efdc', 0.7, 0.12, 0.3], ['#24508f', 0.62, -0.1, 1.7], ['#f0e0b8', 0.76, 0.1, 3], ['#24508f', 0.55, 0.13, 4.4], ['#f6efdc', 0.66, 0.04, 5.4]].forEach(([c, h, lean, a]) => k.at([cos(a) * 0.05, 0.045, sin(a) * 0.05], [lean * sin(a), 0, -lean * cos(a)], () => { k.lathe([[0.022, 0], [0.028, 0.004], [0.028, h], [0.021, h], [0.021, h - 0.04]], 'paper', c, undefined, undefined, 14); k.rod(0.0295, 0.0295, 0.012, 'cloth', '#c9402c', [0, h * 0.75, 0], undefined, 12); })); });
  put('tea-tray', [0.2, 1.12, 0.3], (k) => {
    k.box([0.42, 0.016, 0.28], 'paint', '#c9402c'); for (const s of [-1, 1]) { k.box([0.42, 0.035, 0.014], 'paint', '#c9402c', [0, 0, s * 0.137]); k.box([0.014, 0.035, 0.28], 'paint', '#c9402c', [s * 0.207, 0, 0]); }
    k.at([-0.09, 0.016, 0], undefined, () => { k.lathe([[0, 0], [0.05, 0], [0.075, 0.04], [0.068, 0.085], [0.035, 0.108], [0, 0.112]], 'glaze', '#27489a', undefined, undefined, 20); k.ball(0.012, 'glaze', '#e0a526', [0, 0.12, 0], undefined, 8); k.limb([[0.065, 0.045, 0], [0.1, 0.06, 0], [0.122, 0.1, 0]], [0.014, 0.008], 'glaze', '#27489a', undefined, undefined, 10, 8); k.limb([[-0.06, 0.085, 0], [-0.11, 0.08, 0], [-0.105, 0.035, 0], [-0.07, 0.03, 0]], 0.008, 'glaze', '#27489a', undefined, undefined, 12, 7); });
    mug(k, '#efe1bd', [0.1, 0.016, 0.05], [0, 0.5, 0], '#8a4a1c'); plate(k, 0.05, '#efe1bd', [0.12, 0.016, -0.07]); for (const [x, y] of [[0.105, 0], [0.135, 0.004]]) k.rod(0.022, 0.022, 0.01, 'felt', '#c98540', [x, 0.026 + y, -0.07], [0, 0, y * 20], 14);
  });
  put('trunk', [-1.35, 1.42, 2.95], (k) => { k.box([0.72, 0.3, 0.42], 'paint', '#2f5fa8', undefined, undefined, 0.012); k.cutout([[-0.21, 0], [0.21, 0], [0.19, 0.08], [0.11, 0.13], [0, 0.145], [-0.11, 0.13], [-0.19, 0.08]], 0.73, 'paint', '#2f5fa8', [0, 0.305, 0], [0, PI / 2, 0]); for (const x of [-0.28, 0.28]) { k.box([0.05, 0.305, 0.435], 'wood', '#a5672f', [x, 0, 0]); k.cutout([[-0.218, 0], [0.218, 0], [0.198, 0.086], [0.114, 0.138], [0, 0.153], [-0.114, 0.138], [-0.198, 0.086]], 0.05, 'wood', '#a5672f', [x, 0.305, 0], [0, PI / 2, 0]); } k.box([0.09, 0.09, 0.02], 'metal', '#d9aa48', [0, 0.24, 0.215]); k.print('timetable', [0.13, 0.12, 0.004], [0.14, 0.09, 0.212], [0, 0, 0.12]); k.print('moon', [0.11, 0.13, 0.004], [-0.14, 0.07, 0.212], [0, 0, -0.1]); });
  put('blue-chair', [-0.45, 1.4, 2.8], (k) => { chair(k, '#3f7f86', '#d88a78'); bookPile(k, 3, [0, 0.503, 0.02], 8); });
  return r.finish([{ x: 0.75, y: 0.015, z: 0.15 }, { x: 2.04, y: 0.782, z: -1.2 }]);
}

export const ROOMS = [
  { id: 'rainy-bedroom', name: 'Rainy Sunday Bedroom', blurb: 'Somebody ran home through the rain, put a record on and went back to bed with a book.', build: bedroom },
  { id: 'late-kitchen', name: 'Late-for-Work Kitchen', blurb: 'It is 8:12, the train leaves at 8:15, and the toast has exactly one bite in it.', build: kitchen },
  { id: 'train-attic', name: 'Train Builder’s Attic', blurb: 'Years of evenings under the roof, one small railway, and a corner that is still bare board.', build: attic },
];
