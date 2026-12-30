// Pure geometry math for cleaning a room scan. Typed arrays in, typed arrays out:
// no DOM, no loaders, no three.js, so node can test it directly.
//
// "Samples" are small surface patches { n: unit normals, a: areas, c: centers }.
// Meshes give one per triangle, point clouds one per small cell of points, so most
// stages work on both. Rotations are row-major 3x3 arrays.

const DEG = Math.PI / 180;

// ---------- rotations ----------

export const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function multiply(a, b) {
  const out = [];
  for (let r = 0; r < 9; r += 3) {
    for (let c = 0; c < 3; c++) out.push(a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6]);
  }
  return out;
}

/** Same direction as Object3D.rotation.y. */
export function yawMatrix(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
}

/** Smallest rotation that takes the unit vector d to +y. */
export function uprightMatrix([x, y, z]) {
  if (y < -0.999999) return [1, 0, 0, 0, -1, 0, 0, 0, -1];
  const k = 1 / (1 + y);
  return [1 - x * x * k, -x, -x * z * k, x, y, z, -x * z * k, -z, 1 - z * z * k];
}

export function rotate(vectors, m) {
  for (let i = 0; i < vectors.length; i += 3) {
    const x = vectors[i], y = vectors[i + 1], z = vectors[i + 2];
    vectors[i] = m[0] * x + m[1] * y + m[2] * z;
    vectors[i + 1] = m[3] * x + m[4] * y + m[5] * z;
    vectors[i + 2] = m[6] * x + m[7] * y + m[8] * z;
  }
}

// ---------- samples ----------

/** Broken triangles (bad numbers, bad indices, no area) get area 0. */
export function triangleSamples(pos, index) {
  const count = index.length / 3;
  const n = new Float32Array(count * 3), c = new Float32Array(count * 3), a = new Float32Array(count);
  for (let t = 0, j = 0; t < count; t++, j += 3) {
    const p = index[j] * 3, q = index[j + 1] * 3, r = index[j + 2] * 3;
    const ax = pos[p], ay = pos[p + 1], az = pos[p + 2];
    const ux = pos[q] - ax, uy = pos[q + 1] - ay, uz = pos[q + 2] - az;
    const vx = pos[r] - ax, vy = pos[r + 1] - ay, vz = pos[r + 2] - az;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const length = Math.sqrt(x * x + y * y + z * z);
    if (!(length > 0 && length < Infinity)) continue;
    a[t] = length / 2;
    n[j] = x / length; n[j + 1] = y / length; n[j + 2] = z / length;
    c[j] = ax + (ux + vx) / 3; c[j + 1] = ay + (uy + vy) / 3; c[j + 2] = az + (uz + vz) / 3;
  }
  return { n, a, c };
}

function cellKey(x, y, z, size) {
  const clamp = (v) => Math.max(0, Math.min(65535, Math.floor(v / size) + 32768));
  return (clamp(x) * 65536 + clamp(y)) * 65536 + clamp(z);
}

/** Groups points into cubes. Returns the cube id of each point and the number of cubes. */
function voxelize(pos, size) {
  const ids = new Map(), cell = new Int32Array(pos.length / 3);
  for (let i = 0, j = 0; j < pos.length; i++, j += 3) {
    const key = cellKey(pos[j], pos[j + 1], pos[j + 2], size);
    let id = ids.get(key);
    if (id === undefined) ids.set(key, id = ids.size);
    cell[i] = id;
  }
  return { ids, cell, count: ids.size };
}

