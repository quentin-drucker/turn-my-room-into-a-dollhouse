// Tiny things people can place in a room. The parts functions are shared with the sample rooms.
import { Kit, glow, planar, box, ball, TAU } from './craft.js';

const { PI, sin, cos, abs, min, max, floor } = Math;
const pick = (list, i) => list[floor(i) % list.length];

// ---------- parts ----------

// One hand-bound book standing on its lower edge, spine toward +z. size: [thickness, height, depth]
export function book(k, i, [t, h, d], pos, rot) {
  const cell = [(i % 16) / 16, 0, 1 / 16, 1], plain = [(i % 16) / 16 + 0.02, 0.02, 0.02, 0.05];
  k.at(pos, rot, () => {
    k.box([t - 0.008, h - 0.016, d - 0.008], 'paper', '#f0e4c6', [0, 0.008, -0.004], undefined, 0);
    for (const s of [-1, 1]) k.add(planar(box([0.006, h, d], 0.002), 'z', plain), 'spines', '#fff', [s * (t / 2 - 0.003), 0, 0]);
    k.add(planar(box([t, h, 0.008], 0.003), 'z', cell), 'spines', '#fff', [0, 0, d / 2]);
  });
}

// A row of books along x, the last one leaning.
export function bookRow(k, width, [x, y, z], tall = 0.26, start = 0) {
  let at = 0, i = start;
  while (at < width - 0.09) {
    const t = 0.028 + k.rnd() * 0.03, h = tall * (0.72 + k.rnd() * 0.28), d = 0.15 + k.rnd() * 0.03;
    book(k, (i * 7 + 3) % 16, [t, h, d], [x + at + t / 2, y, z + (k.rnd() - 0.5) * 0.02]); at += t + 0.002; i++;
  }
  book(k, i * 7 + 3, [0.034, tall * 0.82, 0.16], [x + at + 0.075, y, z], [0, 0, 0.3]);
}

export function bookPile(k, n, pos, start = 0) {
  let y = 0;
  k.at(pos, undefined, () => {
    for (let i = 0; i < n; i++) {
      const t = 0.035 + k.rnd() * 0.025, h = 0.27 - i * 0.012 - k.rnd() * 0.03, turn = (k.rnd() - 0.5) * 0.7;
      // Lying flat: the spine still faces +z.
      k.at([0, y + t / 2, 0], [0, turn, 0], () => book(k, start + i * 5, [t, h, 0.19], [h / 2, 0, 0], [0, 0, PI / 2]));
      y += t + 0.001;
    }
  });
  return y;
}

export function mug(k, color, pos, rot, drink = '#4a2413') {
  k.at(pos, rot, () => {
    k.lathe([[0, 0], [0.036, 0], [0.043, 0.008], [0.044, 0.09], [0.037, 0.09], [0.035, 0.075]], 'glaze', color, undefined, undefined, 18);
    k.rod(0.036, 0.036, 0.004, 'glaze', drink, [0, 0.072, 0]);
    k.limb([[0.042, 0.074, 0], [0.076, 0.07, 0], [0.074, 0.03, 0], [0.041, 0.022, 0]], 0.007, 'glaze', color, undefined, undefined, 10, 6);
  });
}

export function plate(k, r, color, pos, rim = '#27489a') {
  k.lathe([[0, 0], [r * 0.6, 0], [r, 0.018], [r, 0.024], [r * 0.93, 0.022]], 'glaze', color, pos, undefined, 24);
  k.lathe([[r * 0.93, 0.0221], [r * 0.85, 0.0185]], 'glaze', rim, pos, undefined, 24);
  k.lathe([[r * 0.85, 0.0185], [r * 0.62, 0.009], [0, 0.008]], 'glaze', color, pos, undefined, 24);
}

