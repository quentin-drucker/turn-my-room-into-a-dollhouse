import '@fontsource/sansita-swashed/700.css';
import '@fontsource-variable/instrument-sans';
import './style.css';
import * as THREE from 'three';
import { createStage, MAX_LAMPS } from './stage.js';
import { coast, notchesPassed, keepInside, HeightMap } from './place.js';
import { ROOMS } from './rooms.js';
import { PROPS } from './props.js';
import { createSound } from './sound.js';
import { loadScan, cleanScan, makeMessyScan } from './scan.js';
import { makePostcard, POSTCARD_PICTURE, canRecord, recordSpin, exportMiniature, shareOrSave, safeName } from './share.js';
import { keepScan, storedScan, hasScan, forgetScan } from './store.js';
import { mendPictures, colorLift, shrinkPictures } from './pictures.js';

const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAX_PIECES = 60;
const canvas = $('view');
const sound = createSound();

// ---------- Settings and state ----------
const DEFAULTS = { blur: 0, paint: 0, volume: 0.7, sound: true, auto: false, hour: 16.5 };
const read = key => { try { const v = JSON.parse(localStorage.getItem(key)); return v && typeof v === 'object' ? v : null; } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: play on without saving */ } };
const settings = { ...DEFAULTS, ...read('dollhouse-settings') };
let stage, roomId, title = '', pieces = [], held = null, picked = null, angle = 0, speed = 0, spinning = null, paused = false;
let scan = null; // { key, source, clean, turn, tip, map, demo }
let stored = false; // a scan of the visitor's own waits in this browser
// Photos on a scan, in pixels: a phone's browser tab dies long before a computer's does
const small = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const flag = { get: key => { try { return localStorage.getItem(key); } catch { return null; } }, set: (key, on) => { try { if (on) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch { /* private mode */ } } };
const budget = () => (flag.get('dollhouse-light') ? 4e6 : small ? 12e6 : 67e6);
const undoStack = [];
const paintUniform = { value: settings.paint };

const pieceState = () => pieces.map(p => ({ prop: p.prop, part: p.part, p: (falling.has(p) ? p.land : p.obj.position).toArray(), r: p.obj.rotation.y, lit: p.lit, away: p.away }));
const snapshot = () => ({ roomId, key: roomId === 'scan' ? scan.key : undefined, title, hour: settings.hour, turn: scan?.turn ?? 0, tip: scan?.tip ?? 0, pieces: pieceState() });
function remember() {
  undoStack.push(snapshot());
  if (undoStack.length > 60) undoStack.shift();
  $('undo').disabled = false;
}
function save() {
  write('dollhouse-settings', settings);
  if (roomId === 'scan' && scan.demo) { scan.state = snapshot(); return; } // the demo must not overwrite the visitor's own room
  const all = read('dollhouse-rooms') ?? {};
  all[roomId] = snapshot(); all.last = roomId;
  write('dollhouse-rooms', all);
}

// ---------- Drawing on demand: an idle bench uses no battery ----------
let busyUntil = 0;
const stir = (seconds = 0.6) => { busyUntil = Math.max(busyUntil, performance.now() + seconds * 1000); };

// ---------- Rooms ----------
const sampleCache = {};
function sample(id) {
  const def = ROOMS.find(r => r.id === id) ?? ROOMS[0];
  const room = sampleCache[def.id] ??= def.build();
  if (!room.home) {
    room.parts = [...(room.group.getObjectByName('furniture')?.children ?? [])];
    room.home = room.parts.map(o => ({ p: o.position.toArray(), r: o.rotation.y }));
  }
  const { w, h, d } = room.size;
  return { ...room, inner: { w: w - 0.2, h, d: d - 0.2 }, name: def.name, id: def.id };
}

/** An unpainted wooden box around a scan: it covers the holes a phone leaves behind. */
function boxed({ group, size }) {
  const box = new THREE.Group();
  box.add(group);
  const wood = new THREE.MeshStandardMaterial({ color: '#dcb581', roughness: 0.8 });
  const { w, h, d } = size, t = 0.09;
  const board = (name, sx, sy, sz, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), wood);
    m.name = name; m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; box.add(m);
  };
  board('ground', w + 2 * t, 0.08, d + 2 * t, 0, -0.05, 0);
  const tall = h + 0.03, gap = 0.015;
  board('wall-north', w + 2 * t, tall, t, 0, tall / 2, -d / 2 - t / 2 - gap);
  board('wall-south', w + 2 * t, tall, t, 0, tall / 2, d / 2 + t / 2 + gap);
  board('wall-east', t, tall, d, w / 2 + t / 2 + gap, tall / 2, 0);
  board('wall-west', t, tall, d, -w / 2 - t / 2 - gap, tall / 2, 0);
  return { group: box, size };
}

