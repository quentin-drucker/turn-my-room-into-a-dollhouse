// The workshop: textures drawn on canvas, shared materials, and shape helpers that merge
// each piece into one mesh per material. Works in node too, where the textures are skipped.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, sin, cos, abs, min, max, floor, sign, hypot } = Math;
export const TAU = PI * 2;

export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cache = new Map();
const memo = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

// ---------- textures ----------

const speckle = (c, w, h, r, amount) => {
  const img = c.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * amount;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  c.putImageData(img, 0, 0);
};
// Draws the same motif across the tile borders so that the pattern repeats without seams.
const wrapped = (c, w, h, x, y, draw) => {
  for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
    c.save(); c.translate(x + ox, y + oy); draw(); c.restore();
  }
};
const fill = (c, w, h, color) => { c.fillStyle = color; c.fillRect(0, 0, w, h); };
const oval = (c, x, y, rx, ry, a = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, a, 0, TAU); c.fill(); };
const line = (c, pts) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };

function grain(c, w, h, r, lines, dark, strength) {
  for (let i = 0; i < lines; i++) {
    const y = r() * h, a = 1 + r() * 5, p = r() * TAU, f = 1 + floor(r() * 2);
    c.strokeStyle = dark; c.globalAlpha = strength * (0.25 + r() * 0.75); c.lineWidth = 0.6 + r() * 2.2;
    for (const o of [-h, 0, h]) {
      c.beginPath();
      for (let x = 0; x <= w; x += 16) c.lineTo(x, y + o + sin((x / w) * TAU * f + p) * a);
      c.stroke();
    }
  }
  c.globalAlpha = 1;
}

function boards(c, w, h, r, rows, colors, gap) {
  const bh = h / rows;
  for (let i = 0; i < rows; i++) {
    const cut = r() * w;
    for (const [x0, x1] of [[0, cut], [cut, w]]) {
      c.save(); c.beginPath(); c.rect(x0, i * bh, x1 - x0, bh); c.clip();
      c.fillStyle = colors[floor(r() * colors.length)]; c.fillRect(x0, i * bh, x1 - x0, bh);
      c.translate(0, i * bh); grain(c, w, bh, r, 26, '#3a1f0c', 0.3); c.restore();
    }
    c.fillStyle = gap; c.fillRect(0, i * bh, w, 3); c.fillRect(cut - 1.5, i * bh, 3, bh);
    c.fillStyle = 'rgba(30,15,5,.55)';
    for (const dx of [-12, 12]) for (const dy of [0.22, 0.78]) oval(c, cut + dx, (i + dy) * bh, 2.4, 2.4);
  }
}

function sprig(c, s, leaf, berry) {
  c.strokeStyle = leaf; c.fillStyle = leaf; c.lineWidth = s * 0.03; c.lineCap = 'round';
  c.beginPath(); c.moveTo(0, s); c.quadraticCurveTo(s * 0.25, 0, 0, -s); c.stroke();
  for (let i = 0; i < 7; i++) {
    const t = i / 6, y = s * (0.72 - 1.55 * t), x = s * 0.125 * (1 - (2 * t - 0.95) ** 2), l = s * (0.2 + 0.17 * sin(PI * (0.15 + t * 0.7)) - 0.12 * t);
    oval(c, x + l * 0.8, y - l * 0.5, l * 0.82, l * 0.33, -0.62);
    oval(c, x - l * 0.8, y - l * 0.2, l * 0.82, l * 0.33, 0.62);
  }
  oval(c, s * 0.01, -s * 1.08, s * 0.08, s * 0.2);
  c.fillStyle = berry;
  for (const [x, y] of [[0.5, 0.72], [0.62, 0.55], [0.42, 0.52]]) oval(c, x * s, y * s, s * 0.06, s * 0.06);
}

function lemon(c, s) {
  c.fillStyle = '#3f7a4d'; oval(c, s * 0.5, -s * 0.62, s * 0.42, s * 0.16, -0.5); oval(c, -s * 0.4, -s * 0.7, s * 0.36, s * 0.14, 0.5);
  c.fillStyle = '#e9b52e'; oval(c, 0, 0, s * 0.46, s * 0.6, 0.35); oval(c, s * 0.2, s * 0.58, s * 0.13, s * 0.13);
  c.strokeStyle = '#a66f12'; c.lineWidth = s * 0.04;
  for (let i = 0; i < 4; i++) line(c, [[s * (-0.25 + i * 0.1), s * (0.05 + i * 0.09)], [s * (-0.1 + i * 0.1), s * (0.12 + i * 0.09)]]);
}

function rug(c, w, h, r, p) {
  fill(c, w, h, p[0]);
  const frame = (m, color) => { c.fillStyle = color; c.fillRect(m, m, w - 2 * m, h - 2 * m); };
  frame(18, p[1]); frame(30, p[0]); frame(84, p[2]); frame(94, p[3]);
  const gem = (x, y, s, a, b) => {
    for (const [k, col] of [[1, a], [0.62, b], [0.3, a]]) {
      c.fillStyle = col; c.beginPath(); c.moveTo(x - s * k, y); c.lineTo(x, y - s * k); c.lineTo(x + s * k, y); c.lineTo(x, y + s * k); c.fill();
    }
  };
  const nx = Math.round(w / 56), ny = Math.round(h / 56);
  for (let i = 1; i < nx; i++) for (const y of [57, h - 57]) gem((i * w) / nx, y, 20, i % 2 ? p[1] : p[2], p[0]);
  for (let i = 1; i < ny; i++) for (const x of [57, w - 57]) gem(x, (i * h) / ny, 20, i % 2 ? p[1] : p[2], p[0]);
  for (let x = 150; x < w - 130; x += 62) for (let y = 150; y < h - 130; y += 62) gem(x, y, 11, p[1], p[2]);
  gem(w / 2, h / 2, h * 0.3, p[0], p[1]); gem(w / 2, h / 2, h * 0.17, p[2], p[4]); gem(w / 2, h / 2, h * 0.07, p[1], p[0]);
  c.globalAlpha = 0.16; c.strokeStyle = '#000'; c.lineWidth = 1;
  for (let y = 0; y < h; y += 4) line(c, [[0, y], [w, y]]);
  c.globalAlpha = 0.04; c.fillStyle = '#fff3d8';
  for (let i = 0; i < 26; i++) oval(c, r() * w, r() * h, 20 + r() * 70, 10 + r() * 30, r() * 3);
  c.globalAlpha = 1; speckle(c, w, h, r, 34);
}