/** Unit normal of the best plane through a covariance (xx, xy, xz, yy, yz, zz), and its flatness 0..1. */
function planeNormal(m) {
  const a = [[m[0], m[1], m[2]], [m[1], m[3], m[4]], [m[2], m[4], m[5]]];
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 8; sweep++) {
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-12 * (a[0][0] + a[1][1] + a[2][2])) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = (theta < 0 ? -1 : 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) [a[k][p], a[k][q]] = [c * a[k][p] - s * a[k][q], s * a[k][p] + c * a[k][q]];
      for (let k = 0; k < 3; k++) [a[p][k], a[q][k]] = [c * a[p][k] - s * a[q][k], s * a[p][k] + c * a[q][k]];
      for (let k = 0; k < 3; k++) [v[k][p], v[k][q]] = [c * v[k][p] - s * v[k][q], s * v[k][p] + c * v[k][q]];
    }
  }
  const order = [0, 1, 2].sort((i, j) => a[i][i] - a[j][j]);
  const middle = a[order[1]][order[1]];
  return {
    normal: v.map((row) => row[order[0]]),
    flatness: middle > 0 ? Math.max(0, 1 - 4 * a[order[0]][order[0]] / middle) : 0,
  };
}

/** Surface patches of a point cloud: one fitted plane per cube, facing the middle of the room. */
export function pointSamples(pos) {
  const everyPoint = { c: pos, a: new Float32Array(pos.length / 3).fill(1) };
  const ranges = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((d) => range(everyPoint, d));
  let size = Math.hypot(...ranges.map(([lo, hi]) => hi - lo)) / 50 || 1;
  let grid = voxelize(pos, size);
  // Sparse clouds need bigger cubes before a plane can be fitted.
  for (let i = 0; i < 4 && pos.length / 3 / grid.count < 10; i++) grid = voxelize(pos, size *= 1.5);
  const { cell, count } = grid;
  const total = new Uint32Array(count), c = new Float64Array(count * 3), cov = new Float64Array(count * 6);
  for (let i = 0; i < cell.length; i++) {
    total[cell[i]]++;
    for (let k = 0; k < 3; k++) c[cell[i] * 3 + k] += pos[i * 3 + k];
  }
  for (let i = 0; i < c.length; i++) c[i] /= total[(i / 3) | 0];
  for (let i = 0; i < cell.length; i++) {
    const o = cell[i] * 6, q = cell[i] * 3;
    const x = pos[i * 3] - c[q], y = pos[i * 3 + 1] - c[q + 1], z = pos[i * 3 + 2] - c[q + 2];
    cov[o] += x * x; cov[o + 1] += x * y; cov[o + 2] += x * z;
    cov[o + 3] += y * y; cov[o + 4] += y * z; cov[o + 5] += z * z;
  }
  const n = new Float32Array(count * 3), a = new Float32Array(count);
  const middle = ranges.map(([lo, hi]) => (lo + hi) / 2);
  for (let i = 0; i < count; i++) {
    if (total[i] < 5) continue;
    const { normal, flatness } = planeNormal(cov.subarray(i * 6, i * 6 + 6));
    const facing = normal[0] * (middle[0] - c[i * 3]) + normal[1] * (middle[1] - c[i * 3 + 1]) + normal[2] * (middle[2] - c[i * 3 + 2]);
    a[i] = flatness * size * size;
    for (let k = 0; k < 3; k++) n[i * 3 + k] = facing < 0 ? -normal[k] : normal[k];
  }
  return { n, a, c: Float32Array.from(c) };
}

/** Extent of the scan along a direction, ignoring the outermost 1% of the surface at each end. */
export function range({ c, a }, [dx, dy, dz], trim = 0.01) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0, j = 0; i < a.length; i++, j += 3) {
    if (!(a[i] > 0)) continue;
    const h = c[j] * dx + c[j + 1] * dy + c[j + 2] * dz;
    if (h < lo) lo = h;
    if (h > hi) hi = h;
  }
  // A few passes, because one far-away speck would make the first histogram too coarse.
  for (let pass = 0; pass < 3 && hi > lo; pass++) {
    const bins = new Float64Array(1024), step = (hi - lo) / 1023;
    let below = 0, above = 0, total = 0;
    for (let i = 0, j = 0; i < a.length; i++, j += 3) {
      if (!(a[i] > 0)) continue;
      const h = c[j] * dx + c[j + 1] * dy + c[j + 2] * dz;
      total += a[i];
      if (h < lo) below += a[i];
      else if (h > hi) above += a[i];
      else bins[Math.floor((h - lo) / step)] += a[i];
    }
    let first = 0, last = 1023;
    while (first < last && (below += bins[first]) < total * trim) first++;
    while (last > first && (above += bins[last]) < total * trim) last--;
    hi = lo + (last + 1) * step;
    lo += first * step;
  }
  return [lo, hi];
}

