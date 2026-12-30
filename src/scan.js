import * as THREE from 'three';
import * as core from './scan-core.js';
import { shrinkPictures, SmallPictureLoader } from './pictures.js';

// ---------- loading ----------

const MAX_BYTES = 400 * 1024 * 1024; // Beyond this, browser tabs run out of memory.
const MODEL_TYPES = ['glb', 'gltf', 'usdz', 'obj', 'ply'];
const SPLAT_MESSAGE = 'This is a Gaussian splat, which is not supported yet. In your scanning app, export the scan as a mesh (GLB works best).';
const EMPTY_MESSAGE = 'This file has no 3D shapes in it. Try exporting the scan again, as GLB if you can.';

const extension = (name) => name.slice(name.lastIndexOf('.') + 1).toLowerCase();
const baseName = (path) => {
  const name = path.split(/[?#]/)[0].split(/[\\/]/).pop().toLowerCase();
  try { return decodeURIComponent(name); } catch { return name; }
};

/** An error whose message is meant for the person, not for a developer. */
class ScanError extends Error {}

/**
 * Loads a dropped scan. Everything stays on the device: loaders may only read the dropped files and
 * data inside them, never an address on the network.
 */
export async function loadScan(files, onProgress = () => {}, { maxPixels = Infinity } = {}) {
  const model = MODEL_TYPES.map((type) => files.find((file) => extension(file.name) === type)).find(Boolean);
  if (!model) throw new ScanError(unsupportedMessage(files));
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) {
    throw new ScanError('This scan is too large for a web page (over 400 MB). Export it again with a lower quality or a smaller texture size.');
  }

  const urls = new Map(), missing = new Set();
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (/^(data|blob):/i.test(url)) return url;
    const name = baseName(url), file = files.find((f) => f.name.toLowerCase() === name);
    if (!file) {
      missing.add(name);
      return 'data:,'; // Fails to decode on the spot, without a network request.
    }
    if (!urls.has(name)) urls.set(name, URL.createObjectURL(file));
    return urls.get(name);
  });

  try {
    onProgress(0.05, 'Reading the file');
    const buffer = await model.arrayBuffer();
    onProgress(0.3, 'Unpacking the scan');
    await pause();
    const object = await PARSERS[extension(model.name)]({ buffer, files, manager, missing, maxPixels });
    let count = 0;
    object.traverse((child) => { if (child.isMesh || child.isPoints) count += child.geometry.getAttribute('position')?.count ?? 0; });
    if (!count) throw new ScanError(EMPTY_MESSAGE);
    if (missing.size) {
      object.userData.missingFiles = [...missing];
      dropEmptyTextures(object);
    }
    if (typeof document !== 'undefined') shrinkPictures(object, maxPixels);
    onProgress(1, 'Scan loaded');
    return object;
  } catch (error) {
    if (error instanceof ScanError) throw error;
    console.warn(error);
    if (error instanceof RangeError && /alloc|memory|invalid array (buffer )?length|array size/i.test(error.message)) throw new ScanError('This scan is too large for this browser. Export it again with a lower quality.');
    throw new ScanError('This file could not be read. It may be damaged or incomplete. Try exporting the scan again, as GLB if you can.');
  } finally {
    for (const url of urls.values()) URL.revokeObjectURL(url);
  }
}

/** A texture whose picture never arrived would paint the room black. */
function dropEmptyTextures(object) {
  object.traverse(({ material }) => {
    for (const m of [material ?? []].flat()) {
      for (const [key, value] of Object.entries(m)) if (value?.isTexture && !value.image) m[key] = null;
    }
  });
}

