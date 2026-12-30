// Turntable feel and the height map used for setting things down in a scan. No DOM, so node can test it.

/**
 * One step of the turntable: friction, then a pull into the nearest notch once it is slow.
 * Returns the new angle and speed.
 */
export function coast(angle, speed, dt, notches) {
  const gap = Math.PI * 2 / notches;
  speed *= Math.exp(-dt * 0.85);
  if (Math.abs(speed) < 0.45) {
    const off = angle - Math.round(angle / gap) * gap;
    speed += (-off * 60 - speed * 9) * dt;
    if (Math.abs(speed) < 0.004 && Math.abs(off) < 0.0008) return { angle: angle - off, speed: 0 };
  }
  return { angle: angle + speed * dt, speed };
}

export const notchesPassed = (from, to, notches) => {
  const gap = Math.PI * 2 / notches;
  return Math.abs(Math.round(to / gap) - Math.round(from / gap));
};

export const keepInside = (x, z, { w, d }, margin) => {
  const mx = Math.max(0, w / 2 - margin), mz = Math.max(0, d / 2 - margin);
  return { x: Math.max(-mx, Math.min(mx, x)), z: Math.max(-mz, Math.min(mz, z)) };
};

/** Highest upward-facing surface per cell: ray casting a million-triangle scan on each mouse move is far too slow. */
export class HeightMap {
  constructor({ w, h, d }, cell = 0.06) {
    this.size = { w, h, d }; this.cell = cell;
    this.nx = Math.ceil(w / cell); this.nz = Math.ceil(d / cell);
    this.y = new Float32Array(this.nx * this.nz);
  }
  /** xyz and normals are flat arrays in room space. Points without normals count everywhere. */
  add(xyz, normals) {
    const limit = this.size.h * 0.75;
    for (let i = 0; i < xyz.length; i += 3) {
      if (normals && normals[i + 1] < 0.7) continue;
      const y = xyz[i + 1];
      if (y > limit) continue;
      const k = this.index(xyz[i], xyz[i + 2]);
      if (y > this.y[k]) this.y[k] = y;
    }
  }
  index(x, z) {
    const i = Math.max(0, Math.min(this.nx - 1, Math.floor((x + this.size.w / 2) / this.cell)));
    const j = Math.max(0, Math.min(this.nz - 1, Math.floor((z + this.size.d / 2) / this.cell)));
    return j * this.nx + i;
  }
  at(x, z) { return this.y[this.index(x, z)]; }
  /** First point where a ray from outside goes below the surface, or null. */
  hit(o, dir) {
    if (dir.y >= 0) return null;
    const { w, h, d } = this.size, step = this.cell * 0.5;
    const end = -o.y / dir.y;
    for (let t = Math.max(0, (h - o.y) / dir.y); t <= end + step; t += step) {
      const x = o.x + dir.x * t, z = o.z + dir.z * t;
      if (Math.abs(x) > w / 2 || Math.abs(z) > d / 2) continue;
      const y = this.at(x, z);
      if (o.y + dir.y * t <= y) return { x, y, z };
    }
    return null;
  }
}