// ---------- which way is in, up and straight ----------

/** +1 when all surfaces face into the room, -1 when all face out. */
export function inwardness({ n, a, c }) {
  let total = 0, x = 0, y = 0, z = 0;
  for (let i = 0, j = 0; i < a.length; i++, j += 3) {
    total += a[i]; x += a[i] * c[j]; y += a[i] * c[j + 1]; z += a[i] * c[j + 2];
  }
  x /= total; y /= total; z /= total;
  let sum = 0, size = 0;
  for (let i = 0, j = 0; i < a.length; i++, j += 3) {
    const flux = a[i] * (n[j] * (x - c[j]) + n[j + 1] * (y - c[j + 1]) + n[j + 2] * (z - c[j + 2]));
    sum += flux;
    size += Math.abs(flux);
  }
  return size ? sum / size : 0;
}

/**
 * Finds the up direction. Files are y-up or z-up and a little tilted, so each file axis is a
 * candidate, judged on what tells a floor from walls and ceilings: floors and furniture tops face
 * up while little faces down, rooms are lower than they are wide, and phones know gravity.
 * `sure` means the format itself promises y-up.
 */
export function findUp(samples, sure = false) {
  const { n, a, c } = samples;
  let total = 0;
  for (let i = 0; i < a.length; i++) total += a[i];
  const candidates = [];
  for (const [axis, prior] of [
    [[0, 1, 0], sure ? 0.8 : 0.35], [[0, 0, 1], 0.3], [[0, -1, 0], 0], [[0, 0, -1], 0], [[1, 0, 0], -0.3], [[-1, 0, 0], -0.3],
  ]) {
    let d = axis, along = 0, against = 0;
    for (const cone of [35, 25, 15, 12, 12]) {
      const limit = Math.cos(cone * DEG);
      let x = 0, y = 0, z = 0;
      along = against = 0;
      for (let i = 0, j = 0; i < a.length; i++, j += 3) {
        const dot = n[j] * d[0] + n[j + 1] * d[1] + n[j + 2] * d[2];
        if (dot > limit) { along += a[i]; x += a[i] * n[j]; y += a[i] * n[j + 1]; z += a[i] * n[j + 2]; }
        else if (dot < -limit) { against += a[i]; x -= a[i] * n[j]; y -= a[i] * n[j + 1]; z -= a[i] * n[j + 2]; }
      }
      const length = Math.hypot(x, y, z);
      if (length > 0) d = [x / length, y / length, z / length];
    }
    const [lo, hi] = range(samples, d);
    // Furniture shows its top and hides its underside. Measured apart from the outer surfaces,
    // because a wall or ceiling missing from the scan would drown it out.
    let tops = 0;
    for (let i = 0, j = 0; i < a.length; i++, j += 3) {
      const h = (c[j] * d[0] + c[j + 1] * d[1] + c[j + 2] * d[2] - lo) / (hi - lo);
      const dot = n[j] * d[0] + n[j + 1] * d[1] + n[j + 2] * d[2];
      if (h > 0.08 && h < 0.92 && Math.abs(dot) > 0.8) tops += a[i] * Math.sign(dot);
    }
    const tilt = Math.acos(Math.min(1, d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2])) / DEG;
    candidates.push({ d, axis, prior, tilt, tops: tops / total, extent: hi - lo, share: (along + against) / total, lean: (along - against) / (along + against || 1) });
  }
  const lowest = Math.min(...candidates.map((k) => k.extent)) || 1;
  for (const k of candidates) {
    // Weights chosen on 600 random rooms and checked on 600 others.
    k.score = k.prior + 0.5 * k.lean + 4 * k.tops - k.tilt / 25 - 0.25 * Math.log(k.extent / lowest) - (k.share < 0.05 ? 2 : 0);
  }
  return candidates.reduce((best, k) => (k.score > best.score ? k : best));
}