function unsupportedMessage(files) {
  const types = files.map((file) => extension(file.name));
  if (types.some((type) => ['splat', 'ksplat', 'spz', 'sog'].includes(type))) return SPLAT_MESSAGE;
  if (types.includes('zip')) return 'This is a ZIP file. Unzip it first, then drop in all the files from inside it together.';
  if (types.some((type) => ['bin', 'mtl', 'jpg', 'jpeg', 'png', 'webp'].includes(type))) {
    return 'The model itself is missing. Drop in the .glb, .gltf, .obj, .ply or .usdz file too, together with these files.';
  }
  return 'This file type is not supported. Export your scan as GLB, glTF, OBJ, PLY or USDZ and drop that in.';
}

/** Runs `start` and waits until every texture it asked for has loaded or failed. */
async function settled(manager, start) {
  const done = new Promise((resolve) => { manager.onLoad = resolve; });
  manager.itemStart('scan');
  try { return await start(); } finally {
    manager.itemEnd('scan');
    await done;
  }
}

const PARSERS = {
  glb: parseGltf,
  gltf: parseGltf,

  async usdz({ buffer, manager }) {
    const { USDLoader } = await import('three/addons/loaders/USDLoader.js');
    const object = await new Promise((resolve, reject) => { new USDLoader(manager).parse(buffer, '', resolve, reject); });
    object.userData.yUp = true;
    return object;
  },

  async obj({ buffer, files, manager, missing }) {
    const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
    const text = new TextDecoder().decode(buffer), loader = new OBJLoader(manager);
    const wanted = text.match(/^[ \t]*mtllib[ \t]+(.+?)[ \t]*$/m)?.[1];
    const materials = files.filter((file) => extension(file.name) === 'mtl');
    // Renamed exports are common, so a single .mtl counts even under another name.
    const material = materials.find((file) => wanted && file.name.toLowerCase() === baseName(wanted)) ?? (materials.length === 1 ? materials[0] : null);
    return settled(manager, async () => {
      if (material) {
        const { MTLLoader } = await import('three/addons/loaders/MTLLoader.js');
        const creator = new MTLLoader(manager).parse(await material.text(), '');
        creator.preload();
        loader.setMaterials(creator);
      } else if (wanted) missing.add(baseName(wanted));
      return loader.parse(text);
    });
  },

  async ply({ buffer }) {
    const header = new TextDecoder('latin1').decode(buffer.slice(0, 20000)).split('end_header')[0];
    if (/property\s+\w+\s+(f_dc_0|rot_0|packed_position)\b/.test(header)) throw new ScanError(SPLAT_MESSAGE);
    const { PLYLoader } = await import('three/addons/loaders/PLYLoader.js');
    const geometry = new PLYLoader().parse(buffer);
    const vertexColors = geometry.hasAttribute('color');
    return geometry.index?.count
      ? new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors, roughness: 1 }))
      : new THREE.Points(geometry.setIndex(null), new THREE.PointsMaterial({ vertexColors, size: 0.02 }));
  },
};

/** Only the photo matters here, so nothing else is decoded. Some exports keep it in the glow slot. */
function onlyPhotos(json) {
  for (const m of json.materials ?? []) {
    const base = m.pbrMetallicRoughness ??= {}, old = m.extensions?.KHR_materials_pbrSpecularGlossiness;
    if (!base.baseColorTexture && old?.diffuseTexture) base.baseColorTexture = old.diffuseTexture;
    if (!base.baseColorTexture && m.emissiveTexture) { base.baseColorTexture = m.emissiveTexture; delete base.baseColorFactor; }
    for (const key of ['normalTexture', 'occlusionTexture', 'emissiveTexture', 'emissiveFactor', 'extensions']) delete m[key];
    delete base.metallicRoughnessTexture;
  }
}

