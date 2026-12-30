// All sound is made here, in code: no audio files. Each take is computed once into a buffer, then played with small changes.
// One world: a small wooden box on a workbench, heard from a hand's width away.
export const RATE = 44100;

// ---- Building blocks: plain arrays, no audio context needed -------------------------------------------------------
export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const normal = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const between = (r, a, b) => a + (b - a) * r();
const samples = seconds => Math.round(seconds * RATE);
const noise = (r, n) => Float32Array.from({ length: n }, () => r() * 2 - 1);
const db = x => 10 ** (x / 20);

function filter(x, type, hz, q = 0.707) {
  const w = 2 * Math.PI * Math.min(hz / RATE, 0.49), c = Math.cos(w), a = Math.sin(w) / (2 * q), k = 1 + a;
  const [b0, b1] = type === 'low' ? [(1 - c) / 2, 1 - c] : type === 'high' ? [(1 + c) / 2, -1 - c] : [a, 0];
  const b2 = type === 'band' ? -a : b0, y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - a) * y2) / k;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
const energy = x => x.reduce((s, v) => s + v * v, 0);
function add(out, x, at = 0, gain = 1) {
  const from = samples(at);
  for (let i = 0; i < x.length && from + i < out.length; i++) out[from + i] += x[i] * gain;
  return out;
}
const unit = x => { const g = 1 / Math.sqrt(energy(x) + 1e-12); return x.map(v => v * g); };
// Straight lines between [x, y] points
function line(points, x) {
  let i = 1;
  while (i < points.length - 1 && x > points[i][0]) i++;
  const [x0, y0] = points[i - 1], [x1, y1] = points[i];
  return y0 + (y1 - y0) * Math.max(0, Math.min(1, (x - x0) / (x1 - x0)));
}

