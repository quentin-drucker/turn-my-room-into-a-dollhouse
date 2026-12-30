import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coast, notchesPassed, keepInside, HeightMap } from '../src/place.js';

test('a flicked turntable always comes to rest exactly in a notch', () => {
  const gap = Math.PI * 2 / 24;
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
    for (const start of [0, 0.4, 3, -9, 25]) {
      let s = { angle: 0.1, speed: start }, t = 0;
      while ((s.speed !== 0 || t === 0) && t < 30) { s = coast(s.angle, s.speed, dt, 24); t += dt; }
      assert.ok(t < 15, `still moving after ${t.toFixed(1)} s (speed ${start}, dt ${dt})`);
      assert.ok(Math.abs(s.angle / gap - Math.round(s.angle / gap)) < 1e-6);
    }
  }
});

test('notches are counted in both directions', () => {
  const gap = Math.PI * 2 / 24;
  assert.equal(notchesPassed(0, gap * 3, 24), 3);
  assert.equal(notchesPassed(gap, -gap, 24), 2);
  assert.equal(notchesPassed(0.01, 0.02, 24), 0);
});

test('pieces stay inside the room, even one wider than the room', () => {
  assert.deepEqual(keepInside(9, -9, { w: 4, d: 3 }, 0.5), { x: 1.5, z: -1 });
  const wide = keepInside(9, 1, { w: 1, d: 4 }, 2);
  assert.equal(Math.abs(wide.x), 0); assert.equal(Math.abs(wide.z), 0);
});

test('a ray lands on a table top, on the floor beside it, and misses outside', () => {
  const map = new HeightMap({ w: 4, h: 2.5, d: 4 });
  const xyz = [], up = [];
  for (let x = -0.5; x <= 0.5; x += 0.03) for (let z = -0.5; z <= 0.5; z += 0.03) { xyz.push(x, 0.7, z); up.push(0, 1, 0); }
  xyz.push(1.5, 0.9, 1.5); up.push(1, 0, 0); // a wall point must not count as a surface
  map.add(xyz, up);
  const len = Math.hypot(1, 1);
  const hit = map.hit({ x: 0, y: 3.7, z: 3 }, { x: 0, y: -1 / len, z: -1 / len });
  assert.ok(Math.abs(hit.y - 0.7) < 1e-6 && Math.abs(hit.z) < 0.1);
  assert.equal(map.hit({ x: 1.5, y: 3, z: 1.5 }, { x: 0, y: -1, z: 0 }).y, 0);
  assert.equal(map.hit({ x: 9, y: 3, z: 0 }, { x: 0, y: -1, z: 0 }), null);
  assert.equal(map.hit({ x: 0, y: 3, z: 0 }, { x: 0, y: 1, z: 0 }), null);
});
