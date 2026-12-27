/** Ships in a match. Seats 0 to 4 are team 0, seats 5 to 9 are team 1. */
export const SEATS: 10;
export const MAX_SHOTS: 512;
export const TICK_RATE: 60;
/** Bits for `SimInput.buttons`. The evade bits act once per press. */
export const BUTTONS: { boost: 1; brake: 2; fire: 4; evadeLeft: 8; evadeRight: 16 };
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
  ownerId: number;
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
  constructor(exports: WebAssembly.Exports, seed: number, arena: BloodArena);
  readonly tick: number;
  readonly shotCount: number;
  reset(seed: number): void;
  setClass(seat: number, cls: ShipClass): void;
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
  create(seed: number, arena?: BloodArena): BloodSim;
}>;