// Level (dB) and time to fall 20 dB (s) at each frequency. Real hits are dark, and their highs fade instead of ticking.
const HZ = [120, 450, 1400, 3500, 6700, 12000];
const MATERIAL = {
  wood: { level: [-9, -3, -14, -31, -40, -50], fall: [0.075, 0.085, 0.075, 0.062, 0.05, 0.04], sing: 0.5 },
  board: { level: [-3, -5, -19, -34, -44, -54], fall: [0.12, 0.1, 0.08, 0.06, 0.05, 0.04], sing: 0.45 },
  cloth: { level: [-3, -5, -17, -30, -42, -54], fall: [0.06, 0.05, 0.05, 0.05, 0.05, 0.04], sing: 0.1 },
  card: { level: [-9, -4, -8, -18, -28, -40], fall: [0.05, 0.055, 0.055, 0.05, 0.045, 0.04], sing: 0.15 },
  latch: { level: [-13, -5, -5, -17, -31, -44], fall: [0.05, 0.06, 0.07, 0.06, 0.05, 0.04], sing: 0.55 },
};
// Something small touches something. `size` 1 is a matchbox, `soft` is the length of the contact in ms, `thing` keeps the same object the same.
function hit(r, material, { size = 1, soft = 1, thing = 1, length = 1 } = {}) {
  const { level, fall, sing } = MATERIAL[material], shift = size ** -0.6, last = size ** 0.4 * length;
  const n = samples(Math.max(...fall) * 3 * last), rise = soft / 1000 * RATE;
  const levelAt = f => line(HZ.map((h, i) => [Math.log(h * shift), level[i]]), Math.log(f));
  const fallAt = f => line(HZ.map((h, i) => [Math.log(h * shift), fall[i] * last]), Math.log(f));
  const ring = new Float32Array(n), own = random(thing * 7919), lowest = 260 * shift * between(own, 0.88, 1.14);
  for (let k = 0; k < 34; k++) {
    const f = lowest * (1 + k * 0.43) * Math.exp(normal(own) * 0.15 * Math.min(1, k / 3)), drop = fallAt(f) * between(own, 0.6, 1.4);
    if (f > 9000) continue;
    for (const g of [f, f * (1 + between(own, 0.002, 0.012))]) { // near pairs beat, as real wood does
      const level = normal(r) * db(levelAt(g)), w = 2 * Math.PI * g / RATE, d = 10 ** (-1 / (drop * RATE)), c = 2 * d * Math.cos(w), dd = d * d;
      let y1 = 0, y2 = -Math.sin(w) / d;
      for (let i = 0; i < n; i++) { const y = c * y1 - dd * y2; y2 = y1; y1 = y; ring[i] += level * y; }
    }
  }
  const grain = new Float32Array(n), source = noise(r, n), rough = filter(noise(r, n), 'low', 160);
  for (let i = 0; i < n; i++) source[i] *= Math.exp(rough[i] * 9);
  HZ.forEach((h, k) => {
    const f = Math.min(h * shift, 15000), band = filter(filter(source, 'band', f, 0.8), 'band', f, 0.8), drop = fall[k] * last * between(r, 0.8, 1.25);
    for (let i = 0; i < n; i++) band[i] *= 10 ** (-i / RATE / drop);
    add(grain, unit(band), 0, db(level[k]));
  });
  const out = add(add(new Float32Array(n), unit(ring), 0, sing), unit(grain), 0, 1 - sing);
  for (let i = 0; i < n; i++) out[i] *= 1 + 1.6 * Math.exp(-i / RATE / 0.007); // the touch itself, before the ringing
  for (let i = 0; i < rise && i < n; i++) out[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / rise);
  return unit(filter(out, 'low', 9000 / soft ** 0.7));
}
// Something slides over something: rough noise and tiny catches, colored by the object that carries them.
// `path` is [seconds, center Hz, level]; `body` are the frequencies the object answers with.
function slide(r, path, { width = 0.8, rough = 6, catches = 0, body = [], ring = 0.5 } = {}) {
  const n = samples(path.at(-1)[0]), x = noise(r, n), flutter = filter(noise(r, n), 'low', 45), out = new Float32Array(n);
  const hz = path.map(([t, f]) => [t, Math.log(f)]), level = path.map(([t, , l]) => [t, l]);
  let l1 = 0, b1 = 0, l2 = 0, b2 = 0, f = 0, g = 0;
  for (let i = 0; i < n; i++) {
    if (i % 32 === 0) f = 2 * Math.sin(Math.PI * Math.exp(line(hz, i / RATE)) / RATE);
    g = line(level, i / RATE);
    let v = x[i] * Math.exp(flutter[i] * rough);
    if (r() < catches / RATE) v += normal(r) * 14;
    l1 += f * b1; b1 += f * (v * g - l1 - b1 / width);
    l2 += f * b2; b2 += f * (b1 - l2 - b2 / width);
    out[i] = b2;
  }
  if (body.length) {
    const sum = new Float32Array(n);
    for (const h of body) add(sum, unit(filter(out, 'band', h * between(r, 0.97, 1.03), 7)), 0, (h / body[0]) ** -0.6);
    return unit(add(add(new Float32Array(n), unit(out), 0, 1 - ring), unit(sum), 0, ring));
  }
  return unit(out);
}
// A thin wooden bar, tuned
function bar(r, hz, seconds, soft = 5) {
  const out = new Float32Array(samples(seconds));
  for (const [ratio, level, last] of [[1, 1, 1], [1.0018, 0.45, 0.9], [3.93, 0.13, 0.3], [9.2, 0.025, 0.12]]) {
    const w = 2 * Math.PI * hz * ratio / RATE, gain = level * between(r, 0.8, 1.2), drop = seconds * last / 2.6, phase = r() * 6.28;
    for (let i = 0; i < Math.min(out.length, samples(drop * 4)); i++) out[i] += gain * Math.sin(w * i + phase) * 10 ** (-i / RATE / drop) * Math.min(1, i / RATE / soft * 1000) ** 2;
  }
  return add(unit(out), hit(r, 'wood', { size: 0.8, soft: 3 }), 0, 0.12);
}
// The warm breath of a tiny bulb: low, slightly unsteady tones. `bend` is where the pitch goes.
function glow(r, tones, seconds, rise, bend) {
  const out = new Float32Array(samples(seconds));
  for (const [hz, level] of tones) {
    const wobble = between(r, 3, 6), start = r() * 6.28;
    let phase = r() * 6.28;
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE, u = t / seconds;
      phase += 2 * Math.PI * hz * bend ** u / RATE;
      out[i] += level * Math.sin(phase) * (1 - Math.exp(-t / rise)) * (1 - u) ** 2.5 * (1 + 0.15 * Math.sin(wobble * 6.28 * t + start));
    }
  }
  return unit(out);
}
const reverse = x => x.slice().reverse();
const thing = r => 1 + Math.floor(r() * 5);

