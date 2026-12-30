import '@fontsource/sansita-swashed/800.css';
import '@fontsource-variable/instrument-sans/wght.css';
import { BufferGeometry, Group, Line, LineLoop, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Points } from 'three';
import { cleanText, coverCrop, fitText, formatMiniature, formatReal, isRtl, pickVideoType, titleOrDefault } from './share-core.js';

export { safeName } from './share-core.js';

const NAVY = '#17233C';
const GREEN = '#1F6B5C';
const YELLOW = '#FFD65A';
const SKY = '#E8F1F2';
const DISPLAY = '"Sansita Swashed", system-ui, sans-serif';
const SMALL = '"Instrument Sans Variable", system-ui, sans-serif';

const CARD = { w: 1800, h: 1200 };
const TRIM = 54;
const PANEL_W = 500;
const PAD = 40;
/** Render the source at this shape and nothing gets cropped. */
export const POSTCARD_PICTURE = { width: CARD.w - 2 * TRIM - PANEL_W, height: CARD.h - 2 * TRIM };

function newCanvas(width, height) {
  return Object.assign(document.createElement('canvas'), { width, height });
}

export async function makePostcard(sourceCanvas, { title, note, size, date }) {
  const { width: picW, height: picH } = POSTCARD_PICTURE;
  const card = newCanvas(CARD.w, CARD.h);
  const ctx = card.getContext('2d');
  ctx.fillStyle = SKY;
  ctx.fillRect(0, 0, CARD.w, CARD.h);
  // Before any await: a WebGL canvas may lose its picture once this task ends.
  const crop = coverCrop(sourceCanvas.width, sourceCanvas.height, picW, picH);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, crop.x, crop.y, crop.w, crop.h, TRIM, TRIM, picW, picH);

  const heading = titleOrDefault(title);
  const message = cleanText(note);
  const day = new Date(date ?? Date.now()).toLocaleDateString('en-US', { dateStyle: 'long' });
  // Without a connection the card still gets made, in system type.
  await Promise.allSettled([
    document.fonts.load(`800 100px ${DISPLAY}`, heading + '1:24'),
    document.fonts.load(`500 28px ${SMALL}`, message + day + 'Turn My Room 0123456789.'),
    document.fonts.load(`700 28px ${SMALL}`, 'Room Miniature'),
  ]);

  const panelX = TRIM + picW;
  const left = panelX + PAD;
  const right = panelX + PANEL_W - PAD;
  const width = right - left;
  const text = (string, x, y, font, color, align = 'left') => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.direction = isRtl(string) ? 'rtl' : 'ltr';
    ctx.fillText(string, x, y);
  };
  const block = (string, { y, weight, family, offset, ...fit }) => {
    const font = (px) => `${weight} ${px}px ${family}`;
    ctx.direction = isRtl(string) ? 'rtl' : 'ltr';
    const { size: px, lines } = fitText(string, {
      ...fit, width, measure: (s, at) => { ctx.font = font(at); return ctx.measureText(s).width; },
    });
    const [x, align] = isRtl(string) ? [right, 'right'] : [left, 'left'];
    const draw = (color, shift) => lines.forEach((line, i) =>
      text(line, x + shift, y + shift + px * (0.82 + i * fit.leading), font(px), color, align));
    if (offset) draw(GREEN, px * offset); // the second ink, slightly out of register
    draw(NAVY, 0);
    return y + lines.length * px * fit.leading;
  };

  // The plates sit a few pixels off, so a sliver of paper shows, as on a cheap two-ink press.
  ctx.fillStyle = YELLOW;
  ctx.fillRect(panelX + 5, TRIM - 3, PANEL_W, picH);
  ctx.fillStyle = GREEN;
  ctx.fillRect(panelX + 9, TRIM + 2, PANEL_W, 158);
  text('1:24', left, TRIM + 112, `800 96px ${DISPLAY}`, YELLOW);
  text('Turn My Room', left + 212, TRIM + 74, `600 28px ${SMALL}`, SKY);
  text('into a Dollhouse', left + 212, TRIM + 110, `600 28px ${SMALL}`, SKY);

  const top = TRIM + 200;
  const specs = CARD.h - TRIM - 392;
  const noteH = message ? 150 : 0;
  const leading = isRtl(heading) ? 1.3 : 1.02;
  let y = block(heading, {
    y: top, height: specs - top - noteH - 80, max: 128, min: 44, leading, weight: 800, family: DISPLAY, offset: 0.04,
  }) + 22;
  if (message) {
    y = block(message, { y, height: noteH, max: 32, min: 25, leading: 1.32, weight: 500, family: SMALL }) + 14;
  }
  const mirrored = isRtl(message || heading);
  text(`Built ${day}`, mirrored ? right : left, y + 24, `500 25px ${SMALL}`, GREEN, mirrored ? 'right' : 'left');

  // Room and miniature sizes
  ctx.fillStyle = NAVY;
  ctx.fillRect(left, specs, width, 5);
  const [midX, bold, plain] = [right - 150, `700 26px ${SMALL}`, `500 28px ${SMALL}`];
  text('Room', midX, specs + 46, bold, NAVY, 'right');
  text('Miniature', right, specs + 46, bold, GREEN, 'right');
  [['Width', size.w], ['Depth', size.d], ['Height', size.h]].forEach(([name, meters], i) => {
    const rowY = specs + 92 + i * 42;
    text(name, left, rowY, plain, NAVY);
    text(formatReal(meters), midX, rowY, plain, NAVY, 'right');
    text(formatMiniature(meters), right, rowY, plain, GREEN, 'right');
  });

  // Scale bar: real meters above, what they measure on the miniature below
  const barY = specs + 268;
  const step = width / 4;
  for (let i = 0; i <= 4; i++) {
    const x = left + i * step;
    const align = i === 0 ? 'left' : i === 4 ? 'right' : 'center';
    text(i ? `${i}` : '0 m', x, barY - 12, `600 23px ${SMALL}`, NAVY, align);
    text(i ? formatMiniature(i).slice(0, -3) : '0 cm', x, barY + 54, `600 23px ${SMALL}`, GREEN, align);
    if (i === 4) break;
    ctx.fillStyle = i % 2 ? GREEN : NAVY;
    ctx.fillRect(x, barY + (i % 2 ? 14 : 0), step, 14);
  }
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 3;
  ctx.strokeRect(left, barY, width, 28);

  cutMarks(ctx);
  return new Promise((resolve, reject) => {
    card.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The postcard could not be saved as a picture.'))), 'image/png');
  });
}