async function parseGltf({ buffer, files, manager, maxPixels }) {
  const json = gltfJson(buffer);
  const used = [...(json.extensionsUsed ?? []), ...(json.extensionsRequired ?? [])];
  if (used.some((name) => name.includes('gaussian_splatting'))) throw new ScanError(SPLAT_MESSAGE);
  if (json.extensionsRequired?.includes('KHR_texture_basisu')) {
    throw new ScanError('The pictures in this scan use a compression (KTX2) that is not supported. Export it again with JPG or PNG textures.');
  }
  for (const { uri } of json.buffers ?? []) {
    if (!uri || /^data:/i.test(uri) || files.some((file) => file.name.toLowerCase() === baseName(uri))) continue;
    throw new ScanError(`This scan comes in several files and "${baseName(uri)}" is missing. Select all the exported files and drop them in together.`);
  }

  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const loader = new GLTFLoader(manager);
  loader.register((parser) => {
    onlyPhotos(parser.json);
    const count = new Set((parser.json.materials ?? []).map((m) => m.pbrMetallicRoughness.baseColorTexture?.index).filter((i) => i >= 0)).size;
    if (typeof document !== 'undefined') parser.textureLoader = new SmallPictureLoader(manager, maxPixels / Math.max(1, count));
    return { name: 'photos-only' };
  });
  let draco = null;
  if (used.includes('EXT_meshopt_compression') || used.includes('KHR_meshopt_compression')) {
    const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
    loader.setMeshoptDecoder(MeshoptDecoder);
  }
  if (used.includes('KHR_draco_mesh_compression')) {
    const [{ DRACOLoader }, js, wasm] = await Promise.all([
      import('three/addons/loaders/DRACOLoader.js'),
      import('three/addons/libs/draco/gltf/draco_wasm_wrapper.js?url'),
      import('three/addons/libs/draco/gltf/draco_decoder.wasm?url'),
    ]);
    // Its own manager, because the decoder is part of this site, not of the dropped files.
    draco = new DRACOLoader(new THREE.LoadingManager()).setDecoderPath({ js: js.default, wasm: wasm.default });
    loader.setDRACOLoader(draco);
  }
  try {
    const { scene } = await loader.parseAsync(buffer, '');
    scene.userData.yUp = true;
    return scene;
  } finally {
    draco?.dispose();
  }
}

function gltfJson(buffer) {
  const view = new DataView(buffer);
  const isBinary = buffer.byteLength > 20 && view.getUint32(0, true) === 0x46546c67;
  return JSON.parse(new TextDecoder().decode(isBinary ? new Uint8Array(buffer, 20, view.getUint32(12, true)) : buffer));
}

// ---------- cleaning ----------

const pause = () => new Promise((resolve) => { setTimeout(resolve); });

/**
 * Copies all meshes (or, without meshes, all points) into one position array in file coordinates.
 * `parts` remembers which triangles came from which mesh and material.
 * ponytail: instanced and skinned meshes are read as plain meshes; scanning apps export neither.
 */
function bake(object) {
  object.updateWorldMatrix(true, true);
  const sources = [];
  object.traverse((child) => { if (child.geometry?.getAttribute('position')?.count) sources.push(child); });
  const meshes = sources.filter((child) => child.isMesh);
  const isPoints = !meshes.length;
  const used = isPoints ? sources.filter((child) => child.isPoints) : meshes;

  let vertices = 0, corners = 0;
  for (const { geometry } of used) {
    vertices += geometry.getAttribute('position').count;
    corners += Math.floor((geometry.index ?? geometry.getAttribute('position')).count / 3) * 3;
  }
  const pos = new Float32Array(vertices * 3), index = new Uint32Array(isPoints ? 0 : corners), parts = [];
  const v = new THREE.Vector3();
  let firstVertex = 0, at = 0;
  for (const mesh of used) {
    const { geometry, material, matrixWorld } = mesh;
    const source = geometry.getAttribute('position');
    for (let i = 0; i < source.count; i++) v.fromBufferAttribute(source, i).applyMatrix4(matrixWorld).toArray(pos, (firstVertex + i) * 3);
    if (isPoints) {
      parts.push({ mesh, material, firstVertex, start: firstVertex, end: firstVertex + source.count });
    } else {
      const start = at, count = Math.floor((geometry.index ?? source).count / 3) * 3;
      // A mirrored mesh would otherwise turn inside out once its transform is baked in.
      const [b, c] = matrixWorld.determinant() < 0 ? [2, 1] : [1, 2];
      const corner = geometry.index ? (i) => geometry.index.getX(i) : (i) => i;
      // Bad indices from a damaged file point past every vertex, so the triangle is dropped later.
      const vertex = (i) => { const k = corner(i); return k < source.count ? firstVertex + k : 0xffffffff; };
      for (let i = 0; i < count; i += 3) { index[at++] = vertex(i); index[at++] = vertex(i + b); index[at++] = vertex(i + c); }
      const groups = Array.isArray(material) ? geometry.groups : [{ start: 0, count, materialIndex: 0 }];
      for (const group of groups) {
        const slot = Array.isArray(material) ? material[group.materialIndex] : material;
        const from = Math.floor(group.start / 3), to = Math.floor(Math.min(count, group.start + group.count) / 3);
        if (slot && to > from) parts.push({ mesh, material: slot, firstVertex, start: start / 3 + from, end: start / 3 + to });
      }
    }
    firstVertex += source.count;
  }
  return { pos, index, parts, isPoints };
}