// ---- The sounds ---------------------------------------------------------------------------------------------------
// level: loudness in LUFS at strength 0.5. takes: how many different ones. sway: how far the pitch of each play may move.
const D = 293.66, A = 440;
export const SOUNDS = {
  lift: { level: -33, takes: 6, sway: 0.06, make(r, o) {
    add(o, slide(r, [[0, 900, 0], [0.012, 1100, 1], [0.05, 1700, 0.5], [0.09, 2100, 0]], { catches: 160, body: [620, 1050, 1730] }), 0, 0.55);
    add(o, hit(r, 'wood', { size: 0.42, soft: 1.8, thing: thing(r), length: 0.8 }), between(r, 0.022, 0.034), 0.8);
  }, seconds: 0.26 },
  place: { level: -30, takes: 8, sway: 0.05, make(r, o) {
    const piece = thing(r);
    add(o, hit(r, 'wood', { size: 0.55, soft: 1, thing: piece }), 0, 1);
    add(o, hit(r, 'board', { size: 1.5, soft: 2.5, thing: 21 }), 0.001, 0.6);
    add(o, hit(r, 'wood', { size: 0.5, soft: 1.4, thing: piece }), between(r, 0.045, 0.075), between(r, 0.16, 0.3));
  }, seconds: 0.36 },
  'place-soft': { level: -31, takes: 6, sway: 0.05, make(r, o) {
    add(o, hit(r, 'cloth', { size: 0.8, soft: 6 }), 0, 1);
    add(o, hit(r, 'board', { size: 1.1, soft: 7, thing: 22 }), 0.002, 0.45);
    add(o, slide(r, [[0, 1500, 0], [0.03, 1300, 1], [0.13, 800, 0]], { rough: 9 }), 0.012, 0.16);
  }, seconds: 0.3 },
  'lamp-on': { level: -31, takes: 5, sway: 0.02, make(r, o) {
    add(o, hit(r, 'latch', { size: 0.6, soft: 1.2, thing: 31, length: 0.7 }), 0, 0.5);
    add(o, hit(r, 'latch', { size: 0.55, soft: 1.3, thing: 32, length: 0.7 }), between(r, 0.015, 0.022), 0.8);
    add(o, glow(r, [[D, 1], [A, 0.6], [D * 2, 0.35], [D * 3, 0.1]], 0.6, 0.05, 1.012), 0.025, 0.75);
  }, seconds: 0.66 },
  'lamp-off': { level: -32, takes: 5, sway: 0.02, make(r, o) {
    add(o, hit(r, 'latch', { size: 0.5, soft: 1.1, thing: 32, length: 0.7 }), 0, 0.55);
    add(o, hit(r, 'latch', { size: 0.75, soft: 1.4, thing: 31, length: 0.8 }), between(r, 0.013, 0.019), 0.8);
    add(o, glow(r, [[D, 1], [A, 0.4], [D * 2, 0.12]], 0.32, 0.012, 0.88), 0.012, 0.5);
  }, seconds: 0.4 },
  detent: { level: -39, takes: 12, sway: 0.06, make(r, o) {
    add(o, hit(r, 'wood', { size: between(r, 0.34, 0.42), soft: 1.8, thing: thing(r) + 40, length: 0.62 }), 0, 1);
    add(o, hit(r, 'board', { size: 0.9, soft: 3, thing: 21, length: 0.5 }), 0.001, 0.35);
  }, seconds: 0.13 },
  wall: { level: -30, takes: 5, sway: 0.05, make(r, o) {
    const end = between(r, 0.27, 0.34);
    add(o, slide(r, [[0, 520, 0], [0.05, 700, 0.7], [end * 0.7, 980, 1], [end, 820, 0.25], [end + 0.03, 700, 0]], { rough: 9, catches: 90, body: [310, 505, 790, 1240], ring: 0.55 }), 0, 1);
    add(o, hit(r, 'board', { size: 0.9, soft: 2, thing: 23 }), end, 0.62);
    add(o, hit(r, 'wood', { size: 0.7, soft: 1.6, thing: 24 }), end + 0.002, 0.45);
  }, seconds: 0.72 },
  brush: { level: -35, takes: 7, sway: 0.07, make(r, o) {
    const long = between(r, 0.24, 0.34), peak = long * between(r, 0.3, 0.5);
    add(o, slide(r, [[0, 700, 0], [peak, 1450, 1], [long, 850, 0]], { width: 0.6, rough: 6, catches: 400 }), 0, 1);
    add(o, slide(r, [[0, 330, 0], [peak * 0.8, 480, 1], [long * 0.9, 350, 0]], { rough: 5 }), 0.01, 0.7);
  }, seconds: 0.38 },
  snap: { level: -22, takes: 4, sway: 0.008, make(r, o) {
    const seat = 0.13;
    add(o, slide(r, [[0, 420, 0], [0.09, 800, 1], [seat, 1000, 0.6], [seat + 0.02, 800, 0]], { rough: 8, catches: 110, body: [290, 470, 760], ring: 0.5 }), 0, 0.3);
    add(o, hit(r, 'board', { size: 1.5, soft: 1.6, thing: 25 }), seat, 1);
    add(o, hit(r, 'wood', { size: 0.8, soft: 0.9, thing: 26 }), seat, 0.8);
    add(o, hit(r, 'wood', { size: 0.5, soft: 1.1, thing: 27 }), seat + between(r, 0.05, 0.07), 0.4);
    [[D, 0.34], [A, 0.26], [D * 2, 0.2], [D * 2.52, 0.11]].forEach(([hz, level], i) => add(o, bar(r, hz, 1.25 - i * 0.12, 9), seat + 0.035 + i * between(r, 0.034, 0.044), level));
  }, seconds: 1.5 },
  paper: { level: -33, takes: 6, sway: 0.06, make(r, o) {
    add(o, slide(r, [[0, 650, 0], [0.03, 1050, 0.9], [0.09, 1550, 0.6], [0.2, 1000, 0]], { width: 0.6, rough: 9, catches: 220, body: [540, 910, 1480], ring: 0.35 }), 0, 1);
    add(o, hit(r, 'card', { size: 0.9, soft: 2.5, thing: thing(r) + 50 }), between(r, 0.1, 0.13), 0.55);
  }, seconds: 0.34 },
  shutter: { level: -30, takes: 4, sway: 0.03, make(r, o) {
    const gap = between(r, 0.085, 0.1);
    add(o, hit(r, 'latch', { size: 0.6, soft: 0.9, thing: 61, length: 0.7 }), 0, 0.75);
    add(o, hit(r, 'wood', { size: 0.9, soft: 1.8, thing: 62 }), 0.004, 0.6);
    add(o, slide(r, [[0, 1500, 0], [0.02, 1900, 1], [gap, 1500, 0]], { rough: 6, catches: 120 }), 0.006, 0.16);
    add(o, hit(r, 'latch', { size: 0.75, soft: 1.1, thing: 63, length: 0.8 }), gap, 0.8);
    add(o, hit(r, 'board', { size: 0.8, soft: 2, thing: 64 }), gap + 0.003, 0.6);
  }, seconds: 0.42 },
  ribbon: { level: -26, takes: 4, sway: 0.008, make(r, o) {
    add(o, slide(r, [[0, 700, 0], [0.12, 1100, 0.8], [0.2, 1700, 1], [0.25, 1800, 0]], { width: 0.7, rough: 4 }), 0, 0.42);
    add(o, hit(r, 'cloth', { size: 0.5, soft: 3 }), 0.235, 0.55);
    add(o, bar(r, A, 0.9, 6), 0.25, 0.5);
    add(o, bar(r, D * 2, 1.1, 6), 0.25 + between(r, 0.105, 0.12), 0.55);
  }, seconds: 1.5 },
  undo: { level: -33, takes: 5, sway: 0.05, make(r, o) {
    const back = reverse(hit(r, 'wood', { size: 0.8, soft: 2, thing: thing(r), length: 0.75 })), at = back.length / RATE;
    add(o, back.map((v, i) => v * Math.min(1, i / 1500)), 0, 0.8);
    add(o, hit(r, 'wood', { size: 0.6, soft: 2.2, thing: 28, length: 0.7 }), at - 0.004, 0.55);
  }, seconds: 0.4 },
  nope: { level: -30, takes: 5, sway: 0.04, make(r, o) {
    for (const [at, size, gain] of [[0, 1.1, 1], [between(r, 0.105, 0.125), 1.45, 0.72]]) {
      add(o, hit(r, 'board', { size, soft: 4, thing: 29, length: 0.8 }), at, gain);
      add(o, hit(r, 'cloth', { size: 0.6, soft: 4 }), at, gain * 0.4);
    }
  }, seconds: 0.42 },
};
// Far-off details of the room tone, not for play()
export const DETAILS = {
  knock: { level: -50, takes: 5, sway: 0.08, make(r, o) {
    add(o, hit(r, 'board', { size: 1.2, soft: 5, thing: thing(r) + 70 }), 0, 1);
    if (r() < 0.6) add(o, hit(r, 'board', { size: 1, soft: 5, thing: thing(r) + 70 }), between(r, 0.16, 0.4), between(r, 0.3, 0.7));
  }, seconds: 0.8 },
  settle: { level: -52, takes: 5, sway: 0.08, make(r, o) {
    let at = 0;
    for (let i = 0, n = 1 + Math.floor(r() * 3); i < n; i++, at += between(r, 0.05, 0.17)) add(o, hit(r, 'wood', { size: 0.9, soft: 3, thing: thing(r) + 80 }), at, between(r, 0.4, 1));
  }, seconds: 0.7 },
  hum: { level: -51, takes: 3, sway: 0.004, make(r, o) {
    const n = o.length, x = glow(r, [[D / 2, 0.5], [A / 2, 1], [D, 0.8], [A, 0.25]], n / RATE, 1.1, 1.003);
    add(o, x);
  }, seconds: 4.5 },
};
const ALL = { ...SOUNDS, ...DETAILS };

