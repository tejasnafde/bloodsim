// The match interface of Voidstrike, the game this library is written for, on top of bloodsim.
// Shapes are in sim.d.mts, copied from the game's src/shared/types.ts on 2026-12-27 (same author).
//
// The library keeps the match in linear memory. This class mirrors it into plain objects after each
// step, and keeps what the library does not: pilots, names and input numbers.
import {
  BUTTONS, CLASSES, MAX_SHOTS, NONE, PART_SLOTS, PHASES, SEATS, SHOT_KINDS, TICK_RATE, flagshipId, layouts, partId,
} from './bloodsim.mjs';

const TEAM_SIZE = SEATS / 2;
const WARMUP_SEC = 5;
const EVADE_TICKS = 36;
const CREDIT_TICKS = 480;
const MAX_WAIT = 65535;
const SNAPSHOT_MAGIC = 0x4d495342;
const SNAPSHOT_VERSION = 2;
/** The game's names for the parts of a flagship. */
const PART_KINDS = { turret: 'turret', generator: 'shieldgen', engine: 'engine', bridge: 'bridge' };
const BLASTS = ['ship', 'missile', 'hardpoint', 'capital'];
/** Class of an empty seat, by its place in the team. */
const SEAT_CLASSES = ['fighter', 'interceptor', 'bomber', 'interceptor', 'fighter'];
/** Full strength by class, the same numbers as in the library's classes.blood. */
const FULL = {
  interceptor: { hull: 75, shield: 65 },
  fighter: { hull: 110, shield: 85 },
  bomber: { hull: 180, shield: 120 },
};

const { WORLD, SHIP, SHOT, FLAGSHIP, PART, EVENT } = layouts;
const NEUTRAL = {
  seq: 0, pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false, brake: false,
  firePrimary: false, fireSecondary: false, evade: 0, cycleTarget: false,
};

const clamp = (v, lo, hi) => (v > hi ? hi : v > lo ? v : lo);
const finite = (v, or = 0) => (Number.isFinite(v) ? v : or);
const ticks = (sec) => clamp(Math.round(finite(sec) * TICK_RATE), 0, MAX_WAIT);
const idIn = (id) => (id === undefined || id === null || id < 0 ? NONE : id);
const idOut = (word) => (word === NONE ? -1 : word);

function buttonsOf(c) {
  return (c.boost ? BUTTONS.boost : 0) | (c.brake ? BUTTONS.brake : 0) | (c.firePrimary ? BUTTONS.fire : 0)
    | (c.evade < 0 ? BUTTONS.evadeLeft : c.evade > 0 ? BUTTONS.evadeRight : 0)
    | (c.fireSecondary ? BUTTONS.launch : 0) | (c.cycleTarget ? BUTTONS.cycle : 0);
}

/**
 * `library` comes from loadBloodSim, `arena` from its loadArena, and `spec` is the description that
 * the arena was encoded from: the state has to name each flagship's parts.
 */
export function createSim(library, arena, spec, config) {
  return new MatchSim(library, arena, spec, config);
}

export class MatchSim {
  #sim;
  #spec;
  #seq = new Array(SEATS).fill(0);
  #flown = new Array(SEATS).fill(false);
  #pilots;
  #state;