/**
 * For an upright scan: the turn (radians, within 45 degrees) that squares the walls to the axes,
 * and how clearly the walls agree on it (0..1).
 */
export function findYaw({ n, a }) {
  const bins = new Float64Array(180); // half a degree each
  let total = 0;
  const angleOf = (j) => ((Math.atan2(n[j + 2], n[j]) / DEG) % 90 + 90) % 90;
  for (let i = 0, j = 0; i < a.length; i++, j += 3) {
    if (!(a[i] > 0) || Math.abs(n[j + 1]) > 0.35) continue;
    total += a[i];
    bins[Math.floor(angleOf(j) * 2) % 180] += a[i];
  }
  if (!total) return { yaw: 0, clarity: 0 };
  let peak = 0, best = -1;
  for (let b = 0; b < 180; b++) {
    let sum = 0;
    for (let k = -6; k <= 6; k++) sum += bins[(b + k + 180) % 180] * (7 - Math.abs(k));
    if (sum > best) { best = sum; peak = b / 2 + 0.25; }
  }
  let near = 0;
  for (const width of [8, 6, 5, 5]) {
    let offset = 0;
    near = 0;
    for (let i = 0, j = 0; i < a.length; i++, j += 3) {
      if (!(a[i] > 0) || Math.abs(n[j + 1]) > 0.35) continue;
      const off = ((angleOf(j) - peak + 45) % 90 + 90) % 90 - 45;
      if (Math.abs(off) < width) { near += a[i]; offset += a[i] * off; }
    }
    if (near) peak += offset / near;
  }
  peak = ((peak + 45) % 90 + 90) % 90 - 45;
  return { yaw: peak * DEG, clarity: near / total };
}

// ---------- scale ----------

/** Factor that turns the file's units into meters, or null when no unit makes this a room. */
export function guessScale(width, depth, height) {
  const longest = Math.max(width, depth);
  // The low limit is generous on purpose: a half-scanned closet in meters must not become centimeters.
  if (longest >= 1.2 && longest <= 18) return 1;
  let best = null, bestError = Infinity;
  for (const factor of [0.01, 0.001, 0.0254]) {
    const l = longest * factor, h = height * factor, error = Math.abs(Math.log(h / 2.5));
    if (l >= 1.5 && l <= 15 && h >= 1 && h <= 6 && error < bestError) { best = factor; bestError = error; }
  }
  return best;
}

// ---------- floor and ceiling (upright scan, in meters) ----------

/** Area-weighted heights of the surfaces chosen by `accept`, smoothed, as { peaks(share) }. */
function heightHistogram({ c, a }, accept) {
  const step = 0.02;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < a.length; i++) {
    if (a[i] > 0 && accept(i)) { lo = Math.min(lo, c[i * 3 + 1]); hi = Math.max(hi, c[i * 3 + 1]); }
  }
  if (!(hi >= lo)) return null;
  lo -= 0.1;
  const count = Math.min(20000, Math.ceil((hi - lo) / step) + 6);
  const raw = new Float64Array(count), bins = new Float64Array(count);
  for (let i = 0; i < a.length; i++) {
    if (a[i] > 0 && accept(i)) raw[Math.min(count - 1, Math.floor((c[i * 3 + 1] - lo) / step))] += a[i];
  }
  for (let b = 0; b < count; b++) for (let k = -3; k <= 3; k++) bins[b] += (raw[b + k] || 0) * (4 - Math.abs(k));
  const strongest = bins.reduce((m, v) => Math.max(m, v), 0);
  const isPeak = (b) => bins[b] >= strongest * 0.25 && bins[b] >= (bins[b - 1] || 0) && bins[b] >= (bins[b + 1] || 0);
  return { bins, isPeak, height: (b) => lo + (b + 0.5) * step };
}

