import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ROOMS } from '../src/rooms.js';
import { PROPS } from '../src/props.js';

const WALL = 0.1;
const meshes = (root) => { const list = []; root.traverse((o) => o.isMesh && list.push(o)); return list; };
const bounds = (o) => new THREE.Box3().setFromObject(o, true);
const triangles = (m) => (m.geometry.index ?? m.geometry.attributes.position).count / 3;
const draws = (m) => (Array.isArray(m.material) ? m.geometry.groups.length : 1);
const near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} should be ${b}`);
const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);

function healthy(root) {
  for (const m of meshes(root)) {
    for (const name of ['position', 'normal', 'uv', 'color']) assert.ok(m.geometry.attributes[name].array.every(Number.isFinite), `${m.name} ${name}`);
    assert.ok(m.receiveShadow && (m.castShadow || m.material.transparent), `${m.name} shadows`);
  }
}

test('ids are unique', () => {
  for (const list of [ROOMS, PROPS]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  assert.equal(ROOMS.length, 3);
});

for (const room of ROOMS) test(`room: ${room.id}`, () => {
  assert.ok(room.name && room.blurb);
  const { group, size: { w, h, d }, lamps } = room.build();
  group.updateMatrixWorld(true);
  healthy(group);
  const all = bounds(group);
  near(all.max.x - all.min.x, w, 0.002, 'width'); near(all.max.z - all.min.z, d, 0.002, 'depth'); near(all.max.y, h, 0.002, 'height');
  near(all.max.x + all.min.x, 0, 0.002, 'center x'); near(all.max.z + all.min.z, 0, 0.002, 'center z'); assert.ok(w >= d);

  for (const [side, x, z] of [['north', 0, -1], ['south', 0, 1], ['east', 1, 0], ['west', -1, 0]]) {
    const wall = group.getObjectByName(`wall-${side}`);
    assert.ok(wall.isMesh && wall.parent === group);
    near(wall.position.x, x * (w / 2 - WALL), 1e-6, `${side} x`); near(wall.position.z, z * (d / 2 - WALL), 1e-6, `${side} z`);
    const inward = new THREE.Vector3(0, 0, 1).transformDirection(wall.matrixWorld);
    near(inward.x, -x, 1e-6, `${side} faces in`); near(inward.z, -z, 1e-6, `${side} faces in`);
    assert.ok(wall.children.length, `${side} has a baseboard`);
  }

  // Sunlight must find a way through at least one wall.
  const holes = ['north', 'south', 'east', 'west'].some((side) => {
    const wall = group.getObjectByName(`wall-${side}`), b = new THREE.Box3().setFromBufferAttribute(wall.geometry.attributes.position), ray = new THREE.Raycaster();
    for (let x = b.min.x + 0.15; x < b.max.x; x += 0.2) {
      ray.set(wall.localToWorld(new THREE.Vector3(x, 1.7, 1)), new THREE.Vector3(0, 0, -1).transformDirection(wall.matrixWorld));
      // A miss above a sloping gable is not a window.
      const above = new THREE.Raycaster(wall.localToWorld(new THREE.Vector3(x, 5, -WALL / 2)), new THREE.Vector3(0, -1, 0));
      if (!ray.intersectObject(wall, false).length && above.intersectObject(wall, false)[0]?.point.y > 1.7) return true;
    }
    return false;
  });
  assert.ok(holes, 'has a real window');

  const pieces = group.getObjectByName('furniture').children;
  assert.ok(pieces.length >= 12 && pieces.length <= 25, `${pieces.length} pieces`);
  assert.equal(new Set(pieces.map((p) => p.name)).size, pieces.length);
  for (const p of pieces) {
    const b = bounds(p), e = 0.005;
    assert.ok(b.min.x >= -w / 2 + WALL - e && b.max.x <= w / 2 - WALL + e && b.min.z >= -d / 2 + WALL - e && b.max.z <= d / 2 - WALL + e, `${p.name} is inside the walls`);
    assert.ok(b.min.y > -0.005 && b.min.y < 0.02, `${p.name} stands on the floor or a rug: ${b.min.y}`);
    assert.ok(p.position.x > b.min.x && p.position.x < b.max.x && p.position.z > b.min.z && p.position.z < b.max.z, `${p.name} origin is under it`);
  }

  assert.ok(lamps.length >= 1 && lamps.length <= 2);
  for (const l of lamps) {
    assert.ok(Math.abs(l.x) < w / 2 - WALL && Math.abs(l.z) < d / 2 - WALL);
    const hit = new THREE.Raycaster(new THREE.Vector3(l.x, l.y + 0.3, l.z), new THREE.Vector3(0, -1, 0)).intersectObject(group, true)[0];
    near(hit.point.y, l.y, 0.02, `lamp spot on ${hit.object.name}`);
  }
  const list = meshes(group);
  assert.ok(sum(list, draws) < 150, 'draw calls'); assert.ok(sum(list, triangles) < 250000, 'triangles');
});

for (const prop of PROPS) test(`prop: ${prop.id}`, () => {
  const o = prop.build(), b = bounds(o), { light, setLit, footprint } = o.userData;
  healthy(o);
  near(b.min.y, 0, 0.002, 'stands at its origin');
  assert.ok(footprint > 0.05 && footprint < 0.8);
  assert.equal(!!light, !!setLit);
  let lights = 0; o.traverse((x) => { if (x.isLight) lights++; }); assert.equal(lights, 0);
  if (light) {
    for (const k of ['intensity', 'distance', 'x', 'y', 'z']) assert.ok(Number.isFinite(light[k]), k);
    assert.ok(b.containsPoint(new THREE.Vector3(light.x, light.y, light.z)));
    const glows = (x) => sum(meshes(x).filter((m) => m.material.name === 'glow'), (m) => m.material.emissiveIntensity);
    const other = prop.build(), before = glows(other);
    setLit(false); assert.equal(glows(o), 0); assert.equal(glows(other), before, 'a second lamp keeps its own state');
    setLit(true); assert.ok(glows(o) > 0);
  }
});

test('at least three different lights', () => assert.ok(PROPS.filter((p) => p.build().userData.light).length >= 3));
