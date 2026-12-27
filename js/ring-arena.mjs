// The sample arena: a broken ring station, two large ships with open hangars, two asteroid fields
// and a moon with craters and trenches. The numbers are those of the map of Voidstrike, the game
// this library was written for, by the same author, copied here on 2026-12-27.
//
// Everything is mirrored across z = 0, so neither team has better ground.
import { encodeArena, lookAlong, place, rotate } from './arena.mjs';

const DEG = Math.PI / 180;
const S = Math.SQRT1_2;
const box = (pos, half, rot) => ({ shape: 'box', pos, half, ...(rot && { rot }) });

// Both bows point at world +X, so the hangars on their flanks face each other.
export const FLAGSHIPS = [
  { pos: [0, 0, -2100], rot: [0, -S, 0, S], launchSide: 1 },
  { pos: [0, 0, 2100], rot: [0, -S, 0, S], launchSide: -1 },
];

const engine = (x) => ({ shape: 'tube', a: [x, 0, 325], b: [x, 0, 388], outer: 30 });
const HULL = [
  box([0, -4, -335], [34, 24, 65]),
  box([0, 0, -200], [72, 48, 70]),
  // Floor and roof of the hangar, a clear passage through the hull.
  box([0, -54, -40], [100, 18, 90]),
  box([0, 54, -40], [100, 18, 90]),
  box([0, 0, 190], [95, 62, 140]),
  box([-150, -8, 210], [58, 10, 85]),
  box([150, -8, 210], [58, 10, 85]),
  box([0, 109, 170], [24, 47, 38]),
  box([0, 170, 160], [52, 14, 24]),
  engine(-62),
  engine(0),
  engine(62),
];
const SLOTS = [[0, -6, -40], [-34, 8, -76], [-34, 8, -4], [-66, -12, -104], [-66, -12, 24]];

const part = (kind, radius, hull) => (pos, up) => ({ kind, pos, up, radius, hull });
const turret = part('turret', 10, 160);
const generator = part('generator', 25, 2000);
const drive = part('engine', 30, 700);
/** In the ship's own space. Ids in the simulation follow this order. */
export const FLAGSHIP_PARTS = [
  generator([-180, 14, 210], [0, 1, 0]),
  generator([180, 14, 210], [0, 1, 0]),
  generator([0, -74, 150], [0, -1, 0]),
  turret([0, 53, -230], [0, 1, 0]),
  turret([0, -53, -230], [0, -1, 0]),
  turret([-72, 77, -40], [0, 1, 0]),
  turret([72, 77, -40], [0, 1, 0]),
  turret([-72, -77, -40], [0, -1, 0]),
  turret([72, -77, -40], [0, -1, 0]),
  turret([-68, 67, 290], [0, 1, 0]),
  turret([68, 67, 290], [0, 1, 0]),
  drive([-62, 0, 392], [0, 0, 1]),
  drive([0, 0, 392], [0, 0, 1]),
  drive([62, 0, 392], [0, 0, 1]),
  part('bridge', 18, 600)([0, 172, 130], [0, 0, -1]),
];
export const FLAGSHIP_HULL = 9000;

const RING = 1400;
const arc = (from, to, outer, inner = 0) => ({ shape: 'arc', center: [0, 0, 0], ringRadius: RING, outer, inner, start: from * DEG, sweep: (to - from) * DEG });
const spoke = (deg, from, to) => {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return { shape: 'capsule', a: [c * from, s * from, 0], b: [c * to, s * to, 0], radius: 20 };
};
/** A block on the outside of the ring, its X axis pointing away from the hub. */
const block = (deg, half) => {
  const r = RING + 78 + half[0];
  const a = (deg * DEG) / 2;
  return box([Math.cos(deg * DEG) * r, Math.sin(deg * DEG) * r, 0], half, [0, 0, Math.sin(a), Math.cos(a)]);
};
const STATION = [
  arc(20, 95, 85),
  // Fly in one end and out of the other.
  arc(110, 190, 100, 66),
  arc(205, 262, 85),
  arc(290, 350, 85),
  { shape: 'tube', a: [0, 0, -260], b: [0, 0, 260], outer: 150, inner: 55 },
  { shape: 'tube', a: [0, 0, -90], b: [0, 0, 90], outer: 240, inner: 145 },
  spoke(57, 230, 1325),
  spoke(150, 230, 1310),
  spoke(233, 230, 1325),
  spoke(320, 230, 720),
  spoke(320, 1000, 1325),
  block(38, [48, 70, 60]),
  block(76, [36, 95, 44]),
  block(222, [54, 60, 70]),
  block(312, [40, 80, 52]),
];