/** Height of the lowest large surface that faces up, or null. */
export function findFloor(samples) {
  const histogram = heightHistogram(samples, (i) => samples.n[i * 3 + 1] > 0.7);
  if (!histogram) return null;
  for (let b = 0; b < histogram.bins.length; b++) if (histogram.isPeak(b)) return histogram.height(b);
  return null;
}

/**
 * Least-squares plane through the floor: its up direction and its height at the origin, or null.
 * With `mesh` { pos, index }, triangles count with their whole surface, not just their center:
 * a tidy model may have a floor of only two.
 */
export function fitFloor({ n, a, c }, floor, mesh = null) {
  let sx = 0, sz = 0, base = floor;
  for (const reach of [0.25, 0.15, 0.08, 0.06, 0.06]) {
    let w = 0, x = 0, y = 0, z = 0, xx = 0, xz = 0, zz = 0, xy = 0, zy = 0;
    for (let i = 0, j = 0; i < a.length; i++, j += 3) {
      if (!(a[i] > 0) || n[j + 1] < 0.7) continue;
      const px = c[j], py = c[j + 1], pz = c[j + 2];
      if (Math.abs(py - sx * px - sz * pz - base) > reach) continue;
      w += a[i]; x += a[i] * px; y += a[i] * py; z += a[i] * pz;
      xx += a[i] * px * px; xz += a[i] * px * pz; zz += a[i] * pz * pz;
      xy += a[i] * px * py; zy += a[i] * pz * py;
      if (!mesh) continue;
      for (let k = 0; k < 3; k++) {
        const v = mesh.index[j + k] * 3, part = a[i] / 12;
        const dx = mesh.pos[v] - px, dy = mesh.pos[v + 1] - py, dz = mesh.pos[v + 2] - pz;
        xx += part * dx * dx; xz += part * dx * dz; zz += part * dz * dz;
        xy += part * dx * dy; zy += part * dz * dy;
      }
    }
    if (!w) return null;
    x /= w; y /= w; z /= w;
    xx = xx / w - x * x; zz = zz / w - z * z; xz = xz / w - x * z; xy = xy / w - x * y; zy = zy / w - z * y;
    const det = xx * zz - xz * xz;
    // A floor seen only as a thin strip says nothing about tilt across the strip.
    if (Math.min(xx, zz) < 0.05 || det < 0.05 * xx * zz) return null;
    sx = (xy * zz - zy * xz) / det;
    sz = (zy * xx - xy * xz) / det;
    base = y - sx * x - sz * z;
  }
  const length = Math.hypot(sx, 1, sz);
  return Math.hypot(sx, sz) < 0.15 ? { up: [-sx / length, 1 / length, -sz / length], height: base } : null;
}

// Furnished open-topped rooms reach about 0.1, so a partly scanned ceiling still counts.
const CEILING_SHARE = 0.2;

/**
 * Finds the ceiling and marks it for removal (keep[i] = 0). Floor must be at y = 0.
 * Only surfaces that face down go. From above those are back faces anyway, so wardrobes and
 * shelves of any height stay whole. Returns the ceiling height, or null if there is none.
 */