// One finished take: no offset, no clicks at the ends, and always the loudness its line above asks for
export function render(name, r = Math.random) {
  const { make, seconds, level } = ALL[name], x = new Float32Array(samples(seconds));
  make(r, x);
  const y = filter(filter(x, 'high', 70), 'low', 10000), fade = Math.min(samples(0.06), y.length / 3);
  for (let i = 0; i < fade; i++) y[y.length - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / fade);
  for (let i = 0; i < 22; i++) y[i] *= i / 22;
  const heard = filter(y, 'high', 60), w = samples(0.4);
  let sum = 0, most = 0;
  for (let i = 0; i < heard.length; i++) { sum += heard[i] ** 2 - (i >= w ? heard[i - w] ** 2 : 0); most = Math.max(most, sum); }
  const g = db(level + 0.7) / Math.sqrt(most / w);
  return y.map(v => v * g);
}

// Endless textures. The end is blended into the start, so there is no seam.
const LOOPS = {
  // pellets rolling under the turntable
  roll: { seconds: 3.7, make: (r, n) => slide(r, [[0, 520, 1], [n / RATE, 520, 1]], { width: 0.6, rough: 7, catches: 75, body: [230, 370, 610, 980], ring: 0.6 }) },
  body: { seconds: 5.3, make: (r, n) => unit(add(filter(filter(noise(r, n), 'band', 130, 1.2), 'low', 300), filter(filter(noise(r, n), 'band', 245, 2), 'low', 500), 0, 0.8)) },
  day: air(1500), dusk: air(950), night: air(650),
};
function air(hz) {
  return { seconds: 11, make(r, n) {
    const x = add(filter(filter(noise(r, n), 'low', hz, 0.5), 'low', hz * 0.45, 0.5), filter(noise(r, n), 'band', 210, 0.9), 0, 0.12), drift = filter(noise(r, n), 'low', 0.5);
    const most = drift.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    return unit(x.map((v, i) => v * (1 + 0.3 * drift[i] / most)));
  } };
}
export function renderLoop(name, r = Math.random) {
  const { seconds, make } = LOOPS[name], n = samples(seconds), blend = samples(0.8), x = filter(make(r, n + blend), 'high', 60);
  const out = x.slice(0, n);
  for (let i = 0; i < blend; i++) { const k = i / blend * Math.PI / 2; out[i] = x[i] * Math.sin(k) + x[n + i] * Math.cos(k); }
  const g = 0.1 / Math.sqrt(energy(out) / n); // -20 dB, so the gains below are easy to read
  return out.map(v => v * g);
}