function asteroids() {
  let s = 0x2f6e2b1;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const rocks = [];
  const scatter = (count, c, ext, rMin, rMax) => {
    let placed = 0;
    for (let tries = 0; placed < count && tries < count * 60; tries++) {
      const big = rnd();
      const radius = rMin + (rMax - rMin) * big * big * big;
      const x = c[0] + (rnd() * 2 - 1) * ext[0];
      const y = c[1] + (rnd() * 2 - 1) * ext[1];
      const z = radius + 45 + rnd() * ext[2];
      rnd(); // The game picks the look of the rock here.
      if (Math.hypot(x, y, z) > 5300) continue;
      if (Math.abs(z) < 260 + radius && Math.hypot(x, y) < RING + 260 + radius) continue;
      if (Math.hypot(x, y, z - 2100) < 900 + radius) continue;
      if (rocks.some((o) => Math.hypot(o.pos[0] - x, o.pos[1] - y, o.pos[2] - z) < o.radius + radius + 70)) continue;
      rocks.push({ shape: 'sphere', pos: [x, y, z], radius }, { shape: 'sphere', pos: [x, y, -z], radius });
      placed++;
    }
  };
  scatter(5, [-3000, 250, 0], [900, 600, 1500], 130, 230);
  scatter(30, [-3000, 250, 0], [1200, 900, 2300], 18, 120);
  scatter(6, [2700, 1200, 0], [700, 500, 1500], 25, 130);
  return rocks;
}

const MOON = [3500, -22300, 0];
const MOON_FAR = Math.hypot(MOON[0], MOON[1]);
const QUARTER = Math.PI / 2;

export const RING_ARENA = {
  boundary: { soft: 5400, hard: 6000 },
  spawns: FLAGSHIPS.flatMap((f) => SLOTS.map((p) => ({
    pos: place(f, [p[0] * f.launchSide, p[1], p[2]]),
    rot: lookAlong(rotate(f.rot, [f.launchSide, 0, 0])),
  }))),
  solids: [...FLAGSHIPS.flatMap((f, owner) => HULL.map((part) => ({ ...place(f, part), owner }))), ...STATION, ...asteroids()],
  flagships: FLAGSHIPS.map((f) => ({
    pos: f.pos,
    rot: f.rot,
    hull: FLAGSHIP_HULL,
    parts: FLAGSHIP_PARTS.map((p) => ({ ...p, localPos: p.pos, pos: place(f, p.pos), up: rotate(f.rot, p.up) })),
  })),
  ground: {
    center: MOON,
    radius: 20000,
    top: 75,
    pole: [-MOON[0] / MOON_FAR, -MOON[1] / MOON_FAR, 0],
    u: [-MOON[1] / MOON_FAR, MOON[0] / MOON_FAR, 0],
    v: [0, 0, 1],
    mirror: true,
    waves: [
      { height: 22, ku: 1 / 700, pu: 0.6, kv: 1 / 900, pv: QUARTER },
      { height: 7, ku: 1 / 210, pu: 0, kv: 1 / 260, pv: QUARTER },
    ],
    craters: [
      { u: 1500, v: 620, radius: 520, depth: 95 },
      { u: -1450, v: 700, radius: 430, depth: 80 },
      { u: 2700, v: 1050, radius: 300, depth: 60 },
      { u: -2700, v: 900, radius: 620, depth: 105 },
      { u: 1250, v: 2750, radius: 640, depth: 110 },
      { u: -1300, v: 3000, radius: 480, depth: 90 },
      { u: 3300, v: 2800, radius: 420, depth: 75 },
      { u: -3500, v: 2700, radius: 520, depth: 90 },
      { u: 900, v: 1250, radius: 130, depth: 30 },
      { u: -700, v: 560, radius: 160, depth: 36 },
      { u: 2150, v: 420, radius: 140, depth: 32 },
    ],
    trench: { floorHalf: 80, rimHalf: 220, depth: 260, fadeStart: 5200, fadeEnd: 6800 },
    trenches: [
      { along: 'v', base: -150, bend: 480, k: 1 / 1050, phase: QUARTER },
      { along: 'u', base: 1650, bend: 300, k: 1 / 850, phase: 0 },
    ],
  },
};

export const ringArena = () => encodeArena(RING_ARENA);