const text = (c, s, x, y, font, color, align = 'center') => { c.font = font; c.fillStyle = color; c.textAlign = align; c.fillText(s, x, y); };

// Sixteen small prints share one sheet, the way a hobbyist prints a page and cuts it up.
export const PRINTS = {
  fern(c) { fill(c, 256, 256, '#f1e6c8'); c.translate(128, 118); sprig(c, 88, '#28543c', '#c9452f'); c.translate(-128, -118); text(c, 'Fig. 12', 128, 240, 'italic 20px Georgia', '#5a4630'); },
  moon(c, r) {
    fill(c, 256, 256, '#1f2f63'); c.fillStyle = '#f3dfa0'; oval(c, 128, 100, 62, 62); c.fillStyle = '#d9bd72';
    for (const [x, y, s] of [[105, 85, 13], [148, 118, 18], [135, 68, 8], [104, 128, 8]]) oval(c, x, y, s, s);
    c.fillStyle = '#f3dfa0'; for (let i = 0; i < 34; i++) oval(c, r() * 256, r() * 256, 1.6, 1.6);
    c.fillStyle = '#5b2b52'; oval(c, 60, 262, 130, 62); c.fillStyle = '#c9452f'; oval(c, 215, 275, 110, 56);
  },
  calendar(c) {
    fill(c, 256, 256, '#f6efdc'); c.fillStyle = '#c9402c'; c.fillRect(0, 0, 256, 96); c.save(); c.translate(128, 48); lemon(c, 44); c.restore();
    c.strokeStyle = '#2a3f86'; c.lineWidth = 3;
    for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) { c.fillStyle = (x + y) % 5 ? '#33406e' : '#c9402c'; c.fillRect(18 + x * 33, 112 + y * 28, 11, 12); }
    for (let i = 0; i < 9; i++) line(c, [[14 + (i % 7) * 33, 108 + floor(i / 7) * 28], [34 + (i % 7) * 33, 128 + floor(i / 7) * 28]]);
  },
  news(c, r) {
    fill(c, 256, 256, '#e9e1cc'); text(c, 'THE MORNING POST', 128, 34, 'bold 23px Georgia', '#262019'); c.fillStyle = '#262019'; c.fillRect(12, 42, 232, 3);
    c.fillStyle = '#8d8472'; c.fillRect(14, 54, 112, 78);
    c.fillStyle = '#5c5445'; oval(c, 60, 122, 40, 16); oval(c, 96, 76, 12, 12);
    c.fillStyle = '#6b6353'; for (let k = 0; k < 2; k++) for (let i = 0; i < 25; i++) if (k || i > 10) c.fillRect(14 + k * 120, 54 + i * 7.6, 96 + r() * 14, 3);
  },
  note(c) { fill(c, 256, 256, '#f6d861'); text(c, 'TRAIN', 128, 100, 'bold 66px "Segoe Print", "Comic Sans MS", cursive', '#a32618'); text(c, '8:15 !!', 128, 190, 'bold 66px "Segoe Print", "Comic Sans MS", cursive', '#a32618'); },
  drawing(c) {
    fill(c, 256, 256, '#fbf6e8'); c.lineCap = 'round'; c.lineWidth = 8;
    c.strokeStyle = '#d6452e'; line(c, [[50, 210], [50, 120], [105, 65], [160, 120], [160, 210], [50, 210]]);
    c.strokeStyle = '#3a63b8'; line(c, [[90, 210], [90, 160], [120, 160], [120, 210]]);
    c.strokeStyle = '#e6a820'; c.beginPath(); c.arc(212, 50, 22, 0, TAU); c.stroke();
    c.strokeStyle = '#3d8a4c'; line(c, [[10, 222], [246, 216]]); line(c, [[208, 216], [208, 150], [188, 125], [230, 125], [208, 150]]);
  },
  map(c, r) {
    fill(c, 256, 256, '#dcd6ae'); c.fillStyle = '#7fb0b8'; c.beginPath(); c.moveTo(0, 180); c.bezierCurveTo(70, 120, 90, 250, 256, 190); c.lineTo(256, 256); c.lineTo(0, 256); c.fill();
    c.fillStyle = '#9cb27a'; oval(c, 180, 60, 60, 34); oval(c, 60, 90, 40, 26);
    c.lineWidth = 6; c.strokeStyle = '#b8352a'; line(c, [[10, 30], [70, 60], [120, 120], [200, 130], [250, 100]]);
    c.strokeStyle = '#2d4a94'; line(c, [[120, 10], [120, 120], [60, 170]]); c.fillStyle = '#fff7e0'; c.strokeStyle = '#222'; c.lineWidth = 3;
    for (const [x, y] of [[70, 60], [120, 120], [200, 130], [120, 40]]) { oval(c, x, y, 8, 8); c.stroke(); }
    c.fillStyle = '#5d5338'; for (let i = 0; i < 16; i++) c.fillRect(r() * 220, r() * 170, 14 + r() * 16, 3);
  },
  blueprint(c) {
    fill(c, 256, 256, '#24508f'); c.strokeStyle = 'rgba(220,235,255,.25)'; c.lineWidth = 1;
    for (let i = 0; i < 256; i += 16) { line(c, [[i, 0], [i, 256]]); line(c, [[0, i], [256, i]]); }
    c.strokeStyle = '#e8f1ff'; c.lineWidth = 3; c.strokeRect(36, 96, 130, 50); c.strokeRect(166, 62, 56, 84); c.strokeRect(178, 76, 32, 26); c.strokeRect(52, 62, 20, 34);
    for (const x of [62, 104, 146, 196]) { c.beginPath(); c.arc(x, 160, 18, 0, TAU); c.stroke(); }
    line(c, [[36, 204], [222, 204]]); text(c, 'No. 7', 128, 236, '22px Georgia', '#e8f1ff');
  },
  sleeveA(c) { fill(c, 256, 256, '#d8482f'); for (let i = 5; i > 0; i--) { c.fillStyle = i % 2 ? '#f2c24a' : '#7a2348'; oval(c, 128, 150, i * 22, i * 22); } text(c, 'SLOW RAIN', 128, 36, 'bold 30px Georgia', '#fbeccb'); },
  sleeveB(c) { fill(c, 256, 256, '#1f4f8f'); c.fillStyle = '#f1e3bd'; for (let i = 0; i < 6; i++) c.fillRect(20 + i * 38, 60 + i * 18, 24, 170 - i * 18); text(c, 'Night Bus', 128, 42, 'italic 32px Georgia', '#f0b93a'); },
  sleeveC(c) { fill(c, 256, 256, '#efe0b4'); c.fillStyle = '#2e6b4c'; oval(c, 90, 150, 62, 90, 0.5); c.fillStyle = '#d98f2b'; oval(c, 170, 120, 50, 50); text(c, 'PEAR TRIO', 128, 34, 'bold 28px Georgia', '#38203a'); },
  clock(c) {
    fill(c, 256, 256, '#f7efda'); c.strokeStyle = '#26211c'; c.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; c.lineWidth = i % 3 ? 5 : 11; line(c, [[128 + sin(a) * 92, 128 - cos(a) * 92], [128 + sin(a) * 110, 128 - cos(a) * 110]]); }
    const hand = (a, l, w, col) => { c.strokeStyle = col; c.lineWidth = w; line(c, [[128, 128], [128 + sin(a) * l, 128 - cos(a) * l]]); };
    hand((8.2 / 12) * TAU, 52, 13, '#26211c'); hand((12 / 60) * TAU, 86, 8, '#26211c'); hand((41 / 60) * TAU, 90, 3, '#c9402c'); c.fillStyle = '#c9402c'; oval(c, 128, 128, 9, 9);
  },
  timetable(c, r) {
    fill(c, 256, 256, '#20342c'); text(c, 'DEPARTURES', 128, 38, 'bold 28px Georgia', '#f0c04a');
    for (let i = 0; i < 7; i++) { c.fillStyle = '#efe6cc'; c.fillRect(18, 60 + i * 27, 40, 9); c.fillRect(72, 60 + i * 27, 60 + r() * 60, 9); c.fillStyle = i === 2 ? '#e0563a' : '#7fae84'; c.fillRect(208, 60 + i * 27, 28, 9); }
  },
  pear(c) { fill(c, 256, 256, '#23408c'); c.fillStyle = '#d7a52a'; oval(c, 128, 160, 62, 60); oval(c, 128, 100, 36, 50); c.fillStyle = '#f0cb66'; oval(c, 104, 160, 16, 28, 0.3); c.strokeStyle = '#3a2415'; c.lineWidth = 8; line(c, [[128, 56], [138, 28]]); c.fillStyle = '#4f9a5e'; oval(c, 164, 38, 28, 11, -0.3); },
  label(c) { fill(c, 256, 256, '#f0e4c2'); c.strokeStyle = '#a8321f'; c.lineWidth = 12; c.strokeRect(16, 16, 224, 224); text(c, 'TRACK', 128, 120, 'bold 56px Georgia', '#2a2118'); text(c, '& ties', 128, 180, 'italic 44px Georgia', '#2a2118'); },
  letter(c, r) { fill(c, 256, 256, '#f8f1de'); c.strokeStyle = '#33406e'; c.lineWidth = 3; for (let i = 0; i < 9; i++) { c.beginPath(); for (let x = 24; x < (i === 8 ? 120 : 225); x += 5) c.lineTo(x, 36 + i * 24 + sin(x * 0.7 + i) * (2 + r() * 5)); c.stroke(); } },
};