const loopChannels = (name, r) => (MOODS[name] ? [0, 1] : [0]).map(() => renderLoop(name, r));

// This same file, as public/sounds/sound.js, is also the worker: first one take of everything, then the loops, then the rest
if (typeof WorkerGlobalScope !== 'undefined') {
  globalThis.onmessage = () => {
    const send = (name, channels) => postMessage({ name, channels }, channels.map(x => x.buffer));
    const most = Math.max(...Object.values(ALL).map(s => s.takes));
    for (let i = 0; i < most; i++) {
      for (const name in ALL) if (i < ALL[name].takes) send(name, [render(name)]);
      if (!i) for (const name in LOOPS) send(name, loopChannels(name));
    }
    postMessage({});
    close();
  };
}

// Which take comes next: any but the last one
export function pick(count, last, r = Math.random) {
  if (count < 2) return 0;
  const i = Math.floor(r() * (count - (last >= 0 ? 1 : 0)));
  return last >= 0 && i >= last ? i + 1 : i;
}

// ---- Playing them -------------------------------------------------------------------------------------------------
const VOICES = 16, SAME = 4;
const MOODS = { // bed level, details, seconds between them
  day: { bed: db(-29), details: ['knock', 'settle'], every: [7, 19] },
  dusk: { bed: db(-30), details: ['settle', 'hum', 'knock'], every: [9, 22] },
  night: { bed: db(-31), details: ['settle', 'hum'], every: [12, 28] },
};
const clamp = (v, low, high, other) => Number.isFinite(v) ? Math.max(low, Math.min(high, v)) : other;

