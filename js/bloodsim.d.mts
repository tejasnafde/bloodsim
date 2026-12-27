/** Ships in a match. Seats 0 to 4 are team 0, seats 5 to 9 are team 1. */
export const SEATS: 10;
export const MAX_SHOTS: 512;
export const TICK_RATE: 60;
/** Bits for `SimInput.buttons`. The evade and cycle bits act once per press. */
export const BUTTONS: { boost: 1; brake: 2; fire: 4; evadeLeft: 8; evadeRight: 16; launch: 32; cycle: 64 };
export type ShotKind = 'laser' | 'missile' | 'flak';
export const SHOT_KINDS: ShotKind[];
export type Mode = 'kills' | 'flagships';
export const MODES: Mode[];
export type MatchPhase = 'warmup' | 'battle' | 'ended';
export const PHASES: MatchPhase[];
export const NONE: 0xffffffff;
export const PART_SLOTS: 16;
/** Ids in events, targets and owners: a ship is its seat, a flagship 100 or 200, its parts follow it. */
export function flagshipId(team: 0 | 1): number;
export function partId(team: 0 | 1, index: number): number;

/** Times are in steps, 60 to a second. Default: kills, 30, 36000, 0. */
export interface MatchRules {
  mode?: Mode;
  killLimit?: number;
  duration?: number;
  warmup?: number;
}

export interface SimFlagship {
  hull: number;
  alive: boolean;
  shielded: boolean;
  /** Always 16. Places that the arena does not use are dead with 0 hull. */
  parts: { hull: number; alive: boolean }[];
}

/** `start` and `words` are counts of four-byte words; `at` is the place of each field in its record. */
export interface RecordLayout {
  start: number;
  words: number;
  at: Record<string, number>;
}
export const layouts: Record<'WORLD' | 'SHIP' | 'FLAGSHIP' | 'PART' | 'SHOT' | 'EVENT', RecordLayout>;

export type ShipClass = 'interceptor' | 'fighter' | 'bomber';
export const EVENT_KINDS: string[];
export const CLASSES: ShipClass[];

export interface SimInput {
  /** -1..1, positive = nose up. */
  pitch: number;
  /** -1..1, positive = nose right. */
  yaw: number;
  /** -1..1, positive = clockwise seen from behind. */
  roll: number;
  /** 0..1 */
  throttle: number;
  /** `BUTTONS` bits, or-ed together. */
  buttons: number;
}

export interface SimShip {
  pos: [number, number, number];
  rot: [number, number, number, number];
  vel: [number, number, number];
  throttle: number;
  energy: number;
  shield: number;
  hull: number;
  heat: number;
  cls: ShipClass;
  alive: boolean;
  boosting: boolean;
  overheated: boolean;
  respawnIn: number;
  kills: number;
  deaths: number;
  missiles: number;
  /** Ship or flagship part it aims at, or -1. */
  targetId: number;
  /** 0..1; a missile can launch at 1. */
  lock: number;
  team: 0 | 1;
}

export type EventKind =
  | 'fired' | 'hit' | 'exploded' | 'killed' | 'impact' | 'burst' | 'scraped' | 'spawned' | 'evaded' | 'locked' | 'phaseBegan';

/** One thing that happened in the last step. Fields a kind does not use are 0; events.blood explains each kind. */
export interface SimEventRecord {
  kind: EventKind;
  who: number;
  other: number;
  detail: number;
  team: number;
  amount: number;
  pos: [number, number, number];
  dir: [number, number, number];
}

export interface SimShot {
  pos: [number, number, number];
  vel: [number, number, number];
  id: number;
  /** A ship, or a turret's part id. */
  ownerId: number;
  kind: ShotKind;
  /** What a missile follows, or -1. */
  targetId: number;
}

/** The static world. Any number of matches can share one. Dispose of it after the last of them. */
export declare class BloodArena {
  /** `bytes` come from `encodeArena`. Without them it is an open arena. Throws on bad bytes. */
  constructor(exports: WebAssembly.Exports, bytes?: Uint8Array);
  /** Address in linear memory, for calls to the raw exports. */
  readonly pointer: number;
  /** Metres to the nearest solid thing, 100 at most, negative inside one. */
  distance(point: readonly [number, number, number]): number;
  dispose(): void;
}

export declare class BloodSim {
  constructor(exports: WebAssembly.Exports, seed: number, arena: BloodArena, rules?: MatchRules);
  /** The world in place, as words. Ask again after every call: the memory may have moved. See `layouts`. */
  memory(): { u32: Uint32Array; f32: Float32Array };
  readonly tick: number;
  readonly shotCount: number;
  reset(seed: number, rules?: MatchRules): void;
  setClass(seat: number, cls: ShipClass): void;
  /** Takes effect when the seat next starts. */
  setNextClass(seat: number, cls: ShipClass): void;
  /** Sets all ten inputs from the simple demo pilot. For checks and benchmarks. */
  demoInputs(): void;
  match(): { mode: Mode; phase: MatchPhase; timeLeft: number; score: [number, number]; winner: 0 | 1 | null };
  flagship(team: 0 | 1): SimFlagship;
  setInput(seat: number, cmd: SimInput): void;
  /** Advance 1/60 s. */
  step(): void;
  ship(seat: number): SimShip;
  shot(index: number): SimShot;
  /** What happened in the last step. */
  events(): SimEventRecord[];
  /** Events of the last step that did not fit into its buffer. */
  readonly eventsLost: number;
  /** Adds the last step's events to a running hash, to compare whole matches. */
  hashEvents(hash?: number): number;
  snapshot(): Uint8Array;
  restore(bytes: Uint8Array): boolean;
  netEncode(): Uint8Array;
  netDecode(bytes: Uint8Array): boolean;
  dispose(): void;
}

export declare function loadBloodSim(
  source: BufferSource | WebAssembly.Module | Response | Promise<Response>,
): Promise<{
  exports: WebAssembly.Exports;
  loadArena(bytes: Uint8Array): BloodArena;
  /** Without an arena the match is in open space. */
  create(seed: number, arena?: BloodArena, rules?: MatchRules): BloodSim;
}>;