/** Builds clean meshes from the kept triangles or points. Textures are shared with the input, geometry is not. */
function rebuild({ pos, index, parts, isPoints }, keep, rotation, flipped) {
  const group = new THREE.Group(), normalMatrix = new THREE.Matrix3();
  const turn = new THREE.Matrix3().fromArray(rotation).transpose(); // fromArray reads columns
  const v = new THREE.Vector3();
  for (const { mesh, material, firstVertex, start, end } of parts) {
    const source = mesh.geometry, sourceCount = source.getAttribute('position').count;
    const slots = new Int32Array(sourceCount).fill(-1), picked = [], corners = [];
    const pick = (vertex) => {
      if (slots[vertex] < 0) slots[vertex] = picked.push(vertex) - 1;
      return slots[vertex];
    };
    for (let i = start; i < end; i++) {
      if (!keep[i]) continue;
      if (isPoints) pick(i - firstVertex);
      else for (let k = 0; k < 3; k++) corners.push(pick(index[i * 3 + k] - firstVertex));
    }
    if (!picked.length) continue;

    const geometry = new THREE.BufferGeometry();
    const position = new Float32Array(picked.length * 3);
    for (let i = 0; i < picked.length; i++) for (let k = 0; k < 3; k++) position[i * 3 + k] = pos[(firstVertex + picked[i]) * 3 + k];
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    for (const [name, attribute] of Object.entries(source.attributes)) {
      if (!/^(normal|color|uv\d?)$/.test(name) || attribute.count < sourceCount) continue;
      const size = attribute.itemSize, array = new attribute.array.constructor(picked.length * size);
      const copy = new THREE.BufferAttribute(array, size, attribute.normalized);
      for (let i = 0; i < picked.length; i++) for (let k = 0; k < size; k++) copy.setComponent(i, k, attribute.getComponent(picked[i], k));
      geometry.setAttribute(name, copy);
    }

    let output;
    const ownMaterial = material.clone();
    if (isPoints) {
      output = new THREE.Points(geometry, ownMaterial);
    } else {
      geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(corners), 1));
      const normal = geometry.getAttribute('normal');
      if (normal) {
        // Normals follow the triangles: turned with them, and reversed if the scan was inside out.
        normalMatrix.getNormalMatrix(mesh.matrixWorld).premultiply(turn);
        const sign = flipped ? -1 : 1, normals = new Float32Array(picked.length * 3);
        for (let i = 0; i < picked.length; i++) v.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize().multiplyScalar(sign).toArray(normals, i * 3);
        geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      } else geometry.computeVertexNormals();
      ownMaterial.side = THREE.FrontSide; // see-through walls depend on it
      output = new THREE.Mesh(geometry, ownMaterial);
    }
    output.name = mesh.name;
    group.add(output);
  }
  return group;
}

