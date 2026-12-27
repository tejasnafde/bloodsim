// Plays whole matches through the match adapter, with ten pilots and no bots. Needs out/bloodsim.wasm.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadBloodSim } from './bloodsim.mjs';
import { rotate } from './arena.mjs';
import { RING_ARENA, ringArena } from './ring-arena.mjs';
import { createSim } from './sim.mjs';

const library = await loadBloodSim(readFileSync(new URL('../out/bloodsim.wasm', import.meta.url)));
const arena = library.loadArena(ringArena());
const make = (config) => createSim(library, arena, RING_ARENA, { seed: 1, players: [], durationSec: 600, botSkill: 0, ...config });

const CLASSES = ['fighter', 'interceptor', 'bomber'];
const players = Array.from({ length: 10 }, (_, i) => ({ pilotId: `p${i}`, name: `Pilot ${i}`, team: i < 5 ? 0 : 1, cls: CLASSES[i % 3] }));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const idle = (patch = {}) => ({
  seq: 0, pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false, brake: false, firePrimary: false, fireSecondary: false, evade: 0, cycleTarget: false, ...patch,
});

/** A pilot that sees only the state: turns to the nearest enemy, shoots, and steers off what is ahead. */
function pilot(state, me) {
  const s = state.ships[me];
  const foe = state.ships.filter((o) => o.team !== s.team && o.alive).sort((a, b) => dist(a.pos, s.pos) - dist(b.pos, s.pos))[0];
  const goal = foe?.pos ?? [0, 0, 0];
  const far = dist(goal, s.pos) || 1;
  let dir = goal.map((v, i) => (v - s.pos[i]) / far);
  const ahead = s.pos.map((v, i) => v + s.vel[i] * 0.9);
  if (arena.distance(ahead) < 60) dir = [dir[0], dir[1] + 1.5, dir[2]];
  const [x, y, z, w] = s.rot;
  const local = rotate([-x, -y, -z, w], dir);
  const t = state.tick;
  return idle({
    seq: t,
    pitch: local[2] > 0 ? 1 : Math.max(-1, Math.min(1, local[1] * 4)),
    yaw: Math.max(-1, Math.min(1, local[0] * 4)),
    throttle: 0.8,
    boost: far > 2500,
    firePrimary: local[2] < 0 && Math.hypot(local[0], local[1]) < 0.12 && far < 1400,
    fireSecondary: true,
    evade: (t + me * 40) % 400 === 0 ? 1 : 0,
    cycleTarget: (t + me * 9) % 240 === 0,
  });
}
const fly = (sim) => new Map(sim.state.ships.map((s) => [s.id, pilot(sim.state, s.id)]));

const allFinite = (v) => (typeof v === 'number' ? Number.isFinite(v) : v === null || typeof v !== 'object' || Object.values(v).every(allFinite));

for (const mode of ['fleet', 'dogfight']) {
  const sim = make({ mode, players, seed: 5 });
  assert.equal(sim.state.phase, 'warmup');
  assert.deepEqual(sim.state.ships.map((s) => s.cls), players.map((p) => p.cls));
  assert.equal(sim.shipIdForPilot('p7'), 7);
  assert.equal(sim.shipIdForPilot('nobody'), null);
  const { state } = sim;
  const seen = {};
  let deaths = 0;
  let saved;
  let later = [];
  const times = [];
  for (let t = 1; t <= 3600; t++) {
    const inputs = fly(sim);
    const start = performance.now();
    const events = sim.step(inputs);
    times.push(performance.now() - start);
    assert.equal(sim.state, state, 'the state object stays the same');
    assert.equal(state.tick, t);
    for (const e of events) {
      seen[e.type] = (seen[e.type] ?? 0) + 1;
      if (e.type === 'kill') deaths++;
    }
    if (t % 100 === 0) assert.ok(allFinite(state), `tick ${t} has a bad number`);
    // Through JSON, as over a network.
    if (t === 1800) saved = JSON.stringify(sim.snapshot());
    if (t > 1800 && t <= 2400) later.push([[...inputs], events]);
    if (t === 2400) later.end = sim.snapshot();
  }
  assert.equal(state.phase, 'battle');
  assert.equal(state.timeLeft, 600 - (3600 - 300) / 60);
  assert.equal(state.ships.reduce((n, s) => n + s.deaths, 0), deaths);
  for (const type of ['fire', 'hit', 'kill', 'explode', 'spawn', 'phase', 'lock', 'evade', 'impact']) assert.ok(seen[type] > 0, `${mode}: no ${type} event`);
  if (mode === 'dogfight') {
    assert.ok(state.score[0] + state.score[1] <= deaths);
    assert.ok(state.capitals.every((c) => c.hull === c.hullMax));
  }

  // A state restored into another match goes on exactly alike.
  const other = make({ mode, players: [], seed: 99 });
  other.restore(JSON.parse(saved));
  assert.deepEqual(other.snapshot(), JSON.parse(saved));
  for (const [inputs, events] of later) assert.deepEqual(other.step(new Map(inputs)), events);
  assert.deepEqual(other.snapshot(), later.end);
  assert.equal(other.shipIdForPilot('p3'), 3);

  // A rounded state with only the required fields still resumes.
  const rough = JSON.parse(saved);
  delete rough.rng;
  delete rough.nextProjectileId;
  for (const s of rough.ships) {
    s.rot = s.rot.map((v) => Math.round(v * 500) / 500);
    s.energy += 0.001;
    for (const k of ['angVel', 'evadeTime', 'evadeCooldown', 'missileReload', 'lastHitAge', 'lastInput', 'boostLock']) delete s[k];
  }
  for (const c of rough.capitals) for (const h of c.hardpoints) h.cooldown = 1e6;
  other.restore(rough);
  for (let i = 0; i < 300; i++) other.step(new Map());
  assert.ok(allFinite(other.state));
  assert.throws(() => other.restore({ ...rough, ships: rough.ships.map((s) => ({ ...s, kills: -1 })) }), RangeError);

  times.sort((a, b) => a - b);
  console.log(`ok  ${mode}: 3600 steps, score ${state.score.join(':')}, events ${JSON.stringify(seen)}`);
  console.log(`    adapter step: median ${times[1800].toFixed(4)} ms, p99 ${times[3564].toFixed(4)} ms, worst ${times[3599].toFixed(4)} ms`);
  sim.dispose();
  other.dispose();
}

// Seats change hands.
const sim = make({ mode: 'dogfight' });
assert.equal(sim.state.ships[2].pilotId, null);
sim.setPilot(2, { pilotId: 'late', name: 'Late', team: 0, cls: 'interceptor' });
assert.equal(sim.shipIdForPilot('late'), 2);
assert.equal(sim.state.ships[2].nextCls, 'interceptor');
for (let i = 0; i < 300; i++) sim.step(new Map());
assert.equal(sim.state.ships[2].cls, 'interceptor', 'the class changes at the next start');
sim.setPilot(2, null);
assert.equal(sim.state.ships[2].pilotId, null);
sim.dispose();
console.log('ok  seats change hands');