const SPINES = ['#1f5b45', '#c9402c', '#e0a526', '#27489a', '#6b2a52', '#efe1bd', '#1d2f55', '#d9763a', '#3f7f86', '#8f2430', '#f0c860', '#33553a', '#a85a7a', '#4a3423', '#5f86b8', '#d8cfa8'];

// tile: how many meters one copy of the texture covers.
const TEXTURES = {
  grain: { size: [512, 512], tile: [1.1, 0.55], draw(c, w, h, r) {
    fill(c, w, h, '#f4efe8'); grain(c, w, h, r, 170, '#6b4a2c', 0.3);
    c.fillStyle = 'rgba(80,50,25,.35)'; for (let i = 0; i < 260; i++) c.fillRect(r() * w, r() * h, 6 + r() * 16, 1); speckle(c, w, h, r, 14); } },
  brush: { size: [512, 512], tile: [0.8, 0.8], draw(c, w, h, r) {
    fill(c, w, h, '#f3f0ec'); grain(c, w, h, r, 110, '#4b4038', 0.08); grain(c, w, h, r, 70, '#ffffff', 0.5);
    c.fillStyle = 'rgba(60,45,30,.16)'; for (let i = 0; i < 40; i++) oval(c, r() * w, r() * h, 1 + r() * 2, 1 + r()); speckle(c, w, h, r, 10); } },
  linen: { size: [256, 256], tile: [0.26, 0.26], draw(c, w, h, r) {
    fill(c, w, h, '#cfc9c0');
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const l = 205 + r() * 50; c.fillStyle = `rgb(${l},${l},${l - 4})`; (x + y) % 2 ? c.fillRect(x * 8 + 1, y * 8, 6, 8) : c.fillRect(x * 8, y * 8 + 1, 8, 6); }
    speckle(c, w, h, r, 12); } },
  felt: { size: [256, 256], tile: [0.4, 0.4], draw(c, w, h, r) {
    fill(c, w, h, '#e9e6e1'); c.lineWidth = 1;
    for (let i = 0; i < 1500; i++) { const x = r() * w, y = r() * h, a = r() * TAU, l = 4 + r() * 10; c.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,.55)' : 'rgba(70,60,55,.22)'; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + cos(a) * l, y + sin(a) * l, x + cos(a + 1) * l * 1.6, y + sin(a + 1) * l * 1.6); c.stroke(); }
    speckle(c, w, h, r, 26); } },
  knit: { size: [256, 256], tile: [0.36, 0.36], draw(c, w, h, r) {
    fill(c, w, h, '#8d8880'); c.lineCap = 'round'; c.lineWidth = 9;
    for (let y = -1; y < 13; y++) for (let x = 0; x < 8; x++) { const l = 225 + r() * 30, X = x * 32 + 16, Y = y * 21.33; c.strokeStyle = `rgb(${l},${l},${l})`; line(c, [[X - 10, Y], [X - 2, Y + 16]]); line(c, [[X + 10, Y], [X + 2, Y + 16]]); } } },
  fiber: { size: [256, 256], tile: [0.5, 0.5], draw(c, w, h, r) { fill(c, w, h, '#f6f3ee'); speckle(c, w, h, r, 20); c.strokeStyle = 'rgba(90,70,50,.18)'; for (let i = 0; i < 130; i++) { const x = r() * w, y = r() * h; line(c, [[x, y], [x + r() * 12 - 6, y + r() * 12 - 6]]); } } },
  ply: { size: [256, 128], tile: [0.6, 0.1], draw(c, w, h, r) {
    ['#dcb984', '#a87443', '#e4c593', '#a06c3d', '#dcb57c'].forEach((col, i) => { c.fillStyle = col; c.fillRect(0, (i * h) / 5, w, h / 5 + 1); });
    c.fillStyle = 'rgba(70,40,15,.35)'; for (let i = 0; i < 380; i++) c.fillRect(r() * w, r() * h, 1 + r() * 5, 1); for (let i = 1; i < 5; i++) c.fillRect(0, (i * h) / 5 - 1, w, 2); speckle(c, w, h, r, 22); } },
  plyface: { size: [512, 512], tile: [1.2, 1.2], draw(c, w, h, r) { fill(c, w, h, '#ddbc88'); grain(c, w, h, r, 110, '#8a5a2c', 0.32); c.fillStyle = '#b98a52'; oval(c, 150, 200, 22, 9); oval(c, 380, 400, 17, 8); speckle(c, w, h, r, 12); } },
  spines: { size: [1024, 256], tile: [1, 1], draw(c, w, h, r) {
    SPINES.forEach((col, i) => {
      const dark = [5, 10, 15, 2].includes(i), ink = dark ? '#7a2a22' : '#f2d58a'; c.save(); c.translate(i * 64, 0); fill(c, 64, h, col); c.fillStyle = ink;
      if (i % 3 === 0) { c.fillRect(0, 28, 64, 7); c.fillRect(0, 40, 64, 3); c.fillRect(0, 196, 64, 7); }
      if (i % 3 === 1) { c.fillRect(8, 30, 48, 62); c.fillStyle = col; c.fillRect(16, 42, 32, 7); c.fillRect(16, 56, 32, 7); c.fillRect(16, 70, 22, 7); }
      if (i % 3 === 2) { for (let k = 0; k < 5; k++) c.fillRect(0, 34 + k * 38, 64, 3); oval(c, 32, 90, 11, 11); }
      if (i % 3 !== 1) for (let k = 0; k < 3; k++) c.fillRect(20 + k * 10, 62, 5, 60 + r() * 50);
      c.restore(); }); speckle(c, w, h, r, 14); } },
  prints: { size: [1024, 1024], tile: [1, 1], draw(c, w, h, r) { Object.values(PRINTS).forEach((p, i) => { c.save(); c.translate((i % 4) * 256, floor(i / 4) * 256); c.beginPath(); c.rect(0, 0, 256, 256); c.clip(); p(c, r); c.restore(); }); speckle(c, w, h, r, 10); } },
  wallFern: { size: [1024, 1024], tile: [0.92, 0.92], draw(c, w, h, r) {
    fill(c, w, h, '#1d4d3e');
    for (const [x, y, s, a] of [[256, 256, 170, 0.25], [768, 768, 170, 0.25], [768, 236, 140, -0.5], [256, 748, 140, -0.5]]) wrapped(c, w, h, x, y, () => { c.rotate(a); sprig(c, s, a > 0 ? '#5f9a6e' : '#37745a', '#e2a63a'); });
    c.fillStyle = '#e9d9a6'; for (const [x, y] of [[512, 30], [0, 512], [512, 540], [20, 20]]) wrapped(c, w, h, x, y, () => { for (let i = 0; i < 5; i++) oval(c, cos((i / 5) * TAU) * 13, sin((i / 5) * TAU) * 13, 9, 9); });
    c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(0, 0, 3, h); speckle(c, w, h, r, 16); } },
  // The lower part is glazed tile and the upper part lemon paper; one copy covers the wall's full height.
  wallLemon: { size: [512, 1024], tile: [1.35, 2.7], draw(c, w, h, r) {
    fill(c, w, h, '#f3e6c3');
    for (let y = 0; y < 5; y++) for (let x = 0; x < 4; x++) wrapped(c, w, h * 9, x * 128 + (y % 2 ? 96 : 32), 40 + y * 108, () => { c.rotate((x + y) % 2 ? 0.35 : -0.4); lemon(c, 31); });
    const top = 566, n = 10, s = w / n; c.fillStyle = '#e6dcc4'; c.fillRect(0, top, w, h);
    for (let y = 0; y < 9; y++) for (let x = 0; x < n; x++) {
      const X = x * s + 1.6, Y = top + 6 + y * s, l = 30 + r() * 9; c.fillStyle = y === 0 ? '#e0a526' : `hsl(${220 + r() * 7} 58% ${l}%)`; c.fillRect(X, Y, s - 3.2, s - 3.2);
      if (y && (x + y) % 2) { c.fillStyle = '#efe4c6'; for (let i = 0; i < 4; i++) oval(c, X + 24 + cos((i * PI) / 2 + PI / 4) * 10, Y + 24 + sin((i * PI) / 2 + PI / 4) * 10, 9, 4, (i * PI) / 2 + PI / 4); c.fillStyle = '#e0a526'; oval(c, X + 24, Y + 24, 3.5, 3.5); }
      c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(X, Y, s - 3.2, 3);
    }
    speckle(c, w, h, r, 10); } },
  wallPlum: { size: [1024, 512], tile: [1.6, 0.8], draw(c, w, h, r) { boards(c, w, h, r, 5, ['#6d3254', '#74375a', '#672e50', '#6a3557'], '#2e1222'); c.fillStyle = 'rgba(225,190,150,.35)'; for (let i = 0; i < 60; i++) c.fillRect(r() * w, floor(r() * 5) * (h / 5) + 3, 8 + r() * 34, 2 + r() * 2); speckle(c, w, h, r, 12); } },
  floorOak: { size: [1024, 1024], tile: [2, 2], draw(c, w, h, r) { boards(c, w, h, r, 14, ['#9a5f34', '#a86a3a', '#8c5530', '#b27644', '#965a30'], '#3d2212'); speckle(c, w, h, r, 14); } },
  floorPine: { size: [1024, 1024], tile: [2.4, 2.4], draw(c, w, h, r) {
    boards(c, w, h, r, 10, ['#cf9a55', '#d8a662', '#c58f4c', '#dcae6d'], '#5b3a1c');
    for (let i = 0; i < 46; i++) { c.fillStyle = ['#c9402c', '#27489a', '#efe1bd', '#2e6b4c'][i % 4]; oval(c, 200 + r() * 300, 300 + r() * 260, 1.5 + r() * 5, 1.5 + r() * 4); } speckle(c, w, h, r, 14); } },
  floorCheck: { size: [512, 512], tile: [0.6, 0.6], draw(c, w, h, r) {
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { c.fillStyle = (x + y) % 2 ? '#24564a' : '#efe0ba'; c.fillRect(x * 256, y * 256, 256, 256); c.save(); c.beginPath(); c.rect(x * 256, y * 256, 256, 256); c.clip(); grain(c, w, h, r, 40, (x + y) % 2 ? '#a7cdb8' : '#8a6a3a', 0.22); c.restore(); c.strokeStyle = 'rgba(30,25,15,.5)'; c.lineWidth = 3; c.strokeRect(x * 256, y * 256, 256, 256); }
    speckle(c, w, h, r, 12); } },
  gingham: { size: [256, 256], tile: [0.2, 0.2], draw(c, w, h, r) { fill(c, w, h, '#f8efdb'); c.fillStyle = 'rgba(200,45,30,.62)'; for (let i = 0; i < 4; i++) { c.fillRect(i * 64, 0, 32, h); c.fillRect(0, i * 64, w, 32); } speckle(c, w, h, r, 24); } },
  ticking: { size: [256, 256], tile: [0.16, 0.16], draw(c, w, h, r) { fill(c, w, h, '#f6eeda'); c.fillStyle = '#2f55a5'; for (let i = 0; i < 4; i++) { c.fillRect(0, i * 64, w, 26); c.fillRect(0, i * 64 + 34, w, 5); } speckle(c, w, h, r, 24); } },
  rugPlum: { size: [1024, 720], tile: [1, 1], draw: (c, w, h, r) => rug(c, w, h, r, ['#7a2348', '#e0a02c', '#efe0b8', '#1e3f6b', '#c9402c']) },
  rugRunner: { size: [1024, 340], tile: [1, 1], draw(c, w, h, r) {
    const p = ['#efe1bd', '#c9402c', '#efe1bd', '#27489a', '#e0a526', '#27489a']; let i = 0;
    for (let x = 0; x < w; i++) { const s = [46, 22, 12, 60, 14, 22][i % 6]; c.fillStyle = p[i % 6]; c.fillRect(x, 0, s, h); x += s; }
    c.globalAlpha = 0.2; c.strokeStyle = '#000'; for (let y = 0; y < h; y += 5) line(c, [[0, y], [w, y]]); c.globalAlpha = 1; speckle(c, w, h, r, 34); } },
  rugBraid: { size: [1024, 1024], tile: [1, 1], draw(c, w, h, r) {
    fill(c, w, h, '#27489a'); const p = ['#27489a', '#efe1bd', '#e0a526', '#2e6b5c', '#c9402c', '#efe1bd', '#1d2f55']; c.lineCap = 'round';
    for (let i = 0; i < 17; i++) { const R = 498 - i * 30; if (R < 8) break; for (let a = 0, n = max(6, floor(R / 4.5)); a < n; a++) { const t = (a / n) * TAU, l = (r() - 0.5) * 24; c.strokeStyle = p[(floor(i / 2) + (a % 5 === 0 ? 1 : 0)) % 7]; c.lineWidth = 23; line(c, [[512 + cos(t) * (R - 8), 512 + sin(t) * (R - 8)], [512 + cos(t + 14 / R) * (R + 6), 512 + sin(t + 14 / R) * (R + 6)]]); c.globalAlpha = 0.18 + l * 0.004; c.strokeStyle = '#120a10'; c.lineWidth = 3; line(c, [[512 + cos(t) * (R - 14), 512 + sin(t) * (R - 14)], [512 + cos(t + 14 / R) * (R + 12), 512 + sin(t + 14 / R) * (R + 12)]]); c.globalAlpha = 1; } }
    speckle(c, w, h, r, 30); } },
  rain: { size: [512, 512], tile: [1, 1], draw(c, w, h, r) {
    fill(c, w, h, 'rgba(190,215,225,.16)');
    for (let i = 0; i < 90; i++) { const x = r() * w, y = r() * h, s = 2 + r() * 5; c.fillStyle = 'rgba(240,250,255,.75)'; oval(c, x, y, s, s * 1.25); if (r() < 0.35) { c.fillStyle = 'rgba(230,245,255,.3)'; c.fillRect(x - s * 0.4, y - 40 - r() * 60, s * 0.8, 40 + r() * 60); } } } },
};

