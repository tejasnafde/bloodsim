# Layouts

Paths are from the root of the repository. The [README](../README.md) has the API.

Everything is little-endian, and every field below is four bytes unless it says otherwise.

## Exact snapshot, version 2

2,388 + 52 x shots bytes, at most 29,012.

| Offset | Field |
| --- | --- |
| 0, 4 | `BSIM`, version 2 |
| 8, 12, 16, 20 | random generator state, tick, number of the next shot, number of shots |
| 24 | hash of the arena, 0 for open space |
| 28, 32, 36 | mode (0 kills, 1 flagships), kill limit, steps a battle lasts |
| 40, 44 | phase (0 warm-up, 1 battle, 2 ended), steps left in it |
| 48, 52, 56 | score of team 0 and 1, winner (0xffffffff for none) |
| 60 | ten ships, 192 bytes each |
| 1980 | two flagships, 12 bytes each: hull (f32), alive, shielded |
| 2004 | 32 parts, 12 bytes each: hull (f32), alive, steps to a turret's next turn. 16 places for each flagship |
| 2388 | shots, 52 bytes each |

A ship, by byte offset:

| Offset | Field |
| --- | --- |
| 0, 12, 28, 40 | position (3 x f32), rotation (x, y, z, w), velocity (3), turn rates (3) |
| 52, 56, 60, 64, 68 | throttle, energy, shield, hull, heat (f32) |
| 72, 76, 80, 84, 88 | class, alive, boosting, boost locked until the button is let go, overheated (u32) |
| 92, 96, 100 | steps until: the shield refills, the guns are ready, the guns cool |
| 104, 108, 112 | dodge roll: steps left, steps until the next, direction |
| 116, 120, 124, 128 | next gun, steps to respawn, kills, deaths |
| 132, 136, 140 | steps of protection left after a start, id that hit it last (0xffffffff for none), steps since |
| 144, 148, 152 | missiles, steps until the next can launch, steps until one is restocked |
| 156, 160, 164 | target id (0xffffffff for none), lock 0 to 1 (f32), class at the next start |
| 168, 172, 176, 180, 184, 188 | pilot input: pitch, yaw, roll, throttle (f32), buttons, buttons of the step before (u32) |

A shot: position at 0, velocity at 12, id at 24, owner at 28, steps left at 32, damage at 36, how many times that a flagship takes at 40 (f32), kind at 44 (0 laser, 1 missile, 2 flak), target at 48.

## In memory

A world is 41,300 bytes. It is a snapshot without the first 8 bytes and with the event count and the count of lost events (u32) after the winner, so ships, flagships, parts and shots start at the same offsets as in a snapshot. Events start at 29,012. `layouts` in `js/bloodsim.mjs` has every field by name.

## Events

`w.events[0..w.event_count]` in Blood, `sim.events()` in JavaScript, says what the last step did. The list holds 256; `events_lost` counts any beyond that. Events are not part of a snapshot. An event is 48 bytes: kind, who, other, detail, team (u32), amount (f32), position (3 x f32), direction (3 x f32). `lib/bloodsim/events.blood` says what each kind puts in them.

## Arena data, version 2

`encodeArena` in `js/arena.mjs` writes it from a plain object; `js/arena.d.mts` describes that object, and `js/ring-arena.mjs` is an example. Ships hit a solid as spheres, and shots as lines.

| Part | Words | Fields |
| --- | --- | --- |
| Header | 7 | `BSAR`, version 2, number of solids (at most 256), 1 if there is ground, 1 if there are flagships (u32), soft and hard edge (f32) |
| Spawns | 10 x 7 | position, rotation |
| Solid | 12 | shape (u32), owner (u32, 0 or 1 for a team's flagship, else 0xffffffff), then ten f32 |
| Two flagships | 5 + 9 x parts each | centre, hull (f32), number of parts (u32, at most 16); each part: kind (1 turret, 2 generator, 3 engine, 4 bridge), centre, up, radius, hull |
| Ground | 4 + 18 | mirror, number of waves, craters, trenches (u32); centre, radius, highest relief, pole, u axis, v axis, trench floor half width, rim half width, depth, fade start, fade end |
| Wave, crater, trench | 5, 4, 5 | as in `lib/bloodsim/ground.blood` |

| Shape | Numbers |
| --- | --- |
| 1 ball | centre, radius |
| 2 rod with round ends | end, end, radius |
| 3 box | centre, rotation, half sizes |
| 4 pipe | end, end, outer radius, inner radius (0 is solid) |
| 5 piece of a ring | centre, ring radius, outer radius, inner radius, start angle, sweep, in a plane of constant Z |

## Network frame, version 2

400 + 22 x shots bytes, at most 11,664. It is lossy: it leaves out turn rates, cooldowns, inputs, the match rules and the random generator.

| Part | Bytes | Fields |
| --- | --- | --- |
| Header | 16 | `0xb5`, version 2, tick (u32), phase in bits 0 to 1 and winner + 1 above, steps left (3 bytes), score (2 x u16), number of shots (u16) |
| Ship | 31 | flags (1), position (9), rotation (4), velocity (6), throttle, energy, shield, hull, heat (1 each), respawn, kills, deaths, missiles, target, lock (1 each) |
| Two flagships | 37 each | flags (1: alive, shielded), hull (u16), which parts live (u16), hull of 16 parts (u16 each) |
| Shot | 22 | id (u16), owner, kind, target (1 each), steps left (u16), position (9), velocity (6) |

Ids fit one byte; 255 is no target.

| Field | Encoding | Error at most |
| --- | --- | --- |
| Flags | bit 0 alive, 1 boosting, 2 overheated, 3 and up class | none |
| Position | 24 bits an axis, (metres x 256) + 2^23, limited to 32,767 m | 1/256 m an axis |
| Velocity | 16 bits an axis, (m/s x 16) + 2^15, limited to 2,047 m/s | 1/16 m/s an axis |
| Rotation | index of the largest part in bits 30 to 31, then the other three at 10 bits | 0.005 rad |
| Shares | 0 to 255 of the full value | 1/500 of full |
| Respawn | steps / 2, rounded up | 1 step up |
| Kills, deaths | limited to 255 | none below 255 |
| Lock | 0 to 255, rounded down, so only a full lock is 255 | 1/255 |
| Hull of flagships and parts | rounded up to a whole point | 1 point |

A frame with 300 shots is 7,000 bytes, more than one network packet. A game would send shots once, when they are fired, instead of in every frame.