export function markCeiling(samples, keep) {
  const { n, a, c } = samples;
  const [, top] = range(samples, [0, 1, 0]);
  const [x0, x1] = range(samples, [1, 0, 0]), [z0, z1] = range(samples, [0, 0, 1]);
  const high = Math.max(top * 0.6, 1);
  // Counted by floor area under it, so the undersides of many small things do not add up to a ceiling.
  const cell = 0.25, across = Math.ceil((x1 - x0) / cell), deep = Math.ceil((z1 - z0) / cell);
  const covered = new Float64Array(across * deep);
  for (let i = 0, j = 0; i < a.length; i++, j += 3) {
    if (!keep[i] || n[j + 1] > -0.35 || c[j + 1] < high) continue;
    // Large triangles are spread over the cells they span.
    const reach = Math.min(20, Math.ceil(Math.sqrt(a[i]) / cell));
    const area = (-a[i] * n[j + 1]) / (reach * reach);
    for (let k = 0; k < reach * reach; k++) {
      const x = Math.floor((c[j] - x0) / cell + (k % reach) - (reach - 1) / 2);
      const z = Math.floor((c[j + 2] - z0) / cell + Math.floor(k / reach) - (reach - 1) / 2);
      if (x >= 0 && z >= 0 && x < across && z < deep) covered[z * across + x] += area;
    }
  }
  // Not the cells along the walls: moldings, curtains and bumps in the wall itself face down there.
  let inner = 0, roofed = 0;
  for (let z = 1; z < deep - 1; z++) {
    for (let x = 1; x < across - 1; x++) { inner++; if (covered[z * across + x] > 0.4 * cell * cell) roofed++; }
  }
  if (!inner || roofed / inner < CEILING_SHARE) return null;
  const histogram = heightHistogram(samples, (i) => keep[i] && n[i * 3 + 1] < -0.7 && c[i * 3 + 1] > high);
  let ceiling = top;
  if (histogram) {
    let b = histogram.bins.length - 1;
    while (b > 0 && !histogram.isPeak(b)) b--;
    ceiling = histogram.height(b);
  }
  for (let i = 0; i < a.length; i++) {
    const up = n[i * 3 + 1], y = c[i * 3 + 1];
    // The second case is the upper side of a ceiling that was modeled as a slab.
    if ((up < -0.35 && y > high) || (up > 0.35 && y > ceiling + 0.03)) keep[i] = 0;
  }
  return ceiling;
}

/** Same for a point cloud: the ceiling is a high, thin layer that covers much of the footprint. */
export function markCeilingPoints(pos, keep) {
  const cell = 0.25, step = 0.04;
  const footprint = new Set(), layers = new Map();
  let top = 0;
  for (let i = 0; i < keep.length; i++) if (keep[i] && pos[i * 3 + 1] > top) top = pos[i * 3 + 1];
  for (let i = 0; i < keep.length; i++) {
    if (!keep[i]) continue;
    const key = cellKey(pos[i * 3], 0, pos[i * 3 + 2], cell), y = pos[i * 3 + 1];
    footprint.add(key);
    if (y < top * 0.6) continue;
    const layer = Math.floor(y / step);
    if (!layers.has(layer)) layers.set(layer, new Set());
    layers.get(layer).add(key);
  }
  let best = 0, ceiling = null;
  for (const [layer, cells] of layers) {
    if (cells.size > best) { best = cells.size; ceiling = (layer + 0.5) * step; }
  }
  if (best < 0.35 * footprint.size) return null;
  for (let i = 0; i < keep.length; i++) if (pos[i * 3 + 1] > ceiling - 0.08) keep[i] = 0;
  return ceiling;
}

// ---------- pieces ----------

function findRoot(parent, i) {
  while (parent[i] !== i) i = parent[i] = parent[parent[i]];
  return i;
}

function union(parent, i, j) {
  i = findRoot(parent, i); j = findRoot(parent, j);
  if (i !== j) parent[Math.max(i, j)] = Math.min(i, j);
}

/** For each vertex, the first vertex at the same place: texture seams split vertices that belong together. */
function weld(pos, tolerance) {
  const count = pos.length / 3, same = new Uint32Array(count);
  let size = 16;
  while (size < count * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), grid = new Int32Array(pos.length);
  for (let i = 0; i < pos.length; i++) grid[i] = Math.round(pos[i] / tolerance);
  for (let i = 0, j = 0; i < count; i++, j += 3) {
    const x = grid[j], y = grid[j + 1], z = grid[j + 2];
    let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    let slot = (h ^ (h >>> 13)) & (size - 1);
    for (;;) {
      const other = table[slot];
      if (other < 0) { table[slot] = i; same[i] = i; break; }
      if (grid[other * 3] === x && grid[other * 3 + 1] === y && grid[other * 3 + 2] === z) { same[i] = other; break; }
      slot = (slot + 1) & (size - 1);
    }
  }
  return same;
}