export function pot(k, r, h, color, pos, mat = 'paint') {
  k.lathe([[0, 0], [r * 0.7, 0], [r * 0.74, 0.008], [r * 0.93, h * 0.76], [r, h * 0.77], [r * 1.05, h * 0.8], [r * 1.05, h - 0.008], [r, h], [r * 0.9, h], [r * 0.88, h * 0.86]], mat, color, pos, undefined, 22);
  k.at(pos, undefined, () => k.rod(r * 0.88, r * 0.88, 0.012, 'felt', '#3b2519', [0, h * 0.84, 0]));
}

const leaf = (k, length, width, droop, color, pos, rot, notch = 0, t = 0.005) => k.sheet([6, 12], (u, v) => {
  const x = u * 2 - 1, w = width * sin(PI * min(1, v * 0.93 + 0.07)) ** 0.75 * (1 - notch * max(0, sin(v * 34)) * abs(x));
  return [x * w, v * length * droop * 1.1 - droop * length * 1.7 * v * v + abs(x) * w * 0.35, v * length * (1 - droop * 0.25)];
}, t, [width, length], 'paper', color, pos, rot);

export function plant(k, kind, pos = [0, 0, 0], scale = 1) {
  const { rnd } = k, greens = ['#2f7d4f', '#256843', '#3f9158', '#1f5a3e'];
  k.at(pos, undefined, () => {
    if (kind === 'monstera') for (let i = 0; i < 11; i++) {
      const a = i * 2.4, r = 0.1 + rnd() * 0.16, y = 0.24 + i * 0.05, x = cos(a) * r, z = sin(a) * r;
      k.limb([[0, 0, 0], [x * 0.35, y * 0.6, z * 0.35], [x, y, z]], [0.009, 0.006], 'paper', '#4b7a44', undefined, undefined, 8, 5);
      leaf(k, 0.27 + rnd() * 0.08, 0.13, 0.55, pick(greens, i), [x, y, z], [0.12 - rnd() * 0.35, PI / 2 - a, (rnd() - 0.5) * 0.4], 0.55);
    }
    if (kind === 'fern') for (let i = 0; i < 26; i++) {
      const l = 0.36 + rnd() * 0.2; leaf(k, l, 0.05, 0.75 + rnd() * 0.35, pick(greens, rnd() * 4), [0, 0, 0], [-1.0 + rnd() * 0.6, i * 2.4, 0], 0.85, 0.004);
    }
    if (kind === 'snake') for (let i = 0; i < 9; i++) {
      const a = i * 2.4, r = 0.02 + (i % 3) * 0.028, h = 0.34 + rnd() * 0.24;
      k.sheet([4, 10], (u, v) => { const x = u * 2 - 1, w = 0.036 * (1 - v ** 3) + 0.001; return [x * w, v * h, abs(x) * w * 0.5 + 0.05 * v * v + sin(v * 6 + i) * 0.008]; }, 0.006, [0.07, h], 'paper', (x, y) => (abs(x) > 0.024 ? '#d9c04f' : sin(y * 90) > 0.2 ? '#2f6a4a' : '#4d8c60'), [cos(a) * r, 0, sin(a) * r], [0, -a, 0]);
    }
    if (kind === 'trailing') for (let i = 0; i < 9; i++) {
      const a = 0.15 + (i / 8) * (PI - 0.3), l = 0.2 + rnd() * 0.42, x = cos(a), z = sin(a), path = (t) => [x * (0.05 + 0.12 * min(1, t * 3)), 0.06 * sin(min(1, t * 3) * PI) - l * max(0, t - 0.22) * 1.25, z * (0.04 + 0.09 * min(1, t * 3))];
      k.limb([0, 0.2, 0.4, 0.7, 1].map(path), 0.004, 'paper', '#4b7a44', undefined, undefined, 10, 4);
      for (let j = 1; j < 9; j++) leaf(k, 0.07, 0.027, 0.4, pick(greens, i + j), path(j / 8), [0.7, PI / 2 - a + (j % 2 ? 0.8 : -0.8), 0]);
    }
    if (kind === 'herb') for (let i = 0; i < 16; i++) leaf(k, 0.09 + rnd() * 0.03, 0.026, 0.5, pick(greens, i), [cos(i) * 0.02, rnd() * 0.07, sin(i) * 0.02], [-0.7 * rnd(), i * 2.4, 0]);
  }, scale);
}

