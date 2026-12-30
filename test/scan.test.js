import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cleanScan, loadScan, makeMessyScan } from '../src/scan.js';

// Every kind of thing has a pure color, so it can be found again in the cleaned scan.
const WALL = 0x808080, FLOOR = 0x00ffff, CEILING = 0xff00ff, WARDROBE = 0x00ff00, MUG = 0xff0000, SEAT = 0x0000ff, WOOD = 0xffff00;

function paint(geometry, color) {
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color }));
}

function box(color, w, h, d, x, y, z) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  if (y < 0.05) {
    // A scanner never sees the underside of what stands on the floor.
    const corners = [...geometry.index.array];
    corners.splice(18, 6);
    geometry.setIndex(corners).clearGroups();
  }
  const mesh = paint(geometry, color);
  mesh.position.set(x, y + h / 2, z);
  return mesh;
}

/** Walls, floor and ceiling around an outline (counterclockwise from above, in x and z), facing in. */
function shell(outline, height, ceiling) {
  const group = new THREE.Group();
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  group.add(paint(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), FLOOR));
  if (ceiling) {
    const top = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, height, 0);
    top.index.array.reverse();
    group.add(paint(top, CEILING));
  }
  outline.forEach(([x, z], i) => {
    const [x2, z2] = outline[(i + 1) % outline.length];
    const wall = new THREE.BufferGeometry();
    wall.setAttribute('position', new THREE.Float32BufferAttribute([x, 0, z, x2, 0, z2, x2, height, z2, x, height, z], 3));
    wall.setIndex([0, 2, 1, 0, 3, 2]);
    group.add(paint(wall, WALL));
  });
  return group;
}

const rectangle = (w, d) => [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]];

function furnish(group, w, d) {
  group.add(
    box(WARDROBE, 1.2, 2.2, 0.6, -w / 2 + 0.62, 0.01, -d / 2 + 0.32),
    box(WOOD, 1.4, 0.45, 2, w / 2 - 0.72, 0.01, -d / 2 + 1.02), // bed
    box(WOOD, 1.2, 0.04, 0.7, -0.4, 0.71, d / 2 - 0.8), // tabletop, its thin legs lost by the scanner
    box(MUG, 0.08, 0.1, 0.08, -0.4, 0.755, d / 2 - 0.8),
    box(SEAT, 0.45, 0.08, 0.45, -0.4, 0.42, d / 2 - 1.5), // chair seat without legs
  );
  return group;
}

const makeRoom = ({ w = 5, d = 4, h = 2.5, ceiling = true } = {}) => furnish(shell(rectangle(w, d), h, ceiling), w, d);

const wrap = (object, change) => {
  const group = new THREE.Group().add(object);
  change(group);
  return group;
};

/** Area and bounds of everything with the given pure color. */
function find(group, color) {
  const want = new THREE.Color(color), result = { area: 0, box: new THREE.Box3() };
  const strongest = Math.max(want.r, want.g, want.b);
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { index, attributes } = mesh.geometry, p = attributes.position, c = new THREE.Color();
    const corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < index.count; i += 3) {
      if (attributes.color) c.fromBufferAttribute(attributes.color, index.getX(i)); else c.copy(mesh.material.color);
      const top = Math.max(c.r, c.g, c.b);
      if (['r', 'g', 'b'].some((k) => Math.abs(c[k] / top - want[k] / strongest) > 0.02)) continue;
      corner.forEach((v, k) => { v.fromBufferAttribute(p, index.getX(i + k)); result.box.expandByPoint(v); });
      result.area += corner[1].sub(corner[0]).cross(corner[2].sub(corner[0])).length() / 2;
    }
  });
  return result;
}