export function createSound(newContext = () => new (globalThis.AudioContext ?? globalThis.webkitAudioContext)()) {
  let ctx, bus, wet, volume, roll, recorder, timer, sleepTimer, worker;
  let loudness = 1, muted = false, asleep = false, mood = 'off', detail = -1;
  const buffers = {}, loops = {}, last = {}, lastAt = {}, beds = {};
  let voices = [];

  const buffer = (channels, rate = RATE) => {
    const b = ctx.createBuffer(channels.length, channels[0].length, rate);
    channels.forEach((x, i) => b.copyToChannel(x, i));
    return b;
  };
  const gain = (value, ...to) => { const g = ctx.createGain(); g.gain.value = value; to.forEach(t => g.connect(t)); return g; };
  const applyVolume = () => ctx && volume.gain.setTargetAtTime(muted || asleep ? 0 : OUTPUT * loudness ** 1.6, ctx.currentTime, 0.025);

  function build() {
    volume = gain(muted ? 0 : OUTPUT * loudness ** 1.6, ctx.destination);
    // A gentle limiter, then a soft ceiling for the few milliseconds it is too slow for
    const ceiling = ctx.createWaveShaper(), n = 2049;
    ceiling.curve = Float32Array.from({ length: n }, (_, i) => { const x = i / (n - 1) * 2 - 1, a = Math.abs(x); return Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.28 * Math.tanh((a - 0.6) / 0.28)); });
    ceiling.connect(volume);
    const limiter = ctx.createDynamicsCompressor();
    Object.entries({ threshold: -7, knee: 6, ratio: 12, attack: 0.002, release: 0.16 }).forEach(([k, v]) => { limiter[k].value = v; });
    limiter.connect(gain(LIMITER_TRIM, ceiling));
    bus = gain(1, limiter);
    // The inside of a small wooden box: a few near walls, then a short dark tail
    // Played buffers are resampled by the browser, but a convolver only accepts the device's own rate.
    const r = random(11), rate = ctx.sampleRate, size = Math.round(0.3 * rate), walls = [0, 1].map(() => {
      const x = noise(r, size);
      for (let i = 0; i < size; i++) x[i] *= Math.min(1, i / rate / 0.007) * 10 ** (-i / rate / 0.075) * 0.22;
      for (let k = 0; k < 7; k++) x[Math.round(between(r, 0.002, 0.019) * rate)] += between(r, 0.3, 0.8) * (r() < 0.5 ? -1 : 1);
      return unit(filter(filter(x, 'low', 2600 * RATE / rate), 'high', 160 * RATE / rate));
    });
    const box = ctx.createConvolver();
    box.normalize = false;
    box.buffer = buffer(walls, rate);
    box.connect(bus);
    wet = gain(0.3, box);
  }
  // A worker makes every take and loop in the background, so nothing stutters. Until one arrives, or without a worker, it is made on the spot.
  function prepare() {
    const quit = () => { worker = undefined; applyMood(); };
    try { worker = new Worker('./sounds/sound.js', { type: 'module' }); } catch { return; }
    worker.onerror = quit;
    worker.onmessage = ({ data: { name, channels } }) => {
      if (!name) return quit();
      if (ALL[name]) (buffers[name] ??= []).push(buffer(channels));
      else { loops[name] = buffer(channels); applyMood(); }
    };
    worker.postMessage('start');
  }
  function takes(name) {
    const list = buffers[name] ??= [];
    if (!list.length || (!worker && list.length < ALL[name].takes)) list.push(buffer([render(name)]));
    return list;
  }
  function loop(name) {
    if (!loops[name] && worker) return; // on its way
    const s = ctx.createBufferSource(), g = gain(0, bus);
    s.buffer = loops[name] ??= buffer(loopChannels(name));
    s.loop = true;
    s.connect(g);
    s.start();
    return { s, g };
  }
  function drop(voice) {
    const t = ctx.currentTime;
    voices = voices.filter(v => v !== voice);
    voice.g.gain.setTargetAtTime(0, t, 0.006);
    voice.s.stop(t + 0.05);
  }
  function sound(name, strength, pan, far = false) {
    const t = ctx.currentTime, gap = t - (lastAt[name] ?? -9), { sway, level } = ALL[name];
    if (gap < 0.012) return; // many at the same instant are one sound
    lastAt[name] = t;
    voices = voices.filter(v => v.end > t);
    const same = voices.filter(v => v.name === name);
    if (same.length >= SAME) drop(same[0]);
    else if (voices.length >= VOICES) drop(voices.reduce((a, b) => b.level < a.level ? b : a));

    const list = takes(name), s = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), side = ctx.createStereoPanner();
    last[name] = pick(list.length, last[name] ?? -1);
    s.buffer = list[last[name]];
    s.playbackRate.value = 1 + (Math.random() * 2 - 1) * sway;
    tone.type = 'lowpass';
    tone.Q.value = 0.4;
    tone.frequency.value = far ? 1100 : 1900 * 2 ** (strength * 2.6) * (0.88 + Math.random() * 0.24); // harder is brighter, not only louder
    const quick = name === 'detent' ? 0.4 + 0.6 * Math.min(1, gap / 0.15) : 1; // a fast spin is a purr, not a rattle
    const g = gain(db((strength - 0.5) * (strength < 0.5 ? 20 : 9) + (Math.random() * 2 - 1) * 1.2) * quick, side);
    side.pan.value = pan * 0.8;
    side.connect(bus);
    side.connect(far ? gain(2.5, wet) : wet);
    s.connect(tone).connect(g);
    const at = t + (name === 'detent' ? Math.random() * 0.007 : 0);
    s.start(at);
    voices.push({ name, level, s, g, end: at + s.buffer.duration / s.playbackRate.value });
  }
  function nextDetail() {
    clearTimeout(timer);
    const m = MOODS[mood];
    if (!m || !ctx || asleep) return;
    timer = setTimeout(() => {
      detail = pick(m.details.length, detail < m.details.length ? detail : -1);
      sound(m.details[detail], between(Math.random, 0.3, 0.6), between(Math.random, -0.9, 0.9), true);
      nextDetail();
    }, between(Math.random, ...m.every) * 1000);
  }
  function applyMood() {
    if (!ctx) return;
    if (MOODS[mood]) beds[mood] ??= loop(mood);
    for (const [name, bed] of Object.entries(beds)) bed?.g.gain.setTargetAtTime(name === mood ? MOODS[name].bed : 0, ctx.currentTime, 0.9);
  }

  return {
    wake() {
      if (!ctx) {
        try { ctx = newContext(); } catch { return; } // no audio here: everything stays silent
        build();
        prepare();
        applyMood();
        nextDetail();
      }
      if (!asleep && ctx.state !== 'running') ctx.resume().catch(() => {});
    },
    setVolume(v) { loudness = clamp(v, 0, 1, loudness); applyVolume(); },
    mute(on) { muted = !!on; applyVolume(); },
    play(name, { strength = 0.5, pan = 0 } = {}) {
      if (ctx && !asleep && !muted && Object.hasOwn(SOUNDS, name)) sound(name, clamp(strength, 0, 1, 0.5), clamp(pan, -1, 1, 0));
    },
    spin(speed) {
      if (!ctx || asleep) return;
      const v = Math.min(Math.abs(clamp(speed, -50, 50, 0)), 9);
      if (!roll) {
        if (v < 0.01) return;
        const fine = loop('roll'), low = fine && loop('body');
        if (!low) return;
        roll = { fine, low, v: -1 };
      }
      if (Math.abs(v - roll.v) < 0.01 && (v || !roll.v)) return;
      roll.v = v;
      const t = ctx.currentTime, amount = v < 0.01 ? 0 : (v / 9) ** 0.55;
      roll.fine.g.gain.setTargetAtTime(amount * db(-18), t, 0.07);
      roll.low.g.gain.setTargetAtTime(amount * db(-16), t, 0.1);
      roll.fine.s.playbackRate.setTargetAtTime(0.65 + 0.6 * amount, t, 0.1);
      roll.low.s.playbackRate.setTargetAtTime(0.75 + 0.45 * amount, t, 0.1);
    },
    ambience(name) {
      if (name === mood || (name !== 'off' && !Object.hasOwn(MOODS, name))) return;
      mood = name;
      applyMood();
      nextDetail();
    },
    stream() {
      if (!ctx?.createMediaStreamDestination) return null;
      if (!recorder) volume.connect(recorder = ctx.createMediaStreamDestination());
      return recorder.stream;
    },
    sleep(on) {
      asleep = !!on;
      if (!ctx) return;
      clearTimeout(sleepTimer);
      applyVolume();
      nextDetail();
      if (asleep) sleepTimer = setTimeout(() => ctx.suspend().catch(() => {}), 120); // after the fade, so it does not click
      else ctx.resume().catch(() => {});
    },
  };
}
// Browsers add make-up gain to a compressor; this takes it back out, so quiet sounds pass unchanged. Measured in Chrome.
const LIMITER_TRIM = 0.734;
// The limiter and the ceiling never let through more than 0.88, so this keeps every peak below full scale
const OUTPUT = 1.12;
