// A thin wrapper over out/bloodsim.wasm. No dependencies; runs in Node and in browsers.
// Types are in bloodsim.d.mts. The memory layout is in README.md.

const ABI_VERSION = 1;

export const SEATS = 10;
export const TICK_RATE = 60;
export const BUTTONS = { boost: 1, brake: 2, fire: 4, evadeLeft: 8, evadeRight: 16 };
export const CLASSES = ['interceptor', 'fighter', 'bomber'];

// Word (four-byte) offsets inside a world.
const TICK = 2;
const SHOT_COUNT = 4;
const SHIPS = 6;
const SHIP_WORDS = 37;
const SHOTS = SHIPS + SEATS * SHIP_WORDS;
const SHOT_WORDS = 9;

/** Compiles the module once. `source` is its bytes, a WebAssembly.Module, or a fetch Response. */
export async function loadBloodSim(source) {
  const given = await source;
  const module = given instanceof WebAssembly.Module ? given
    : typeof Response !== 'undefined' && given instanceof Response ? await WebAssembly.compile(await given.arrayBuffer())
    : await WebAssembly.compile(given);
  const { exports } = await WebAssembly.instantiate(module, {});
  exports.__wasm_call_ctors?.();
  if (exports.bs_abi_version() !== ABI_VERSION) throw new Error('bloodsim.wasm does not match this wrapper');
  return {
    exports,
    create: (seed) => new BloodSim(exports, seed),
  };
}

/** One match. Call `dispose()` when done: its memory belongs to the module, not to the collector. */
export class BloodSim {
  #e;
  #world;
  #buf;
  #bufSize;
  #u32;
  #f32;

  constructor(exports, seed) {
    this.#e = exports;
    this.#bufSize = Math.max(exports.bs_snapshot_max(), exports.bs_net_max());
    this.#world = exports.blood_alloc(exports.bs_world_size(), 16) >>> 0;
    this.#buf = exports.blood_alloc(this.#bufSize, 16) >>> 0;
    if (!this.#world || !this.#buf) throw new Error('bloodsim: out of memory');
    exports.bs_reset(this.#world, seed >>> 0);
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

  get tick() { return this.#views().#u32[TICK]; }
  get shotCount() { return this.#views().#u32[SHOT_COUNT]; }

  reset(seed) { this.#e.bs_reset(this.#world, seed >>> 0); }
  step() { this.#e.bs_step(this.#world); }

  setInput(seat, cmd) {
    if (!this.#e.bs_set_input(this.#world, seat, cmd.pitch, cmd.yaw, cmd.roll, cmd.throttle, cmd.buttons)) {
      throw new RangeError(`no seat ${seat}`);
    }
  }

  setClass(seat, cls) {
    if (!this.#e.bs_set_class(this.#world, seat, CLASSES.indexOf(cls))) throw new RangeError(`no seat ${seat} or class ${cls}`);
  }

  /** Copies one ship out of linear memory. */
  ship(seat) {
    if (!(seat >= 0 && seat < SEATS)) throw new RangeError(`no seat ${seat}`);
    this.#views();
    const f = this.#f32;
    const u = this.#u32;
    const o = SHIPS + seat * SHIP_WORDS;
    return {
      pos: [f[o], f[o + 1], f[o + 2]],
      rot: [f[o + 3], f[o + 4], f[o + 5], f[o + 6]],
      vel: [f[o + 7], f[o + 8], f[o + 9]],
      throttle: f[o + 13],
      energy: f[o + 14],
      shield: f[o + 15],
      hull: f[o + 16],
      heat: f[o + 17],
      cls: CLASSES[u[o + 18]],
      alive: u[o + 19] === 1,
      boosting: u[o + 20] === 1,
      overheated: u[o + 21] === 1,
      respawnIn: u[o + 29] / TICK_RATE,
      kills: u[o + 30],
      deaths: u[o + 31],
      team: seat < SEATS / 2 ? 0 : 1,
    };
  }

  /** Copies one live shot, 0 to shotCount - 1, out of linear memory. */
  shot(index) {
    if (!(index >= 0 && index < this.shotCount)) throw new RangeError(`no shot ${index}`);
    const f = this.#f32;
    const u = this.#u32;
    const o = SHOTS + index * SHOT_WORDS;
    return { pos: [f[o], f[o + 1], f[o + 2]], vel: [f[o + 3], f[o + 4], f[o + 5]], id: u[o + 6], ownerId: u[o + 7] };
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