function cutMarks(ctx) {
  const line = (...points) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  };
  for (const [color, shift] of [[GREEN, 2], [NAVY, 0]]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    for (const x of [TRIM, CARD.w - TRIM]) {
      for (const [from, to] of [[8, 40], [CARD.h - 40, CARD.h - 8]]) line([x + shift, from + shift], [x + shift, to + shift]);
    }
    for (const y of [TRIM, CARD.h - TRIM]) {
      for (const [from, to] of [[8, 40], [CARD.w - 40, CARD.w - 8]]) line([from + shift, y + shift], [to + shift, y + shift]);
    }
    // Register targets
    for (const [cx, cy] of [[CARD.w / 2, 26], [CARD.w / 2, CARD.h - 26]]) {
      ctx.beginPath();
      ctx.arc(cx + shift, cy + shift, 9, 0, Math.PI * 2);
      ctx.stroke();
      line([cx - 17 + shift, cy + shift], [cx + 17 + shift, cy + shift]);
      line([cx + shift, cy - 17 + shift], [cx + shift, cy + 17 + shift]);
    }
  }
}

const supported = (type) => MediaRecorder.isTypeSupported(type);

export function canRecord() {
  return typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype && !!pickVideoType(supported, false);
}

// The first H.264 encoder of a visit can take seconds to start in Chrome, which would freeze the
// opening of the video. A throwaway recording takes that wait instead. Resolves to false if the
// encoder never starts, whatever isTypeSupported promised.
async function warmUp(mimeType, width, height, signal) {
  const blank = newCanvas(width, height);
  const stream = blank.captureStream();
  const recorder = new MediaRecorder(stream, { mimeType });
  const started = await new Promise((resolve) => {
    recorder.onstart = () => resolve(true);
    recorder.onerror = () => resolve(false);
    signal?.addEventListener('abort', () => resolve(false), { once: true });
    setTimeout(resolve, 10_000, false);
    blank.getContext('2d').fillRect(0, 0, 1, 1);
    recorder.start();
  });
  if (recorder.state !== 'inactive') recorder.stop();
  stream.getTracks().forEach((track) => track.stop());
  signal?.throwIfAborted();
  return started;
}