/** Mean direction of the triangles of one color, from their winding. */
function facing(group, color) {
  const want = new THREE.Color(color), sum = new THREE.Vector3(), v = [0, 1, 2].map(() => new THREE.Vector3()), c = new THREE.Color();
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { index, attributes } = mesh.geometry;
    for (let i = 0; i < index.count; i += 3) {
      if (attributes.color) c.fromBufferAttribute(attributes.color, index.getX(i)); else c.copy(mesh.material.color);
      if (Math.abs(c.r - want.r) > 0.2 || Math.abs(c.g - want.g) > 0.2 || Math.abs(c.b - want.b) > 0.2) continue;
      v.forEach((p, k) => p.fromBufferAttribute(attributes.position, index.getX(i + k)));
      sum.add(v[1].sub(v[0]).cross(v[2].sub(v[0])));
    }
  });
  return sum.normalize();
}

const near = (actual, expected, tolerance, what) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} is not within ${tolerance} of ${expected}`);

/** Degrees between two headings when quarter turns do not matter. */
const quarterOff = (a, b) => Math.abs(((a - b + 45) % 90 + 90) % 90 - 45);

function assertClean({ group, size, report }, { w = 5, d = 4, h = 2.5 } = {}) {
  near(size.w, w, w * 0.03, 'width');
  near(size.d, d, d * 0.03, 'depth');
  near(size.h, h, h * 0.04, 'height');
  const bounds = new THREE.Box3().setFromObject(group), center = bounds.getCenter(new THREE.Vector3());
  near(bounds.min.y, 0, 0.05, 'lowest point');
  near(center.x, 0, 1e-3, 'center x');
  near(center.z, 0, 1e-3, 'center z');
  const floor = find(group, FLOOR);
  near((floor.box.min.y + floor.box.max.y) / 2, 0, 0.02, 'floor height');
  assert.ok(facing(group, FLOOR).y > 0.99, 'floor faces up');
  assert.equal(report.ceilingRemoved, true);
  assert.ok(find(group, CEILING).area < 0.02 * w * d, 'ceiling gone');
  // Furniture kept, at the right height and the right way up.
  near(find(group, WARDROBE).box.max.y, 2.21, 0.05, 'wardrobe top');
  assert.ok(find(group, WARDROBE).area > 5, 'wardrobe whole');
  near(find(group, MUG).box.min.y, 0.755, 0.05, 'mug on the table');
  near(find(group, SEAT).box.min.y, 0.42, 0.05, 'chair seat');
  assert.ok(find(group, WOOD).area > 6, 'bed and table whole');
}

describe('scan cleanup', { concurrency: true }, () => {
  for (let seed = 1; seed <= 8; seed++) {
    test(`messy scan, seed ${seed}`, async () => {
      const messy = makeMessyScan(makeRoom(), seed), { truth } = messy.userData;
      const before = messy.geometry.getAttribute('position').array.slice();
      const result = await cleanScan(messy);
      assertClean(result);
      near(result.report.tiltDegrees, truth.tiltDegrees, 1, 'tilt');
      near(quarterOff(result.report.turnDegrees, -truth.yawDegrees), 0, 1, 'yaw');
      assert.ok(truth.fragments >= 8, 'the demo has fragments');
      assert.equal(result.report.fragmentsRemoved, truth.fragments);
      assert.equal(result.report.rescaled, false);
      assert.ok(result.report.trianglesAfter < result.report.trianglesBefore);
      assert.deepEqual(result.report.warnings, []);
      assert.deepEqual(messy.geometry.getAttribute('position').array, before, 'input unchanged');
    });
  }

  test('straight result: walls are flat against the axes', async () => {
    const { group } = await cleanScan(makeMessyScan(makeRoom(), 3));
    const walls = find(group, WALL).box, floor = find(group, FLOOR).box;
    // Over 5 m, one degree of leftover turn or tilt would show as 9 cm.
    near(walls.max.x - walls.min.x, 5, 0.06, 'wall to wall');
    near(floor.max.y - floor.min.y, 0, 0.05, 'floor flatness');
  });

  test('z-up, centimeters, inches, millimeters', async () => {
    for (const [scale, seed] of [[100, 4], [1 / 0.0254, 5], [1000, 6]]) {
      const file = wrap(makeMessyScan(makeRoom(), seed), (g) => { g.rotation.x = Math.PI / 2; g.scale.setScalar(scale); });
      const result = await cleanScan(file);
      assertClean(result);
      assert.equal(result.report.rescaled, true);
    }
    const kept = await cleanScan(wrap(makeMessyScan(makeRoom(), 4), (g) => { g.scale.setScalar(100); }), { keepScale: true });
    near(kept.size.w, 500, 15, 'width in the file units');
    assert.equal(kept.report.rescaled, false);
  });

  test('z-up tilt is measured from the z axis', async () => {
    const messy = makeMessyScan(makeRoom(), 7);
    const result = await cleanScan(wrap(messy, (g) => { g.rotation.x = Math.PI / 2; }));
    assertClean(result);
    near(result.report.tiltDegrees, messy.userData.truth.tiltDegrees, 1, 'tilt');
  });

  test('inside-out scan is turned right side in', async () => {
    const messy = makeMessyScan(makeRoom(), 2), { position, color, normal } = messy.geometry.attributes;
    for (const attribute of [position, color, normal]) {
      for (let i = 0; i < attribute.count; i += 3) {
        for (let k = 0; k < 3; k++) {
          const b = attribute.getComponent(i + 1, k);
          attribute.setComponent(i + 1, k, attribute.getComponent(i + 2, k));
          attribute.setComponent(i + 2, k, b);
        }
      }
    }
    for (let i = 0; i < normal.array.length; i++) normal.array[i] *= -1;
    const result = await cleanScan(messy);
    assertClean(result);
    const { normal: fixed, position: p } = result.group.children[0].geometry.attributes, { index } = result.group.children[0].geometry;
    const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, index.getX(k)));
    assert.ok(v[1].sub(v[0]).cross(v[2].sub(v[0])).dot(new THREE.Vector3().fromBufferAttribute(fixed, index.getX(0))) > 0, 'normals agree with triangles');
  });

  test('mirrored transforms keep facing in', async () => {
    assertClean(await cleanScan(wrap(makeMessyScan(makeRoom(), 2), (g) => { g.scale.x = -1; })));
  });

  test('room without a ceiling loses nothing', async () => {
    for (const seed of [1, 2, 3]) {
      const { group, size, report } = await cleanScan(makeMessyScan(makeRoom({ ceiling: false }), seed));
      assert.equal(report.ceilingRemoved, false);
      near(size.w, 5, 0.15, 'width');
      near(size.h, 2.5, 0.1, 'height');
      near(find(group, WARDROBE).box.max.y, 2.21, 0.05, 'wardrobe top');
    }
  });

  test('L-shaped room', async () => {
    const outline = [[-3, 2.5], [3, 2.5], [3, -0.5], [0, -0.5], [0, -2.5], [-3, -2.5]];
    for (const seed of [1, 2, 3]) {
      const room = shell(outline, 2.4, true).add(box(WARDROBE, 1, 2, 0.6, -2.4, 0.01, -2.1), box(WOOD, 2, 0.8, 1, 1.5, 0.01, 1.8));
      const messy = makeMessyScan(room, seed), { size, report, group } = await cleanScan(messy);
      near(size.w, 6, 0.15, 'width');
      near(size.d, 5, 0.15, 'depth');
      near(quarterOff(report.turnDegrees, -messy.userData.truth.yawDegrees), 0, 1, 'yaw');
      assert.equal(report.ceilingRemoved, true);
      assert.ok(find(group, CEILING).area < 0.4);
      near(find(group, FLOOR).area, 24, 1, 'floor area');
    }
  });

  /** The way the demo rooms are built: slabs 0.1 m thick around the room, with things parented to them. */
  function thickRoom() {
    const w = 5, d = 4, h = 2.5, t = 0.1, room = new THREE.Group();
    const slab = (name, color, sw, sh, sd, x, y, z) => {
      const mesh = paint(new THREE.BoxGeometry(sw, sh, sd), color);
      mesh.name = name;
      mesh.position.set(x, y, z);
      room.add(mesh);
      return mesh;
    };
    slab('floor', FLOOR, w + 2 * t, t, d + 2 * t, 0, -t / 2, 0);
    const north = slab('wall-north', WALL, w + 2 * t, h, t, 0, h / 2, -d / 2 - t / 2);
    slab('wall-south', WALL, w + 2 * t, h, t, 0, h / 2, d / 2 + t / 2);
    slab('wall-east', WALL, t, h, d, w / 2 + t / 2, h / 2, 0);
    slab('wall-west', WALL, t, h, d, -w / 2 - t / 2, h / 2, 0);
    const shelf = paint(new THREE.BoxGeometry(1, 0.04, 0.3), WOOD);
    shelf.position.set(1, 0.3, 0.2);
    north.add(shelf);
    return furnish(room, w, d);
  }

  test('messy scan holds only what a phone inside could see', async () => {
    const { group, size, report } = await cleanScan(makeMessyScan(thickRoom(), 1));
    // The floor slab runs under the walls, so the outline is the slab: 5.2 by 4.2.
    near(size.w, 5.2, 0.1, 'width');
    near(size.d, 4.2, 0.1, 'depth');
    assert.equal(report.ceilingRemoved, false);
    const walls = find(group, WALL);
    near(walls.area, 2 * (5.2 + 4) * 2.5, 2.5, 'one face per wall');
    near(walls.box.max.x - walls.box.min.x, 5.2, 0.1, 'walls stay');
    let outward = 0, tops = 0;
    group.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const { index, attributes: { position, color } } = mesh.geometry, v = [0, 1, 2].map(() => new THREE.Vector3());
      for (let i = 0; i < index.count; i += 3) {
        v.forEach((p, k) => p.fromBufferAttribute(position, index.getX(i + k)));
        const r = color.getX(index.getX(i));
        if (Math.abs(r - color.getY(index.getX(i))) > 0.01 || Math.abs(r - color.getZ(index.getX(i))) > 0.01) continue;
        const at = v[0].clone(), cross = v[1].sub(v[0]).cross(v[2].sub(v[0])), area = cross.length() / 2;
        cross.normalize();
        const x = Math.abs(at.x) > 2.4 ? cross.x * Math.sign(at.x) : 0, z = Math.abs(at.z) > 1.9 ? cross.z * Math.sign(at.z) : 0;
        if (Math.max(x, z) > 0.7) outward += area;
        if (at.y > 2.4 && cross.y > 0.7) tops += area;
      }
    });
    near(outward, 0, 0.2, 'outer wall faces');
    near(tops, 0, 0.1, 'wall tops');
    near(find(group, WARDROBE).box.max.y, 2.21, 0.05, 'wardrobe top');
  });

  test('a tidy model with a two-triangle floor and a rug is not tilted', async () => {
    const room = thickRoom();
    room.add(box(WOOD, 2, 0.02, 1.4, 1.2, 0, 0.9));
    const { report } = await cleanScan(room);
    near(report.tiltDegrees, 0, 0.3, 'tilt');
  });

  test('a scan that does include outer faces still comes out right', async () => {
    for (const yaw of [0.3, 2]) {
      const { group, size, report } = await cleanScan(wrap(thickRoom(), (g) => { g.rotation.set(0.05, yaw, 0.04); g.position.set(2, 1, 3); }));
      near(size.w, 5.2, 0.05, 'width');
      near(size.d, 4.2, 0.05, 'depth');
      near(size.h, 2.5, 0.05, 'height');
      assert.equal(report.ceilingRemoved, false);
      assert.equal(report.fragmentsRemoved, 0);
      near(find(group, FLOOR).box.max.y, 0, 0.01, 'floor height');
      near(find(group, WARDROBE).box.max.y, 2.21, 0.02, 'wardrobe top');
      assert.ok(facing(group, WOOD).y > 0.9, 'not turned inside out: the bed shows its top');
    }
  });

  test('up is found for many rooms and file orientations', async () => {
    let failed = [];
    for (const [w, d, h] of [[5, 4, 2.5], [3, 2.6, 2.6], [2.4, 1.7, 2.5], [8, 5, 2.8]]) {
      for (const ceiling of [true, false]) {
        for (const zUp of [false, true]) {
          for (const yaw of [0, 20, 45]) {
            const room = shell(rectangle(w, d), h, ceiling);
            if (w > 2.6) furnish(room, w, d); else room.add(box(WARDROBE, 0.8, 0.9, 0.5, -0.7, 0.01, 0.5));
            // Known limit, see the test below.
            if (w < 2.6 && ceiling && zUp && !yaw) continue;
            const scan = wrap(wrap(room, (g) => { g.rotation.y = yaw * Math.PI / 180; }), (g) => { g.rotation.set(zUp ? Math.PI / 2 : 0, 0, 0.05); });
            const { group } = await cleanScan(scan);
            if (Math.abs(find(group, FLOOR).box.max.y) > 0.05) failed.push(`${w}x${d}x${h} ceiling ${ceiling} zUp ${zUp} yaw ${yaw}`);
          }
        }
      }
    }
    assert.deepEqual(failed, []);
  });

  // Nothing in the shape tells floor from wall here. GLB, glTF and USDZ promise y-up, so only OBJ and PLY can hit this.
  test('up in a closed z-up closet, square to the file axes', { todo: 'ambiguous without a format that says which way is up' }, async () => {
    const room = shell(rectangle(2.4, 1.7), 2.5, true).add(box(WARDROBE, 0.8, 0.9, 0.5, -0.7, 0.01, 0.5));
    const { size } = await cleanScan(wrap(room, (g) => { g.rotation.set(Math.PI / 2, 0, 0.05); }));
    near(size.h, 2.5, 0.1, 'height');
  });

  test('turn adds quarter turns and can be repeated', async () => {
    const messy = makeMessyScan(makeRoom(), 5);
    const first = await cleanScan(messy), quarter = await cleanScan(messy, { turn: 1 }), again = await cleanScan(messy);
    near(quarter.size.w, first.size.d, 1e-3, 'width becomes depth');
    near(quarter.report.turnDegrees, first.report.turnDegrees, 1e-6, 'measured turn');
    assert.deepEqual(again.size, first.size);
    const a = find(first.group, WARDROBE).box.getCenter(new THREE.Vector3()), b = find(quarter.group, WARDROBE).box.getCenter(new THREE.Vector3());
    near(b.distanceTo(a.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)), 0, 0.01, 'turned by 90 degrees');
  });

  test('textures, UVs, colors and material groups survive', async () => {
    const texture = new THREE.Texture(), room = makeRoom();
    const bed = room.children[7];
    bed.geometry = new THREE.BoxGeometry(1.4, 0.45, 2);
    bed.material = Array.from({ length: 6 }, () => new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide }));
    const { group } = await cleanScan(room);
    const textured = group.children.filter((mesh) => mesh.material.map === texture);
    assert.equal(textured.length, 6);
    assert.equal(textured[0].material.side, THREE.FrontSide);
    assert.equal(bed.material[0].side, THREE.DoubleSide, 'input material unchanged');
    const uvByCorner = ({ index, attributes: { uv } }) => Array.from({ length: 6 }, (_, i) => [uv.getX(index.getX(i)), uv.getY(index.getX(i))]);
    assert.deepEqual(uvByCorner(textured[0].geometry), uvByCorner(bed.geometry));
  });

  /** Even random points on the triangles of a scan. */
  function toPoints(scan, count) {
    const p = scan.geometry.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), areas = [];
    let total = 0, state = 1;
    const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
      areas.push(total += b.cross(c).length() / 2);
    }
    const out = [], colors = [];
    for (let i = 0, t = 0; i < count; i++) {
      while (areas[t] < ((i + 0.5) / count) * total) t++;
      let u = random(), v = random();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      a.fromBufferAttribute(p, t * 3).multiplyScalar(1 - u - v).addScaledVector(b.fromBufferAttribute(p, t * 3 + 1), u).addScaledVector(c.fromBufferAttribute(p, t * 3 + 2), v);
      out.push(a.x, a.y, a.z);
      const { array } = scan.geometry.attributes.color;
      colors.push(...array.slice(t * 9, t * 9 + 3));
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return new THREE.Points(geometry, new THREE.PointsMaterial({ vertexColors: true }));
  }

  test('point cloud', async () => {
    for (const [seed, count, zUp] of [[1, 150000, false], [2, 150000, true], [3, 40000, false]]) {
      const messy = makeMessyScan(makeRoom(), seed), { truth } = messy.userData;
      const { group, size, report } = await cleanScan(wrap(toPoints(messy, count), (g) => { g.rotation.x = zUp ? Math.PI / 2 : 0; }));
      assert.equal(report.isPoints, true);
      near(size.w, 5, 0.15, 'width');
      near(size.d, 4, 0.15, 'depth');
      near(size.h, 2.45, 0.1, 'height');
      near(report.tiltDegrees, truth.tiltDegrees, 1, 'tilt');
      near(quarterOff(report.turnDegrees, -truth.yawDegrees), 0, 1, 'yaw');
      assert.equal(report.ceilingRemoved, true);
      assert.ok(report.fragmentsRemoved > 0);
      const { position, color } = group.children[0].geometry.attributes;
      const mug = [], ceiling = [];
      for (let i = 0; i < position.count; i++) {
        if (color.getX(i) > 0.5 && color.getY(i) < 0.01 && color.getZ(i) < 0.01) mug.push(position.getY(i));
        if (color.getX(i) > 0.5 && color.getY(i) < 0.01 && color.getZ(i) > 0.5) ceiling.push(i);
      }
      assert.ok(mug.length > 0 && mug.every((y) => y > 0.7 && y < 0.9), 'mug on the table');
      assert.equal(ceiling.length, 0);
    }
  });

  test('empty and broken models give a friendly error', async () => {
    await assert.rejects(cleanScan(new THREE.Group()), /no 3D shapes/);
    const broken = new THREE.BufferGeometry();
    broken.setAttribute('position', new THREE.Float32BufferAttribute([NaN, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    await assert.rejects(cleanScan(new THREE.Mesh(broken, new THREE.MeshBasicMaterial())), /no 3D shapes/);
  });
});

test('a million triangles in seconds', async (t) => {
  const side = 250, geometry = new THREE.BoxGeometry(5, 2.5, 4, side, side, side); // 6 * 250 * 250 * 2 = 750,000
  geometry.index.array.reverse(); // face in
  const room = new THREE.Group().add(paint(geometry, WALL), paint(new THREE.BoxGeometry(1.4, 0.5, 2, 150, 150, 150).translate(1, -1, 0), WOOD));
  room.rotation.set(0.05, 0.4, 0.03);
  const started = performance.now(), { report, size } = await cleanScan(room), seconds = (performance.now() - started) / 1000;
  t.diagnostic(`${report.trianglesBefore} triangles in ${seconds.toFixed(2)} s`);
  assert.ok(report.trianglesBefore > 1e6);
  near(size.w, 5, 0.1, 'width');
  assert.equal(report.ceilingRemoved, true);
  assert.ok(seconds < 10, `${seconds} s`);
});

describe('loading files', () => {
  // The few browser globals three's loaders touch before they fetch. Images never decode here.
  globalThis.self ??= globalThis;
  globalThis.ProgressEvent ??= class extends Event {};
  globalThis.createImageBitmap ??= async () => { throw new Error('no images in node'); };
  const file = (name, ...parts) => new File(parts, name);
  const corners = new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), triangle = new Uint16Array([0, 2, 1]);
  const bytes = new Uint8Array(44);
  bytes.set(new Uint8Array(corners.buffer));
  bytes.set(new Uint8Array(triangle.buffer), 36);

  /** One triangle. `change` can edit the JSON before it is written. */
  function gltf(change = () => {}) {
    const json = {
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
      buffers: [{ byteLength: 44 }],
      bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 6 }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 0, 1] },
        { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
      ],
    };
    change(json);
    return json;
  }

  function glb(json, binary = bytes) {
    let text = JSON.stringify(json);
    text = text.padEnd(Math.ceil(text.length / 4) * 4);
    const head = new Uint32Array([0x46546c67, 2, 28 + text.length + binary.length, text.length, 0x4e4f534a]);
    return file('Scan.GLB', head, text, new Uint32Array([binary.length, 0x004e4942]), binary);
  }

  /** Runs `job` while recording every address that is fetched. */
  async function recordFetches(job) {
    const original = globalThis.fetch, urls = [];
    globalThis.fetch = (request, ...rest) => {
      urls.push(request.url ?? String(request));
      return original(request, ...rest);
    };
    try { await job(); } finally { globalThis.fetch = original; }
    return urls;
  }

  const firstMesh = (object) => { let found; object.traverse((o) => { if (o.isMesh || o.isPoints) found ??= o; }); return found; };

  test('glb', async () => {
    const steps = [], object = await loadScan([glb(gltf())], (fraction, label) => steps.push([fraction, label]));
    assert.equal(firstMesh(object).geometry.index.count, 3);
    assert.equal(steps.at(-1)[0], 1);
    assert.ok(steps.every(([f, label], i) => typeof label === 'string' && (!i || f >= steps[i - 1][0])));
  });

  test('gltf with its bin, in any letter case, and without it', async () => {
    const text = JSON.stringify(gltf((j) => { j.buffers[0].uri = 'parts/My%20Room.bin'; }));
    const object = await loadScan([file('scan.gltf', text), file('my room.BIN', bytes)]);
    assert.equal(firstMesh(object).geometry.attributes.position.count, 3);
    await assert.rejects(loadScan([file('scan.gltf', text)]), /"my room\.bin" is missing/);
  });

  test('glb compressed with Meshopt', async () => {
    // Meshopt's vertex format with every byte group stored raw, which needs no encoder.
    const stride = 12, source = new Uint8Array(corners.buffer), packed = [0xa0];
    for (let k = 0; k < stride; k++) {
      packed.push(3);
      for (let i = 0; i < 16; i++) {
        const delta = i < 3 ? ((source[i * stride + k] - (i ? source[(i - 1) * stride + k] : source[k])) << 24) >> 24 : 0;
        packed.push(((delta << 1) ^ (delta >> 7)) & 255);
      }
    }
    packed.push(...new Array(32 - stride).fill(0), ...source.slice(0, stride));
    while (packed.length % 4) packed.push(0);
    const length = 1 + stride * 17 + 32, binary = new Uint8Array(packed.length + 8);
    binary.set(packed);
    binary.set(new Uint8Array(triangle.buffer), packed.length);
    const json = gltf((j) => {
      j.extensionsUsed = j.extensionsRequired = ['EXT_meshopt_compression'];
      j.buffers = [{ byteLength: binary.length }, { byteLength: 36, extensions: { EXT_meshopt_compression: { fallback: true } } }];
      j.bufferViews = [
        { buffer: 1, byteLength: 36, byteStride: 12, extensions: { EXT_meshopt_compression: { buffer: 0, byteLength: length, byteStride: 12, count: 3, mode: 'ATTRIBUTES' } } },
        { buffer: 0, byteOffset: packed.length, byteLength: 6 },
      ];
    });
    const { position } = firstMesh(await loadScan([glb(json, binary)])).geometry.attributes;
    const values = Array.from({ length: 9 }, (_, i) => position.getComponent(Math.floor(i / 3), i % 3));
    assert.deepEqual(values, [...corners]);
  });

  test('a hostile file cannot reach the network', async () => {
    const remote = 'https://example.com/spy';
    const quads = 'v 0 0 0\nv 1 0 0\nv 0 0 1\nvt 0 0\nusemtl m\nf 1/1 2/1 3/1\n';
    const urls = await recordFetches(async () => {
      await assert.rejects(loadScan([glb(gltf((j) => { j.buffers[0].uri = `${remote}.bin`; }))]), /missing/);
      for (const uri of [`${remote}.png`, '//example.com/spy.png', 'spy.png']) {
        await loadScan([glb(gltf((j) => {
          j.images = [{ uri }];
          j.textures = [{ source: 0 }];
          j.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }];
          j.meshes[0].primitives[0].material = 0;
        }))]);
      }
      await loadScan([file('a.obj', `mtllib ${remote}.mtl\n${quads}`)]);
    });
    assert.deepEqual(urls.filter((url) => !/^(data|blob):/.test(url)), []);
  });

  test('obj with its colors, and a warning when they are missing', async () => {
    const obj = file('room.obj', 'mtllib room.mtl\nv 0 0 0\nv 1 0 0\nv 0 0 1\nusemtl red\nf 1 3 2\n');
    const colored = await loadScan([obj, file('room.mtl', 'newmtl red\nKd 1 0 0\n')]);
    assert.equal(firstMesh(colored).material.color.getHexString(), 'ff0000');
    const plain = await loadScan([obj]);
    assert.deepEqual(plain.userData.missingFiles, ['room.mtl']);
    const { report } = await cleanScan(plain);
    assert.ok(report.warnings.some((w) => w.includes('room.mtl')));
  });

  const header = (vertices, extra, faces) => `ply\nformat ascii 1.0\nelement vertex ${vertices}\nproperty float x\nproperty float y\nproperty float z\n${extra}${faces ? `element face ${faces}\nproperty list uchar int vertex_indices\n` : ''}end_header\n`;
  const rgb = 'property uchar red\nproperty uchar green\nproperty uchar blue\n';

  test('ply mesh and colored point cloud', async () => {
    const mesh = await loadScan([file('a.ply', `${header(3, rgb, 1)}0 0 0 255 0 0\n1 0 0 255 0 0\n0 0 1 255 0 0\n3 0 2 1\n`)]);
    assert.ok(firstMesh(mesh).isMesh && firstMesh(mesh).material.vertexColors);
    const cloud = await loadScan([file('b.ply', `${header(2, rgb, 0)}0 0 0 255 0 0\n1 0 0 0 255 0\n`)]);
    assert.ok(firstMesh(cloud).isPoints && firstMesh(cloud).material.vertexColors);
  });

  test('usdz', async () => {
    const { zipSync, strToU8 } = await import('three/addons/libs/fflate.module.js');
    const usda = '#usda 1.0\n(\n    upAxis = "Y"\n)\ndef Xform "Root"\n{\n    def Mesh "Tri"\n    {\n        int[] faceVertexCounts = [3]\n        int[] faceVertexIndices = [0, 2, 1]\n        point3f[] points = [(0, 0, 0), (1, 0, 0), (0, 0, 1)]\n    }\n}\n';
    const object = await loadScan([file('scan.usdz', zipSync({ 'scan.usda': strToU8(usda) }, { level: 0 }))]);
    assert.equal(firstMesh(object).geometry.attributes.position.count, 3);
  });

  test('friendly errors', async () => {
    const cases = [
      [[file('a.fbx', 'x')], /not supported.*GLB/],
      [[file('a.zip', 'x')], /Unzip/],
      [[file('a.mtl', 'x'), file('a.jpg', 'x')], /model itself is missing/],
      [[file('a.spz', 'x')], /Gaussian splat/],
      [[file('a.ply', `${header(1, 'property float f_dc_0\n', 0)}0 0 0 1\n`)], /Gaussian splat/],
      [[file('a.ply', header(0, '', 0))], /no 3D shapes/],
      [[file('a.obj', '# nothing\n')], /no 3D shapes/],
      [[glb({ asset: { version: '2.0' }, scenes: [{ nodes: [] }], scene: 0 })], /no 3D shapes/],
      [[file('a.glb', 'garbage')], /could not be read/],
      [[file('a.usdz', 'garbage')], /could not be read|no 3D shapes/],
      [[{ name: 'a.glb', size: 5e8 }], /too large/],
      [[glb(gltf((j) => { j.extensionsRequired = ['KHR_texture_basisu']; }))], /KTX2/],
      [[], /not supported/],
    ];
    for (const [files, message] of cases) await assert.rejects(loadScan(files), message);
  });
});
