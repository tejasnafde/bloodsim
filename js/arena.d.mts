export type Vec3 = readonly [x: number, y: number, z: number];
export type Quat = readonly [x: number, y: number, z: number, w: number];

/** Metres and radians, in world space. Y is up. `owner` 0 or 1 makes a solid part of that team's flagship. */
export type Solid = { owner?: 0 | 1 } & (
  | { shape: 'sphere'; pos: Vec3; radius: number }
  | { shape: 'capsule'; a: Vec3; b: Vec3; radius: number }
  /** half is the half-size along each of its own axes. */
  | { shape: 'box'; pos: Vec3; rot?: Quat; half: Vec3 }
  /** A pipe with flat open ends. inner 0 makes it solid. */
  | { shape: 'tube'; a: Vec3; b: Vec3; outer: number; inner?: number }
  /** A piece of a ring in a plane of constant Z, measured from +X toward +Y. inner above 0 makes a curved pipe. */
  | { shape: 'arc'; center: Vec3; ringRadius: number; outer: number; inner?: number; start: number; sweep: number }
);

/** A large ship that stays where it is. Its hull is the solids with that team as `owner`. */
export interface Flagship {
  pos: Vec3;
  /** For the match adapter, which reports it. The simulation does not use it. */
  rot?: Quat;
  hull: number;
  /** At most 16, in world space. `up` is a unit vector away from the hull; a turret covers that side. */
  parts: { kind: 'turret' | 'generator' | 'engine' | 'bridge'; pos: Vec3; up: Vec3; radius: number; hull: number;
    /** For the match adapter: the place in the ship's own space. */
    localPos?: Vec3 }[];
}

/** A globe with relief around its pole. (u, v) are metres along the surface from the pole. */
export interface Ground {
  center: Vec3;
  radius: number;
  /** No relief is higher than this. */
  top: number;
  /** Unit vectors: from the center to the pole, and along u and v. */
  pole: Vec3;
  u: Vec3;
  v: Vec3;
  /** Mirror craters and trenches across v = 0. */
  mirror?: boolean;
  /** Adds height * sin(u * ku + pu) * sin(v * kv + pv). At most 4. */
  waves?: { height: number; ku: number; pu: number; kv: number; pv: number }[];
  /** At most 32. */
  craters?: { u: number; v: number; radius: number; depth: number }[];
  /** The profile that all trenches share. */
  trench?: { floorHalf: number; rimHalf: number; depth: number; fadeStart: number; fadeEnd: number };
  /** Centre lines: base + bend * sin(x * k + phase), x being the axis it runs along. At most 4. */
  trenches?: { along: 'u' | 'v'; base: number; bend: number; k: number; phase: number }[];
}

export interface ArenaSpec {
  /** Distance from the origin where ships start to be turned back, and where the turn is strongest. */
  boundary: { soft: number; hard: number };
  /** Ten, one for each seat. A ship leaves along its own forward direction, -Z. */
  spawns: { pos: Vec3; rot: Quat }[];
  /** At most 256. */
  solids?: Solid[];
  /** One for each team, or none at all. */
  flagships?: [Flagship, Flagship];
  ground?: Ground;
}

export declare function encodeArena(spec: ArenaSpec): Uint8Array;
export declare function rotate(q: Quat, v: Vec3): [number, number, number];
export declare function place(body: { pos: Vec3; rot: Quat }, local: Vec3): [number, number, number];
export declare function place(body: { pos: Vec3; rot: Quat }, local: Solid): Solid;
export declare function lookAlong(unit: Vec3): [number, number, number, number];
