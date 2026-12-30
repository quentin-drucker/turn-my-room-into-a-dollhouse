// The workbench: cutting mat, turntable, light and lens. 1 unit = 1 m of the real room, so the bench is 24 times life size.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const CM = 0.24;
const MAT_Y = -0.62;
export const MAX_LAMPS = 6;
const small = matchMedia('(max-width: 760px), (pointer: coarse)').matches;

function drawn(w, h, paint, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

function paintMat(g, w, h) {
  g.fillStyle = '#1f6b5c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.025)' : 'rgba(0,20,20,.05)';
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  const m = w * 0.035, cols = 84, step = (w - 2 * m) / cols, rows = Math.floor((h - 2 * m) / step);
  const right = m + cols * step, bottom = m + rows * step;
  const line = (x1, y1, x2, y2, a, lw) => {
    g.strokeStyle = `rgba(255,214,90,${a})`; g.lineWidth = lw;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  };
  for (let i = 0; i <= cols; i++) line(m + i * step, m, m + i * step, bottom, i % 5 ? 0.13 : 0.5, i % 5 ? 1 : 2);
  for (let i = 0; i <= rows; i++) line(m, m + i * step, right, m + i * step, i % 5 ? 0.13 : 0.5, i % 5 ? 1 : 2);
  line(m, bottom, m + (bottom - m), m, 0.45, 2);
  line(right, bottom, right - (bottom - m), m, 0.45, 2);
  g.fillStyle = 'rgba(255,214,90,.8)'; g.font = `600 ${step * 0.95}px "Instrument Sans Variable", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i <= cols; i += 5) g.fillText(i, m + i * step, bottom + m * 0.45);
  for (let i = 5; i <= rows; i += 5) g.fillText(i, m * 0.5, bottom - i * step);
  // Old knife cuts
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * w, y = Math.random() * h, a = Math.random() * 6.3, l = 30 + Math.random() * 220;
    g.strokeStyle = 'rgba(5,40,35,.35)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
}

const paintWood = (base, dark) => (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const y = Math.random() * h, amp = 2 + Math.random() * 7, f = 0.004 + Math.random() * 0.006, p = Math.random() * 9;
    g.strokeStyle = dark; g.globalAlpha = 0.03 + Math.random() * 0.13; g.lineWidth = 0.6 + Math.random() * 3;
    g.beginPath();
    for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * f + p) * amp);
    g.stroke();
  }
  g.globalAlpha = 1;
};

/** Depth-aware blur that makes a real room read as something a few centimeters tall. */
const lens = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null }, near: { value: 1 }, far: { value: 100 },
    focus: { value: 20 }, amount: { value: 1 }, aspect: { value: 1 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */`
    #include <packing>
    varying vec2 vUv;
    uniform sampler2D tDiffuse, tDepth;
    uniform float near, far, focus, amount, aspect;
    float dist(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, near, far); }
    float coc(float d){ return clamp(abs(d - focus) / d * 3.2 - .16, 0., 1.) * amount; }
    void main(){
      float here = dist(vUv), c0 = coc(here);
      vec3 sum = texture2D(tDiffuse, vUv).rgb; float total = 1.;
      // A different spin per pixel turns repeated edges into fine grain
      float a = 6.2832 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
      if (amount > 0.) for (int i = 1; i <= TAPS; i++) {
        a += 2.39996;
        float r = sqrt(float(i) / float(TAPS)) * .017;
        vec2 uv = vUv + vec2(cos(a) / aspect, sin(a)) * r;
        float d = dist(uv), c = coc(d);
        if (d > here) c = min(c, c0 * 1.5);
        float w = smoothstep(r - .0035, r + .0035, c * .017 + .0005);
        sum += min(texture2D(tDiffuse, uv).rgb, vec3(6.)) * w; total += w;
      }
      vec3 col = sum / total;
      col *= 1. - .3 * smoothstep(.45, .95, length((vUv - .5) * vec2(1.05, 1.)));
      gl_FragColor = vec4(col, 1.);
    }`,
};

/** Draws the scene into its own target, because the lens needs the depth. */
class ScenePass extends Pass {
  constructor(scene, camera, samples) {
    super();
    Object.assign(this, { scene, camera });
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(1, 1) });
    this.copy = new FullScreenQuad(new THREE.MeshBasicMaterial({ map: this.target.texture, depthTest: false, depthWrite: false, toneMapped: false }));
  }
  setSize(w, h) { this.target.setSize(w, h); }
  render(renderer, write) {
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(this.renderToScreen ? null : write); this.copy.render(renderer);
  }
}

const mix = (stops, t) => {
  let i = stops.findIndex(s => s[0] >= t);
  if (i <= 0) i = 1;
  const [t0, a] = stops[i - 1], [t1, b] = stops[i], k = THREE.MathUtils.clamp((t - t0) / (t1 - t0), 0, 1);
  return typeof a === 'number' ? a + (b - a) * k : new THREE.Color(a).lerp(new THREE.Color(b), k);
};
const SUN = [[6, '#ff9d6b'], [8.5, '#ffe0b0'], [13, '#fff4e2'], [17, '#ffc37e'], [19.5, '#ff7a4d'], [21, '#5c78c9'], [24, '#5c78c9']];
const SUN_POWER = [[6, 1.5], [9, 2.7], [13, 3], [17, 2.9], [19.5, 1.5], [21, 0.6], [24, 0.5]];
const SKY = [[6, '#c5b4d6'], [10, '#dcebf2'], [16, '#e6e9ea'], [19.5, '#8f86b5'], [21, '#3c4f86'], [24, '#2a3a6b']];
const SKY_POWER = [[6, 0.55], [10, 0.8], [16, 0.7], [19.5, 0.5], [21, 0.6], [24, 0.5]];
const BACK = [[6, '#6d6480'], [10, '#7f9a97'], [16, '#83907f'], [19.5, '#4a3b55'], [21, '#12192b'], [24, '#0c1220']];
const ENV = [[6, 0.2], [10, 0.32], [16, 0.3], [19.5, 0.18], [21, 0.1], [24, 0.08]];

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7f9a97');
  scene.fog = new THREE.Fog('#7f9a97', 34, 80);
  function reflections() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }
  reflections();

  const camera = new THREE.PerspectiveCamera(26, 1, 1, 130);
  const controls = new OrbitControls(camera, canvas);
  controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.screenSpacePanning = false;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = 1.42;
  controls.maxDistance = 48;

  // Bench
  const cast = m => { m.castShadow = m.receiveShadow = true; return m; };
  const bench = new THREE.Mesh(new THREE.PlaneGeometry(170, 170),
    new THREE.MeshStandardMaterial({ map: drawn(1024, 1024, paintWood('#6a4730', '#2c170c'), [9, 9]), roughness: 0.75 }));
  bench.rotation.x = -Math.PI / 2; bench.position.y = MAT_Y - 0.08; bench.receiveShadow = true;
  const mat = new THREE.Mesh(new THREE.BoxGeometry(90 * CM, 0.08, 60 * CM), [
    ...Array(2).fill(new THREE.MeshStandardMaterial({ color: '#17483f', roughness: 0.9 })),
    new THREE.MeshStandardMaterial({ map: drawn(small ? 2048 : 4096, small ? 1365 : 2730, paintMat), roughness: 0.82 }),
    ...Array(3).fill(new THREE.MeshStandardMaterial({ color: '#17483f', roughness: 0.9 })),
  ]);
  mat.position.y = MAT_Y - 0.04; mat.receiveShadow = true;
  scene.add(bench, mat, tools(cast));

  // Turntable: the disc's radius follows the room, so it is a unit cylinder that gets scaled
  const table = new THREE.Group();
  scene.add(table);
  const maple = drawn(1024, 1024, paintWood('#d9a866', '#7a4516'));
  const top = cast(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.24, 128), new THREE.MeshPhysicalMaterial({ map: maple, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5 })));
  top.position.y = -0.24;
  const foot = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.78, 0.26, 64), new THREE.MeshStandardMaterial({ color: '#17233c', roughness: 0.6 })));
  foot.position.y = -0.49;
  scene.add(foot);
  const notchCount = 24;
  const notches = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 16), new THREE.MeshStandardMaterial({ color: '#c99a3a', metalness: 0.9, roughness: 0.35 }), notchCount);
  const plinth = cast(new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), new THREE.MeshStandardMaterial({ map: drawn(512, 512, paintWood('#e6c792', '#8a5a26')), roughness: 0.7 })));
  plinth.position.y = -0.07;
  const house = new THREE.Group();
  house.position.y = 0.06; // shows the edge of the floor
  table.add(top, notches, plinth, house);

  // Light
  const sun = new THREE.DirectionalLight('#fff', 3);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 2048 : 4096);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025; sun.shadow.radius = 3;
  const sky = new THREE.HemisphereLight('#dcebf2', '#5a4a38', 1);
  scene.add(sun, sun.target, sky);
  // A fixed pool: adding or removing lights would recompile every material mid-drag
  const bulbs = Array.from({ length: MAX_LAMPS }, (_, i) => {
    const l = new THREE.PointLight('#ffc27a', 0, 6, 1.7);
    if (i < (small ? 1 : 2)) { l.castShadow = true; l.shadow.mapSize.setScalar(512); l.shadow.bias = -0.004; l.shadow.normalBias = 0.03; l.shadow.camera.near = 0.05; l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; }
    house.add(l);
    return l;
  });

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  const scenePass = new ScenePass(scene, camera, 4);
  const lensPass = new ShaderPass({ ...lens, defines: { TAPS: small ? 32 : 72 } });
  lensPass.uniforms.tDepth.value = scenePass.target.depthTexture;
  composer.addPass(scenePass); composer.addPass(lensPass); composer.addPass(new OutputPass());

  let room = null, walls = [], radius = 4, blur = 0.6;
  let quality = Math.min(devicePixelRatio, small ? 1.6 : 2);

  function resize(w = innerWidth, h = innerHeight, ratio = quality, dock = w < 760 ? 0.03 : Math.min(0.24, 170 / h)) {
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio); composer.setSize(w, h);
    camera.aspect = w / h; lensPass.uniforms.aspect.value = camera.aspect;
    // Center the house in the space above the controls
    camera.setViewOffset(w, h, 0, h * dock / 2, w, h);
  }

  function frame() {
    // Stand far enough back that the whole turntable fits, on narrow phones too
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.min(46, (radius * 1.02) / (half * Math.min(0.92, camera.aspect * 1.02)));
    controls.target.set(0, Math.min(1, room ? room.size.h * 0.3 : 0.8), 0);
    camera.position.setFromSphericalCoords(dist, 0.98, 0.62).add(controls.target);
    controls.update();
  }

  function setRoom(next) {
    if (room) house.remove(room.group);
    room = next;
    const { w, h, d } = room.size;
    house.add(room.group);
    radius = Math.hypot(w, d) / 2 + 0.55;
    top.scale.set(radius, 1, radius); foot.scale.set(radius, 1, radius);
    plinth.scale.set(w + 0.34, 1, d + 0.34);
    const m = new THREE.Matrix4();
    for (let i = 0; i < notchCount; i++) {
      const a = i / notchCount * Math.PI * 2;
      notches.setMatrixAt(i, m.makeTranslation(Math.cos(a) * (radius - 0.16), -0.115, Math.sin(a) * (radius - 0.16)));
    }
    notches.instanceMatrix.needsUpdate = true; notches.computeBoundingSphere();
    controls.minDistance = 3.2;
    const s = radius + h * 0.6;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 60 });
    sun.shadow.camera.updateProjectionMatrix();
    walls = [];
    const out = { north: [0, -1, d / 2], south: [0, 1, d / 2], east: [1, 0, w / 2], west: [-1, 0, w / 2] };
    for (const [side, [x, z, reach]] of Object.entries(out)) {
      const mesh = room.group.getObjectByName(`wall-${side}`);
      if (mesh) walls.push({ mesh, x, z, reach, open: 0, want: 0, y: mesh.position.y, foot: wallFoot(mesh) });
    }
  }

  const eye = new THREE.Vector3();
  /** Lowers whichever walls stand between the viewer and the room. Returns how many started to move. */
  function moveWalls(dt) {
    let started = 0;
    house.worldToLocal(eye.copy(camera.position));
    for (const w of walls) {
      const past = eye.x * w.x + eye.z * w.z - w.reach;
      const want = past > (w.want ? -0.2 : 0.2) ? 1 : 0;
      if (want !== w.want) { w.want = want; started++; }
      w.open += (w.want - w.open) * (1 - Math.exp(-dt * 11));
      if (Math.abs(w.want - w.open) < 0.004) w.open = w.want;
      w.mesh.visible = w.open < 0.985;
      const k = Math.max(0.01, 1 - w.open);
      w.mesh.scale.y = k; w.mesh.position.y = w.foot + (w.y - w.foot) * k;
    }
    return started;
  }

  /** Stands every wall up again, for the 3D file. */
  function unfold() {
    for (const w of walls) { w.open = w.want = 0; w.mesh.visible = true; w.mesh.scale.y = 1; w.mesh.position.y = w.y; }
    house.updateMatrixWorld(true);
  }

  /** 1 per side once its wall is on the way down: north, south, east, west. */
  const wallsOpen = () => ['north', 'south', 'east', 'west'].map(side => (walls.find(w => w.mesh.name === `wall-${side}`)?.want ? 1 : 0));

  function setTime(t) {
    const day = THREE.MathUtils.clamp((t - 5) / 15.5, 0, 1), a = (day - 0.5) * 2.1;
    const moon = t > 20.4;
    const dir = moon ? new THREE.Vector3(-0.55, 1, 0.45) : new THREE.Vector3(Math.sin(a) * 1.1, 0.2 + Math.cos(a) * 0.9, 0.62);
    sun.position.copy(dir.normalize().multiplyScalar(28));
    sun.color.copy(mix(SUN, t)); sun.intensity = mix(SUN_POWER, t);
    sky.color.copy(mix(SKY, t)); sky.intensity = mix(SKY_POWER, t);
    scene.environmentIntensity = mix(ENV, t);
    scene.background.copy(mix(BACK, t)); scene.fog.color.copy(scene.background);
  }

  /** lamps: [{ position, light }] where light is a prop's userData.light, already lit. */
  function setLamps(lamps) {
    bulbs.forEach((b, i) => {
      const l = lamps[i];
      b.intensity = l ? l.light.intensity * 3 : 0;
      if (b.castShadow) b.shadow.autoUpdate = !!l; // six extra drawings of the room, even for a dark lamp
      if (!l) return;
      b.color.set(l.light.color); b.distance = l.light.distance * 1.6; b.position.copy(l.position);
    });
  }

  function render() {
    lensPass.uniforms.amount.value = blur;
    lensPass.uniforms.focus.value = camera.position.distanceTo(controls.target);
    lensPass.uniforms.near.value = camera.near; lensPass.uniforms.far.value = camera.far;
    composer.render();
  }

  /** A still at any size, without disturbing the view. */
  function snapshot(w, h) {
    const keep = quality, pos = camera.position.clone();
    resize(w, h, 1, 0);
    render();
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(canvas, 0, 0);
    camera.position.copy(pos);
    resize(innerWidth, innerHeight, keep);
    render();
    return c;
  }

  setTime(16);
  resize();
  return {
    renderer, scene, camera, controls, table, house, notchCount,
    get radius() { return radius; }, get room() { return room; },
    setRoom, setTime, setLamps, setBlur: v => { blur = v; }, moveWalls, wallsOpen, unfold, frame, resize, render, snapshot,
    /** After the graphics card dropped everything: remake what was drawn only once. */
    revive() { reflections(); for (const b of bulbs) if (b.castShadow) b.shadow.needsUpdate = true; resize(); },
    /** Settles for less, for a device that ran out of memory. */
    lighten() {
      quality = Math.min(quality, 1.2);
      sun.shadow.mapSize.setScalar(1024); sun.shadow.map?.dispose(); sun.shadow.map = null;
      resize();
    },
    /** Trades sharpness for speed when frames come in slowly. */
    ease() { if (quality > 0.9) { quality = Math.max(0.9, quality * 0.82); resize(); } },
  };
}

function wallFoot(mesh) {
  const box = new THREE.Box3().setFromObject(mesh);
  return mesh.parent.worldToLocal(new THREE.Vector3(0, box.min.y, 0)).y;
}

/** Life-size things beside the miniature: they are what tells the eye how small the room is. */
function tools(cast) {
  const g = new THREE.Group();
  const std = (color, roughness = 0.6, more) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const add = (geo, m, x, y, z, parent = g) => { const o = cast(new THREE.Mesh(geo, m)); o.position.set(x, y, z); parent.add(o); return o; };
  const cyl = (r1, r2, h, n = 32) => new THREE.CylinderGeometry(r1, r2, h, n);

  const pencil = new THREE.Group();
  add(cyl(0.085, 0.085, 3.6, 6), std('#ffd65a', 0.45), 0, 0, 0, pencil);
  add(cyl(0.085, 0.018, 0.4, 6), std('#e2bd86', 0.8), 0, -2, 0, pencil);
  add(cyl(0.02, 0.002, 0.08, 6), std('#222', 0.5), 0, -2.22, 0, pencil);
  add(cyl(0.09, 0.09, 0.22), std('#b9b9b0', 0.35, { metalness: 0.9 }), 0, 1.9, 0, pencil);
  add(cyl(0.085, 0.085, 0.24), std('#e58b86', 0.9), 0, 2.12, 0, pencil);
  pencil.rotation.set(Math.PI / 2, 0, -0.9); pencil.position.set(7.2, MAT_Y + 0.08, 4.2);
  g.add(pencil);

  for (const [x, z, color, open] of [[-7.6, -3.6, '#c8452f', 0], [-6.7, -4.7, '#2f55a8', 0], [-8.4, -5, '#ffd65a', 1]]) {
    const y = MAT_Y;
    add(cyl(0.42, 0.42, 0.72), new THREE.MeshPhysicalMaterial({ color, roughness: 0.15, clearcoat: 1 }), x, y + 0.36, z);
    add(cyl(0.44, 0.44, 0.2), std('#e8f1f2', 0.4), open ? x + 1.15 : x, open ? y + 0.1 : y + 0.8, open ? z + 0.25 : z);
  }
  const brush = new THREE.Group();
  add(cyl(0.05, 0.09, 3.4), std('#17233c', 0.35), 0, 0, 0, brush);
  add(cyl(0.09, 0.075, 0.6), std('#d8d3c4', 0.3, { metalness: 0.9 }), 0, -1.95, 0, brush);
  add(cyl(0.075, 0.004, 0.55), std('#c8452f', 0.9), 0, -2.5, 0, brush);
  brush.rotation.set(Math.PI / 2, 0, 0.75); brush.position.set(-7.5, MAT_Y + 0.1, 3.9);
  g.add(brush);

  const rule = add(new THREE.BoxGeometry(30 * CM, 0.03, 0.75), [
    ...Array(2).fill(std('#aeb4b4', 0.35, { metalness: 0.85 })),
    new THREE.MeshStandardMaterial({
      metalness: 0.7, roughness: 0.38,
      map: drawn(2048, 214, (c, w, h) => {
        c.fillStyle = '#c4cbca'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#17233c'; c.font = '600 44px "Instrument Sans Variable", sans-serif'; c.textAlign = 'center';
        for (let i = 0; i <= 300; i++) {
          const x = 20 + i * (w - 40) / 300;
          c.fillRect(x, 0, 2, i % 10 ? (i % 5 ? 26 : 42) : 62);
          if (i % 10 === 0 && i && i < 300) c.fillText(i / 10, x, 108);
        }
      }),
    }),
    ...Array(3).fill(std('#aeb4b4', 0.35, { metalness: 0.85 })),
  ], 1, MAT_Y + 0.02, 6.1);
  rule.rotation.y = 0.05;

  const spool = new THREE.Group();
  add(cyl(0.42, 0.42, 0.1), std('#dcb277', 0.7), 0, 0.05, 0, spool);
  add(cyl(0.34, 0.34, 0.62), std('#a5456b', 0.95), 0, 0.41, 0, spool);
  add(cyl(0.42, 0.42, 0.1), std('#dcb277', 0.7), 0, 0.77, 0, spool);
  spool.position.set(7.9, MAT_Y, -4.3);
  g.add(spool);
  return g;
}
