import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanText, coverCrop, fitText, formatMiniature, formatReal, isRtl, pickVideoType, safeName, titleOrDefault, wrapText } from '../src/share-core.js';

const measure = (text, size = 10) => Array.from(text).length * size;

test('file names are safe everywhere and keep other alphabets', () => {
  assert.equal(safeName("Grandma's Kitchen", 'png'), "Grandma's-Kitchen.png");
  assert.equal(safeName('a/b\\c:d*e?f"g<h>i|j', '.mp4'), 'a-b-c-d-e-f-g-h-i-j.mp4');
  assert.equal(safeName('غرفة نومي', 'glb'), 'غرفة-نومي.glb');
  assert.equal(safeName('Zoé’s 部屋', 'png'), 'Zoé’s-部屋.png');
  assert.equal(safeName('Zoe\u0301', 'png'), 'Zo\u00e9.png');
  assert.equal(safeName('../../etc', 'png'), 'etc.png');
  assert.equal(safeName('photo\u202Egnp.exe', 'png'), 'photo-gnp-exe.png');
  for (const empty of ['', '   ', '...', '🏠🛋️', null, undefined]) assert.equal(safeName(empty, 'png'), 'my-dollhouse.png');
  for (const reserved of ['CON', 'nul', 'Com1', 'LPT9']) assert.equal(safeName(reserved, 'png'), `${reserved}-room.png`);
  assert.ok(Buffer.byteLength(safeName('部'.repeat(500), 'webm')) <= 255);
});

test('text is cleaned and an empty title gets a name', () => {
  assert.equal(cleanText('  a\n\t b\u0000 '), 'a b');
  assert.equal(titleOrDefault(' \n'), 'My Room');
  assert.equal(titleOrDefault('Den'), 'Den');
});

test('reading direction follows the first letter', () => {
  assert.equal(isRtl('غرفة'), true);
  assert.equal(isRtl('🏠 12 חדר'), true);
  assert.equal(isRtl('Room غرفة'), false);
  assert.equal(isRtl('123 🏠'), false);
});

test('wrapping keeps words whole, splits only what cannot fit, and never splits an emoji', () => {
  assert.deepEqual(wrapText('one two three', 70, measure), { lines: ['one two', 'three'], broken: false });
  assert.deepEqual(wrapText('abcdefgh', 30, measure), { lines: ['abc', 'def', 'gh'], broken: true });
  assert.deepEqual(wrapText('私の部屋。', 30, measure), { lines: ['私の部', '屋。'], broken: false });
  const family = '👨‍👩‍👧';
  assert.deepEqual(wrapText(family.repeat(3), 60, measure).lines, [family, family, family]);
  assert.deepEqual(wrapText('', 30, measure).lines, []);
});

test('titles shrink to fit, and only the longest are cut', () => {
  const box = { width: 400, height: 300, max: 100, min: 40, leading: 1, measure };
  assert.deepEqual(fitText('Den', box), { size: 100, lines: ['Den'] });
  assert.deepEqual(fitText('Kitchen', box), { size: 56, lines: ['Kitchen'] });
  const long = fitText('word '.repeat(80), box);
  assert.equal(long.size, 40);
  assert.equal(long.lines.length, 7);
  assert.ok(long.lines.at(-1).endsWith('…'));
  for (const line of long.lines) assert.ok(measure(line, 40) <= 400);
});

test('the picture is cropped to cover, centered and never stretched', () => {
  assert.deepEqual(coverCrop(2000, 1000, 500, 500), { x: 500, y: 0, w: 1000, h: 1000 });
  assert.deepEqual(coverCrop(1000, 2000, 500, 250), { x: 0, y: 750, w: 1000, h: 500 });
});

test('sizes are given for the room and at 1:24', () => {
  assert.equal(formatReal(4.2), '4.20 m');
  assert.equal(formatMiniature(4.2), '17.5 cm');
  assert.equal(formatMiniature(1), '4.2 cm');
});

test('H.264 is preferred, then WebM, with sound only when asked', () => {
  assert.match(pickVideoType(() => true, false), /^video\/mp4;codecs=avc1\.\w+$/);
  assert.match(pickVideoType(() => true, true), /avc1.*mp4a/);
  assert.equal(pickVideoType((t) => !t.includes('avc1'), true), 'video/webm;codecs=vp9,opus');
  assert.equal(pickVideoType((t) => t === 'video/mp4', false), 'video/mp4');
  assert.equal(pickVideoType(() => false, false), null);
});