/** Rejects with the signal's reason (an AbortError) when canceled. Pauses while the tab is hidden. */
export async function recordSpin(canvas, { seconds = 6, fps = 30, onFrame, audio = null, signal } = {}) {
  signal?.throwIfAborted();
  let usable = supported;
  if (!await warmUp(pickVideoType(usable, false), canvas.width, canvas.height, signal)) {
    const webm = (type) => supported(type) && type.startsWith('video/webm');
    if (pickVideoType(webm, false)) usable = webm;
  }
  const sound = (audio?.getAudioTracks() ?? []).map((track) => track.clone());
  const mimeType = pickVideoType(usable, sound.length > 0);
  // No rate here: with one, Chrome skips about a fifth of the frames. tick() keeps the pace.
  const picture = canvas.captureStream();
  const cleanup = new AbortController();
  let frame = 0;
  let drain = 0;
  let recorder;
  try {
    recorder = new MediaRecorder(new MediaStream([...picture.getVideoTracks(), ...sound]), {
      mimeType,
      videoBitsPerSecond: Math.min(16e6, Math.max(4e6, canvas.width * canvas.height * fps * 0.15)),
    });
    const chunks = [];
    await new Promise((resolve, reject) => {
      const on = (target, type, listener) => target?.addEventListener(type, listener, { signal: cleanup.signal });
      let elapsed = 0;
      let last = 0;
      let drawn = 0;
      // Progress follows the clock, not a frame count, so a slow device drops frames and the
      // video still lasts `seconds`.
      const tick = () => {
        try {
          const now = performance.now(); // the time passed to this callback lags on a busy device
          elapsed += Math.max(0, now - last);
          last = now;
          const progress = Math.min(1, elapsed / (seconds * 1000));
          const index = Math.floor((elapsed * fps) / 1000 + 0.01);
          if (index > drawn || progress === 1) {
            drawn = index;
            onFrame?.(progress);
          }
          if (progress < 1) {
            frame = requestAnimationFrame(tick);
            return;
          }
          // Frames still being encoded are lost on stop. Waiting adds no length once the sound ends.
          sound.forEach((track) => track.stop());
          drain = setTimeout(() => recorder.state !== 'inactive' && recorder.stop(), 400);
        } catch (error) {
          reject(error);
        }
      };
      const run = () => {
        cancelAnimationFrame(frame);
        last = performance.now();
        frame = requestAnimationFrame(tick);
      };
      on(signal, 'abort', () => reject(signal.reason));
      on(recorder, 'error', (event) => reject(event.error ?? new Error('Recording failed.')));
      on(recorder, 'dataavailable', (event) => event.data.size && chunks.push(event.data));
      on(recorder, 'stop', resolve);
      on(document, 'visibilitychange', () => {
        if (document.hidden && recorder.state === 'recording') {
          cancelAnimationFrame(frame);
          recorder.pause();
        } else if (!document.hidden && recorder.state === 'paused') {
          recorder.resume();
          run();
        }
      });
      // Not timed from the recorder's 'start' event: Chrome fires it only once its encoder is warm,
      // seconds later the first time, while the video already runs from this first frame.
      onFrame?.(0);
      recorder.start();
      if (document.hidden) recorder.pause(); else run();
    });
    if (!chunks.length) throw new Error('The recording came out empty.');
    // The bare type: share sheets turn down files whose type lists codecs.
    const type = (recorder.mimeType || mimeType).split(';')[0];
    return { blob: new Blob(chunks, { type }), extension: type === 'video/mp4' ? 'mp4' : 'webm' };
  } finally {
    cleanup.abort();
    cancelAnimationFrame(frame);
    clearTimeout(drain);
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    [...picture.getTracks(), ...sound].forEach((track) => track.stop());
  }
}