export function chair(k, color = '#27489a', seat = '#e8b545') {
  k.box([0.43, 0.035, 0.41], 'paint', color, [0, 0.43, 0]);
  k.pad([0.39, 0.05, 0.37], 'knit', seat, [0, 0.455, 0]);
  for (const x of [-1, 1]) {
    k.rod(0.016, 0.022, 0.44, 'paint', color, [x * 0.19, 0, 0.18], [-0.04, 0, x * 0.04]);
    k.limb([[x * 0.19, 0, -0.21], [x * 0.18, 0.44, -0.18], [x * 0.185, 0.9, -0.25]], [0.017, 0.022, 0.016], 'paint', color, undefined, undefined, 12, 10);
    k.rod(0.01, 0.01, 0.37, 'paint', color, [x * 0.185, 0.2, -0.19], [PI / 2, 0, 0], 8);
    k.ball(0.022, 'paint', color, [x * 0.185, 0.905, -0.25], undefined, 10);
  }
  k.rod(0.01, 0.01, 0.37, 'paint', color, [0.185, 0.26, 0], [0, 0, PI / 2], 8);
  for (const [y, h] of [[0.56, 0.045], [0.67, 0.045], [0.78, 0.075]]) k.sheet([10, 2], (u, v) => [(u - 0.5) * 0.37, y + v * h + (h > 0.05 ? 0.02 * sin(u * PI) * v : 0), -0.2 - (y - 0.5) * 0.11 - 0.025 * sin(u * PI)], 0.016, [0.37, h], 'paint', color);
}

// Curled up asleep, face toward +z.
export function cat(k) {
  const ginger = '#e08a35', stripe = '#a9521f', white = '#f6e6c8', ring = (a, r, y) => [cos(a) * r, y, sin(a) * r];
  const banded = (x, y, z) => (y < 0.03 ? white : y > 0.075 && abs(((Math.atan2(z, x) * 2.6 + 9) % 1) - 0.5) < 0.17 ? stripe : ginger);
  // The spine runs around the back, from the shoulders on the right to the haunch on the left.
  k.limb([ring(0.75, 0.1, 0.07), ring(0.1, 0.12, 0.08), ring(-0.8, 0.125, 0.085), ring(-1.8, 0.125, 0.09), ring(-2.7, 0.12, 0.09), ring(-3.5, 0.11, 0.075)], [0.055, 0.075, 0.08, 0.086, 0.09, 0.05], 'felt', banded, undefined, undefined, 60, 22);
  k.ball([0.08, 0.075, 0.09], 'felt', ginger, [-0.115, 0.072, 0.02], [0, 0.4, 0], 20);
  k.limb([ring(-3.3, 0.18, 0.035), ring(-3.9, 0.2, 0.03), ring(-4.5, 0.2, 0.028), ring(-5.0, 0.2, 0.028)], [0.03, 0.03, 0.028, 0.022], 'felt', (x, y, z) => (Math.atan2(z, x) < 1.35 ? white : abs(((Math.atan2(z, x) * 3) % 1) - 0.5) < 0.2 ? stripe : ginger), undefined, undefined, 40, 12);
  for (const x of [0.0, 0.055]) k.limb([[x + 0.06, 0.05, 0.06], [x + 0.03, 0.03, 0.1], [x - 0.02, 0.026, 0.13]], [0.032, 0.026, 0.024], 'felt', (px, y, z) => (z > 0.11 ? white : ginger), undefined, undefined, 14, 10);
  k.at([0.045, 0.098, 0.105], [0.3, -0.15, -0.16], () => {
    k.ball([0.074, 0.06, 0.063], 'felt', (x, y, z) => (z > 0.035 && y < 0.004 ? white : y > 0.03 && abs(((x * 32 + 9.5) % 1) - 0.5) < 0.24 ? stripe : ginger), undefined, undefined, 32);
    for (const s of [-1, 1]) {
      k.cutout([[-0.028, 0], [0.028, 0], [s * 0.01, 0.056]], 0.018, 'felt', ginger, [s * 0.043, 0.036, 0], [-0.1, s * 0.25, -s * 0.25]);
      k.cutout([[-0.015, 0], [0.015, 0], [s * 0.005, 0.032]], 0.006, 'felt', '#e9a08c', [s * 0.043, 0.042, 0.011], [-0.1, s * 0.25, -s * 0.25]);
      k.limb([[s * 0.046, 0.013, 0.051], [s * 0.031, 0.0, 0.06], [s * 0.015, 0.009, 0.0635]], 0.0034, 'felt', '#3a1c10', undefined, undefined, 8, 5);
      k.ball([0.019, 0.013, 0.012], 'felt', '#fbf0da', [s * 0.012, -0.02, 0.056], undefined, 12);
    }
    k.ball([0.009, 0.006, 0.006], 'felt', '#c9604f', [0, -0.007, 0.066], undefined, 8);
  });
}