const cut = { cutRoom: { value: new THREE.Matrix4() }, cutSize: { value: new THREE.Vector2(1, 1) }, cutOpen: { value: new THREE.Vector4() } };
/** Cuts a slice off the sides facing the viewer, because a scan's walls cannot fold down like the wooden ones. */
function cutaway(shader) {
  Object.assign(shader.uniforms, cut);
  shader.vertexShader = 'uniform mat4 cutRoom; varying vec3 vCut;\n' + shader.vertexShader
    .replace('#include <project_vertex>', '#include <project_vertex>\n vCut = (cutRoom * modelMatrix * vec4(transformed, 1.)).xyz;');
  shader.fragmentShader = 'uniform vec2 cutSize; uniform vec4 cutOpen; varying vec3 vCut;\n' + shader.fragmentShader
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (vCut.y > .05 && any(greaterThan(cutOpen * vec4(-vCut.z, vCut.z, vCut.x, -vCut.x), cutSize.yyxx - .24))) discard;`);
}
const cutDepth = new THREE.MeshDepthMaterial();
cutDepth.onBeforeCompile = cutaway;
function updateCut() {
  cut.cutRoom.value.copy(stage.house.matrixWorld).invert();
  cut.cutSize.value.set(stage.room.size.w / 2, stage.room.size.d / 2);
  cut.cutOpen.value.fromArray(stage.wallsOpen());
}

const glowUniform = { value: 0.3 };
/** Scans carry flat phone photos. This turns them into something that looks brushed on. */
function dress(root) {
  const done = new Map();
  root.traverse(o => {
    if (!o.isMesh && !o.isPoints) return;
    o.castShadow = o.receiveShadow = true;
    if (o.isPoints) { o.material = new THREE.PointsMaterial({ size: 0.035, vertexColors: !!o.geometry.attributes.color }); return; }
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    const swap = m => {
      if (done.has(m)) return done.get(m);
      if (m.map) m.map.anisotropy = 8;
      const n = new THREE.MeshStandardMaterial({ map: m.map ?? null, color: m.color ?? '#fff', vertexColors: !!o.geometry.attributes.color, roughness: 0.92, side: THREE.FrontSide, alphaTest: m.alphaTest || 0 });
      const lift = { value: m.map?.userData.lift ?? (o.geometry.attributes.color ? colorLift(o.geometry.attributes.color) : 1) };
      n.onBeforeCompile = s => {
        cutaway(s);
        s.uniforms.lift = lift; s.uniforms.glow = glowUniform;
        s.uniforms.paint = paintUniform;
        s.fragmentShader = 'uniform float paint, lift, glow;\n' + s.fragmentShader
          .replace('#include <map_fragment>', '#ifdef USE_MAP\n diffuseColor *= texture2D(map, vMapUv, paint * 3.2);\n#endif')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * glow;') // the photo's own daylight
          .replace('#include <color_fragment>', `#include <color_fragment>
            diffuseColor.rgb = diffuseColor.rgb * lift / (1. + diffuseColor.rgb * (lift - 1.)); // white stays white
            { vec3 c = pow(max(diffuseColor.rgb, 0.), vec3(1. / 2.2));
              float l = dot(c, vec3(.3, .59, .11));
              c = mix(vec3(l), c, 1. + paint * .55);
              float steps = 9., s = l * steps, lifted = (floor(s) + smoothstep(.3, .7, fract(s))) / steps;
              c *= mix(1., (lifted + .02) / (l + .02), paint * .8);
              diffuseColor.rgb = pow(clamp(c + paint * .035, 0., 1.), vec3(2.2)); }`);
      };
      done.set(m, n);
      return n;
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    o.customDepthMaterial = cutDepth;
  });
}

function heightMapOf(root, size) {
  const map = new HeightMap(size);
  root.updateMatrixWorld(true);
  const toRoom = root.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  root.traverse(o => {
    const { position, normal } = o.geometry?.attributes ?? {};
    if (!position) return;
    m.multiplyMatrices(toRoom, o.matrixWorld); nm.getNormalMatrix(m);
    const xyz = new Float32Array(position.count * 3), up = normal && new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(m).toArray(xyz, i * 3);
      if (up) v.fromBufferAttribute(normal, i).applyMatrix3(nm).normalize().toArray(up, i * 3);
    }
    map.add(xyz, up);
  });
  return map;
}

function show(room, saved) {
  drop();
  pick(null);
  for (const p of pieces) if (p.prop) discard(p);
  roomId = room.id;
  stage.setRoom(room);
  title = saved?.title ?? room.name;
  $('title').value = title;
  pieces = (room.parts ?? []).map((obj, part) => ({ obj, part, prop: null, lit: false, away: false }));
  room.home?.forEach((h, i) => { room.parts[i].visible = true; room.parts[i].position.fromArray(h.p); room.parts[i].rotation.y = h.r; });
  setPieces(saved?.pieces ?? starter(room));
  const { w, h, d } = room.size, cm = v => (v * 100 / 24).toFixed(1);
  $('dims').textContent = `Real: ${w.toFixed(1)} × ${d.toFixed(1)} × ${h.toFixed(1)} m.\nHere: ${cm(w)} × ${cm(d)} × ${cm(h)} cm`;
  for (const b of $('rooms').children) b.setAttribute('aria-pressed', b.dataset.id === roomId);
  showChosenRoom();
  $('paint-row').hidden = $('scan-tools').hidden = roomId !== 'scan';
  if (saved?.hour) setHour(saved.hour);
  stir(1.5);
}
const innerSize = () => stage.room.inner ?? stage.room.size;
const starter = room => (room.lamps ?? []).slice(0, 2).map((l, i) => {
  const lights = PROPS.filter(p => built(p).userData.light);
  return { prop: lights[i % lights.length].id, p: [l.x, l.y, l.z], r: 0, lit: true };
});

const models = {};
/** One hidden original of each prop, only to read its facts and picture. */
const built = def => models[def.id] ??= def.build();

function makePiece(id) {
  const def = PROPS.find(p => p.id === id);
  if (!def) return null;
  const obj = def.build();
  stage.house.add(obj);
  return { obj, prop: id, part: null, lit: false, away: false };
}
function discard(piece) {
  piece.obj.removeFromParent(); falling.delete(piece);
  piece.obj.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); });
}
function setPieces(list) {
  if (!Array.isArray(list)) list = [];
  for (const p of pieces) if (p.prop) discard(p);
  pieces = pieces.filter(p => !p.prop);
  for (const s of list) {
    if (!s) continue;
    const piece = s.prop ? makePiece(s.prop) : pieces.find(p => p.part === s.part);
    if (!piece) continue;
    if (!(s.p?.length === 3 && s.p.every(Number.isFinite))) { if (s.prop) discard(piece); continue; }
    if (s.prop) pieces.push(piece);
    piece.obj.position.fromArray(s.p); piece.obj.rotation.y = s.r || 0;
    piece.away = !!s.away; piece.obj.visible = !s.away;
    light(piece, !!s.lit);
  }
  lamps();
}
const bulb = p => p.obj.userData.light;
const litCount = () => pieces.filter(p => p.lit && !p.away).length;
function light(piece, on) {
  if (!bulb(piece)) return;
  piece.lit = on; piece.obj.userData.setLit?.(on);
  piece.obj.traverse(o => { if (o.isMesh) o.castShadow = !on; }); // or the shade would trap its own light
}
function lamps() {
  stage.setLamps(pieces.filter(p => p.lit && !p.away).map(p => {
    const l = bulb(p);
    p.obj.updateMatrix();
    return { light: l, position: new THREE.Vector3(l.x, l.y, l.z).applyMatrix4(p.obj.matrix) };
  }));
  stir();
}

function restore(s) {
  if (s.roomId === 'scan' && s.key !== scan?.key) return say('That step belonged to a scan that has been replaced.');
  if (s.roomId !== roomId) {
    if (s.roomId === 'scan') { if (!scan) return say('That scan has been replaced.'); show(scan.clean, s); }
    else show(sample(s.roomId), s);
  } else if (scan && roomId === 'scan' && (s.turn !== scan.turn || s.tip !== scan.tip)) rebuildScan(s.turn, s.tip, s);
  else { setPieces(s.pieces); title = s.title; $('title').value = title; setHour(s.hour); }
  pick(null);
  save();
}
function undo() {
  if (held) return;
  const s = undoStack.pop();
  $('undo').disabled = !undoStack.length;
  if (!s) return;
  sound.play('undo');
  restore(s);
}
function reset() {
  remember();
  Object.assign(settings, { ...DEFAULTS, sound: settings.sound, volume: settings.volume });
  showSettings();
  angle = 0; speed = 0;
  if (roomId === 'scan') { setPieces([]); if (scan.turn || scan.tip) rebuildScan(0, 0); }
  else show(sample(roomId));
  setHour(DEFAULTS.hour);
  stage.frame();
  sound.play('snap', { strength: 0.4 });
  say('Everything is back where it started. Undo brings your version back.');
  save(); stir(1);
}

// ---------- Placing ----------
const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
const local = { o: new THREE.Vector3(), d: new THREE.Vector3(), inv: new THREE.Matrix4() };
function aim(x, y) {
  pointer.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2);
  ray.setFromCamera(pointer, stage.camera);
  local.inv.copy(stage.house.matrixWorld).invert();
  local.o.copy(ray.ray.origin).applyMatrix4(local.inv);
  local.d.copy(ray.ray.direction).transformDirection(local.inv);
}
const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
/** The piece under the pointer. Small things are forgiving: a near miss beside thin legs still counts. */
function pieceUnder(x, y) {
  const hit = pieceAt(x, y);
  if (hit?.prop) return hit;
  for (const [dx, dy] of [[0, -9], [9, 0], [-9, 0], [0, 9]]) { const near = pieceAt(x + dx, y + dy); if (near?.prop) return near; }
  return hit;
}
function pieceAt(x, y) {
  aim(x, y);
  const open = pieces.filter(p => !p.away);
  const hit = ray.intersectObjects(open.map(p => p.obj), true).find(h => shown(h.object));
  if (!hit) return null;
  return open.find(p => { for (let o = hit.object; o; o = o.parent) if (o === p.obj) return true; });
}
function overHouse(x, y) {
  aim(x, y);
  const { o, d } = local, t = -o.y / d.y;
  if (t > 0 && Math.hypot(o.x + d.x * t, o.z + d.z * t) < stage.radius) return true;
  const { w, h, d: deep } = stage.room.size;
  return new THREE.Ray(o, d).intersectsBox(new THREE.Box3(new THREE.Vector3(-w / 2, 0, -deep / 2), new THREE.Vector3(w / 2, h, deep / 2)));
}
const normal = new THREE.Vector3();
/** Where a held piece would land under the pointer. Riders and the piece itself do not count as ground. */
function landing(x, y) {
  aim(x, y);
  let spot = null, soft = false;
  if (scan && roomId === 'scan') spot = scan.map.hit(local.o, local.d);
  else {
    const moving = new Set([held, ...held.riders]);
    const others = pieces.filter(p => !p.away && !moving.has(p) && !bulb(p)).map(p => p.obj);
    for (const hit of ray.intersectObjects(others, true)) {
      if (!hit.face || normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).y < 0.75) continue;
      spot = hit.point.applyMatrix4(local.inv);
      soft = /bed|rug|sofa|cushion|pillow|armchair|carpet/i.test(hit.object.name + hit.object.parent?.name);
      break;
    }
  }
  if (!spot || spot.y > stage.room.size.h * 0.85) {
    const t = -local.o.y / local.d.y;
    if (!(t > 0)) return null;
    spot = { x: local.o.x + local.d.x * t, y: 0, z: local.o.z + local.d.z * t };
  }
  const inside = keepInside(spot.x, spot.z, innerSize(), Math.min(held.margin, 1.2));
  // Pushed back from the edge, it may no longer be over the same surface
  const moved = Math.hypot(inside.x - spot.x, inside.z - spot.z) > 0.25;
  return { ...inside, y: moved ? 0 : Math.max(0, spot.y), soft };
}

/** Height of whatever is right below a point, looking down from `from`. */
const DOWN = new THREE.Vector3(0, -1, 0), below = new THREE.Vector3();
function groundAt(x, z, from) {
  if (scan && roomId === 'scan') { const y = scan.map.at(x, z); return y > from + 0.1 ? from : y; } // slides under tables
  const moving = new Set([held, ...held.riders]);
  ray.set(stage.house.localToWorld(below.set(x, from + 0.1, z)), DOWN);
  for (const hit of ray.intersectObjects(pieces.filter(p => !p.away && !moving.has(p) && !bulb(p)).map(p => p.obj), true)) {
    if (hit.face && normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).y > 0.75) return Math.max(0, stage.house.worldToLocal(hit.point).y);
  }
  return 0;
}
/** Whatever stands on a piece. */
function ridersOf(piece) {
  const roomBox = new THREE.Box3().setFromObject(piece.obj).expandByScalar(0.02), at = new THREE.Vector3();
  return pieces.filter(p => p !== piece && !p.away && p.obj.position.y > Math.max(0.08, piece.obj.position.y + 0.05) && roomBox.containsPoint(p.obj.getWorldPosition(at)));
}

let ring;
function hold(piece, x, y, before) {
  const box = new THREE.Box3().setFromObject(piece.obj), s = box.getSize(new THREE.Vector3());
  held = piece;
  piece.margin = piece.obj.userData.footprint ?? Math.min(s.x, s.z) / 2;
  // Whatever stands on it comes along
  piece.riders = ridersOf(piece);
  piece.offsets = piece.riders.map(r => r.obj.position.clone().sub(piece.obj.position));
  piece.before = before;
  // Keep the grip where the piece was taken, so it does not jump to the cursor
  const now = landing(x, y);
  const known = pieces.includes(piece) && !piece.fresh && now;
  piece.grip = known ? { x: piece.obj.position.x - now.x, z: piece.obj.position.z - now.z } : { x: 0, z: 0 };
  if (Math.hypot(piece.grip.x, piece.grip.z) > 1.4) piece.grip = { x: 0, z: 0 };
  piece.land = piece.obj.position.clone();
  ring.scale.setScalar(Math.max(0.16, piece.margin));
  ring.visible = true;
  stage.controls.enabled = false;
  canvas.classList.add('holding');
  pick(null);
  sound.play('lift', { strength: Math.min(1, s.length() / 3), pan: pointer.x * 0.5 });
  drag(x, y);
}
function drag(x, y) {
  const to = landing(x, y);
  if (!to) return;
  const p = keepInside(to.x + held.grip.x, to.z + held.grip.z, innerSize(), Math.min(held.margin, 1.2));
  // Judged below the piece itself: the cursor may hold it by the top, with something else behind
  held.land.set(p.x, groundAt(p.x, p.z, Math.max(to.y, held.land.y)), p.z); held.soft = to.soft;
  stir();
}
function moveHeld(dt) {
  const k = calm ? 1 : 1 - Math.exp(-dt * 24), o = held.obj.position;
  o.x += (held.land.x - o.x) * k; o.z += (held.land.z - o.z) * k;
  o.y += (held.land.y + 0.16 - o.y) * k;
  carry(held);
  ring.position.copy(held.land).y += 0.012;
  if (held.lit || held.riders.some(r => r.lit)) lamps();
}
const carry = piece => piece.riders.forEach((r, i) => r.obj.position.copy(piece.offsets[i]).applyAxisAngle(THREE.Object3D.DEFAULT_UP, piece.obj.rotation.y - (piece.startTurn ?? piece.obj.rotation.y)).add(piece.obj.position));
const falling = new Set();
function drop() {
  if (!held) return;
  const piece = held;
  held = null;
  ring.visible = false;
  stage.controls.enabled = true;
  canvas.classList.remove('holding');
  piece.obj.position.copy(piece.land).y += 0.16;
  piece.fresh = false; piece.fall = 0;
  falling.add(piece);
  if (piece.before) { undoStack.push(piece.before); $('undo').disabled = false; piece.before = null; }
  stir();
}
function settle(dt) {
  for (const p of falling) {
    p.fall += dt * 14;
    p.obj.position.y = Math.max(p.land.y, p.obj.position.y - p.fall * dt);
    carry(p);
    if (p.obj.position.y <= p.land.y) {
      falling.delete(p); p.startTurn = undefined;
      sound.play(p.soft ? 'place-soft' : 'place', { strength: Math.min(1, 0.25 + p.margin), pan: pointer.x * 0.5 });
      save();
    }
    lamps();
  }
}
function turnPiece(piece, by) {
  piece.startTurn ??= piece.obj.rotation.y;
  piece.obj.rotation.y += by;
  if (piece.riders) carry(piece);
  lamps();
}
function addPiece(id) {
  if (pieces.filter(p => p.prop && !p.away).length >= MAX_PIECES) { sound.play('nope'); say(`The room is full at ${MAX_PIECES} pieces. Put one away first.`); return null; }
  const piece = makePiece(id);
  if (bulb(piece)) { if (litCount() < MAX_LAMPS) light(piece, true); else { light(piece, false); say(`${MAX_LAMPS} lamps can be lit at once, so this one starts switched off.`); } }
  piece.fresh = true;
  pieces.push(piece);
  return piece;
}
/** Tapping the tray sets a piece on the nearest free bit of floor. */
function placeFree(id) {
  const before = snapshot(), piece = addPiece(id);
  if (!piece) return;
  const margin = piece.obj.userData.footprint ?? 0.3;
  let spot = { x: 0, z: 0 };
  for (let i = 0; i < 90; i++) {
    const a = i * 2.4, r = 0.17 * Math.sqrt(i) * 1.6, s = keepInside(Math.cos(a) * r, Math.sin(a) * r, innerSize(), margin);
    const clear = pieces.every(p => p === piece || p.away || /rug|carpet/i.test(p.obj.name) || !new THREE.Box3().setFromObject(p.obj).expandByScalar(falling.has(p) ? margin + 0.2 : margin).containsPoint(stage.house.localToWorld(new THREE.Vector3(s.x, 0.05, s.z))));
    if (clear) { spot = s; break; }
    // Nowhere free: scatter instead of piling up
    if (i === 89) spot = keepInside((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, innerSize(), margin);
  }
  const y = scan && roomId === 'scan' ? scan.map.at(spot.x, spot.z) : 0;
  Object.assign(piece, { margin, riders: [], offsets: [], land: new THREE.Vector3(spot.x, y, spot.z), soft: false, before });
  held = piece;
  drop();
  pick(piece);
}

// ---------- The little toolbar beside a chosen piece ----------
function pick(piece) {
  picked = piece;
  $('held-tools').hidden = !piece;
  if (piece) { $('light-piece').hidden = !bulb(piece); $('light-piece').textContent = piece.lit ? 'Switch off' : 'Switch on'; }
  stir();
}
const spot = new THREE.Vector3();
function followPicked() {
  if (!picked) return;
  const box = new THREE.Box3().setFromObject(picked.obj);
  box.getCenter(spot).y = box.max.y;
  spot.project(stage.camera);
  const el = $('held-tools'), w = el.offsetWidth, x = (spot.x + 1) / 2 * innerWidth, y = (1 - spot.y) / 2 * innerHeight;
  el.style.transform = `translate(${Math.max(8, Math.min(innerWidth - w - 8, x - w / 2))}px, ${Math.max(70, Math.min(innerHeight - 220, y - 64))}px)`;
}
function toggleLight(piece) {
  if (!piece.lit && litCount() >= MAX_LAMPS) { sound.play('nope'); return say(`${MAX_LAMPS} lamps can be lit at once. Switch one off first.`); }
  remember();
  light(piece, !piece.lit);
  sound.play(piece.lit ? 'lamp-on' : 'lamp-off');
  lamps(); pick(piece); save();
}
function putAway(piece) {
  if (!pieces.includes(piece)) return;
  remember();
  // What stood on it goes along, rather than hang in the air
  for (const p of [piece, ...ridersOf(piece)]) {
    if (p.prop) { pieces.splice(pieces.indexOf(p), 1); discard(p); } else { p.away = true; p.obj.visible = false; }
  }
  sound.play('lift'); lamps(); pick(null); save();
}

// ---------- Gestures: the house spins, pieces move, everything else is the camera ----------
const touches = new Map();
let press = null;
const angleAt = (x, y) => {
  aim(x, y);
  const { origin: o, direction: d } = ray.ray, t = (0.4 - o.y) / d.y;
  return t > 0 ? { a: Math.atan2(-(o.z + d.z * t), o.x + d.x * t), r: Math.hypot(o.x + d.x * t, o.z + d.z * t) } : null;
};
function listen() {
  canvas.addEventListener('pointerdown', e => {
    sound.wake();
    if (e.replayed) return;
    touches.set(e.pointerId, e);
    if (touches.size === 2 && (press || spinning)) {
      // A second finger means the camera: give OrbitControls the first finger it never saw
      const first = [...touches.values()][0];
      press = spinning = null; speed = 0;
      if (held) drop();
      const again = new PointerEvent('pointerdown', { pointerId: first.pointerId, pointerType: 'touch', clientX: first.clientX, clientY: first.clientY, button: 0, buttons: 1, bubbles: true });
      again.replayed = true;
      canvas.dispatchEvent(again);
      return;
    }
    if (e.button !== 0 || touches.size > 1) return;
    // Shift slides the view even from on top of the house. OrbitControls swaps the two when Shift is down.
    const slide = e.shiftKey && e.pointerType === 'mouse';
    stage.controls.mouseButtons.LEFT = slide ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    if (slide) return;
    const piece = pieceUnder(e.clientX, e.clientY);
    if (!piece && !overHouse(e.clientX, e.clientY)) { pick(null); return; }
    e.stopImmediatePropagation();
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('quiet'); // no keyboard outline for a mouse
    canvas.focus({ preventScroll: true });
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, piece, moved: false };
    if (!piece) spinning = { x: e.clientX, y: e.clientY, at: performance.now() };
    speed = 0;
  }, true);

  addEventListener('pointermove', e => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
    if (held) { if (!press || press.id === e.pointerId) drag(e.clientX, e.clientY); return; }
    if (!press) {
      if (e.pointerType === 'mouse' && e.target === canvas && !e.buttons) canvas.classList.toggle('over', !!pieceUnder(e.clientX, e.clientY));
      return;
    }
    if (press.id !== e.pointerId) return;
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
    press.moved = true;
    if (press.piece) hold(press.piece, press.x, press.y, snapshot());
    else if (spinning) {
      const now = performance.now(), from = angleAt(spinning.x, spinning.y), to = angleAt(e.clientX, e.clientY);
      let by = from && to ? to.a - from.a : 0;
      by = Math.atan2(Math.sin(by), Math.cos(by));
      // Near the hub the true angle whips around, and on walls it is meaningless: fall back to sideways travel
      if (!from || !to || Math.min(from.r, to.r) < stage.radius * 0.45 || Math.max(from.r, to.r) > stage.radius * 1.6) by = (e.clientX - spinning.x) / innerWidth * 4.5;
      turn(by);
      const dt = Math.max(0.004, (now - spinning.at) / 1000);
      speed += (THREE.MathUtils.clamp(by / dt, -14, 14) - speed) * 0.4;
      spinning = { x: e.clientX, y: e.clientY, at: now };
    }
  });
  const end = e => {
    touches.delete(e.pointerId);
    if (press?.id !== e.pointerId && !(held && !press)) return;
    if (held) drop();
    else if (press && !press.moved) {
      if (press.piece) { pick(press.piece); sound.play('lift', { strength: 0.15 }); } else pick(null);
    } else if (spinning && performance.now() - spinning.at > 90) speed = 0;
    press = spinning = null;
    stir(1);
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => {
    stir();
    if (!held) return;
    e.preventDefault(); e.stopImmediatePropagation();
    turnPiece(held, Math.sign(e.deltaY) * Math.PI / 12);
    sound.play('detent', { strength: 0.3 });
  }, { capture: true, passive: false });
  addEventListener('keydown', keys);

  let dragDepth = 0;
  const files = e => e.dataTransfer?.types.includes('Files');
  addEventListener('dragenter', e => { if (files(e)) { dragDepth++; $('drop').hidden = false; } });
  addEventListener('dragleave', e => { if (files(e) && --dragDepth <= 0) $('drop').hidden = true; });
  addEventListener('dragover', e => { if (files(e)) e.preventDefault(); });
  addEventListener('drop', e => {
    if (!files(e)) return;
    e.preventDefault(); dragDepth = 0; $('drop').hidden = true;
    if (busy) return;
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    bring([...e.dataTransfer.files]);
  });
  document.addEventListener('visibilitychange', () => { sound.sleep(document.hidden); stir(); });
  let wide = innerWidth;
  addEventListener('resize', () => {
    if (paused) return;
    stage.resize(); stir();
    if (innerWidth !== wide && matchMedia('(pointer: coarse)').matches) stage.frame(); // the phone was turned; a keyboard only changes the height
    wide = innerWidth;
  });
  addEventListener('pagehide', () => flag.set('dollhouse-trying', false)); // leaving is not a crash
}
function keys(e) {
  canvas.classList.remove('quiet');
  if (e.target.matches('input:not([type=range], [type=checkbox])') || document.querySelector('dialog[open]')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches('input')) return;
  const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (e.shiftKey && picked && e.key.startsWith('Arrow')) { e.preventDefault(); nudge(picked, way ?? 0, { ArrowUp: -1, ArrowDown: 1 }[e.key] ?? 0); }
  else if (e.key.toLowerCase() === 'n') {
    const open = pieces.filter(p => !p.away);
    if (open.length) { pick(open[(open.indexOf(picked) + 1) % open.length]); sound.play('lift', { strength: 0.15 }); }
  } else if (way) { e.preventDefault(); speed = way * 1.3; }
  else if (e.key === '+' || e.key === '=') zoom(0.88);
  else if (e.key === '-') zoom(1.14);
  else if (e.key === 'Escape') { pick(null); $('panel').hidden = true; $('adjust').setAttribute('aria-expanded', false); }
  else if (picked && (e.key === 'Delete' || e.key === 'Backspace')) putAway(picked);
  stir(1);
}
/** Moves a piece 10 cm by keyboard, as seen from the front of the view. */
function nudge(piece, right, near) {
  const before = snapshot(), to = new THREE.Vector3(right, 0, near).applyAxisAngle(THREE.Object3D.DEFAULT_UP, stage.controls.getAzimuthalAngle() - angle).multiplyScalar(0.1).add(piece.obj.position);
  const size = new THREE.Box3().setFromObject(piece.obj).getSize(new THREE.Vector3());
  piece.margin = piece.obj.userData.footprint ?? Math.min(size.x, size.z) / 2;
  piece.riders = ridersOf(piece);
  piece.offsets = piece.riders.map(r => r.obj.position.clone().sub(piece.obj.position));
  held = piece;
  const p = keepInside(to.x, to.z, innerSize(), Math.min(piece.margin, 1.2));
  piece.land = new THREE.Vector3(p.x, groundAt(p.x, p.z, falling.has(piece) ? piece.land.y : piece.obj.position.y), p.z);
  piece.before = before;
  drop();
}
function zoom(k) {
  const { camera, controls } = stage, off = camera.position.clone().sub(controls.target);
  camera.position.copy(controls.target).add(off.setLength(THREE.MathUtils.clamp(off.length() * k, controls.minDistance, controls.maxDistance)));
}
function turn(by) {
  const n = notchesPassed(angle, angle + by, stage.notchCount);
  angle += by;
  if (n) sound.play('detent', { strength: Math.min(1, 0.2 + Math.abs(speed) * 0.1) });
  stir();
}

// ---------- Your room ----------
const pause = ms => new Promise(r => setTimeout(r, ms));
function progress(fraction, text) {
  $('work-bar').style.width = `${Math.round(fraction * 100)}%`;
  if (text && $('work-text').textContent !== text) { $('work-text').textContent = text; if (fraction > 0) sound.play('brush'); }
}
const scanName = files => files.find(f => /\.(glb|gltf|obj|ply|usdz)$/i.test(f.name))?.name.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ') ?? 'My room';
let busy = false;
async function bring(files) {
  if (!files.length || busy) return;
  busy = true;
  $('scan-error').hidden = true;
  $('scan').close();
  $('work-title').textContent = 'Building your room';
  progress(0, 'Opening the scan'); $('working').showModal();
  try {
    const source = await loadScan(files, (f, text) => progress(f * 0.45, text), { maxPixels: budget() });
    const name = scanName(files);
    await install(source, { name });
    stored = await Promise.race([keepScan(files), pause(20000)]) ?? false;
    if (!stored) { await Promise.race([forgetScan(), pause(1000)]); say('This scan is too big to remember, so bring it again after a reload.', 7); }
  } catch (error) {
    console.warn(error);
    $('working').close();
    $('scan-error').textContent = error.message || 'This scan could not be opened.';
    $('scan-error').hidden = false;
    sound.play('nope');
    $('scan').showModal();
  } finally { busy = false; $('working').close(); }
}
/** The ways a room can lie on its side. Some file types do not say which way is up. */
const TIPS = [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [0, 3]];
function tipped(source, tip) {
  if (!tip) return source;
  const lying = new THREE.Group(), upright = new THREE.Group();
  lying.rotation.set(TIPS[tip][0] * Math.PI / 2, 0, TIPS[tip][1] * Math.PI / 2);
  lying.add(source.clone()); upright.add(lying);
  upright.userData.yUp = true;
  return upright;
}
/** Unknown units: 1:24 models (this page's own 3D files) go back to full size, anything else becomes an ordinary room. */
function roomSized(result) {
  const long = Math.max(result.size.w, result.size.d);
  if (long > 1.2 && long < 40) return result;
  const k = long * 24 > 1.5 && long * 24 < 15 ? 24 : 4.5 / long, group = new THREE.Group();
  group.add(result.group); group.scale.setScalar(k);
  const { w, h, d } = result.size;
  const warnings = k === 24 ? ['Read as a 1:24 model.'] : ['The file does not say how big the room is, so its size is a guess.'];
  return { group, size: { w: w * k, h: h * k, d: d * k }, report: { ...result.report, warnings } };
}
async function install(source, { turn: turnBy = 0, tip = 0, name, saved, quiet, demo = false }) {
  const result = roomSized(await cleanScan(tipped(source, tip), { turn: turnBy, onProgress: (f, text) => progress(0.45 + f * 0.55, text) }));
  if (![result.size.w, result.size.h, result.size.d].every(v => v > 0.01 && Number.isFinite(v))) throw new Error('No room was found in this file. Is it a scan of a whole room?');
  mendPictures(source); // from the whole scan: tipping it brings back what was cut off as a ceiling
  dress(result.group);
  if (!quiet && roomId) remember();
  if (scan && scan.source !== source) throwAway(scan.source);
  if (scan) throwAway(scan.clean.group);
  const map = heightMapOf(result.group, result.size);
  trial(true);
  scan = { key: scan?.source === source ? scan.key : Date.now(), demo, source, turn: turnBy, tip, map, report: result.report, clean: { ...boxed(result), id: 'scan', name } };
  roomButtons();
  show(scan.clean, saved);
  if (!quiet) { stage.frame(); angle = calm ? 0 : -0.9; speed = 0; settleIn(); say(story(result.report), 9); }
  save();
}
/** The finished room glides around to face you, then clicks home. */
function settleIn() {
  if (calm) return sound.play('snap', { strength: 0.9 });
  speed = 1.15;
  setTimeout(() => sound.play('snap', { strength: 0.9 }), 260);
}
function story(r) {
  const did = [];
  if (r.tiltDegrees > 0.3) did.push(`straightened a ${r.tiltDegrees.toFixed(1)}° lean`);
  if (r.fragmentsRemoved) did.push(`swept up ${r.fragmentsRemoved.toLocaleString()} stray ${r.fragmentsRemoved === 1 ? 'bit' : 'bits'}`);
  if (r.ceilingRemoved) did.push('lifted off the ceiling');
  if (r.rescaled) did.push('corrected the scale');
  const text = did.length ? did.join(', ') + '.' : 'the scan was already tidy.';
  return [text[0].toUpperCase() + text.slice(1), ...(r.warnings ?? [])].join(' ');
}
async function rebuildScan(turn, tip, saved) {
  if (busy) return;
  busy = true;
  $('work-title').textContent = 'Turning your room'; progress(0.45, 'Picking it up'); $('working').showModal();
  try { await install(scan.source, { turn, tip, name: scan.clean.name, saved, quiet: true, demo: scan.demo }); } catch (error) { console.warn(error); say(error.message); }
  finally { busy = false; $('working').close(); }
}
/** Opens the visitor's stored scan. Returns whether it worked. */
async function reopen() {
  const files = await storedScan(), saved = read('dollhouse-rooms')?.scan ?? {};
  if (!files) return false;
  await install(await loadScan(files, (f, text) => progress(f * 0.45, text), { maxPixels: budget() }), { turn: saved.turn, tip: saved.tip, name: scanName(files), saved: saved.pieces ? saved : undefined, quiet: true });
  return true;
}
async function openStored() {
  if (busy) return;
  busy = true;
  save(); if (roomId) remember();
  $('work-title').textContent = 'Unpacking your room'; progress(0, 'Opening the scan'); $('working').showModal();
  try { if (await reopen()) { stage.frame(); settleIn(); } } catch (error) { console.warn(error); say(error.message); sound.play('nope'); }
  finally { busy = false; $('working').close(); }
}

// ---------- When the graphics give out ----------
// A mark stays behind while a scan is new on screen. If the page dies meanwhile, the next visit finds it and starts with a sample room.
let good = 0, onTrial = false, losses = 0;
function trial(on) { onTrial = on; good = 0; flag.set('dollhouse-trying', on); }
function lighten() {
  flag.set('dollhouse-light', true);
  stage.lighten();
  if (scan) shrinkPictures(scan.source, budget());
}
function toSample(message) {
  trial(false); losses = 0;
  show(sample(), read('dollhouse-rooms')?.[ROOMS[0].id]);
  stage.frame(); say(message, 12);
}
function guardGraphics() {
  let waiting;
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    if (filming) filming.abort();
    // Phones also drop the graphics of a page in the background; that says nothing about the scan
    if (!document.hidden && roomId === 'scan') { losses++; flag.set('dollhouse-light', true); }
    say('The graphics stopped. Starting them again…', 20);
    waiting = setTimeout(() => {
      const again = Object.assign(document.createElement('button'), { textContent: 'Reload', className: 'plain', onclick: () => location.reload() });
      say('The graphics did not come back. Your room is saved.', 3600); $('toast').append(again);
    }, 5000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(waiting);
    stage.revive();
    if (roomId === 'scan' && losses) {
      lighten();
      if (losses > 1) return toSample('This scan is too much for the graphics on this device, so here is a sample room.');
    }
    say(losses && roomId === 'scan' ? 'The graphics are back, with a little less detail.' : 'The graphics are back.'); stir(1);
  });
}
function throwAway(root) {
  root.traverse(o => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose(); }
  });
}
async function messy() {
  if (busy) return;
  busy = true;
  $('scan').close();
  $('work-title').textContent = 'Building a messy scan';
  progress(0.05, 'Pretending to be a phone'); $('working').showModal();
  try {
    await pause(60);
    const { group } = ROOMS[0].build();
    group.updateMatrixWorld(true);
    await install(makeMessyScan(group, Math.floor(Math.random() * 1e6)), { name: 'Tidied-up scan', demo: true });
    say(`${story(scan.report)} This demo is gone after a reload.`, 9);
  } catch (error) { console.warn(error); say(error.message); } finally { busy = false; $('working').close(); }
}
let rawView = null;
/** Hold to compare: the untouched scan, only shrunk to fit. */
function showRaw(on) {
  if (!scan || roomId !== 'scan' || on === !!rawView) return;
  if (on) {
    rawView = new THREE.Group();
    const copy = scan.source.clone();
    // Photos as they are: under the toy's light a dim one would be nearly black
    copy.traverse(o => {
      const plain = m => (m.map || o.geometry.attributes.color ? new THREE.MeshBasicMaterial({ map: m.map, color: m.color, vertexColors: !!o.geometry.attributes.color, side: m.side, alphaTest: m.alphaTest }) : m);
      if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(plain) : plain(o.material);
    });
    rawView.add(copy);
    const box = new THREE.Box3().setFromObject(copy), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    copy.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
    rawView.scale.setScalar(stage.radius * 1.9 / Math.max(size.x, size.y, size.z));
    stage.house.add(rawView);
  } else { stage.house.remove(rawView); rawView = null; }
  scan.clean.group.visible = !on;
  for (const p of pieces) p.obj.visible = !on && !p.away;
  stir();
}

// ---------- Sharing ----------
let card = null, cardJob = 0, filming = null;
async function drawCard() {
  const job = ++cardJob;
  $('save-card').disabled = true;
  const still = drawCard.still;
  const blob = await makePostcard(still, { title: $('share-title').value, note: $('share-note').value, size: stage.room.size, date: new Date() });
  if (job !== cardJob) return;
  card = blob;
  URL.revokeObjectURL($('card-preview').src);
  $('card-preview').src = URL.createObjectURL(blob);
  $('save-card').disabled = false;
}
const shareStatus = text => { $('share-status').textContent = text; };
const failed = error => { console.warn(error); shareStatus('That did not work. Please try again.'); sound.play('nope'); };
async function openShare() {
  pick(null);
  sound.play('shutter');
  drawCard.still = stage.snapshot(POSTCARD_PICTURE.width, POSTCARD_PICTURE.height);
  $('share-title').value = title; shareStatus('');
  $('save-video').hidden = !canRecord();
  $('sharing').showModal();
  await drawCard().catch(failed);
}
async function hand(blob, extension) {
  const result = await shareOrSave(blob, safeName($('share-title').value || title, extension), title);
  if (result !== 'cancelled') sound.play('ribbon');
  shareStatus({ shared: 'Sent.', saved: 'Saved to your downloads.', cancelled: '' }[result]);
}
async function film() {
  const buttons = ['save-card', 'save-video', 'save-model'].map($), start = angle;
  filming = new AbortController(); paused = true;
  shareStatus('Getting the camera ready');
  buttons.forEach(b => { b.disabled = true; }); $('cancel-video').hidden = false;
  try {
    const { blob, extension } = await recordSpin(canvas, {
      seconds: 8, audio: settings.sound ? sound.stream() : null, signal: filming.signal,
      onFrame(p) {
        stage.table.rotation.y = start + p * Math.PI * 2;
        stage.scene.updateMatrixWorld(); stage.moveWalls(1 / 30); if (roomId === 'scan') updateCut(); stage.render();
        shareStatus(`Filming one full turn: ${Math.round(p * 100)}%`);
      },
    });
    await hand(blob, extension);
  } catch (error) { if (error.name === 'AbortError') shareStatus('Filming stopped.'); else failed(error); }
  finally { filming = null; paused = false; buttons.forEach(b => { b.disabled = false; }); $('cancel-video').hidden = true; stage.resize(); stir(); }
}

// ---------- Interface ----------
let toastTimer;
function say(text, seconds = 4) {
  $('toast').textContent = text; $('toast').classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), seconds * 1000);
}
function setHour(h) {
  settings.hour = h; $('hour').value = h;
  stage.setTime(h);
  glowUniform.value = 0.04 + 0.26 * THREE.MathUtils.smoothstep(h, 5, 9) * (1 - THREE.MathUtils.smoothstep(h, 17, 20.5));
  const whole = Math.floor(h * 4) / 4, hr = Math.floor(whole), min = (whole - hr) * 60;
  const text = hr === 24 ? 'Midnight' : `${hr % 12 || 12}${min ? `:${min}` : ''} ${hr < 12 ? 'am' : 'pm'}`;
  $('clock').textContent = text; $('hour').setAttribute('aria-valuetext', text);
  sound.ambience(h < 17.5 && h > 7 ? 'day' : h < 21 ? 'dusk' : 'night');
  stir();
}
function showSettings() {
  for (const id of ['blur', 'paint', 'volume']) { $(id).value = settings[id]; $(id).style.setProperty('--v', `${settings[id] * 100}%`); }
  $('auto').checked = settings.auto;
  $('sound').setAttribute('aria-pressed', settings.sound);
  stage.setBlur(settings.blur); paintUniform.value = settings.paint;
  sound.setVolume(settings.volume); sound.mute(!settings.sound);
}
function roomButtons() {
  const list = [...ROOMS.map(r => [r.id, r.name]), ...(scan ? [['scan', scan.demo ? 'Demo scan' : 'My scan']] : []), ...(stored && (!scan || scan.demo) ? [['stored', 'My scan']] : [])];
  $('rooms').replaceChildren(...list.map(([id, name]) => {
    const b = Object.assign(document.createElement('button'), { textContent: name });
    b.dataset.id = id; b.setAttribute('aria-pressed', id === roomId);
    b.onclick = () => {
      if (id === roomId) return;
      if (id === 'stored') return openStored();
      save(); remember();
      const saved = id === 'scan' && scan.demo ? scan.state : read('dollhouse-rooms')?.[id];
      show(id === 'scan' ? scan.clean : sample(id), saved);
      stage.frame(); sound.play('snap', { strength: 0.5 }); save();
    };
    return b;
  }));
  showChosenRoom();
}
function showChosenRoom() {
  const row = $('rooms'), b = row.querySelector('[aria-pressed=true]');
  if (b) row.scrollLeft = b.offsetLeft - row.offsetLeft - (row.clientWidth - b.offsetWidth) / 2;
}
function pictures() {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  r.setSize(144, 144); r.toneMapping = THREE.ACESFilmicToneMapping;
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.01, 50), key = new THREE.DirectionalLight('#fff2dc', 3.2);
  key.position.set(-2, 4, 3); s.add(key, new THREE.HemisphereLight('#f2f7ff', '#b79a78', 1.7));
  const out = PROPS.map(def => {
    const o = built(def), box = new THREE.Box3().setFromObject(o), ball = box.getBoundingSphere(new THREE.Sphere());
    o.userData.setLit?.(true);
    s.add(o);
    cam.position.copy(ball.center).add(new THREE.Vector3(0.55, 0.5, 1).normalize().multiplyScalar(ball.radius * 4.7));
    cam.lookAt(ball.center); r.render(s, cam); s.remove(o);
    return r.domElement.toDataURL();
  });
  r.dispose(); r.forceContextLoss();
  return out;
}
function tray(images) {
  $('tray').replaceChildren(...PROPS.map((def, i) => {
    const b = document.createElement('button'), img = Object.assign(new Image(), { src: images[i], alt: '', draggable: false });
    b.append(img, def.name);
    let from = null, dragged = false;
    // Captured, so a quick flick out of the tray still counts as a drag
    b.onpointerdown = e => { sound.wake(); from = e; dragged = false; if (e.pointerType === 'mouse') b.setPointerCapture(e.pointerId); };
    b.onpointermove = e => {
      if (!from || dragged) return;
      const dx = e.clientX - from.clientX, dy = e.clientY - from.clientY;
      if (e.pointerType === 'mouse' ? Math.hypot(dx, dy) < 8 : dy > -10) return;
      dragged = true;
      const before = snapshot(), piece = addPiece(def.id);
      if (!piece) return;
      if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
      hold(piece, e.clientX, e.clientY, before);
      piece.obj.position.copy(piece.land);
    };
    b.onpointerup = b.onpointercancel = b.onpointerleave = () => { from = null; };
    b.onclick = () => { if (!dragged) placeFree(def.id); dragged = false; };
    return b;
  }));
}
function buttons() {
  $('undo').onclick = undo; $('undo').disabled = true;
  $('reset').onclick = reset;
  $('bring').onclick = () => { sound.wake(); sound.play('paper'); $('scan-error').hidden = true; $('scan').showModal(); };
  $('share').onclick = () => { sound.wake(); openShare(); };
  $('help').onclick = () => { sound.play('paper'); $('welcome').showModal(); };
  $('start').onclick = () => $('welcome').close();
  $('start-scan').onclick = () => { $('welcome').close(); $('bring').click(); };
  $('sound').onclick = () => { settings.sound = !settings.sound; sound.wake(); showSettings(); save(); };
  const panel = on => { $('panel').hidden = !on; $('adjust').setAttribute('aria-expanded', on); sound.play('paper', { strength: 0.3 }); };
  $('adjust').onclick = () => panel($('panel').hidden);
  $('panel').querySelector('.close').onclick = () => panel(false);
  for (const id of ['blur', 'paint', 'volume']) $(id).oninput = e => { settings[id] = +e.target.value; showSettings(); stir(); save(); };
  $('auto').onchange = e => { settings.auto = e.target.checked; stir(); save(); };
  let hourBefore = null;
  $('hour').oninput = e => { hourBefore ??= snapshot(); setHour(+e.target.value); };
  $('hour').onchange = () => { if (hourBefore) { undoStack.push(hourBefore); $('undo').disabled = false; hourBefore = null; } save(); };
  let named = null;
  $('title').onfocus = () => { named = snapshot(); };
  $('title').onchange = e => { undoStack.push(named); $('undo').disabled = false; title = e.target.value.trim(); save(); };
  $('title').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
  $('turn-piece').onclick = () => { remember(); picked.riders = []; turnPiece(picked, Math.PI / 4); picked.startTurn = undefined; sound.play('place', { strength: 0.25 }); save(); };
  $('light-piece').onclick = () => toggleLight(picked);
  $('away-piece').onclick = () => putAway(picked);
  const reorient = (id, next) => { $(id).onclick = async () => {
    $(id).disabled = true; remember();
    const { turn: t, tip } = next(scan);
    // A quarter turn takes the pieces along; tipped over, there is no telling where they belong
    const placed = pieceState(), turned = tip === scan.tip ? placed.map(s => ({ ...s, p: [s.p[2], s.p[1], -s.p[0]], r: s.r + Math.PI / 2 })) : [];
    await rebuildScan(t, tip, { ...snapshot(), pieces: turned });
    if (placed.length && !turned.length) say('The pieces are put away, because the floor moved. Undo brings them back.', 6);
    sound.play('snap', { strength: 0.6 }); $(id).disabled = false;
  }; };
  reorient('quarter', s => ({ turn: (s.turn + 1) % 4, tip: s.tip }));
  reorient('tip', s => ({ turn: s.turn, tip: (s.tip + 1) % TIPS.length }));
  const raw = $('raw');
  raw.onpointerdown = e => { raw.setPointerCapture(e.pointerId); showRaw(true); };
  raw.onpointerup = raw.onpointercancel = raw.onblur = () => showRaw(false);
  raw.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') showRaw(true); };
  raw.onkeyup = () => showRaw(false);
  $('files').onchange = e => { bring([...e.target.files]); e.target.value = ''; };
  $('messy').onclick = messy;
  $('share-title').oninput = $('share-note').oninput = () => { clearTimeout(drawCard.timer); drawCard.timer = setTimeout(() => drawCard().catch(failed), 250); };
  $('save-card').onclick = () => hand(card, 'png').catch(failed);
  $('save-video').onclick = film;
  $('cancel-video').onclick = () => filming?.abort();
  $('save-model').onclick = async () => {
    shareStatus('Packing the 3D file');
    const buttons = ['save-card', 'save-video', 'save-model'].map($);
    buttons.forEach(b => { b.disabled = true; });
    // Hidden walls belong in the file; put-away pieces and the landing ring do not
    const leave = [ring, ...pieces.filter(p => p.away).map(p => p.obj)].map(o => [o, o.parent]);
    paused = true;
    try {
      stage.unfold();
      leave.forEach(([o]) => o.removeFromParent());
      const blob = await exportMiniature(stage.house);
      await hand(blob, 'glb');
    } catch (error) { failed(error); } finally { leave.forEach(([o, parent]) => parent?.add(o)); paused = false; buttons.forEach(b => { b.disabled = false; }); stir(); }
  };
  $('sharing').onclose = () => filming?.abort();
  for (const d of document.querySelectorAll('dialog')) {
    d.querySelector('.close')?.addEventListener('click', () => d.close());
    if (d.id === 'working') { d.oncancel = e => e.preventDefault(); continue; }
    let outside = false;
    d.onpointerdown = e => { outside = e.target === d; };
    d.onclick = e => { const b = d.getBoundingClientRect(); if (outside && e.target === d && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)) d.close(); };
  }
  $('welcome').onclose = () => { sound.wake(); sound.play('paper', { strength: 0.4 }); document.activeElement?.blur(); };
}

// ---------- The loop ----------
let last = 0, slow = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016), gap = now - last;
  last = now;
  if (paused || document.hidden) return;
  const { controls } = stage;
  if (controls.update()) stir(0.3);
  // The view can slide, but never so far that the house is lost
  const far = Math.hypot(controls.target.x, controls.target.z), limit = stage.radius * 1.3;
  if (far > limit) { controls.target.x *= limit / far; controls.target.z *= limit / far; }
  if (!spinning) {
    if (settings.auto && !held && Math.abs(speed) < 0.3) { speed = 0.22; turn(speed * dt); }
    else if (speed) { const s = coast(angle, speed, dt, stage.notchCount); speed = s.speed; turn(s.angle - angle); }
  }
  sound.spin(spinning || Math.abs(speed) > 0.05 ? speed : 0);
  if (held) { moveHeld(dt); stir(); }
  if (falling.size) settle(dt);
  if (now > busyUntil) { slow = 0; return; }
  stage.table.rotation.y = angle;
  stage.table.updateMatrixWorld();
  if (stage.moveWalls(calm ? 1 : dt)) { sound.play('wall', { strength: 0.25 }); stir(1); }
  if (roomId === 'scan') updateCut();
  const { renderer } = stage;
  if (renderer.getContext().isContextLost()) return;
  // Before drawing: changing the size empties the view
  if (gap > 34 && gap < 400) { if (++slow > 45) { slow = 0; stage.ease(); } } else slow = Math.max(0, slow - 1);
  try { stage.render(); } catch (error) {
    console.error(error);
    if (roomId !== 'scan') throw error;
    flag.set('dollhouse-light', true);
    return toSample('This scan could not be drawn on this device, so here is a sample room.');
  }
  if (onTrial && ++good > 40) trial(false);
  followPicked();
}

async function begin() {
  const cover = $('loading'), at = (p, text) => { cover.style.setProperty('--p', p); if (text) $('loading-text').textContent = text; return pause(30); };
  const uncover = () => { cover.classList.add('gone'); setTimeout(() => cover.remove(), 600); };
  $('loading-skip').onclick = uncover;
  const patience = setTimeout(() => { $('loading-skip').hidden = false; }, 6000);
  try {
    await Promise.race([Promise.all([document.fonts.load('700 20px "Sansita Swashed"'), document.fonts.load('600 16px "Instrument Sans Variable"')]), pause(4000)]);
    await at(0.25, 'Setting up the bench');
    stage = createStage(canvas);
  } catch (error) {
    console.error(error);
    $('loading-text').textContent = 'This toy needs WebGL, which is switched off or missing in this browser.';
    clearTimeout(patience);
    return;
  }
  ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48), new THREE.MeshBasicMaterial({ color: '#ffd65a', depthTest: false, transparent: true }));
  ring.rotation.x = -Math.PI / 2; ring.renderOrder = 9; ring.visible = false;
  stage.house.add(ring);
  guardGraphics();
  buttons();
  await at(0.45, 'Gluing the furniture');
  const saved = read('dollhouse-rooms') ?? {};
  const first = sample(saved.last), hour = settings.hour;
  try { show(first, saved[first.id]); } catch (error) { console.warn(error); show(first); }
  showSettings(); setHour(Number.isFinite(hour) ? hour : DEFAULTS.hour);
  stored = await Promise.race([hasScan(), pause(2000)]) ?? false;
  roomButtons();
  // Running from here on, so that nothing a scan does can keep the sample rooms from showing
  stage.frame(); listen();
  if (flag.get('dollhouse-light')) stage.lighten();
  requestAnimationFrame(tick);
  await at(0.75, 'Sorting the tiny things');
  tray(pictures());
  if (flag.get('dollhouse-trying')) {
    // The page died the last time this scan came on
    flag.set('dollhouse-light', true); trial(false);
    if (stored) say('Your scan was too much for this device last time, so it opens with less detail now. It waits under "My scan".', 14);
  } else if (saved.last === 'scan' && stored) {
    await at(0.85, 'Unpacking your room');
    busy = true;
    try { await reopen(); stage.frame(); } catch (error) { console.warn(error); say(`Your scan did not open. ${error.message}`, 9); } finally { busy = false; }
  }
  await at(0.95, 'Switching on the lamps');
  stir(2);
  await at(1);
  clearTimeout(patience);
  uncover();
  $('welcome').showModal();
}
begin();
if (import.meta.env.DEV) window.toy = { get stage() { return stage; }, get pieces() { return pieces; }, get scan() { return scan; }, get state() { return { roomId, angle, speed, held: !!held, picked: picked?.prop ?? picked?.obj.name }; }, setHour, stir };
