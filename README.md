# bloodsim

A small, deterministic space flight simulation with an exact snapshot format and a network codec. It is written in [Blood](https://github.com/anomalyco/blood) and builds to native code and to WebAssembly. The two builds agree to the last bit.

It holds a 5v5 match: ten ships, up to 512 shots, two flagships and a static arena. It steps at 60 Hz, never reads a clock and never allocates while it runs.

## Status

Version 0.2.0, an experiment. Blood itself is pre-alpha, so expect to pin the compiler version (0.0.23).

| Works | Not here |
| --- | --- |
| Throttle, boost, brake, dodge roll, three ship classes | Bots (there is only a simple demo pilot for checks) |
| Lasers with heat, lockout and a little aim help; shields that refill | Classes as data: the numbers are compiled in |
| Target locks, guided missiles, turrets with flak that hurts everything around it | Flagships that move |
| A static arena as data: balls, rods, boxes, pipes, ring pieces, a globe with craters and trenches, an edge | Moving solids |
| Matches: warm-up, clock, score, respawn, a kill limit or flagships with shield generators | More than ten ships, or teams of other sizes |
| Events: what fired, hit, exploded, scraped, started or locked in a step | |
| Exact snapshot and restore, lossy network frames | |
| WebAssembly module, JavaScript wrapper, and an adapter with a game's own interface | |

| System | Library tests | WebAssembly equals native |
| --- | --- | --- |
| macOS, arm64 | run by the author | run by the author |
| Linux, x86-64 | run by CI | run by CI |
| Windows, x86-64 | run by CI | run by CI |

The [CI page](https://github.com/tejasnafde/bloodsim/actions) shows the latest result. Its macOS job has often been cancelled because no runner was free.

## Use it from JavaScript

`tools/build-wasm.sh` writes `out/bloodsim.wasm`. CI also attaches it to each run.

```js
import { readFileSync } from 'node:fs';
import { loadBloodSim, BUTTONS } from './js/bloodsim.mjs';
import { ringArena } from './js/ring-arena.mjs'; // or encodeArena(your own description)

const { create, loadArena } = await loadBloodSim(readFileSync('out/bloodsim.wasm')); // or fetch(url) in a browser
const arena = loadArena(ringArena()); // leave the arena out for open space
const sim = create(7, arena, { mode: 'kills', killLimit: 30 }); // 7 is the seed; the rules can be left out

sim.setInput(0, { pitch: 0.2, yaw: 0, roll: 0, throttle: 0.5, buttons: BUTTONS.fire });
for (let i = 0; i < 60; i++) sim.step(); // one second

console.log(sim.ship(0).pos, sim.shotCount, sim.events(), sim.match());
const saved = sim.snapshot(); // Uint8Array
sim.restore(saved);           // true
sim.dispose();
```

The wrapper has no dependencies, and types are in `js/bloodsim.d.mts`. The module imports nothing from its host.

## Use it from Blood

Add the library to your `package.blood`, then run `blood pkg lock`:

```blood
deps: [Dep { name: "bloodsim", source: .Git { url: "https://github.com/tejasnafde/bloodsim.git", rev: "FULL_COMMIT_SHA", path: "lib/bloodsim" } }]
```

```blood
let a = bloodsim.Arena.new()            // open space
a.load(bloodsim.sample_arena())?         // or the bytes from encodeArena in js/arena.mjs
let w = bloodsim.World.new(a, 7)
let _ = w.set_input(0, bloodsim.Input { pitch: 0.2, buttons: bloodsim.FIRE })
for _ in 0u32..60 { w.step(a) }
for i in 0u64..w.event_count.to_u64() { use_event(w.events[i]) }

let out = std.bytes.Bytes.zeroed(bloodsim.SNAPSHOT_MAX).into_vec()
out.truncate(w.snapshot(mut out))
w.restore(out)?
```

## API

| Blood (`bloodsim.`) | WebAssembly export | JavaScript |
| --- | --- | --- |
| `Arena.new()`, `a.clear()` | `bs_arena_clear(arena)` | `create(seed)` makes one |
| `a.load(data) fails { std.Malformed }` | `bs_arena_load(arena, ptr, len) -> 1 or 0` | `loadArena(bytes)` |
| `a.distance(point) -> f32` | `bs_arena_distance(arena, x, y, z) -> f32` | `arena.distance([x, y, z])` |
| `World.new(a, seed)`, `w.reset(a, seed, Rules)` | `bs_reset(world, arena, seed, mode, kill_limit, duration, warmup)` | `create(seed, arena, rules)`, `sim.reset(seed, rules)` |
| `w.set_class(a, seat, class) -> bool` | `bs_set_class(world, arena, seat, class) -> 1 or 0` | `sim.setClass(seat, 'bomber')` |
| `w.set_next_class(seat, class) -> bool` | `bs_set_next_class(world, seat, class) -> 1 or 0` | `sim.setNextClass(seat, 'bomber')` |
| `w.demo_inputs(a)` | `bs_demo_inputs(world, arena)` | `sim.demoInputs()` |
| `w.set_input(seat, Input) -> bool` | `bs_set_input(world, seat, pitch, yaw, roll, throttle, buttons) -> 1 or 0` | `sim.setInput(seat, input)` |
| `w.step(a)` | `bs_step(world, arena)` | `sim.step()` |
| `w.snapshot(mut out) -> u64` | `bs_snapshot(world, ptr, len) -> bytes written` | `sim.snapshot()` |
| `w.restore(data) fails { std.Malformed }` | `bs_restore(world, ptr, len) -> 1 or 0` | `sim.restore(bytes)` |
| `w.net_encode(mut out) -> u64` | `bs_net_encode(world, ptr, len) -> bytes written` | `sim.netEncode()` |
| `w.net_decode(data) fails { std.Malformed }` | `bs_net_decode(world, ptr, len) -> 1 or 0` | `sim.netDecode(bytes)` |
| `w.events[i]`, `w.event_count` | read linear memory, see below | `sim.events()` |
| `w.ships[seat]`, `w.shots[i]` | read linear memory, see below | `sim.ship(seat)`, `sim.shot(i)` |
| `w.flagships[team]`, `w.parts[i]`, `w.score`, `w.phase` | read linear memory, see below | `sim.flagship(team)`, `sim.match()`, `sim.memory()` |
| size constants | `bs_world_size`, `bs_arena_size`, `bs_snapshot_max`, `bs_net_max`, `bs_abi_version` | used by the wrapper |

The caller owns the memory. Allocate `bs_arena_size()` bytes with `blood_alloc(size, 16)` and call `bs_arena_load` or `bs_arena_clear`. Do the same with `bs_world_size()` and `bs_reset`. Pass those pointers from then on, and free them with `blood_free(pointer, size)`. A null pointer traps. Many worlds can share an arena, which no step changes.

`restore` and `net_decode` check what they read. Bad bytes from a peer are refused and leave the world unchanged.

An input stays in force until the seat gets another one. Forward is -Z and up is +Y. Positive pitch is nose up, positive yaw is nose right, positive roll is clockwise from behind. Button bits: 1 boost, 2 brake, 4 fire, 8 dodge left, 16 dodge right, 32 launch a missile, 64 next target.

Ids are shared by events, targets and owners of shots: a ship is its seat, 0 to 9; the flagships are 100 and 200; their parts follow, 101 to 116 and 201 to 216, in the order of the arena data.

## Layouts

Everything is little-endian, and every field below is four bytes unless it says otherwise.

### Exact snapshot, version 2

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

### In memory

A world is 41,300 bytes. It is a snapshot without the first 8 bytes and with the event count and the count of lost events (u32) after the winner, so ships, flagships, parts and shots start at the same offsets as in a snapshot. Events start at 29,012. `layouts` in `js/bloodsim.mjs` has every field by name.

### Events

`w.events[0..w.event_count]` in Blood, `sim.events()` in JavaScript, says what the last step did. The list holds 256; `events_lost` counts any beyond that. Events are not part of a snapshot. An event is 48 bytes: kind, who, other, detail, team (u32), amount (f32), position (3 x f32), direction (3 x f32). `lib/bloodsim/events.blood` says what each kind puts in them.

### Arena data, version 2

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

### Network frame, version 2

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

## The match adapter

Voidstrike is a 5v5 space fighter game in TypeScript, and this library exists to find out if its simulation can move to Blood. `js/sim.mjs` implements the game's `Sim` interface on top of the WebAssembly module. `js/sim.d.mts` holds the types, copied from the game.

```js
import { createSim } from './js/sim.mjs';
import { RING_ARENA, ringArena } from './js/ring-arena.mjs';

const library = await loadBloodSim(bytes);
const arena = library.loadArena(ringArena());
const sim = createSim(library, arena, RING_ARENA, { seed: 1, mode: 'fleet', players, durationSec: 600, botSkill: 0 });
const events = sim.step(new Map([[0, input]])); // SimEvent[]
sim.state.ships[0].hull;                        // WorldState, updated in place
```

`snapshot()` and `restore()` use the game's `WorldState` object, and an object from one match goes on exactly alike in another. `node js/sim-check.mjs` plays 3,600 steps with ten pilots in both modes to prove it.

What a user of the interface will notice:

- **No bots.** A seat without a pilot flies straight on. `step` takes inputs for such seats too, so a host can run bots of its own.
- `state` is a mirror. Writing to it changes nothing in the match; `restore` does.
- `restore` throws on a state that makes no sense. `dispose()` is needed to give the memory back.
- Creating a sim needs the loaded module, so the first call is asynchronous.

### Where the rules differ from the game's

The rules were ported from the game's TypeScript, so agreement is close but not to the bit.

| Rule | Here |
| --- | --- |
| Numbers | `f32`, not `f64` |
| Every timer | A whole number of steps, rounded up. The game subtracts 1/60 s from a fraction, so some of its timers take one step more, such as the 5 s respawn |
| Random numbers | The same generator, but only 24 bits of each number and another start value, so flak spreads differently for the same seed |
| Limits | 512 shots, after which nothing more fires; 256 events a step, after which they are counted and dropped. The game has no limits |
| Ground | The side of the globe away from the pole has no relief. No ship can get there |
| Rotated or rounded states | `restore` holds shares between 0 and 1, makes rotations whole and cuts waits at 65,535 steps |
| Bot aim error | None, since there are no bots |

The arena was compared with the game's own terrain code at 400,000 points: the distances differ by 3.3 mm at most.

## Speed

One step, measured on 2026-12-27 on an Apple silicon Mac that was also running other work:

| Scene | Build | Median | 99th percentile | Worst |
| --- | --- | --- | --- | --- |
| A whole match for flagships in the sample arena, 12,000 steps | Native | 0.0032 ms | 0.011 ms | 0.021 ms |
| | WebAssembly, Node 24 | 0.0037 ms | 0.012 ms | 0.10 ms |
| Ten ships and 300 shots in open space, 20,000 steps | Native | 0.0057 ms | 0.0082 ms | 0.038 ms |
| | WebAssembly, Node 24 | 0.0069 ms | 0.0078 ms | 0.029 ms |
| `step` of the match adapter with ten pilots, which also fills the state object and the events, 3,600 steps | WebAssembly, Node 24 | 0.009 ms | 0.06 ms | 0.66 ms |

There are no bots in these numbers, and a real match has far fewer than 300 shots in the air. The module is 111 KB, or 38 KB gzipped.

## Why both builds agree

- Only `+ - * /` and square root, plus Blood's own sine, cosine, arctangent and exponential, which are Blood code and not the system's maths library.
- Blood does not merge a multiply and an add into one rounded operation (it passes `-ffp-contract=off`).
- Clamping uses plain comparisons, since processors differ on the minimum of 0 and -0. NaN never gets in: inputs and snapshots are checked.

The test `every target reaches the same hash` pins the SHA-256 of two 600-step matches. CI runs it on Linux and Windows (x86-64) and macOS (arm64), unoptimised and optimised. `js/check.mjs` compares WebAssembly with native over eight matches, snapshots and every event: fixed inputs in open space and in the sample arena, and whole matches in both modes with missiles, flak and flagships.

## Build, test, measure

Install Blood 0.0.23 and Clang 16 or later. WebAssembly also needs `wasm-ld` from LLVM's lld; the script finds the copy inside a Rust toolchain if there is one.

```sh
blood pkg fetch                   # once, for the math package
blood check && blood test
mkdir -p out
blood build tool.main -o out/tool
tools/build-wasm.sh
node js/check.mjs                 # WebAssembly against native
node js/sim-check.mjs             # whole matches through the adapter

out/tool scene 300 out/scene.bin
out/tool bench                    # native timing
node js/bench.mjs                 # WebAssembly timing
```

| Folder | What it is |
| --- | --- |
| `lib/bloodsim` | The simulation, the snapshot and the codec |
| `lib/bloodsim_c` | The C-style exports |
| `apps/tool` | Command line for checks and native timing |
| `js` | Wrapper, arena encoder, match adapter, types, checks and WebAssembly timing |

[AGENTS.md](AGENTS.md) says how to change it, and [UPSTREAM.md](UPSTREAM.md) lists what was learned about the toolchain.

## Credits and licence

MIT, the same as Blood. Vectors and quaternions come from Blood's own `math` package. See [THIRD-PARTY.md](THIRD-PARTY.md).
