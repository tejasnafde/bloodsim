// A thin wrapper over out/bloodsim.wasm. No dependencies; runs in Node and in browsers.
// Types are in bloodsim.d.mts. The memory layout is in README.md.

const ABI_VERSION = 3;

export const SEATS = 10;
export const MAX_SHOTS = 512;
export const TICK_RATE = 60;
export const BUTTONS = { boost: 1, brake: 2, fire: 4, evadeLeft: 8, evadeRight: 16 };
/** Event kinds by number. The library's events.blood says what each field means. */
export const EVENT_KINDS = ['', 'fired', 'hit', 'exploded', 'killed', 'impact', 'burst', 'scraped', 'spawned', 'evaded', 'locked', 'phaseBegan'];
export const CLASSES = ['interceptor', 'fighter', 'bomber'];

// Every field is one or more four-byte words, in the order of the structs in the library. A name
// that starts with + is a whole number, the others are f32.
const layout = (...fields) => {
  const at = {};
  let words = 0;
  for (const field of fields) {
    const [name, count = 1] = field.replace('+', '').split(':');
    at[name] = words;
    words += Number(count);
  }
  return { at, words };
};
const WORLD = layout('+rng', '+tick', '+nextShot', '+shotCount', '+arena', '+eventCount', '+eventsLost');
const SHIP = layout(
  'pos:3', 'rot:4', 'vel:3', 'rate:3', 'throttle', 'energy', 'shield', 'hull', 'heat',
  '+cls', '+alive', '+boosting', '+boostLock', '+overheated', '+shieldWait', '+fireWait', '+coolWait',
  '+evadeLeft', '+evadeWait', '+evadeRight', '+gun', '+respawn', '+kills', '+deaths', '+protect', '+hitBy', '+hitAge',
  'pitchIn', 'yawIn', 'rollIn', 'throttleIn', '+buttons', '+held',
);
const SHOT = layout('pos:3', 'vel:3', '+id', '+owner', '+life', 'damage');
const SHIPS = WORLD.words;
const EVENT = layout('+kind', '+who', '+other', '+detail', '+team', 'amount', 'pos:3', 'dir:3');
const SHOTS = SHIPS + SEATS * SHIP.words;
const EVENTS = SHOTS + MAX_SHOTS * SHOT.words;

/** Compiles the module once. `source` is its bytes, a WebAssembly.Module, or a fetch Response. */
export async function loadBloodSim(source) {
  const given = await source;
  const module = given instanceof WebAssembly.Module ? given
    : typeof Response !== 'undefined' && given instanceof Response ? await WebAssembly.compile(await given.arrayBuffer())
    : await WebAssembly.compile(given);
  const { exports } = await WebAssembly.instantiate(module, {});
  exports.__wasm_call_ctors?.();
  if (exports.bs_abi_version() !== ABI_VERSION) throw new Error('bloodsim.wasm does not match this wrapper');
  let open;
  return {
    exports,
    loadArena: (bytes) => new BloodArena(exports, bytes),
    create: (seed, arena = (open ??= new BloodArena(exports))) => new BloodSim(exports, seed, arena),
  };
}

/** The static world. Any number of matches can share one. Dispose of it after the last of them. */
export class BloodArena {
  #e;
  /** Address in linear memory, for calls to the raw exports. */
  pointer;

  /** `bytes` come from `encodeArena`. Without them it is an open arena. */
  constructor(exports, bytes) {
    this.#e = exports;
    this.pointer = exports.blood_alloc(exports.bs_arena_size(), 16) >>> 0;
    if (!this.pointer) throw new Error('bloodsim: out of memory');
    if (!bytes) return void exports.bs_arena_clear(this.pointer);
    const buf = exports.blood_alloc(bytes.length, 16) >>> 0;
    if (!buf) throw new Error('bloodsim: out of memory');
    new Uint8Array(exports.memory.buffer, buf, bytes.length).set(bytes);
    const good = exports.bs_arena_load(this.pointer, buf, bytes.length);
    exports.blood_free(buf, bytes.length);
    if (good) return;
    this.dispose();
    throw new RangeError('these bytes are not an arena');
  }

  /** Metres to the nearest solid thing, 100 at most, negative inside one. */
  distance([x, y, z]) { return this.#e.bs_arena_distance(this.pointer, x, y, z); }

  dispose() {
    if (this.pointer) this.#e.blood_free(this.pointer, this.#e.bs_arena_size());
    this.pointer = 0;
  }
}

/** One match. Call `dispose()` when done: its memory belongs to the module, not to the collector. */
export class BloodSim {
  #e;
  #world;
  #arena;
  #buf;
  #bufSize;
  #u32;
  #f32;