export const texture = (name) => (typeof document === 'undefined' ? null : memo(`tex:${name}`, () => {
  const { size: [w, h], tile, draw } = TEXTURES[name];
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d', { willReadFrequently: true }), w, h, rng(name.length * 31 + name.charCodeAt(name.length - 1)));
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.repeat.set(1 / tile[0], 1 / tile[1]);
  return t;
}));

// ---------- materials ----------

const SURFACES = {
  wood: { map: 'grain', bump: 0.5, roughness: 0.74 },
  paint: { map: 'brush', bump: 0.45, roughness: 0.6 },
  cloth: { map: 'linen', bump: 0.8, roughness: 0.95 },
  felt: { map: 'felt', bump: 0.8, roughness: 1 },
  knit: { map: 'knit', bump: 1.6, roughness: 1 },
  paper: { map: 'fiber', bump: 0.6, roughness: 0.92 },
  glaze: { roughness: 0.3 },
  metal: { roughness: 0.42, metalness: 0.45 },
  glass: { roughness: 0.12, transparent: true, opacity: 0.2, depthWrite: false },
  water: { roughness: 0.06, transparent: true, opacity: 0.5, depthWrite: false },
  rainGlass: { map: 'rain', roughness: 0.15, transparent: true, depthWrite: false },
  ply: { map: 'ply', roughness: 0.85 },
  plyface: { map: 'plyface', bump: 0.8, roughness: 0.85 },
};
export const material = (name) => memo(`mat:${name}`, () => {
  const { map, bump, ...rest } = SURFACES[name] ?? { map: name, bump: 1, roughness: 0.9 };
  const t = map ? texture(map) : null;
  return new THREE.MeshStandardMaterial({ name, vertexColors: true, map: t, ...(bump && t ? { bumpMap: t, bumpScale: bump } : {}), ...rest });
});

