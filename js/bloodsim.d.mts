/** Ships in a match. Seats 0 to 4 are team 0, seats 5 to 9 are team 1. */
export const SEATS: 10;
export const TICK_RATE: 60;
/** Bits for `SimInput.buttons`. The evade bits act once per press. */
export const BUTTONS: { boost: 1; brake: 2; fire: 4; evadeLeft: 8; evadeRight: 16 };
export type ShipClass = 'interceptor' | 'fighter' | 'bomber';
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

export interface SimShot {
  pos: [number, number, number];
  vel: [number, number, number];
  id: number;
  ownerId: number;
}

export declare class BloodSim {
  constructor(exports: WebAssembly.Exports, seed: number);
  readonly tick: number;
  readonly shotCount: number;
  reset(seed: number): void;
  setClass(seat: number, cls: ShipClass): void;
  setInput(seat: number, cmd: SimInput): void;
  /** Advance 1/60 s. */
  step(): void;
  ship(seat: number): SimShip;
  shot(index: number): SimShot;
  snapshot(): Uint8Array;
  restore(bytes: Uint8Array): boolean;
  netEncode(): Uint8Array;
  netDecode(bytes: Uint8Array): boolean;
  dispose(): void;
}

export declare function loadBloodSim(
  source: BufferSource | WebAssembly.Module | Response | Promise<Response>,
): Promise<{ exports: WebAssembly.Exports; create(seed: number): BloodSim }>;