  constructor(exports, seed, arena) {
    this.#e = exports;
    this.#arena = arena;
    this.#bufSize = Math.max(exports.bs_snapshot_max(), exports.bs_net_max());
    this.#world = exports.blood_alloc(exports.bs_world_size(), 16) >>> 0;
    this.#buf = exports.blood_alloc(this.#bufSize, 16) >>> 0;
    if (!this.#world || !this.#buf) throw new Error('bloodsim: out of memory');
    exports.bs_reset(this.#world, arena.pointer, seed >>> 0);
  }

  // Growing the memory detaches old views, so make new ones when the buffer changes.
  #views() {
    const memory = this.#e.memory.buffer;
    if (this.#u32?.buffer !== memory) {
      this.#u32 = new Uint32Array(memory, this.#world, this.#e.bs_world_size() / 4);
      this.#f32 = new Float32Array(memory, this.#world, this.#e.bs_world_size() / 4);
    }
    return this;
  }

  get tick() { return this.#views().#u32[WORLD.at.tick]; }
  get shotCount() { return this.#views().#u32[WORLD.at.shotCount]; }

  reset(seed) { this.#e.bs_reset(this.#world, this.#arena.pointer, seed >>> 0); }
  step() { this.#e.bs_step(this.#world, this.#arena.pointer); }

  setInput(seat, cmd) {
    if (!this.#e.bs_set_input(this.#world, seat, cmd.pitch, cmd.yaw, cmd.roll, cmd.throttle, cmd.buttons)) {
      throw new RangeError(`no seat ${seat}`);
    }
  }

  setClass(seat, cls) {
    if (!this.#e.bs_set_class(this.#world, this.#arena.pointer, seat, CLASSES.indexOf(cls))) throw new RangeError(`no seat ${seat} or class ${cls}`);
  }

  /** Copies one ship out of linear memory. */
  ship(seat) {
    if (!(seat >= 0 && seat < SEATS)) throw new RangeError(`no seat ${seat}`);
    this.#views();
    const f = this.#f32;
    const u = this.#u32;
    const { at } = SHIP;
    const o = SHIPS + seat * SHIP.words;
    const some = (from, count) => Array.from(f.subarray(o + from, o + from + count));
    return {
      pos: some(at.pos, 3),
      rot: some(at.rot, 4),
      vel: some(at.vel, 3),
      throttle: f[o + at.throttle],
      energy: f[o + at.energy],
      shield: f[o + at.shield],
      hull: f[o + at.hull],
      heat: f[o + at.heat],
      cls: CLASSES[u[o + at.cls]],
      alive: u[o + at.alive] === 1,
      boosting: u[o + at.boosting] === 1,
      overheated: u[o + at.overheated] === 1,
      respawnIn: u[o + at.respawn] / TICK_RATE,
      kills: u[o + at.kills],
      deaths: u[o + at.deaths],
      team: seat < SEATS / 2 ? 0 : 1,
    };
  }

  /** Copies one live shot, 0 to shotCount - 1, out of linear memory. */
  shot(index) {
    if (!(index >= 0 && index < this.shotCount)) throw new RangeError(`no shot ${index}`);
    const f = this.#f32;
    const u = this.#u32;
    const o = SHOTS + index * SHOT.words;
    return { pos: [f[o], f[o + 1], f[o + 2]], vel: [f[o + 3], f[o + 4], f[o + 5]], id: u[o + SHOT.at.id], ownerId: u[o + SHOT.at.owner] };
  }

  /** Events of the last step that did not fit into its buffer. */
  get eventsLost() { return this.#views().#u32[WORLD.at.eventsLost]; }

  /** Copies what happened in the last step out of linear memory. */
  events() {
    this.#views();
    const f = this.#f32;
    const u = this.#u32;
    const { at } = EVENT;
    return Array.from({ length: u[WORLD.at.eventCount] }, (_, i) => {
      const o = EVENTS + i * EVENT.words;
      return {
        kind: EVENT_KINDS[u[o + at.kind]],
        who: u[o + at.who],
        other: u[o + at.other],
        detail: u[o + at.detail],
        team: u[o + at.team],
        amount: f[o + at.amount],
        pos: [f[o + at.pos], f[o + at.pos + 1], f[o + at.pos + 2]],
        dir: [f[o + at.dir], f[o + at.dir + 1], f[o + at.dir + 2]],
      };
    });
  }

  /** Adds the last step's events to a running hash, the same as `World.hash_events`. */
  hashEvents(hash = 0) {
    this.#views();
    const words = this.#u32.subarray(EVENTS, EVENTS + this.#u32[WORLD.at.eventCount] * EVENT.words);
    for (const word of words) hash = Math.imul(hash ^ word, 0x01000193) >>> 0;
    return hash;
  }

  /** The exact state as bytes of its own. */
  snapshot() { return this.#read(this.#e.bs_snapshot); }
  /** Returns false and changes nothing if the bytes are not a snapshot. */
  restore(bytes) { return this.#write(this.#e.bs_restore, bytes); }
  /** The rounded state for the network, about a quarter to half the size. */
  netEncode() { return this.#read(this.#e.bs_net_encode); }
  /** Returns false and changes nothing if the bytes are not a network frame. */
  netDecode(bytes) { return this.#write(this.#e.bs_net_decode, bytes); }

  dispose() {
    if (!this.#world) return;
    this.#e.blood_free(this.#world, this.#e.bs_world_size());
    this.#e.blood_free(this.#buf, this.#bufSize);
    // Null traps in every export, so a later call fails loudly.
    this.#world = 0;
    this.#u32 = this.#f32 = undefined;
  }

  #read(write) {
    const size = write(this.#world, this.#buf, this.#bufSize);
    return new Uint8Array(this.#e.memory.buffer, this.#buf, size).slice();
  }

  #write(read, bytes) {
    if (bytes.length > this.#bufSize) return false;
    new Uint8Array(this.#e.memory.buffer, this.#buf, bytes.length).set(bytes);
    return read(this.#world, this.#buf, bytes.length) === 1;
  }
}