/** The group's own position, turn and scale are kept; its parents' are not. */
export async function exportMiniature(group, { scale = 1 / 24 } = {}) {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  const geometries = new Map();
  const materials = new Map();
  const memo = (map, key, make) => map.get(key) ?? map.set(key, make()).get(key);

  // glTF always applies vertex colors, so they are left out where the material ignores them.
  // Other custom attributes only feed patched shaders and would bloat the file.
  const plainGeometry = (source, colors) => memo(memo(geometries, source, () => new Map()), colors, () => {
    const copy = new BufferGeometry();
    for (const name of ['position', 'normal', 'tangent', 'uv', 'uv1', 'uv2', 'uv3', ...(colors ? ['color'] : [])]) {
      if (source.attributes[name]) copy.setAttribute(name, source.attributes[name]);
    }
    copy.setIndex(source.index);
    copy.groups = source.groups;
    copy.drawRange = source.drawRange;
    return copy;
  });
  const plainMaterial = (source, isPoints) => {
    if (!isPoints && (source.isMeshStandardMaterial || source.isMeshBasicMaterial)) return source;
    return memo(materials, source, () => {
      const { name, map = null, side, transparent, opacity, alphaTest, vertexColors } = source;
      // Points and lines have no normals to light, so they are saved as unlit.
      const Type = isPoints || source.isLineBasicMaterial ? MeshBasicMaterial : MeshStandardMaterial;
      const copy = new Type({ name, map, side, transparent, opacity, alphaTest, vertexColors });
      if (source.color) copy.color.copy(source.color);
      return copy;
    });
  };

  const root = new Group();
  root.name = 'Dollhouse';
  root.scale.setScalar(scale);
  group.updateWorldMatrix(true, true);
  const toParent = new Matrix4();
  if (group.parent) toParent.copy(group.parent.matrixWorld).invert();
  group.traverse((object) => {
    const Type = object.isMesh ? Mesh : object.isPoints ? Points
      : object.isLineSegments ? LineSegments : object.isLineLoop ? LineLoop : object.isLine ? Line : null;
    const list = [object.material].flat();
    if (!Type || !object.geometry.attributes.position || list.some((m) => m.isShadowMaterial)) return;
    const geometry = plainGeometry(object.geometry, list.some((m) => m.vertexColors));
    const plain = list.map((m) => plainMaterial(m, object.isPoints));
    // Instances become separate parts, since few 3D apps read the instancing extension.
    for (let i = 0; i < (object.isInstancedMesh ? object.count : 1); i++) {
      const part = new Type(geometry, Array.isArray(object.material) ? plain : plain[0]);
      part.name = object.name;
      part.matrixAutoUpdate = false;
      part.matrix.multiplyMatrices(toParent, object.matrixWorld);
      if (object.isInstancedMesh) {
        const instance = new Matrix4();
        object.getMatrixAt(i, instance);
        part.matrix.multiply(instance);
      }
      root.add(part);
    }
  });
  const data = await new GLTFExporter().parseAsync(root, { binary: true });
  return new Blob([data], { type: 'model/gltf-binary' });
}

export async function shareOrSave(blob, filename, title) {
  const file = new File([blob], filename, { type: blob.type });
  const canShare = matchMedia('(pointer: coarse)').matches
    && navigator.userActivation?.isActive !== false // it runs out during a long recording
    && navigator.canShare?.({ files: [file] });
  if (canShare) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (error) {
      if (error.name === 'AbortError') return 'cancelled';
    }
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return 'saved';
}