/** Bounds and total area of each group of samples; label -1 is skipped. */
function summarize(label, count, a, extend) {
  const groups = Array.from({ length: count }, (_, id) => ({
    id, area: 0, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity],
  }));
  for (let i = 0; i < label.length; i++) {
    if (label[i] < 0) continue;
    const g = groups[label[i]];
    g.area += a[i];
    extend(i, g);
  }
  for (const g of groups) g.diagonal = Math.hypot(g.max[0] - g.min[0], g.max[1] - g.min[1], g.max[2] - g.min[2]);
  return groups;
}

function grow(g, pos, j) {
  for (let k = 0; k < 3; k++) {
    const v = pos[j + k];
    if (v < g.min[k]) g.min[k] = v;
    if (v > g.max[k]) g.max[k] = v;
  }
}

/** Turns union-find roots into labels 0..count-1. */
function relabel(length, rootOf) {
  const label = new Int32Array(length).fill(-1), ids = new Map();
  for (let i = 0; i < length; i++) {
    const root = rootOf(i);
    if (root < 0) continue;
    let id = ids.get(root);
    if (id === undefined) ids.set(root, id = ids.size);
    label[i] = id;
  }
  return { label, count: ids.size };
}

/** Connected pieces of the kept triangles; `pieces` is null when the triangles are all loose. */
export function meshPieces(pos, index, a, keep, tolerance = 0.0005) {
  const same = weld(pos, tolerance), parent = new Uint32Array(same.length);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  for (let t = 0; t < keep.length; t++) {
    if (!keep[t]) continue;
    union(parent, same[index[t * 3]], same[index[t * 3 + 1]]);
    union(parent, same[index[t * 3]], same[index[t * 3 + 2]]);
  }
  const { label, count } = relabel(keep.length, (t) => (keep[t] ? findRoot(parent, same[index[t * 3]]) : -1));
  // Triangles that share no corners make every triangle a piece, which tells nothing and is slow.
  if (count > 1000 && count > keep.length / 4) return { label, pieces: null };
  const pieces = summarize(label, count, a, (t, g) => { for (let k = 0; k < 3; k++) grow(g, pos, index[t * 3 + k] * 3); });
  return { label, pieces };
}

/** Pieces of a point cloud (or of loose triangles, by center): groups of touching cubes. */
export function pointPieces(pos, a, keep) {
  let size = 0.08, grid = voxelize(pos, size);
  for (let i = 0; i < 4 && keep.length / grid.count < 4; i++) grid = voxelize(pos, size *= 1.5);
  const parent = new Uint32Array(grid.count);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  for (const [key, id] of grid.ids) {
    for (let d = 1; d < 27; d++) {
      const x = (d % 3) - 1, y = (Math.floor(d / 3) % 3) - 1, z = Math.floor(d / 9) - 1;
      const other = grid.ids.get(key + (x * 65536 + y) * 65536 + z);
      if (other !== undefined) union(parent, id, other);
    }
  }
  const { label, count } = relabel(keep.length, (i) => (keep[i] ? findRoot(parent, grid.cell[i]) : -1));
  return { label, pieces: summarize(label, count, a, (i, g) => grow(g, pos, i * 3)) };
}

/**
 * Marks floating scraps for removal and returns how many there were. Furniture is rarely connected
 * to the floor in a scan, so being loose is not enough: big pieces only go when they lie outside the
 * room, small ones only when they touch nothing (a mug on a table stays). `index` is null for points.
 */