// A lamp's own material, so that each lamp can be switched separately.
export function glow(color, strength = 1) {
  const m = new THREE.MeshStandardMaterial({ name: 'glow', vertexColors: true, roughness: 0.8, map: texture('fiber'), emissive: color, emissiveIntensity: strength });
  return { material: m, setLit: (on) => { m.emissiveIntensity = on ? strength : 0; } };
}

// ---------- shapes: sizes in meters, base at y = 0 unless noted ----------

function geometry(pos, nor, uv, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

// A box with eased edges; the texture runs along its longest side, like cut wood.
export function box([w, h, d], r = 0.008, s = 1) {
  r = min(r, w / 2.05, h / 2.05, d / 2.05);
  const n = r > 0 ? 2 * s + 1 : 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, half = [w / 2 - r, h / 2 - r, d / 2 - r], size = [w, h, d];
  const inner = r > 0 ? 0.5 / n : 0.5, perFace = (n + 1) ** 2;
  for (let i = 0; i < P.count; i++) {
    const p = [P.getX(i), P.getY(i), P.getZ(i)];
    if (r > 0) {
      const e = p.map((v) => (abs(v) > inner + 1e-6 ? sign(v) * (abs(v) - inner) : 0)), l = hypot(...e);
      N.setXYZ(i, e[0] / l, e[1] / l, e[2] / l);
      P.setXYZ(i, ...p.map((v, k) => sign(v) * half[k] + (e[k] / l) * r));
    } else P.setXYZ(i, p[0] * w, p[1] * h, p[2] * d);
    const axis = floor(i / perFace / 2), [a, b] = [0, 1, 2].filter((k) => k !== axis).sort((x, y) => size[y] - size[x]);
    U.setXY(i, P.getComponent(i, a) + axis * 0.37, P.getComponent(i, b));
  }
  g.clearGroups(); g.translate(0, h / 2, 0); g.userData.wear = r > 0 && r < 0.022;
  return g;
}

export function lathe(profile, seg = 20) {
  const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(max(x, 0), y)), seg);
  const R = max(...profile.map((p) => p[0])), U = g.attributes.uv; let len = 0;
  for (let i = 1; i < profile.length; i++) len += hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]);
  for (let i = 0; i < U.count; i++) U.setXY(i, U.getY(i) * len, U.getX(i) * TAU * R);
  return g;
}

