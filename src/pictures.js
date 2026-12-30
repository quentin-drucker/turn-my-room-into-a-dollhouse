// Prepares the photos on a scan: small enough for a phone's memory, no black gaps between patches, not too dark.
import * as THREE from 'three';

/** Width and height that fit a pixel budget, keeping the shape. */
export function fitted(width, height, maxPixels) {
  const k = Math.min(1, Math.sqrt(maxPixels / (width * height)));
  return [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))];
}

function drawn(image, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No memory left for pictures.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);
  return canvas;
}

/** Shrinks every picture of a loaded scan so that together they stay within the budget. */
export function shrinkPictures(object, maxPixels) {
  const maps = new Set();
  object.traverse(({ material }) => { for (const m of [material ?? []].flat()) if (m.map?.image?.width) maps.add(m.map); });
  for (const map of maps) {
    const { image } = map, [w, h] = fitted(image.width, image.height, maxPixels / maps.size);
    if (w === image.width) continue;
    map.dispose();
    map.image = drawn(image, w, h);
    map.needsUpdate = true;
    image.close?.();
    if (image.getContext) image.width = image.height = 0; // Safari frees a canvas only once it is empty
  }
}

/** Opens a glTF's pictures one at a time and shrinks each before the next: together at full size they can exhaust a phone. */
export class SmallPictureLoader extends THREE.Loader {
  constructor(manager, maxPixels) { super(manager); this.maxPixels = maxPixels; this.queue = Promise.resolve(); }
  load(url, onLoad, onProgress, onError) {
    this.queue = this.queue.then(async () => {
      try {
        const image = new Image();
        image.src = this.manager.resolveURL(url);
        await image.decode();
        const texture = new THREE.Texture(drawn(image, ...fitted(image.naturalWidth, image.naturalHeight, this.maxPixels)));
        texture.needsUpdate = true;
        image.src = '';
        onLoad(texture);
      } catch (error) { onError?.(error); }
    });
  }
}

/** Marks the pixels of a side x side map that triangles use. uvs: flat array, three corners per triangle, y down. */
export function usedPixels(uvs, side) {
  const mask = new Uint8Array(side * side);
  for (let t = 0; t < uvs.length; t += 6) {
    const ax = uvs[t] * side, ay = uvs[t + 1] * side, bx = uvs[t + 2] * side, by = uvs[t + 3] * side, cx = uvs[t + 4] * side, cy = uvs[t + 5] * side;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(side - 1, Math.floor(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(side - 1, Math.floor(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1 && area; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        if (u >= 0 && v >= 0 && u + v <= 1) mask[y * side + x] = 1;
      }
    }
    // A triangle smaller than a pixel still counts
    const mx = Math.floor((ax + bx + cx) / 3), my = Math.floor((ay + by + cy) / 3);
    if (mx >= 0 && my >= 0 && mx < side && my < side) mask[my * side + mx] = 1;
  }
  return mask;
}

/** How much to lift photos with this average brightness (linear, 0 to 1): indoor photos are dim, and the toy's own light falls on them again. */
export const liftFor = mean => Math.min(3.5, Math.max(1, 0.2 / Math.max(mean, 0.001)));

const luminance = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Spreads each patch's color into the empty space around it, so the reduced versions a graphics card
 * makes do not mix in black, and notes the lift for the picture. uses: pairs of texture and geometry.
 */
function mendPicture(image, uses) {
  const uvOf = ([map, g]) => g.attributes[map.channel ? `uv${map.channel}` : 'uv'], used = uses.filter(uvOf);
  const corners = new Float32Array(used.reduce((n, use) => n + (use[1].index ?? uvOf(use)).count * 2, 0)), at2 = new THREE.Vector2();
  let wraps = false, at = 0;
  for (const use of used) {
    const [map, { index }] = use, uv = uvOf(use);
    if (map.matrixAutoUpdate) map.updateMatrix();
    for (let i = 0; i < (index ?? uv).count; i++) {
      const { x: u, y: v } = at2.fromBufferAttribute(uv, index ? index.getX(i) : i).applyMatrix3(map.matrix);
      if (!(u > -0.01 && v > -0.01 && u < 1.01 && v < 1.01)) wraps = true;
      corners[at++] = u; corners[at++] = map.flipY ? 1 - v : v;
    }
  }
  const canvas = image.getContext ? image : drawn(image, image.width, image.height);
  const g = canvas.getContext('2d'), { width, height } = canvas;
  if (!wraps && corners.length) {
    const side = Math.min(2048, Math.max(width, height)), mask = usedPixels(corners, side);
    const stencil = document.createElement('canvas');
    stencil.width = stencil.height = side;
    const s = stencil.getContext('2d'), pixels = s.createImageData(side, side);
    for (let i = 0; i < mask.length; i++) pixels.data[i * 4 + 3] = mask[i] * 255;
    s.putImageData(pixels, 0, 0);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(stencil, 0, 0, width, height);
    stencil.width = 0;
  }
  // Ever smaller copies, laid underneath: the nearest color wins
  const levels = [];
  for (let from = canvas; Math.max(from.width, from.height) > 1; from = levels.at(-1)) levels.push(drawn(from, Math.max(1, from.width >> 1), Math.max(1, from.height >> 1)));
  const sample = levels.find(l => Math.max(l.width, l.height) <= 128) ?? canvas;
  const { data } = sample.getContext('2d').getImageData(0, 0, sample.width, sample.height), sum = [0, 0, 0, 0], c = new THREE.Color();
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    c.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace);
    sum[0] += c.r * a; sum[1] += c.g * a; sum[2] += c.b * a; sum[3] += a;
  }
  const mean = sum.slice(0, 3).map(v => v / (sum[3] || 1));
  g.globalCompositeOperation = 'destination-over';
  for (const l of levels) { g.drawImage(l, 0, 0, width, height); l.width = 0; }
  g.fillStyle = c.setRGB(...mean).getStyle(); g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = 'source-over';
  for (const [map] of uses) { map.dispose(); map.image = canvas; map.needsUpdate = true; map.userData.lift = liftFor(luminance(...mean)); }
}

/** Mends every picture of an untouched scan, once. Several textures can share one picture, each using other parts of it. */
export function mendPictures(source) {
  const pictures = new Map();
  source.traverse(o => {
    for (const { map } of [o.material ?? []].flat()) {
      if (map?.image?.width && !map.userData.lift) pictures.set(map.image, [...pictures.get(map.image) ?? [], [map, o.geometry]]);
    }
  });
  for (const [image, uses] of pictures) mendPicture(image, uses);
}

/** The same lift for a scan that is colored point by point. */
export function colorLift(color) {
  let sum = 0;
  const step = Math.max(1, Math.floor(color.count / 20000));
  let n = 0;
  for (let i = 0; i < color.count; i += step, n++) sum += luminance(color.getX(i), color.getY(i), color.getZ(i));
  return liftFor(sum / n);
}