/** Turns a raw scan into an upright, square, open-topped room. The input is not changed. */
export async function cleanScan(object, { onProgress = () => {}, turn = 0, keepScale = false } = {}) {
  const warnings = [];
  const stage = async (fraction, label) => { onProgress(fraction, label); await pause(); };

  await stage(0, 'Gathering the pieces');
  const scan = bake(object);
  const { pos, index, isPoints } = scan;
  await stage(0.15, 'Measuring surfaces');
  const count = isPoints ? pos.length / 3 : index.length / 3;
  const keep = new Uint8Array(count).fill(1);
  if (isPoints) {
    for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) keep[(i / 3) | 0] = 0;
    for (let i = 0; i < pos.length; i++) if (!keep[(i / 3) | 0]) pos[i] = 0;
  }
  const samples = isPoints ? core.pointSamples(pos) : core.triangleSamples(pos, index);
  if (!isPoints) for (let i = 0; i < count; i++) if (!samples.a[i]) keep[i] = 0;
  if (!keep.includes(1) || !samples.a.some((a) => a > 0)) throw new ScanError(EMPTY_MESSAGE);

  let flipped = false;
  if (!isPoints && core.inwardness(samples) < -0.15) {
    flipped = true;
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    for (let i = 0; i < samples.n.length; i++) samples.n[i] *= -1;
  }

  // All rotations so far, from file to room.
  let rotation = core.IDENTITY;
  const apply = (matrix) => {
    rotation = core.multiply(matrix, rotation);
    core.rotate(pos, matrix);
    core.rotate(samples.n, matrix);
    core.rotate(samples.c, matrix);
  };
  let turned = 0;
  const applyYaw = (angle) => { turned += angle; apply(core.yawMatrix(angle)); };

  await stage(0.25, 'Finding the floor');
  const up = core.findUp(samples, Boolean(object.userData.yUp));
  apply(core.uprightMatrix(up.d));
  await stage(0.4, 'Straightening the walls');
  applyYaw(core.findYaw(samples).yaw);

  const [width, height, depth] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((d) => { const [lo, hi] = core.range(samples, d, 0.002); return hi - lo; });
  const guess = core.guessScale(width, depth, height);
  // All limits below are in meters. A scan of unknown size is treated as a room 2.5 m high, then set back.
  const scale = guess ?? 2.5 / (Math.max(height, Math.max(width, depth) / 8) || 2.5);
  if (!guess) warnings.push('The size of this scan does not look like a room, so its measurements may be off.');
  const resize = (factor) => {
    if (factor === 1) return;
    for (let i = 0; i < pos.length; i++) pos[i] *= factor;
    for (let i = 0; i < samples.c.length; i++) samples.c[i] *= factor;
    for (let i = 0; i < samples.a.length; i++) samples.a[i] *= factor * factor;
  };
  resize(scale);

  await stage(0.5, 'Leveling the floor');
  let floor = core.findFloor(samples);
  for (let pass = 0; pass < 2 && floor !== null; pass++) {
    const plane = core.fitFloor(samples, floor, isPoints ? null : scan);
    if (!plane) break;
    apply(core.uprightMatrix(plane.up));
    floor = core.findFloor(samples);
  }
  const plane = floor === null ? null : core.fitFloor(samples, floor, isPoints ? null : scan);
  if (floor === null) {
    [floor] = core.range(samples, [0, 1, 0]);
    warnings.push('No clear floor was found, so the room may stand a little crooked.');
  }
  const walls = core.findYaw(samples);
  applyYaw(walls.yaw);
  if (walls.clarity < 0.35) warnings.push('No clear straight walls were found, so the room may be turned a little.');
  const shiftY = (by) => {
    for (let i = 1; i < pos.length; i += 3) pos[i] -= by;
    for (let i = 1; i < samples.c.length; i += 3) samples.c[i] -= by;
  };
  shiftY(plane?.height ?? floor);

  await stage(0.6, 'Sweeping up loose bits');
  const pieceArea = isPoints ? new Float32Array(count).fill(1) : samples.a;
  const fragmentsRemoved = core.dropFragments(pos, isPoints ? null : index, pieceArea, keep);

  await stage(0.8, 'Lifting off the ceiling');
  const ceiling = isPoints ? core.markCeilingPoints(pos, keep) : core.markCeiling(samples, keep);
  if (ceiling !== null && !isPoints) core.dropCeilingScraps(pos, index, samples.a, keep, ceiling);

  await stage(0.9, 'Putting the room on its stand');
  const bounds = () => {
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const add = (j) => { for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], pos[j + k]); box[k + 3] = Math.max(box[k + 3], pos[j + k]); } };
    for (let i = 0; i < count; i++) {
      if (!keep[i]) continue;
      if (isPoints) add(i * 3);
      else for (let k = 0; k < 3; k++) add(index[i * 3 + k] * 3);
    }
    return box;
  };
  let box = bounds();
  if (box[5] - box[2] > box[3] - box[0]) applyYaw(Math.PI / 2);
  // The person's own quarter turns are not part of what was measured.
  if (turn % 4) apply(core.yawMatrix((turn % 4) * Math.PI / 2));
  box = bounds();
  const x = (box[0] + box[3]) / 2, z = (box[2] + box[5]) / 2;
  const unit = keepScale || !guess ? 1 / scale : 1;
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = (pos[i] - x) * unit;
    pos[i + 1] *= unit;
    pos[i + 2] = (pos[i + 2] - z) * unit;
  }

  const group = rebuild(scan, keep, rotation, flipped);
  if (object.userData.missingFiles) warnings.push(`Some files that belong to this scan were not included, so colors may be missing: ${object.userData.missingFiles.join(', ')}.`);
  const kept = keep.reduce((sum, k) => sum + k, 0);
  // The second row of the rotation is the room's up direction in file coordinates.
  const upright = rotation[3] * up.axis[0] + rotation[4] * up.axis[1] + rotation[5] * up.axis[2];
  onProgress(1, 'Ready');
  return {
    group,
    size: { w: (box[3] - box[0]) * unit, h: box[4] * unit, d: (box[5] - box[2]) * unit },
    report: {
      tiltDegrees: THREE.MathUtils.radToDeg(Math.acos(Math.min(1, upright))),
      turnDegrees: THREE.MathUtils.euclideanModulo(THREE.MathUtils.radToDeg(turned) + 180, 360) - 180,
      fragmentsRemoved,
      trianglesBefore: isPoints ? 0 : count,
      trianglesAfter: isPoints ? 0 : kept,
      ...(isPoints && { pointsBefore: count, pointsAfter: kept }),
      ceilingRemoved: ceiling !== null,
      rescaled: unit === 1 && scale !== 1,
      isPoints,
      warnings,
    },
  };
}