export function rod(r0, r1, h, seg = 16) {
  const b = min(0.006, h / 4, max(r0, r1) / 3), a = max(r0 - b, 0), c = max(r1 - b, 0);
  return lathe([[0, 0], [a * 0.8, 0], [a, 0], [r0, b], [r1, h - b], [c, h], [c * 0.8, h], [0, h]], seg);
}

export function ball(rx, ry = rx, rz = rx, seg = 16) {
  const g = new THREE.SphereGeometry(1, seg, max(6, floor(seg * 0.7))); g.scale(rx, ry, rz);
  const U = g.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * TAU * rx, U.getY(i) * PI * ry);
  return g;
}

// A surface with real thickness; fn(u, v) gives [x, y, z]. Cloth, leaves, paper and hills.
export function sheet(nu, nv, fn, t = 0.006, [su, sv] = [1, 1]) {
  const P = [], pos = [], nor = [], uv = [], index = [], at = (i, j) => j * (nu + 1) + i, n = (nu + 1) * (nv + 1);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(new THREE.Vector3(...fn(i / nu, j / nv)));
  for (const side of [1, -1]) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const du = P[at(min(i + 1, nu), j)].clone().sub(P[at(max(i - 1, 0), j)]), dv = P[at(i, min(j + 1, nv))].clone().sub(P[at(i, max(j - 1, 0))]);
    const N = du.cross(dv); if (N.lengthSq() < 1e-14) N.set(0, 1, 0); N.normalize().multiplyScalar(side);
    const p = P[at(i, j)]; pos.push(p.x + (N.x * t) / 2, p.y + (N.y * t) / 2, p.z + (N.z * t) / 2); nor.push(N.x, N.y, N.z); uv.push((i / nu) * su, (j / nv) * sv);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    index.push(a, b, c, a, c, d, a + n, c + n, b + n, a + n, d + n, c + n);
  }
  const rim = [];
  for (let i = 0; i < nu; i++) rim.push(at(i, 0)); for (let j = 0; j < nv; j++) rim.push(at(nu, j));
  for (let i = nu; i > 0; i--) rim.push(at(i, nv)); for (let j = nv; j > 0; j--) rim.push(at(0, j));
  // The cut edge has its own points, so that it shades crisply and its texture is not smeared.
  const N = new THREE.Vector3(), first = pos.length / 3; let run = 0;
  for (let i = 0; i <= rim.length; i++) {
    const a = rim[i % rim.length], before = P[rim[(i + rim.length - 1) % rim.length]], after = P[rim[(i + 1) % rim.length]];
    N.set(nor[a * 3], nor[a * 3 + 1], nor[a * 3 + 2]).cross(after.clone().sub(before)).normalize().negate(); if (!N.lengthSq()) N.set(0, 1, 0);
    for (const [k, v] of [[a, 0], [a + n, t]]) { pos.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); nor.push(N.x, N.y, N.z); uv.push(run, v); }
    run += P[a].distanceTo(after); const q = first + i * 2; if (i < rim.length) index.push(q, q + 1, q + 3, q, q + 3, q + 2);
  }
  return geometry(pos, nor, uv, index);
}