  constructor(library, arena, spec, config) {
    if (!spec.flagships) throw new TypeError('this interface needs an arena with flagships');
    this.#spec = spec;
    const fleet = (config.mode ?? 'fleet') === 'fleet';
    this.#sim = library.create(config.seed, arena, {
      mode: fleet ? 'flagships' : 'kills',
      killLimit: config.killLimit ?? 30,
      duration: Math.round(config.durationSec * TICK_RATE),
      warmup: WARMUP_SEC * TICK_RATE,
    });
    this.#pilots = Array.from({ length: SEATS }, (_, id) => {
      const team = id < TEAM_SIZE ? 0 : 1;
      const human = config.players.filter((p) => p.team === team)[id % TEAM_SIZE];
      this.#sim.setClass(id, human?.cls ?? SEAT_CLASSES[id % TEAM_SIZE]);
      return { pilotId: human?.pilotId ?? null, name: human?.name ?? emptyName(id) };
    });
    this.#state = this.#blankState();
    this.#read();
  }

  /** The same object until `restore`. Writing to it does not change the match: use `restore`. */
  get state() { return this.#state; }

  /** Advances one tick. An input for a seat without a pilot is flown too, so a host can run its own bots. */
  step(inputs) {
    for (const [seat, cmd] of inputs) {
      if (!(seat >= 0 && seat < SEATS)) continue;
      this.#seq[seat] = cmd.seq;
      this.#flown[seat] = true;
      this.#sim.setInput(seat, {
        pitch: finite(cmd.pitch), yaw: finite(cmd.yaw), roll: finite(cmd.roll), throttle: finite(cmd.throttle), buttons: buttonsOf(cmd),
      });
    }
    this.#sim.step();
    this.#read();
    return this.#events();
  }

  shipIdForPilot(pilotId) {
    const seat = this.#pilots.findIndex((p) => p.pilotId === pilotId);
    return seat < 0 ? null : seat;
  }

  setPilot(shipId, pilot) {
    if (!(shipId >= 0 && shipId < SEATS)) return;
    this.#pilots[shipId] = { pilotId: pilot?.pilotId ?? null, name: pilot?.name ?? emptyName(shipId) };
    this.#sim.setNextClass(shipId, pilot?.cls ?? this.#state.ships[shipId].cls);
    this.#read();
  }

  snapshot() { return structuredClone(this.#state); }

  /** Throws a RangeError on a state that the library refuses, and then nothing has changed. */
  restore(state) {
    if (!this.#sim.restore(this.#encode(state))) throw new RangeError('this is not the state of a match in this arena');
    for (const s of state.ships) {
      this.#pilots[s.id] = { pilotId: s.pilotId, name: s.name };
      this.#seq[s.id] = s.lastInput?.seq ?? 0;
      this.#flown[s.id] = s.lastInput !== undefined;
    }
    this.#state = this.#blankState();
    this.#read();
  }

  dispose() { this.#sim.dispose(); }

  #blankState() {
    return {
      tick: 0,
      phase: 'warmup',
      timeLeft: 0,
      score: [0, 0],
      winner: null,
      ships: this.#pilots.map((_, id) => ({ id, team: id < TEAM_SIZE ? 0 : 1, pos: [0, 0, 0], rot: [0, 0, 0, 1], vel: [0, 0, 0], angVel: [0, 0, 0] })),
      projectiles: [],
      capitals: this.#spec.flagships.map((f, team) => ({
        id: flagshipId(team),
        team,
        pos: [...f.pos],
        rot: [...(f.rot ?? [0, 0, 0, 1])],
        hull: 0,
        hullMax: f.hull,
        shielded: true,
        alive: true,
        hardpoints: f.parts.map((p, i) => ({
          id: partId(team, i), kind: PART_KINDS[p.kind], localPos: [...(p.localPos ?? p.pos)], hp: 0, hpMax: p.hull, alive: true, cooldown: 0,
        })),
      })),
      rng: 0,
      nextProjectileId: 0,
    };
  }

  /** Mirrors linear memory into the state object. */
  #read() {
    const { f32: f, u32: u } = this.#sim.memory();
    const st = this.#state;
    const w = WORLD.at;
    st.tick = u[w.tick];
    st.phase = PHASES[u[w.phase]];
    st.timeLeft = u[w.timeLeft] / TICK_RATE;
    st.score[0] = u[w.score];
    st.score[1] = u[w.score + 1];
    st.winner = u[w.winner] === NONE ? null : u[w.winner];
    st.rng = u[w.rng];
    st.nextProjectileId = u[w.nextShot];
    for (let id = 0; id < SEATS; id++) this.#readShip(st.ships[id], f, u, SHIP.start + id * SHIP.words, this.#pilots[id]);
    for (const c of st.capitals) {
      const o = FLAGSHIP.start + c.team * FLAGSHIP.words;
      c.hull = f[o + FLAGSHIP.at.hull];
      c.alive = u[o + FLAGSHIP.at.alive] === 1;
      c.shielded = u[o + FLAGSHIP.at.shielded] === 1;
      c.hardpoints.forEach((h, i) => {
        const p = PART.start + (c.team * PART_SLOTS + i) * PART.words;
        h.hp = f[p + PART.at.hull];
        h.alive = u[p + PART.at.alive] === 1;
        h.cooldown = u[p + PART.at.wait] / TICK_RATE;
      });
    }
    const list = st.projectiles;
    // An object stays with its shot, so whoever holds one sees it move and never sees it become another.
    const old = new Map(list.map((p) => [p.id, p]));
    list.length = 0;
    for (let i = 0; i < u[w.shotCount]; i++) {
      const o = SHOT.start + i * SHOT.words;
      const a = SHOT.at;
      const id = u[o + a.id];
      const ownerId = u[o + a.owner];
      const p = old.get(id) ?? { id, pos: [0, 0, 0], vel: [0, 0, 0] };
      p.kind = SHOT_KINDS[u[o + a.kind]];
      p.ownerId = ownerId;
      p.team = teamOf(ownerId);
      copy3(p.pos, f, o + a.pos);
      copy3(p.vel, f, o + a.vel);
      p.targetId = idOut(u[o + a.target]);
      p.life = u[o + a.life] / TICK_RATE;
      p.damage = f[o + a.damage];
      p.capitalDamage = f[o + a.siege];
      list.push(p);
    }
  }

  #readShip(s, f, u, o, pilot) {
    const a = SHIP.at;
    s.pilotId = pilot.pilotId;
    s.name = pilot.name;
    s.cls = CLASSES[u[o + a.cls]];
    copy3(s.pos, f, o + a.pos);
    for (let i = 0; i < 4; i++) s.rot[i] = f[o + a.rot + i];
    copy3(s.vel, f, o + a.vel);
    copy3(s.angVel, f, o + a.rate);
    s.throttle = f[o + a.throttle];
    s.boosting = u[o + a.boosting] === 1;
    s.hull = f[o + a.hull];
    s.hullMax = FULL[s.cls].hull;
    s.shield = f[o + a.shield];
    s.shieldMax = FULL[s.cls].shield;
    s.energy = f[o + a.energy];
    s.heat = f[o + a.heat];
    s.missiles = u[o + a.missiles];
    s.lockTargetId = idOut(u[o + a.target]);
    s.lockProgress = f[o + a.lock];
    s.alive = u[o + a.alive] === 1;
    s.respawnIn = s.alive ? 0 : u[o + a.respawn] / TICK_RATE;
    s.kills = u[o + a.kills];
    s.deaths = u[o + a.deaths];
    s.evadeTime = u[o + a.evadeLeft] / TICK_RATE;
    s.evadeDir = u[o + a.evadeLeft] === 0 ? 0 : u[o + a.evadeRight] === 1 ? 1 : -1;
    s.evadeCooldown = u[o + a.evadeWait] / TICK_RATE;
    s.boostLock = u[o + a.boostLock] === 1;
    s.fireCooldown = u[o + a.fireWait] / TICK_RATE;
    s.muzzle = u[o + a.gun];
    s.coolDelay = u[o + a.coolWait] / TICK_RATE;
    s.overheated = u[o + a.overheated] === 1;
    s.missileCooldown = u[o + a.missileWait] / TICK_RATE;
    s.missileReload = u[o + a.reload] / TICK_RATE;
    s.shieldDelay = u[o + a.shieldWait] / TICK_RATE;
    s.spawnProtect = u[o + a.protect] / TICK_RATE;
    s.lastHitBy = idOut(u[o + a.hitBy]);
    s.lastHitAge = u[o + a.hitAge] / TICK_RATE;
    const next = CLASSES[u[o + a.nextClass]];
    if (next === s.cls) delete s.nextCls;
    else s.nextCls = next;
    if (!this.#flown[s.id]) return void delete s.lastInput;
    const held = u[o + a.held];
    const on = (bit) => (held & bit) !== 0;
    s.lastInput = {
      seq: this.#seq[s.id],
      pitch: f[o + a.pitchIn],
      yaw: f[o + a.yawIn],
      roll: f[o + a.rollIn],
      throttle: f[o + a.throttleIn],
      boost: on(BUTTONS.boost),
      brake: on(BUTTONS.brake),
      firePrimary: on(BUTTONS.fire),
      fireSecondary: on(BUTTONS.launch),
      evade: on(BUTTONS.evadeLeft) ? -1 : on(BUTTONS.evadeRight) ? 1 : 0,
      cycleTarget: on(BUTTONS.cycle),
    };
  }

  #events() {
    const { f32: f, u32: u } = this.#sim.memory();
    const a = EVENT.at;
    const out = [];
    for (let i = 0; i < u[WORLD.at.eventCount]; i++) {
      const o = EVENT.start + i * EVENT.words;
      const who = u[o + a.who];
      const other = u[o + a.other];
      const detail = u[o + a.detail];
      const team = u[o + a.team];
      const amount = f[o + a.amount];
      const pos = copy3([0, 0, 0], f, o + a.pos);
      switch (u[o + a.kind]) {
        case 1: out.push({ type: 'fire', ownerId: who, kind: SHOT_KINDS[detail], pos, dir: copy3([0, 0, 0], f, o + a.dir), team }); break;
        case 2: out.push({ type: 'hit', targetId: who, byId: other, pos, onShield: detail === 1, damage: amount }); break;
        case 3: out.push({ type: 'explode', what: BLASTS[detail], id: who, pos, team }); break;
        case 4: out.push({ type: 'kill', killerId: other, victimId: who }); break;
        case 5: out.push({ type: 'impact', kind: SHOT_KINDS[detail], pos }); break;
        case 6: out.push({ type: 'flakburst', pos, team }); break;
        case 7: out.push({ type: 'scrape', shipId: who, pos, speed: amount }); break;
        case 8: out.push({ type: 'spawn', shipId: who }); break;
        case 9: out.push({ type: 'evade', shipId: who, dir: detail === 1 ? 1 : -1 }); break;
        case 10: out.push({ type: 'lock', shipId: who, targetId: other }); break;
        case 11: out.push({ type: 'phase', phase: PHASES[detail] }); break;
      }
    }
    return out;
  }

  /**
   * A state as the bytes of an exact snapshot. A state that crossed a network may be rounded, so
   * shares are held in range and rotations made whole. Fields that are missing count as at rest.
   */
  #encode(state) {
    const { u32: now } = this.#sim.memory();
    const shots = state.projectiles.slice(0, MAX_SHOTS);
    const headerWords = WORLD.words;
    // Magic and version take the place of the two event counts, which a snapshot leaves out.
    const bodyWords = SHOT.start - WORLD.words;
    const bytes = new Uint8Array(4 * (headerWords + bodyWords + shots.length * SHOT.words));
    const u = new Uint32Array(bytes.buffer);
    const f = new Float32Array(bytes.buffer);
    const put = (o, at, reals, wholes) => {
      for (const k in reals) f[o + at[k]] = finite(reals[k]);
      for (const k in wholes) u[o + at[k]] = wholes[k];
    };
    u[0] = SNAPSHOT_MAGIC;
    u[1] = SNAPSHOT_VERSION;
    put(2, WORLD.at, {}, {
      // Without its random stream a state still goes on; the turrets only roll other numbers.
      rng: state.rng ?? Math.imul(state.tick + 1, 0x85ebca6b) >>> 0,
      tick: state.tick,
      nextShot: state.nextProjectileId ?? state.projectiles.reduce((m, p) => Math.max(m, p.id - 999), 0) % 60000,
      shotCount: shots.length,
      arena: now[WORLD.at.arena],
      mode: now[WORLD.at.mode],
      killLimit: now[WORLD.at.killLimit],
      duration: now[WORLD.at.duration],
      phase: PHASES.indexOf(state.phase),
      timeLeft: Math.round(state.timeLeft * TICK_RATE),
      winner: state.winner ?? NONE,
    });
    u[2 + WORLD.at.score] = state.score[0];
    u[2 + WORLD.at.score + 1] = state.score[1];

    for (const s of state.ships) {
      const o = SHIP.start + s.id * SHIP.words;
      const input = s.lastInput ?? NEUTRAL;
      const buttons = buttonsOf(input);
      const size = Math.hypot(...s.rot) || 1;
      for (let i = 0; i < 3; i++) {
        f[o + SHIP.at.pos + i] = s.pos[i];
        f[o + SHIP.at.vel + i] = s.vel[i];
        f[o + SHIP.at.rate + i] = s.angVel?.[i] ?? 0;
      }
      // Leave a rotation that is already whole alone, or an exact state would change in its last bit.
      for (let i = 0; i < 4; i++) f[o + SHIP.at.rot + i] = Math.abs(size - 1) < 1e-6 ? s.rot[i] : s.rot[i] / size;
      put(o, SHIP.at, {
        throttle: clamp(s.throttle, 0, 1),
        energy: clamp(s.energy, 0, 1),
        shield: Math.max(0, s.shield),
        hull: Math.max(0, s.hull),
        heat: clamp(s.heat, 0, 1),
        lock: clamp(s.lockProgress, 0, 1),
        pitchIn: clamp(input.pitch, -1, 1),
        yawIn: clamp(input.yaw, -1, 1),
        rollIn: clamp(input.roll, -1, 1),
        throttleIn: clamp(input.throttle, 0, 1),
      }, {
        cls: CLASSES.indexOf(s.cls),
        nextClass: CLASSES.indexOf(s.nextCls ?? s.cls),
        alive: +s.alive,
        boosting: +s.boosting,
        boostLock: +(s.boostLock ?? false),
        overheated: +(s.overheated ?? false),
        shieldWait: ticks(s.shieldDelay),
        fireWait: ticks(s.fireCooldown),
        coolWait: ticks(s.coolDelay),
        evadeLeft: Math.min(ticks(s.evadeTime), EVADE_TICKS),
        evadeWait: ticks(s.evadeCooldown),
        evadeRight: s.evadeDir > 0 ? 1 : 0,
        gun: (s.muzzle ?? 0) & 1,
        respawn: ticks(s.respawnIn),
        kills: s.kills,
        deaths: s.deaths,
        protect: ticks(s.spawnProtect),
        hitBy: idIn(s.lastHitBy),
        hitAge: Math.min(ticks(s.lastHitAge ?? CREDIT_TICKS), CREDIT_TICKS),
        missiles: s.missiles,
        missileWait: ticks(s.missileCooldown),
        // 0 would hand out a missile at once.
        reload: Math.max(1, ticks(s.missileReload ?? 10)),
        target: idIn(s.lockTargetId),
        buttons,
        held: buttons,
      });
    }
    for (const c of state.capitals) {
      put(FLAGSHIP.start + c.team * FLAGSHIP.words, FLAGSHIP.at, { hull: Math.max(0, c.hull) }, { alive: +c.alive, shielded: +c.shielded });
      c.hardpoints.forEach((h, i) => {
        put(PART.start + (c.team * PART_SLOTS + i) * PART.words, PART.at, { hull: Math.max(0, h.hp) }, { alive: +h.alive, wait: ticks(h.cooldown) });
      });
    }
    shots.forEach((p, i) => {
      const o = SHOT.start + i * SHOT.words;
      for (let k = 0; k < 3; k++) {
        f[o + SHOT.at.pos + k] = p.pos[k];
        f[o + SHOT.at.vel + k] = p.vel[k];
      }
      put(o, SHOT.at, { damage: p.damage ?? 0, siege: p.capitalDamage ?? 1 }, {
        id: p.id,
        owner: p.ownerId,
        life: Math.max(1, ticks(p.life ?? 1)),
        kind: SHOT_KINDS.indexOf(p.kind),
        target: idIn(p.targetId),
      });
    });
    return bytes;
  }
}

const teamOf = (id) => (id < SEATS ? (id < TEAM_SIZE ? 0 : 1) : id < 200 ? 0 : 1);
const emptyName = (id) => `Seat ${id + 1}`;

function copy3(out, f, o) {
  out[0] = f[o];
  out[1] = f[o + 1];
  out[2] = f[o + 2];
  return out;
}