// The room inside the room: an open-fronted house, facing +z.
export function tinyHouse(k) {
  const W = 0.44, D = 0.26, H = 0.36;
  k.box([W + 0.14, 0.025, D + 0.18], 'wood', '#b57a42', undefined, undefined, 0.006);
  k.box([W + 0.12, 0.008, D + 0.16], 'felt', '#4f8a4a', [0, 0.024, 0], undefined, 0.003);
  k.at([0, 0.03, 0], undefined, () => {
    for (const [i, y] of [0, 0.175].entries()) {
      k.box([W, 0.014, D], 'wood', '#d6a05c', [0, y, 0], undefined, 0.003);
      for (const s of [-1, 1]) k.box([W / 2 - 0.012, 0.16, 0.012], 'paint', [['#27489a', '#d9582f'], ['#e6ae35', '#7a2f5c']][i][(s + 1) / 2], [(s * W) / 4, y + 0.014, -D / 2 + 0.012], undefined, 0.002);
      k.box([0.012, 0.162, D - 0.01], 'paint', '#f1e4c4', [i ? 0.03 : -0.03, y + 0.013, 0.002], undefined, 0.003);
    }
    for (const s of [-1, 1]) k.box([0.014, H, D], 'paint', '#efe0b8', [s * (W / 2), 0, 0], undefined, 0.004);
    k.cutout([[-W / 2 - 0.007, 0], [W / 2 + 0.007, 0], [W / 2 + 0.007, H], [0, H + 0.17], [-W / 2 - 0.007, H]], 0.012, 'paint', '#efe0b8', [0, 0, -D / 2]);
    k.box([W, 0.014, D], 'wood', '#d6a05c', [0, H - 0.01, 0], undefined, 0.003);
    const slope = Math.atan2(0.17, W / 2), len = 0.315;
    for (const s of [-1, 1]) k.at([0, H + 0.178, 0], [0, 0, -s * slope], () => {
      k.box([len, 0.014, D + 0.05], 'wood', '#c08a4d', [(s * len) / 2, 0, 0], undefined, 0.003);
      for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) k.box([0.052, 0.007, 0.041], 'paint', pick(['#c9402c', '#b83624', '#d65a38'], k.rnd() * 3), [s * (0.022 + i * 0.044), 0.014 + 0.003 * (i % 2), -0.132 + j * 0.044], [0, (k.rnd() - 0.5) * 0.1, -s * -0.06], 0);
    });
    k.box([0.05, 0.13, 0.05], 'paint', '#a34a34', [0.12, H + 0.07, -0.05]); k.box([0.062, 0.016, 0.062], 'paint', '#efe0b8', [0.12, H + 0.195, -0.05]);
    // A bed, a table with two stools, a wardrobe and a lamp, each a few crumbs of wood.
    k.box([0.11, 0.03, 0.14], 'paint', '#f4ead0', [-0.14, 0.189, -0.03]); k.box([0.114, 0.016, 0.09], 'felt', '#2e6b5c', [-0.14, 0.211, -0.002]); k.box([0.12, 0.07, 0.01], 'wood', '#9c6233', [-0.14, 0.189, -0.105]);
    k.box([0.07, 0.115, 0.05], 'paint', '#3f7f86', [0.16, 0.189, -0.08]); k.box([0.05, 0.002, 0.05], 'paper', '#c9402c', [0.09, 0.19, 0.03]);
    k.rod(0.045, 0.045, 0.008, 'wood', '#a86a3a', [0.1, 0.075, 0]); k.rod(0.007, 0.012, 0.062, 'wood', '#a86a3a', [0.1, 0.014, 0], undefined, 8);
    for (const x of [0.035, 0.165]) k.rod(0.018, 0.015, 0.04, 'paint', '#e6ae35', [x, 0.014, 0.02], undefined, 10);
    k.box([0.09, 0.07, 0.04], 'paint', '#efe0b8', [-0.14, 0.014, -0.09]); k.box([0.096, 0.008, 0.046], 'wood', '#a86a3a', [-0.14, 0.084, -0.09]);
    k.rod(0.01, 0.01, 0.03, 'metal', '#3a3a40', [-0.12, 0.092, -0.09], undefined, 8);
  });
  for (const [x, z, s] of [[-0.26, 0.14, 1], [0.26, 0.12, 1.25], [0.255, -0.12, 0.9]]) { k.rod(0.006, 0.005, 0.03, 'wood', '#7a4a28', [x, 0.03, z], undefined, 6); k.ball([0.028 * s, 0.04 * s, 0.028 * s], 'felt', '#2f6e44', [x, 0.058 + 0.036 * s, z], undefined, 10); }
}