// A stuffed cushion with a seam around the middle.
export function pad([w, h, d], n = 10) {
  const half = (s) => sheet(n, n, (u, v) => {
    const x = u * 2 - 1, z = (v * 2 - 1) * s, e = ((1 - x ** 4) * (1 - z ** 4)) ** 0.45;
    return [(x * w * (1 - 0.07 * z * z)) / 2, h / 2 + (s * -e * h) / 2, (z * d * (1 - 0.07 * x * x)) / 2];
  }, 0.004, [w, d]);
  return mergeGeometries([half(1), half(-1)]);
}

// A round shape swept along a curve with a changing radius: limbs, wires, handles, cats.
export function limb(points, radii, seg = 20, around = 10) {
  if (typeof radii === 'number') radii = [radii, radii];
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), F = curve.computeFrenetFrames(seg, false), len = curve.getLength();
  const pos = [], nor = [], uv = [], index = [], rings = [];
  for (let i = 0; i <= seg; i++) { const t = (i / seg) * (radii.length - 1), k = min(floor(t), radii.length - 2), f = t - k; rings.push([i, radii[k] + (radii[k + 1] - radii[k]) * f * f * (3 - 2 * f)]); }
  rings.unshift([0, 0]); rings.push([seg, 0]);
  rings.forEach(([i, r], j) => {
    const p = curve.getPointAt(i / seg), end = j === 0 ? -1 : j === rings.length - 1 ? 1 : 0;
    for (let k = 0; k <= around; k++) {
      const a = (k / around) * TAU, n = F.normals[i].clone().multiplyScalar(cos(a)).addScaledVector(F.binormals[i], sin(a));
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r); if (end) n.copy(F.tangents[i]).multiplyScalar(end); nor.push(n.x, n.y, n.z); uv.push((i / seg) * len, (k / around) * TAU * 0.05);
    }
  });
  for (let j = 0; j < rings.length - 1; j++) for (let k = 0; k < around; k++) { const a = j * (around + 1) + k, b = a + around + 1; index.push(a, b + 1, b, a, a + 1, b + 1); }
  return geometry(pos, nor, uv, index);
}

// A fretsaw cut: an outline in x and y with a thickness along z, centered on z = 0.
export function cutout(points, depth, bevel = 0.004, curved = false) {
  const V = points.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(curved ? new THREE.SplineCurve([...V, V[0]]).getPoints(points.length * 5).slice(0, -1) : V);
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 10 });
  g.translate(0, 0, -depth / 2 + bevel); g.clearGroups();
  return g;
}

// Stretches one picture over a shape, seen from the front (z) or from above (y).
export function planar(g, axis = 'z', cell = [0, 0, 1, 1]) {
  g.computeBoundingBox(); const { min: a, max: b } = g.boundingBox, P = g.attributes.position, U = g.attributes.uv;
  for (let i = 0; i < P.count; i++) {
    const u = (P.getX(i) - a.x) / (b.x - a.x), v = axis === 'z' ? (P.getY(i) - a.y) / (b.y - a.y) : (b.z - P.getZ(i)) / (b.z - a.z);
    U.setXY(i, cell[0] + (0.01 + u * 0.98) * cell[2], cell[1] + (0.01 + v * 0.98) * cell[3]);
  }
  g.userData.fixed = true;
  return g;
}
const cellOf = (name) => { const i = Object.keys(PRINTS).indexOf(name); return [(i % 4) / 4, 0.75 - floor(i / 4) / 4, 0.25, 0.25]; };

