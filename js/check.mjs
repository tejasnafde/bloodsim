// Proves that WebAssembly and native agree to the last bit, and exercises the wrapper.
// node js/check.mjs [path to the native tool]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadBloodSim, SEATS } from './bloodsim.mjs';
import { ringArena } from './ring-arena.mjs';
import { runDemo, runScript } from './script.mjs';

const out = (name) => fileURLToPath(new URL(`../out/${name}`, import.meta.url));
const tool = process.argv[2] ?? [out('tool'), out('tool.exe')].find(existsSync);
if (!tool) throw new Error('build the native tool first: blood build tool.main -o out/tool');

const bytes = readFileSync(out('bloodsim.wasm'));
const module = await WebAssembly.compile(bytes);
assert.deepEqual(WebAssembly.Module.imports(module), [], 'the module needs nothing from its host');
const { create, loadArena } = await loadBloodSim(module);
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

// The sample arena that is built into the library is the one that ring-arena.mjs describes.
const ringBytes = ringArena();
execFileSync(tool, ['arena', out('ring.arena')]);
assert.ok(readFileSync(out('ring.arena')).equals(ringBytes), 'run node js/write-sample.mjs');
const ring = loadArena(ringBytes);
assert.throws(() => loadArena(ringBytes.subarray(4)), RangeError);

const MATCHES = [
  ['open', 7, 600], ['open', 4294967295, 600], ['open', 7, 36000], ['ring', 7, 600], ['ring', 1, 36000],
  // Whole matches with missiles, flak, flagships, score and an end.
  ['kills', 3, 12000], ['flagships', 3, 12000], ['flagships', 4, 40000],
];
for (const [name, seed, steps] of MATCHES) {
  const whole = name === 'kills' || name === 'flagships';
  const sim = create(seed, name === 'open' ? undefined : ring, whole ? { mode: name, warmup: 300 } : undefined);
  const seen = whole ? runDemo(sim, steps) : runScript(sim, seed, steps);
  const wasm = `${sha256(sim.snapshot())} ${sim.snapshot().length} ${seen}`;
  const native = execFileSync(tool, ['check', name, String(seed), String(steps)], { encoding: 'utf8' }).trim();
  assert.equal(wasm, native, `${name}, seed ${seed}, ${steps} steps: WebAssembly differs from native`);
  const m = sim.match();
  console.log(`same  ${name}, seed ${seed}, ${steps} steps: ${wasm}  ${m.phase} ${m.score.join(':')}`);
  sim.dispose();
}

// Restore and replay, through the wrapper.
const a = create(7);
runScript(a, 7, 300);
const saved = a.snapshot();
runScript(a, 7, 300);
const b = create(1);
assert.equal(b.restore(saved), true);
assert.equal(b.tick, 300);
runScript(b, 7, 300);
assert.equal(sha256(a.snapshot()), sha256(b.snapshot()));

// The offsets the wrapper reads agree with the snapshot, whose layout is fixed.
const snap = a.snapshot();
const view = new DataView(snap.buffer);
for (let seat = 0; seat < SEATS; seat++) {
  const at = 60 + seat * 192;
  const ship = a.ship(seat);
  assert.equal(ship.pos[0], view.getFloat32(at, true));
  assert.equal(ship.rot[3], view.getFloat32(at + 24, true));
  assert.equal(ship.hull, view.getFloat32(at + 64, true));
  assert.equal(ship.deaths, view.getUint32(at + 128, true));
}
assert.ok(a.shotCount > 0);
const last = a.shotCount - 1;
assert.equal(a.shot(last).pos[2], view.getFloat32(60 + 1920 + 408 + last * 52 + 8, true));
assert.equal(a.shot(last).ownerId, view.getUint32(60 + 1920 + 408 + last * 52 + 28, true));

// Network frame: close to the original, and bad bytes change nothing.
const frame = a.netEncode();
const c = create(2);
const before = sha256(c.snapshot());
assert.equal(c.netDecode(frame.subarray(1)), false);
assert.equal(c.restore(frame), false);
assert.equal(c.restore(new Uint8Array(100000)), false);
assert.equal(sha256(c.snapshot()), before);
assert.equal(c.netDecode(frame), true);
for (let seat = 0; seat < SEATS; seat++) {
  for (let axis = 0; axis < 3; axis++) assert.ok(Math.abs(c.ship(seat).pos[axis] - a.ship(seat).pos[axis]) <= 1 / 256);
}
const far = create(2, ring);
assert.equal(far.restore(a.snapshot()), false, 'a snapshot from another arena is refused');
assert.throws(() => a.setInput(10, { pitch: 0, yaw: 0, roll: 0, throttle: 0, buttons: 0 }), RangeError);
console.log(`ok    snapshot ${snap.length} bytes, network frame ${frame.length} bytes, ${a.shotCount} shots`);