export function dropFragments(pos, index, a, keep) {
  let { label, pieces } = index ? meshPieces(pos, index, a, keep) : pointPieces(pos, a, keep);
  const isBig = (g) => g.diagonal > 0.5;
  let total = 0, big = 0;
  for (const g of pieces ?? []) { total += g.area; if (isBig(g)) big += g.area; }
  // Mostly loose triangles: judge by closeness instead.
  const loose = index !== null && (!pieces || big < total / 2);
  if (loose) ({ label, pieces } = pointPieces(triangleSamples(pos, index).c, a, keep));
  pieces.sort((p, q) => q.area - p.area);
  if (pieces.length < 2) return 0;

  const kept = new Uint8Array(pieces.length);
  const room = { min: [...pieces[0].min], max: [...pieces[0].max] };
  kept[pieces[0].id] = 1;
  for (let pass = 0; pass < 3; pass++) {
    for (const g of pieces) {
      if (kept[g.id] || !isBig(g)) continue;
      if ([0, 1, 2].some((k) => (g.min[k] + g.max[k]) / 2 < room.min[k] - 0.3 || (g.min[k] + g.max[k]) / 2 > room.max[k] + 0.3)) continue;
      kept[g.id] = 1;
      grow(room, g.min, 0);
      grow(room, g.max, 0);
    }
  }

  // Closeness already decided these groups, so whatever is small here floats.
  if (index && !loose) keepTouching(pos, index, label, pieces, kept, keep);
  for (let i = 0; i < keep.length; i++) if (keep[i] && !kept[label[i]]) keep[i] = 0;
  return kept.reduce((sum, k) => sum + (k ? 0 : 1), 0);
}

/** Keeps small pieces that touch something kept, then small pieces that touch those. */
function keepTouching(pos, index, label, pieces, kept, keep) {
  const cell = 0.06, taken = new Set();
  // Visits points spread over a triangle, so a tabletop of two triangles still counts as solid.
  const visit = (t, callback) => {
    const [p, q, r] = [index[t * 3] * 3, index[t * 3 + 1] * 3, index[t * 3 + 2] * 3];
    const edge = Math.max(
      Math.hypot(pos[p] - pos[q], pos[p + 1] - pos[q + 1], pos[p + 2] - pos[q + 2]),
      Math.hypot(pos[p] - pos[r], pos[p + 1] - pos[r + 1], pos[p + 2] - pos[r + 2]),
      Math.hypot(pos[q] - pos[r], pos[q + 1] - pos[r + 1], pos[q + 2] - pos[r + 2]),
    );
    const steps = Math.min(400, Math.ceil(edge / cell));
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps - i; j++) {
        const u = i / steps, v = j / steps, w = 1 - u - v;
        if (callback(pos[p] * w + pos[q] * u + pos[r] * v, pos[p + 1] * w + pos[q + 1] * u + pos[r + 1] * v, pos[p + 2] * w + pos[q + 2] * u + pos[r + 2] * v)) return true;
      }
    }
    return false;
  };
  const take = (x, y, z) => { taken.add(cellKey(x, y, z, cell)); };
  const touches = (x, y, z) => {
    for (let d = 0; d < 27; d++) {
      const dx = (d % 3) - 1, dy = (Math.floor(d / 3) % 3) - 1, dz = Math.floor(d / 9) - 1;
      if (taken.has(cellKey(x + dx * cell, y + dy * cell, z + dz * cell, cell))) return true;
    }
    return false;
  };
  const waiting = new Map();
  for (const g of pieces) if (!kept[g.id] && g.diagonal > 0.01) waiting.set(g.id, []);
  if (!waiting.size) return;
  for (let t = 0; t < keep.length; t++) {
    if (!keep[t]) continue;
    if (kept[label[t]]) visit(t, take);
    else waiting.get(label[t])?.push(t);
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const [id, triangles] of waiting) {
      if (!triangles.some((t) => visit(t, touches))) continue;
      kept[id] = 1;
      for (const t of triangles) visit(t, take);
      waiting.delete(id);
    }
  }
}

/** After the ceiling is gone: removes what hung on it, such as flush lamps and scraps of its edge. */
export function dropCeilingScraps(pos, index, a, keep, ceiling) {
  const { label, pieces } = meshPieces(pos, index, a, keep);
  if (!pieces) return;
  const scrap = new Uint8Array(pieces.length);
  for (const g of pieces) if (g.min[1] > ceiling - 0.25 && g.area < 1) scrap[g.id] = 1;
  for (let i = 0; i < keep.length; i++) if (keep[i] && scrap[label[i]]) keep[i] = 0;
}