// ---------- props ----------

const prop = (id, name, make) => ({ id, name, build() {
  const k = new Kit(id.length * 7), light = make(k) ?? {}, object = k.build(id, { ground: true });
  let footprint = 0;
  for (const { geometry: { attributes: { position: P } } } of object.children) for (let i = 0; i < P.count; i++) footprint = max(footprint, Math.hypot(P.getX(i), P.getZ(i)));
  Object.assign(object.userData, { footprint }, light); light.setLit?.(true);
  return object;
} });

export const PROPS = [
  prop('mushroom-lamp', 'Mushroom lamp', (k) => {
    const cap = glow('#ff4a1c', 0.38), gills = glow('#ffc277', 1.5);
    k.rod(0.15, 0.14, 0.03, 'wood', '#a86a3a', undefined, undefined, 28);
    k.ball([0.1, 0.02, 0.1], 'felt', '#4f8a4a', [0, 0.032, 0], undefined, 18);
    k.lathe([[0.062, 0.03], [0.066, 0.06], [0.046, 0.14], [0.038, 0.26], [0.046, 0.3]], 'paint', '#f3e4c2', undefined, undefined, 22);
    k.lathe([[0.046, 0.25], [0.066, 0.225], [0.074, 0.228], [0.05, 0.268]], 'paper', '#f3e4c2', undefined, undefined, 22);
    const profile = [0, 0.05, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1].map((t) => [0.2 * cos(t * PI / 2), 0.29 + 0.15 * sin(t * PI / 2) ** 0.9]);
    k.lathe([[0.192, 0.281], ...profile], cap.material, '#d8412a', undefined, undefined, 34);
    k.lathe([[0.04, 0.3], [0.12, 0.292], [0.192, 0.281]], gills.material, '#f6e1b4', undefined, undefined, 34);
    for (const [a, t, s] of [[0.2, 0.35, 1], [1.3, 0.55, 0.8], [2.2, 0.3, 0.9], [3.1, 0.6, 1.1], [4.1, 0.32, 0.8], [5.1, 0.5, 1], [0.9, 0.12, 0.6], [2.8, 0.1, 0.6], [4.7, 0.12, 0.7], [0, 0.97, 1.1]]) {
      const c = cos(t * PI / 2), y = sin(t * PI / 2); k.add(ball(0.028 * s, 0.009, 0.025 * s, 14), cap.material, '#fff0cf', [0.198 * c * cos(a), 0.286 + 0.15 * y ** 0.9, 0.198 * c * sin(a)], [0, -a, -Math.atan2(c * 0.2, y * 0.15 + 0.02)]);
    }
    k.lathe([[0.02, 0], [0.024, 0.05], [0.018, 0.08]], 'paint', '#f3e4c2', [0.1, 0.03, 0.05], [0, 0, -0.15], 12); k.ball([0.045, 0.034, 0.045], 'paint', '#d8412a', [0.112, 0.112, 0.05], [0, 0, -0.15], 16);
    return { light: { color: '#ffa552', intensity: 1.4, distance: 4, x: 0, y: 0.24, z: 0.0 }, setLit(on) { cap.setLit(on); gills.setLit(on); } };
  }),
  prop('paper-lantern', 'Paper lantern', (k) => {
    const paper = glow('#ffc070', 0.6), R = (t) => 0.17 * sin(PI * (0.14 + 0.72 * t)) ** 0.7, y = (t) => 0.12 + t * 0.36;
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; k.limb([[cos(a) * 0.15, 0, sin(a) * 0.15], [cos(a) * 0.11, 0.09, sin(a) * 0.11], [cos(a) * 0.105, 0.14, sin(a) * 0.105]], 0.0065, 'metal', '#2b2624', undefined, undefined, 10, 6); }
    const pts = []; for (let i = 0; i <= 48; i++) pts.push([R(i / 48) * (1 - 0.028 * abs(cos((i / 48) * PI * 8))), y(i / 48)]);
    k.lathe(pts, paper.material, '#fff1d2', undefined, undefined, 30);
    for (let i = 0; i <= 8; i++) { const r = R(i / 8) * 0.99 + 0.001, c = []; for (let j = 0; j <= 16; j++) c.push([cos((j / 16) * TAU) * r, y(i / 8) + sin(j * 0.8) * 0.0015 * (j % 16 ? 1 : 0), sin((j / 16) * TAU) * r]); k.limb(c, i % 8 ? 0.0032 : 0.008, 'wood', i % 8 ? '#a8763f' : '#3a2418', undefined, undefined, 32, 5); }
    k.limb([[-0.05, 0.48, 0], [-0.045, 0.56, 0], [0, 0.59, 0], [0.045, 0.56, 0], [0.05, 0.48, 0]], 0.005, 'metal', '#2b2624', undefined, undefined, 16, 6);
    return { light: { color: '#ffc98a', intensity: 1.8, distance: 5, x: 0, y: 0.3, z: 0 }, setLit: paper.setLit };
  }),
  prop('string-lights', 'String of lights', (k) => {
    const colors = ['#ff5b3a', '#ffc145', '#4fae7c', '#5b8cff', '#ff8fb0'], bulbs = colors.map((c) => glow(c, 0.7)), sag = (x) => 0.9 - 0.2 * (1 - (x / 0.56) ** 2);
    for (const s of [-1, 1]) {
      k.box([0.15, 0.03, 0.15], 'wood', '#a86a3a', [s * 0.56, 0, 0]); k.rod(0.016, 0.013, 0.9, 'paint', '#efe0b8', [s * 0.56, 0.025, 0], undefined, 12); k.ball(0.026, 'paint', '#c9402c', [s * 0.56, 0.93, 0], undefined, 14);
      for (let i = 0; i < 5; i++) k.rod(0.0175, 0.0172, 0.035, 'paint', '#c9402c', [s * 0.56, 0.1 + i * 0.17, 0], undefined, 12);
    }
    const wire = []; for (let i = 0; i <= 12; i++) { const x = -0.56 + (i / 12) * 1.12; wire.push([x, sag(x), 0.014 * sin(i * 2.2)]); } k.limb(wire, 0.0045, 'cloth', '#22382f', undefined, undefined, 48, 6);
    for (let i = 0; i < 11; i++) {
      const x = -0.49 + i * 0.098; k.at([x, sag(x), 0], [0.12 * sin(i * 2), 0, 0.1 * cos(i * 3)], () => {
        k.rod(0.011, 0.012, 0.028, 'metal', '#2f4a3e', [0, -0.03, 0], undefined, 10);
        k.lathe([[0, -0.095], [0.012, -0.09], [0.024, -0.068], [0.022, -0.045], [0.011, -0.028]], bulbs[i % 5].material, colors[i % 5], undefined, undefined, 12);
      });
    }
    return { light: { color: '#ffb980', intensity: 1.2, distance: 4, x: 0, y: 0.64, z: 0 }, setLit: (on) => bulbs.forEach((b) => b.setLit(on)) };
  }),
  prop('candle', 'Candle', (k) => {
    const wax = glow('#ff9a3c', 0.28), flame = glow('#ffb02e', 3);
    k.lathe([[0, 0], [0.07, 0], [0.108, 0.02], [0.112, 0.032], [0.104, 0.03], [0.07, 0.012], [0.036, 0.012], [0.036, 0.05], [0.028, 0.05], [0.027, 0.03]], 'glaze', (x, y, z) => (Math.hypot(x, z) > 0.103 ? '#f3e6c6' : '#27489a'), undefined, undefined, 30);
    k.limb([[0.095, 0.026, 0], [0.145, 0.05, 0], [0.15, 0.016, 0], [0.095, 0.014, 0]], 0.0075, 'glaze', '#27489a', undefined, undefined, 16, 8);
    k.lathe([[0.027, 0.025], [0.026, 0.18], [0.023, 0.188], [0.016, 0.181], [0, 0.178]], wax.material, '#f7e7c1', undefined, undefined, 18);
    for (const [a, l] of [[0.4, 0.07], [1.9, 0.04], [3.3, 0.1], [4.9, 0.055]]) k.limb([[cos(a) * 0.024, 0.186, sin(a) * 0.024], [cos(a) * 0.029, 0.17, sin(a) * 0.029], [cos(a) * 0.029, 0.18 - l, sin(a) * 0.029]], [0.004, 0.005, 0.009], wax.material, '#fbeecb', undefined, undefined, 10, 8);
    k.limb([[0, 0.176, 0], [0.001, 0.19, 0], [0.004, 0.2, 0]], 0.0024, 'paper', '#2a1a12', undefined, undefined, 6, 5);
    k.limb([[0.002, 0.192, 0], [0.003, 0.215, 0], [0, 0.262, 0]], [0.006, 0.0165, 0.0135, 0.0065, 0.0005], flame.material, (x, y) => (y < 0.205 ? '#7fa0ff' : '#fff0b8'), undefined, undefined, 18, 12);
    k.box([0.05, 0.012, 0.028], 'paint', '#c9402c', [0.03, 0, 0.13], [0, 0.4, 0], 0.003); k.rod(0.002, 0.002, 0.045, 'wood', '#dcb57c', [-0.03, 0.003, 0.125], [PI / 2, 0, 1.2], 6);
    return { light: { color: '#ff9b45', intensity: 0.8, distance: 3, x: 0, y: 0.25, z: 0 }, setLit(on) { wax.setLit(on); flame.setLit(on); } };
  }),
  prop('sleeping-cat', 'Sleeping cat', (k) => {
    k.lathe([[0, 0], [0.23, 0], [0.275, 0.03], [0.285, 0.065], [0.262, 0.09], [0.232, 0.075], [0.21, 0.05], [0, 0.045]], 'knit', '#7a2f5c', undefined, undefined, 32);
    k.at([0, 0.043, 0], [0, 0.35, 0], () => cat(k));
  }),
  prop('leafy-plant', 'Leafy plant', (k) => { pot(k, 0.14, 0.23, '#d9582f'); k.lathe([[0.126, 0.09], [0.134, 0.13]], 'paint', '#f3e6c6', undefined, undefined, 22); plant(k, 'monstera', [0, 0.19, 0], 0.95); }),
  prop('book-stack', 'Books and tea', (k) => { const y = bookPile(k, 6, [0, 0, 0], 1); mug(k, '#e6ae35', [0.03, y - 0.002, 0], [0, 0.6, 0], '#8a4a1c'); }),
  prop('blue-chair', 'Blue chair', (k) => chair(k)),
  prop('tiny-dollhouse', 'Tiny dollhouse', tinyHouse),
  prop('rocking-horse', 'Rocking horse', (k) => {
    const cream = '#f0dfb4', spot = (x, y) => (sin(x * 47 + 1) * sin(y * 53) > 0.55 ? '#c9402c' : cream);
    for (const s of [-1, 1]) {
      k.sheet([24, 1], (u, v) => { const a = (u - 0.5) * 1.75, r = 0.46 + v * 0.045; return [sin(a) * r, 0.5 - cos(a) * r, s * 0.115]; }, 0.026, [0.8, 0.05], 'wood', '#a86a3a');
      for (const x of [-1, 1]) k.cutout([[-0.03, 0], [0.03, 0], [0.042, 0.22], [-0.04, 0.22]], 0.028, 'paint', cream, [x * 0.17, 0.06, s * 0.095], [s * 0.1, 0, x * 0.14]);
    }
    for (const x of [-0.2, 0.2]) k.rod(0.012, 0.012, 0.25, 'paint', '#c9402c', [x, 0.058, -0.125], [PI / 2, 0, 0], 10);
    k.limb([[-0.24, 0.32, 0], [-0.08, 0.315, 0], [0.08, 0.315, 0], [0.22, 0.34, 0]], [0.07, 0.095, 0.09, 0.075], 'paint', spot, undefined, undefined, 60, 40);
    k.cutout([[0.1, 0.33], [0.24, 0.3], [0.285, 0.42], [0.33, 0.5], [0.43, 0.46], [0.455, 0.5], [0.43, 0.545], [0.33, 0.615], [0.3, 0.655], [0.275, 0.61], [0.2, 0.55], [0.15, 0.45]], 0.055, 'paint', cream, undefined, undefined, true);
    for (const s of [-1, 1]) { k.ball([0.011, 0.013, 0.006], 'paint', '#231a18', [0.335, 0.555, s * 0.029], undefined, 10); k.rod(0.011, 0.011, 0.1, 'wood', '#a86a3a', [0.27, 0.485, 0], [(s * PI) / 2, 0, 0], 10); }
    for (let i = 0; i < 9; i++) k.limb([[0.29 - i * 0.02, 0.64 - i * 0.032, 0], [0.24 - i * 0.02, 0.63 - i * 0.034, 0.03 * (i % 2 ? 1 : -1)], [0.2 - i * 0.012, 0.565 - i * 0.03, 0.045 * (i % 2 ? 1 : -1)]], [0.012, 0.015, 0.006], 'felt', '#6b2a52', undefined, undefined, 8, 7);
    for (let i = 0; i < 5; i++) k.limb([[-0.27, 0.35, 0], [-0.36, 0.36, 0.012 * (i - 2)], [-0.4, 0.2, 0.022 * (i - 2)]], [0.012, 0.018, 0.006], 'felt', '#6b2a52', undefined, undefined, 10, 7);
    k.sheet([10, 12], (u, v) => { const a = (v - 0.5) * 2.7; return [-0.09 + u * 0.17, 0.316 + cos(a) * 0.103 + 0.025 * abs(u - 0.5), sin(a) * 0.105]; }, 0.014, [0.17, 0.3], 'felt', '#27489a');
    k.limb([[0.42, 0.485, 0.034], [0.3, 0.47, 0.045], [0.1, 0.43, 0.02], [0.3, 0.47, -0.045], [0.42, 0.485, -0.034]], 0.005, 'cloth', '#c9402c', undefined, undefined, 24, 5);
  }),
];
