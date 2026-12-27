// The shapes below, from Vec3 to Sim, are copied from src/shared/types.ts of Voidstrike, the game
// this library is written for, as of 2026-12-27. Same author, and MIT here. Keep them equal to the
// game's, so that this class fits where the game expects a Sim.
import type { ArenaSpec, Flagship } from './arena.mjs';
import type { BloodArena, loadBloodSim } from './bloodsim.mjs';

export type Vec3 = [x: number, y: number, z: number];
export type Quat = [x: number, y: number, z: number, w: number];
export type Team = 0 | 1;
export type ShipClassId = 'interceptor' | 'fighter' | 'bomber';
export type Phase = 'warmup' | 'battle' | 'ended';
export type GameMode = 'fleet' | 'dogfight';
export type ProjectileKind = 'laser' | 'missile' | 'flak';
export type HardpointKind = 'turret' | 'shieldgen' | 'engine' | 'bridge';

export interface InputCmd {
  seq: number;
  pitch: number;
  yaw: number;
  roll: number;
  throttle: number;
  boost: boolean;
  brake: boolean;
  firePrimary: boolean;
  fireSecondary: boolean;
  evade: -1 | 0 | 1;
  cycleTarget: boolean;
}

/** Times are in seconds, energy, heat and lockProgress in shares of 1. */
export interface ShipState {
  id: number;
  pilotId: string | null;
  name: string;
  team: Team;
  cls: ShipClassId;
  pos: Vec3;
  rot: Quat;
  vel: Vec3;
  throttle: number;
  boosting: boolean;
  hull: number;
  hullMax: number;
  shield: number;
  shieldMax: number;
  energy: number;
  heat: number;
  missiles: number;
  lockTargetId: number;
  lockProgress: number;
  alive: boolean;
  respawnIn: number;
  kills: number;
  deaths: number;
  angVel?: Vec3;
  evadeTime?: number;
  evadeDir?: -1 | 0 | 1;
  evadeCooldown?: number;
  boostLock?: boolean;
  fireCooldown?: number;
  muzzle?: number;
  coolDelay?: number;
  overheated?: boolean;
  missileCooldown?: number;
  missileReload?: number;
  shieldDelay?: number;
  spawnProtect?: number;
  lastInput?: InputCmd;
  nextCls?: ShipClassId;
  lastHitBy?: number;
  lastHitAge?: number;
}

export interface ProjectileState {
  id: number;
  kind: ProjectileKind;
  ownerId: number;
  team: Team;
  pos: Vec3;
  vel: Vec3;
  targetId: number;
  life?: number;
  damage?: number;
  capitalDamage?: number;
}

export interface HardpointState {
  id: number;
  kind: HardpointKind;
  localPos: Vec3;
  hp: number;
  hpMax: number;
  alive: boolean;
  cooldown?: number;
}

export interface CapitalState {
  id: number;
  team: Team;
  pos: Vec3;
  rot: Quat;
  hull: number;
  hullMax: number;
  shielded: boolean;
  hardpoints: HardpointState[];
  alive: boolean;
}

export interface WorldState {
  tick: number;
  phase: Phase;
  timeLeft: number;
  score: [team0: number, team1: number];
  winner: Team | null;
  ships: ShipState[];
  projectiles: ProjectileState[];
  capitals: CapitalState[];
  rng?: number;
  nextProjectileId?: number;
  bots?: unknown;
}

export type SimEvent =
  | { type: 'fire'; ownerId: number; kind: ProjectileKind; pos: Vec3; dir: Vec3; team: Team }
  | { type: 'hit'; targetId: number; byId: number; pos: Vec3; onShield: boolean; damage: number }
  | { type: 'explode'; what: 'ship' | 'missile' | 'hardpoint' | 'capital'; id: number; pos: Vec3; team: Team }
  | { type: 'kill'; killerId: number; victimId: number }
  | { type: 'impact'; kind: ProjectileKind; pos: Vec3 }
  | { type: 'flakburst'; pos: Vec3; team: Team }
  | { type: 'scrape'; shipId: number; pos: Vec3; speed: number }
  | { type: 'spawn'; shipId: number }
  | { type: 'evade'; shipId: number; dir: -1 | 1 }
  | { type: 'lock'; shipId: number; targetId: number }
  | { type: 'phase'; phase: Phase };

export interface PlayerSlot {
  pilotId: string;
  name: string;
  team: Team;
  cls: ShipClassId;
}

export interface MatchConfig {
  seed: number;
  mode?: GameMode;
  killLimit?: number;
  players: PlayerSlot[];
  durationSec: number;
  /** Not used: this library has no bots. */
  botSkill: number;
}

export interface Sim {
  readonly state: WorldState;
  step(inputs: ReadonlyMap<number, InputCmd>): SimEvent[];
  shipIdForPilot(pilotId: string): number | null;
  setPilot(shipId: number, pilot: PlayerSlot | null): void;
  snapshot(): WorldState;
  restore(state: WorldState): void;
}

/** An arena description that has flagships, which the match state has to name. */
export type MatchArena = ArenaSpec & { flagships: [Flagship, Flagship] };

/**
 * Differences from a sim in plain JavaScript:
 * - `state` is a mirror. Writing to it does not change the match; `restore` does.
 * - `step` flies an input for a seat without a pilot too, so a host can run its own bots. Without
 *   one the seat goes on as it was.
 * - `restore` throws a RangeError on a state it cannot take.
 * - `dispose` gives the memory back. The collector cannot do it.
 */
export declare class MatchSim implements Sim {
  constructor(library: Awaited<ReturnType<typeof loadBloodSim>>, arena: BloodArena, spec: MatchArena, config: MatchConfig);
  readonly state: WorldState;
  step(inputs: ReadonlyMap<number, InputCmd>): SimEvent[];
  shipIdForPilot(pilotId: string): number | null;
  setPilot(shipId: number, pilot: PlayerSlot | null): void;
  snapshot(): WorldState;
  restore(state: WorldState): void;
  dispose(): void;
}

/** `spec` is the description that `arena` was encoded from. */
export declare function createSim(
  library: Awaited<ReturnType<typeof loadBloodSim>>, arena: BloodArena, spec: MatchArena, config: MatchConfig,
): MatchSim;
