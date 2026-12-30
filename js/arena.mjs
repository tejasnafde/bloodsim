// Turns a plain description of a static world into the bytes that `Arena.load` reads.
// Types are in arena.d.mts. The byte layout is in docs/formats.md.

const MAGIC = 0x52415342;
const VERSION = 2;
const SHAPES = { sphere: 1, capsule: 2, box: 3, tube: 4, arc: 5 };
const NONE = 0xffffffff;
const PARTS = { turret: 1, generator: 2, engine: 3, bridge: 4 };
const SEATS = 10;

/** Writes four-byte words, little-endian on every machine. */
class Words {
  bytes = [];
  #cell = new DataView(new ArrayBuffer(4));
  #push() { for (let i = 0; i < 4; i++) this.bytes.push(this.#cell.getUint8(i)); }
  uint(...list) { for (const n of list) { this.#cell.setUint32(0, n, true); this.#push(); } }
  real(...list) {
    for (const x of list) {
      if (!Number.isFinite(x)) throw new RangeError('arena: a number is missing or not finite');
      this.#cell.setFloat32(0, x, true);
      this.#push();
    }
  }
}

function solidNumbers(s) {
  switch (s.shape) {
    case 'sphere': return [...s.pos, s.radius];
    case 'capsule': return [...s.a, ...s.b, s.radius];
    case 'box': return [...s.pos, ...(s.rot ?? [0, 0, 0, 1]), ...s.half];
    case 'tube': return [...s.a, ...s.b, s.outer, s.inner ?? 0];
    case 'arc': return [...s.center, s.ringRadius, s.outer, s.inner ?? 0, s.start, s.sweep];
    default: throw new TypeError(`arena: no shape called ${s.shape}`);
  }
}

/** Shapes are in world space. Throws on a wrong shape name or a number that is missing. */
export function encodeArena(spec) {
  const { solids = [], flagships, ground, spawns, boundary } = spec;
  if (spawns.length !== SEATS) throw new RangeError(`arena: ${SEATS} spawns needed, one for each seat`);
  const w = new Words();
  w.uint(MAGIC, VERSION, solids.length, ground ? 1 : 0, flagships ? 1 : 0);
  w.real(boundary.soft, boundary.hard);
  for (const s of spawns) w.real(...s.pos, ...s.rot);
  for (const s of solids) {
    w.uint(SHAPES[s.shape] ?? 0, s.owner ?? NONE);
    const n = solidNumbers(s);
    w.real(...n, ...new Array(10 - n.length).fill(0));
  }
  if (flagships) {
    if (flagships.length !== 2) throw new RangeError('arena: two flagships or none');
    for (const f of flagships) {
      w.real(...f.pos, f.hull);
      w.uint(f.parts.length);
      for (const p of f.parts) {
        w.uint(PARTS[p.kind] ?? 0);
        w.real(...p.pos, ...p.up, p.radius, p.hull);
      }
    }
  }
  if (ground) {
    const { waves = [], craters = [], trenches = [], trench = { floorHalf: 1, rimHalf: 2, depth: 1, fadeStart: 1, fadeEnd: 2 } } = ground;
    w.uint(ground.mirror ? 1 : 0, waves.length, craters.length, trenches.length);
    w.real(...ground.center, ground.radius, ground.top, ...ground.pole, ...ground.u, ...ground.v);
    w.real(trench.floorHalf, trench.rimHalf, trench.depth, trench.fadeStart, trench.fadeEnd);
    for (const a of waves) w.real(a.height, a.ku, a.pu, a.kv, a.pv);
    for (const c of craters) w.real(c.u, c.v, c.radius, c.depth);
    for (const t of trenches) { w.uint(t.along === 'u' ? 1 : 0); w.real(t.base, t.bend, t.k, t.phase); }
  }
  return Uint8Array.from(w.bytes);
}

/** Turns a vector by a unit quaternion [x, y, z, w]. */
export function rotate([x, y, z, w], [vx, vy, vz]) {
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + y * tz - z * ty, vy + w * ty + z * tx - x * tz, vz + w * tz + x * ty - y * tx];
}

/** Moves a point or a box, tube or capsule from a body's own space into the world. */
export function place(body, local) {
  const at = (p) => rotate(body.rot, p).map((v, i) => v + body.pos[i]);
  if (Array.isArray(local)) return at(local);
  if (local.shape === 'box') {
    if (local.rot) throw new TypeError('arena: place() takes boxes without a rotation of their own');
    return { ...local, pos: at(local.pos), rot: body.rot };
  }
  if (local.shape === 'tube' || local.shape === 'capsule') return { ...local, a: at(local.a), b: at(local.b) };
  throw new TypeError(`arena: place() cannot move a ${local.shape}`);
}

/** Rotation that looks along a unit vector, with world up kept up. */
export function lookAlong([x, y, z]) {
  const yaw = Math.atan2(-x, -z) / 2;
  const pitch = Math.asin(Math.max(-1, Math.min(1, y))) / 2;
  return [Math.cos(yaw) * Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch), -Math.sin(yaw) * Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
}
