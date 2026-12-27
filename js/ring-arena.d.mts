import type { ArenaSpec, Flagship } from './arena.mjs';

export declare const RING_ARENA: ArenaSpec & { flagships: [Flagship, Flagship] };
export declare const FLAGSHIP_HULL: number;
/** The bytes of RING_ARENA. */
export declare function ringArena(): Uint8Array;