// ---------- a messy scan to try ----------

function randomFrom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * For a room with its floor at y = 0 and thick walls named wall-north and so on: tells whether a phone
 * inside could see a triangle of the given mesh. Backs, tops and ends of walls, backs of what hangs on them,
 * and everything below the floor's surface are hidden.
 */
function makeVisibleFromInside(middle) {
  const walls = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), normal = new THREE.Vector3();
  const describe = (wall) => {
    const box = new THREE.Box3();
    // The wall alone: a shelf on it would hide which way the wall is thin.
    const p = wall.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) box.expandByPoint(a.fromBufferAttribute(p, i).applyMatrix4(wall.matrixWorld));
    const size = box.getSize(new THREE.Vector3()), axis = size.x < size.z ? 'x' : 'z';
    const along = axis === 'x' ? 'z' : 'x';
    return { axis, along, ends: [box.min[along], box.max[along]], away: Math.sign(box.getCenter(new THREE.Vector3())[axis] - middle[axis]), top: box.max.y };
  };
  return (mesh, corners) => {
    normal.crossVectors(a.subVectors(corners[1], corners[0]), b.subVectors(corners[2], corners[0])).normalize();
    const height = (corners[0].y + corners[1].y + corners[2].y) / 3;
    if (height < 0.005 && normal.y < 0.5) return false;
    let wall = mesh;
    while (wall && !(wall.isMesh && wall.name.startsWith('wall-'))) wall = wall.parent;
    if (!wall) return true;
    if (!walls.has(wall)) walls.set(wall, describe(wall));
    const { axis, along, ends, away, top } = walls.get(wall);
    const middleAlong = (corners[0][along] + corners[1][along] + corners[2][along]) / 3;
    // The ends are where walls meet, so they are hidden in the corner.
    if (mesh === wall && Math.abs(normal[along]) > 0.5 && ends.some((end) => Math.abs(end - middleAlong) < 0.005)) return false;
    // A flat face lower down is a window sill, a sloping one is the edge of a gable.
    if (mesh === wall && normal.y > 0.3 && (height > top - 0.01 || normal.y < 0.98)) return false;
    return normal[axis] * away < 0.5;
  };
}

