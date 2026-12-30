import test from 'node:test';
import assert from 'node:assert/strict';
import { fitted, liftFor, usedPixels } from '../src/pictures.js';

test('pictures shrink to the budget and keep their shape', () => {
  assert.deepEqual(fitted(1024, 512, 1e7), [1024, 512]);
  const [w, h] = fitted(8192, 4096, 8e6);
  assert.ok(w * h <= 8.01e6 && Math.abs(w / h - 2) < 0.01);
});
test('only pixels under triangles count as used', () => {
  const mask = usedPixels([0, 0, 0.5, 0, 0.5, 0.5, 0, 0, 0.5, 0.5, 0, 0.5], 16);
  assert.equal(mask.reduce((a, b) => a + b), 64);
  assert.equal(mask[0], 1); assert.equal(mask[8], 0); assert.equal(mask[8 * 16], 0);
  assert.equal(usedPixels([0.9, 0.9, 0.901, 0.9, 0.9, 0.901], 16).reduce((a, b) => a + b), 1, 'a speck still counts');
  assert.equal(usedPixels([-3, -3, -2, -3, -3, -2], 16).reduce((a, b) => a + b), 0);
});
test('dim photos are lifted, bright ones left alone', () => {
  assert.equal(liftFor(0.5), 1);
  assert.ok(liftFor(0.08) > 2 && liftFor(0) === 3.5);
});
