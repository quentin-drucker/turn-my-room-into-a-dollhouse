import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSound, render, renderLoop, pick, random, SOUNDS, DETAILS, RATE } from '../src/sound.js';

const NAMES = ['lift', 'place', 'place-soft', 'lamp-on', 'lamp-off', 'detent', 'wall', 'brush', 'snap', 'paper', 'shutter', 'ribbon', 'undo', 'nope'];
const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test('every promised sound exists', () => assert.deepEqual(Object.keys(SOUNDS).sort(), NAMES.toSorted()));

test('before wake, and where there is no audio, everything is a harmless no-op', () => {
  const s = createSound();
  const all = () => {
    s.setVolume(0.4); s.setVolume(NaN); s.mute(true); s.mute(false);
    for (const n of [...NAMES, 'nonsense', undefined]) s.play(n, { strength: 9, pan: -9 });
    s.play('place'); s.spin(3); s.spin(NaN); s.spin(0); s.ambience('night'); s.ambience('nonsense'); s.ambience('off'); s.sleep(true); s.sleep(false);
    assert.equal(s.stream(), null);
  };
  all();
  s.wake(); s.wake(); // Node has no AudioContext
  all();
});

test('no take follows itself, and every take is used', () => {
  for (const n of [2, 3, 8]) {
    const r = random(n), seen = new Set();
    for (let i = 0, last = -1; i < 400; i++) { const next = pick(n, last, r); assert.notEqual(next, last); assert.ok(next >= 0 && next < n); seen.add(last = next); }
    assert.equal(seen.size, n);
  }
  assert.equal(pick(1, 0), 0);
});

test('every take is finite, below full scale, centered, and starts and ends in silence', () => {
  for (const name of Object.keys({ ...SOUNDS, ...DETAILS })) for (let seed = 0; seed < 3; seed++) {
    const x = render(name, random(seed)), top = peak(x);
    assert.ok(x.every(Number.isFinite), name);
    assert.ok(top > 0.001 && top < 1, `${name} peaks at ${top}`);
    assert.ok(Math.abs(x.reduce((a, b) => a + b, 0) / x.length) < 1e-4, `${name} has an offset`);
    assert.equal(Math.abs(x[0]), 0, name);
    assert.ok(peak(x.slice(-44)) < top / 300, `${name} is cut off`);
  }
});

test('two takes of one sound differ', () => {
  for (const name of NAMES) {
    const a = render(name, random(1)), b = render(name, random(2));
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2; }
    assert.ok(Math.abs(ab) / Math.sqrt(aa * bb) < 0.9, name);
  }
});

test('loops have no step at the seam', () => {
  for (const name of ['roll', 'body', 'day', 'dusk', 'night']) {
    const x = renderLoop(name, random(4));
    let most = 0;
    for (let i = 1; i < RATE; i++) most = Math.max(most, Math.abs(x[i] - x[i - 1]));
    assert.ok(Math.abs(x[0] - x.at(-1)) <= most, name);
  }
});

test('the public copy, which is the worker and serves the listening page, matches the source', () => {
  const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.ok(read('../public/sounds/sound.js') === read('../src/sound.js'), 'copy src/sound.js to public/sounds/sound.js');
});

// Runs in the page: the device's own rate first, then the usual ones
async function inBrowser() {
  const { createSound, SOUNDS } = await import('/sounds/sound.js'), wait = ms => new Promise(f => setTimeout(f, ms)), out = [];
  for (const rate of [undefined, 44100, 48000, 96000]) {
    let ctx;
    const s = createSound(() => (ctx = new AudioContext(rate && { sampleRate: rate })));
    s.wake();
    s.wake();
    const ear = new AnalyserNode(ctx, { fftSize: 32768 }), x = new Float32Array(32768);
    new MediaStreamAudioSourceNode(ctx, { mediaStream: s.stream() }).connect(ear);
    const loudest = () => { ear.getFloatTimeDomainData(x); return x.reduce((m, v) => Math.max(m, Math.abs(v)), 0); };
    s.play('place'); // the very first gesture must be heard too
    await wait(250);
    const first = loudest();
    for (const name in SOUNDS) s.play(name, { strength: 1 });
    s.ambience('day');
    for (let i = 0; i < 15; i++) { s.spin(5); await wait(16); }
    const all = loudest();
    s.sleep(true);
    await wait(400);
    const slept = ctx.state;
    s.sleep(false);
    await wait(100);
    out.push({ asked: rate ?? 'device', rate: ctx.sampleRate, first, all, slept, state: ctx.state });
    ctx.close();
  }
  return out;
}

const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(f => f && existsSync(f));
test('a real browser wakes and is heard at the device rate, 44.1, 48 and 96 kHz', { skip: !chrome && 'Chrome not found', timeout: 40000 }, async () => {
  let report;
  const result = new Promise(f => { report = f; });
  const page = `<!doctype html><script type="module">
    const send = x => fetch('/report', { method: 'POST', body: JSON.stringify(x) });
    addEventListener('error', e => send({ error: e.message })); addEventListener('unhandledrejection', e => send({ error: String(e.reason) }));
    send(await (${inBrowser})());</script>`;
  const server = createServer((q, a) => {
    if (q.method === 'POST') { let s = ''; q.on('data', d => { s += d; }).on('end', () => { a.end(); report(JSON.parse(s)); }); return; }
    if (q.url === '/sounds/sound.js') { a.setHeader('content-type', 'text/javascript'); a.end(readFileSync(new URL('../public/sounds/sound.js', import.meta.url))); return; }
    a.setHeader('content-type', 'text/html');
    a.end(page);
  });
  await new Promise(f => server.listen(0, '127.0.0.1', f));
  const profile = mkdtempSync(join(tmpdir(), 'dollhouse-sound-'));
  const browser = spawn(chrome, ['--headless=new', '--mute-audio', '--no-first-run', '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' });
  try {
    const rates = await result;
    assert.ok(Array.isArray(rates), rates.error);
    for (const r of rates) {
      const note = JSON.stringify(r);
      assert.ok(r.first > 0.01 && r.first < 1, note);
      assert.ok(r.all > 0.05 && r.all < 1, note);
      assert.equal(r.slept, 'suspended', note);
      assert.equal(r.state, 'running', note);
    }
    console.log(rates.map(r => `${r.asked}: ${r.rate} Hz, first ${r.first.toFixed(2)}, all at once ${r.all.toFixed(2)}`).join('\n'));
  } finally {
    const gone = new Promise(f => browser.once('exit', f));
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(browser.pid), '/T', '/F']); else browser.kill();
    await gone;
    server.closeAllConnections();
    server.close();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* Windows may hold a lock file a little longer */ }
  }
});