/** Reads a material's picture as (u, v, target color) => target, or null without a picture or a browser. */
function pictureReader(map) {
  if (!map?.image?.width || typeof document === 'undefined') return null;
  const size = 256, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(map.image, 0, 0, size, size);
  const { data } = context.getImageData(0, 0, size, size), uv = new THREE.Vector2();
  map.updateMatrix();
  return (u, v, target) => {
    map.transformUv(uv.set(u, v)); // applies repeat, wrapping and the flip
    const pixel = (t) => Math.max(0, Math.min(size - 1, Math.floor(t * size)));
    const i = (pixel(uv.y) * size + pixel(uv.x)) * 4;
    return target.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, map.colorSpace || THREE.LinearSRGBColorSpace);
  };
}

/**
 * Imitates a raw scan of a clean room, with only the surfaces a phone inside could see. `userData.truth` holds what was done to it, for tests:
 * { tiltDegrees, yawDegrees, fragments }.
 */
export function makeMessyScan(roomGroup, seed = 1) {
  const random = randomFrom(seed), between = (lo, hi) => lo + (hi - lo) * random();
  const { pos, index, parts } = bake(roomGroup);
  const box = new THREE.Box3().setFromArray(pos), size = box.getSize(new THREE.Vector3());
  // Fine enough for bumps and holes to look scanned, coarse enough to stay quick.
  const maxEdge = Math.max(0.1, Math.max(size.x, size.z) / 60);
  const triangles = [], color = new THREE.Color();

  // Halving the longest edge, by length only, splits both neighbors of an edge the same way.
  const split = (a, b, c, read) => {
    const ab = a.p.distanceToSquared(b.p), bc = b.p.distanceToSquared(c.p), ca = c.p.distanceToSquared(a.p);
    const longest = Math.max(ab, bc, ca);
    if (longest <= maxEdge * maxEdge) {
      if (read) {
        // Fresh corners, because neighbors share the old ones.
        [a, b, c] = [a, b, c].map(({ p, c: tint, uv }) => ({ p, c: read(uv.x, uv.y, new THREE.Color()).multiply(tint) }));
      }
      triangles.push([a, b, c]);
      return;
    }
    const middle = (p, q) => ({ p: p.p.clone().add(q.p).multiplyScalar(0.5), c: p.c.clone().lerp(q.c, 0.5), uv: p.uv?.clone().lerp(q.uv, 0.5) });
    if (longest === ab) { const m = middle(a, b); split(a, m, c, read); split(m, b, c, read); }
    else if (longest === bc) { const m = middle(b, c); split(b, m, a, read); split(m, c, a, read); }
    else { const m = middle(c, a); split(c, m, b, read); split(m, a, b, read); }
  };
  const readers = new Map(), visible = makeVisibleFromInside(box.getCenter(new THREE.Vector3()));
  for (const { mesh, material, firstVertex, start, end } of parts) {
    if (material.transparent && material.opacity < 0.6) continue; // scanners look straight through glass
    const uvs = mesh.geometry.getAttribute('uv');
    if (uvs && material.map && !readers.has(material.map)) readers.set(material.map, pictureReader(material.map));
    const read = uvs && readers.get(material.map);
    const colors = material.vertexColors ? mesh.geometry.getAttribute('color') : null;
    for (let t = start; t < end; t++) {
      const corners = [0, 1, 2].map((k) => {
        const i = index[t * 3 + k], c = (material.color ?? color.set(0xffffff)).clone();
        if (colors) c.multiply(color.fromBufferAttribute(colors, i - firstVertex));
        return { p: new THREE.Vector3().fromArray(pos, i * 3), c, uv: read && new THREE.Vector2().fromBufferAttribute(uvs, i - firstVertex) };
      });
      if (visible(mesh, corners.map(({ p }) => p))) split(...corners, read);
    }
  }

  const holes = Array.from({ length: 4 }, () => {
    const [a] = triangles[Math.floor(random() * triangles.length)];
    return { center: a.p, radius: between(0.08, 0.2) };
  });
  const solid = triangles.filter(([a]) => !holes.some(({ center, radius }) => a.p.distanceTo(center) < radius));

  // The same place always moves the same way, so seams stay closed.
  const moved = new Map(), noise = 0.006;
  const shake = (p) => {
    const key = `${Math.round(p.x * 2000)},${Math.round(p.y * 2000)},${Math.round(p.z * 2000)}`;
    if (!moved.has(key)) moved.set(key, new THREE.Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).multiplyScalar(noise));
    return p.clone().add(moved.get(key));
  };
  const positions = [], colors = [];
  const push = (p, c) => { positions.push(p.x, p.y, p.z); colors.push(c.r, c.g, c.b); };
  for (const triangle of solid) {
    const shade = between(0.92, 1.05);
    for (const { p, c } of triangle) push(shake(p), color.copy(c).multiplyScalar(shade));
  }

  // Scraps hang in free air: half inside the room, half around it.
  const middle = box.getCenter(new THREE.Vector3());
  let fragments = 0;
  for (let attempt = 0; attempt < 400 && fragments < 14; attempt++) {
    const reach = fragments % 2 ? 0.4 : 0.9;
    const at = new THREE.Vector3(between(-reach, reach) * size.x, between(-0.4, 0.4) * size.y, between(-reach, reach) * size.z).add(middle);
    const radius = between(0.03, 0.1);
    if (solid.some(([a]) => a.p.distanceTo(at) < radius + 0.3)) continue;
    const blob = new THREE.IcosahedronGeometry(radius).getAttribute('position');
    const c = triangles[Math.floor(random() * triangles.length)][0].c;
    const stretch = new THREE.Vector3(between(0.4, 1), between(0.4, 1), between(0.4, 1));
    for (let i = 0; i < blob.count; i++) push(new THREE.Vector3().fromBufferAttribute(blob, i).multiply(stretch).add(at), c);
    fragments++;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const tilt = between(2, 6) * THREE.MathUtils.DEG2RAD, yaw = between(-Math.PI, Math.PI), heading = between(0, 2 * Math.PI);
  geometry.translate(-middle.x, -box.min.y, -middle.z);
  geometry.rotateY(yaw);
  geometry.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(heading), 0, Math.sin(heading)), tilt));
  geometry.translate(between(-4, 4), between(-1.5, 1.5), between(-4, 4));
  geometry.computeVertexNormals();
  const scan = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  scan.name = 'Messy scan';
  scan.userData.truth = { tiltDegrees: tilt * THREE.MathUtils.RAD2DEG, yawDegrees: yaw * THREE.MathUtils.RAD2DEG, fragments };
  return scan;
}