// ---------- assembly ----------

const BARE = new THREE.Color('#e8cfa2'), tint = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), T = new THREE.Vector3();
const compose = (m, p, r, s) => m.compose(T.set(...p), Q.setFromEuler(E.set(...r)), typeof s === 'number' ? S.setScalar(s) : S.set(...s));
const O = [0, 0, 0];

export class Kit {
  constructor(seed = 1) { this.rnd = rng(seed); this.parts = new Map(); this.frame = new THREE.Matrix4(); }

  // Everything added inside fn is placed relative to this spot.
  at(pos, rot, fn, scale = 1) {
    const before = this.frame.clone(); this.frame.multiply(compose(M, pos ?? O, rot ?? O, scale)); fn(this); this.frame.copy(before);
    return this;
  }

  add(g, mat, color = '#fff', pos = O, rot = O, scale = 1) {
    const { rnd } = this, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, n = P.count, C = new Float32Array(n * 3);
    const shade = 0.95 + rnd() * 0.1, worn = g.userData.wear && (mat === 'paint' || mat === 'wood') ? (mat === 'paint' ? 0.42 : 0.25) : 0, ou = rnd() * 7, ov = rnd() * 7, fixed = g.userData.fixed;
    for (let i = 0; i < n; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      if (i === 0 || typeof color === 'function') tint.set(typeof color === 'function' ? color(x, y, z) : color).multiplyScalar(shade);
      let { r, g: gr, b } = tint;
      if (worn && max(abs(N.getX(i)), abs(N.getY(i)), abs(N.getZ(i))) < 0.95) {
        // The same spot must get the same wear on every face that meets there.
        const w = worn * abs(sin(x * 91.7 + y * 57.3 + z * 73.1)); r += (BARE.r - r) * w; gr += (BARE.g - gr) * w; b += (BARE.b - b) * w;
      }
      C[i * 3] = r; C[i * 3 + 1] = gr; C[i * 3 + 2] = b;
      if (!fixed) U.setXY(i, U.getX(i) + ou, U.getY(i) + ov);
    }
    g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    if (!g.index) g.setIndex([...Array(n).keys()]);
    g.applyMatrix4(compose(M, pos, rot, scale).premultiply(this.frame));
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    return this;
  }

  box(size, mat, color, pos, rot, r, s) { return this.add(box(size, r, s), mat, color, pos, rot); }
  soft(size, mat, color, pos, rot, r = 0.05) { return this.add(box(size, r, 3), mat, color, pos, rot); }
  rod(r0, r1, h, mat, color, pos, rot, seg) { return this.add(rod(r0, r1, h, seg), mat, color, pos, rot); }
  lathe(profile, mat, color, pos, rot, seg, scale) { return this.add(lathe(profile, seg), mat, color, pos, rot, scale); }
  ball(r, mat, color, pos, rot, seg) { return this.add(ball(...[r].flat(), ...(Array.isArray(r) ? [seg] : [r, r, seg])), mat, color, pos, rot); }
  pad(size, mat, color, pos, rot) { return this.add(pad(size), mat, color, pos, rot); }
  limb(points, radii, mat, color, pos, rot, seg, around) { return this.add(limb(points, radii, seg, around), mat, color, pos, rot); }
  sheet(n, fn, t, uv, mat, color, pos, rot) { return this.add(sheet(...n, fn, t, uv), mat, color, pos, rot); }
  cutout(points, depth, mat, color, pos, rot, curved) { return this.add(cutout(points, depth, undefined, curved), mat, color, pos, rot); }
  print(name, [w, h, t = 0.006], pos, rot, color) { return this.add(planar(box([w, h, t], 0.002), 'z', cellOf(name)), 'prints', color, pos, rot); }
  dial(name, r, pos, rot) { return this.add(planar(new THREE.CircleGeometry(r, 28), 'z', cellOf(name)), 'prints', '#fff', pos, rot); }

  build(name = '', { ground = false } = {}) {
    const group = new THREE.Group(); group.name = name;
    let low = Infinity;
    for (const [key, list] of this.parts) {
      const g = mergeGeometries(list), mat = typeof key === 'string' ? material(key) : key;
      g.computeBoundingBox(); low = min(low, g.boundingBox.min.y);
      const mesh = new THREE.Mesh(g, mat); mesh.name = `${name}:${mat.name}`; mesh.castShadow = !mat.transparent; mesh.receiveShadow = true;
      group.add(mesh);
    }
    if (ground) for (const m of group.children) m.geometry.translate(0, -low, 0);
    return group;
  }
}

// A flat board with real holes. Its face is the z = 0 plane looking along +z, its thickness goes behind.
export function board(outline, holes, thickness, faceMat) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const o of holes) {
    const p = new THREE.Path();
    if (o.r) p.absarc(o.x, o.y, o.r, 0, TAU, true);
    else p.setFromPoints([[-1, 0], [-1, 1], [1, 1], [1, 0]].map(([sx, sy]) => new THREE.Vector2(o.x + (sx * o.w) / 2, o.y + sy * o.h)));
    shape.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 24 });
  g.translate(0, 0, -thickness);
  const P = g.attributes.position, U = g.attributes.uv, [caps, sides] = g.groups;
  // Extrusion writes the back cap first, then the front cap, then the cut edges.
  for (let i = 0; i < P.count; i++) i < caps.count ? U.setXY(i, P.getX(i), P.getY(i)) : U.setXY(i, P.getX(i) + P.getY(i), (P.getZ(i) / thickness) * 0.1);
  g.clearGroups(); g.addGroup(0, caps.count / 2, 1); g.addGroup(caps.count / 2, caps.count / 2, 0); g.addGroup(sides.start, sides.count, 2);
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(P.count * 3).fill(1), 3));
  const mesh = new THREE.Mesh(g, [faceMat, 'plyface', 'ply'].map(material)); mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
