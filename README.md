# bloodsim

A small, deterministic space flight simulation with an exact snapshot format and a network codec. It is written in [Blood](https://github.com/anomalyco/blood) and builds to native code and to WebAssembly. The two builds agree to the last bit.

It holds ten ships (two teams of five) and up to 512 laser shots, steps at 60 Hz, never reads a clock and never allocates while it runs.

## Status

Version 0.1.0, an experiment. Blood itself is pre-alpha, so expect to pin the compiler version (0.0.23).

| Works | Not here |
| --- | --- |
| Throttle, boost, brake, dodge roll, three ship classes | Bots |
| Lasers with heat and lockout, shields that refill after a delay | Missiles, target locks, aim assist |
| Shot and ship collisions with each other, respawn after 5 s | |
| A static arena as data: balls, rods, boxes, pipes, ring pieces, a globe with craters and trenches, an edge that turns ships back | Capital ships that can be damaged |
| Exact snapshot and restore, lossy network frames | |
| Events: what fired, hit, exploded, scraped or started in a step | |
| WebAssembly module and JavaScript wrapper | Match phases, scores, winners |

## Use it from JavaScript

`tools/build-wasm.sh` writes `out/bloodsim.wasm`. CI also attaches it to each run.

```js
import { readFileSync } from 'node:fs';
import { loadBloodSim, BUTTONS } from './js/bloodsim.mjs';
import { ringArena } from './js/ring-arena.mjs'; // or encodeArena(your own description)

const { create, loadArena } = await loadBloodSim(readFileSync('out/bloodsim.wasm')); // or fetch(url) in a browser
const arena = loadArena(ringArena()); // leave the arena out for open space
const sim = create(7, arena); // 7 is the seed

sim.setInput(0, { pitch: 0.2, yaw: 0, roll: 0, throttle: 0.5, buttons: BUTTONS.fire });
for (let i = 0; i < 60; i++) sim.step(); // one second

console.log(sim.ship(0).pos, sim.shotCount);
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
| `World.new(a, seed)`, `w.reset(a, seed)` | `bs_reset(world, arena, seed)` | `create(seed, arena)`, `sim.reset(seed)` |
| `w.set_class(a, seat, class) -> bool` | `bs_set_class(world, arena, seat, class) -> 1 or 0` | `sim.setClass(seat, 'bomber')` |
| `w.set_input(seat, Input) -> bool` | `bs_set_input(world, seat, pitch, yaw, roll, throttle, buttons) -> 1 or 0` | `sim.setInput(seat, input)` |
| `w.step(a)` | `bs_step(world, arena)` | `sim.step()` |
| `w.snapshot(mut out) -> u64` | `bs_snapshot(world, ptr, len) -> bytes written` | `sim.snapshot()` |
| `w.restore(data) fails { std.Malformed }` | `bs_restore(world, ptr, len) -> 1 or 0` | `sim.restore(bytes)` |
| `w.net_encode(mut out) -> u64` | `bs_net_encode(world, ptr, len) -> bytes written` | `sim.netEncode()` |
| `w.net_decode(data) fails { std.Malformed }` | `bs_net_decode(world, ptr, len) -> 1 or 0` | `sim.netDecode(bytes)` |
| `w.events[i]`, `w.event_count` | read linear memory, see below | `sim.events()` |
| `w.ships[seat]`, `w.shots[i]` | read linear memory, see below | `sim.ship(seat)`, `sim.shot(i)` |
| size constants | `bs_world_size`, `bs_arena_size`, `bs_snapshot_max`, `bs_net_max`, `bs_abi_version` | used by the wrapper |

The caller owns the memory. Allocate `bs_arena_size()` bytes with `blood_alloc(size, 16)` and call `bs_arena_load` or `bs_arena_clear`. Do the same with `bs_world_size()` and `bs_reset`. Pass those pointers from then on, and free them with `blood_free(pointer, size)`. A null pointer traps. Many worlds can share an arena, which no step changes.

`restore` and `net_decode` check what they read. Bad bytes from a peer are refused and leave the world unchanged.

An input stays in force until the seat gets another one. Forward is -Z and up is +Y. Positive pitch is nose up, positive yaw is nose right, positive roll is clockwise from behind. Button bits: 1 boost, 2 brake, 4 fire, 8 dodge left, 16 dodge right.

## Layouts

Everything is little-endian, and every field below is four bytes unless it says otherwise.

### Exact snapshot, version 2

28 + 1680 + 40 x shots bytes, at most 22,188.

| Offset | Field |
| --- | --- |
| 0 | `BSIM` |
| 4 | version, 2 |
| 8 | random generator state |
| 12 | tick |
| 16 | id of the next shot |
| 20 | number of shots |
| 24 | hash of the arena, 0 for open space |
| 28 | ten ships, 168 bytes each |
| 1708 | shots, 40 bytes each |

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
| 144, 148, 152, 156, 160, 164 | pilot input: pitch, yaw, roll, throttle (f32), buttons, buttons of the step before (u32) |

A shot: position at 0, velocity at 12, id at 24, owner seat at 28, steps left at 32, damage (f32) at 36.

### In memory

A world is 34,476 bytes: generator state at 0, tick at 4, next shot id at 8, shot count at 12, arena hash at 16, event count at 20, events lost at 24, ships at 28, shots at 1708, events at 22,188. Ships and shots have the same layout as in a snapshot.

### Events

`w.events[0..w.event_count]` in Blood, `sim.events()` in JavaScript, says what the last step did. The list holds 256; `events_lost` counts any beyond that. Events are not part of a snapshot. An event is 48 bytes: kind, who, other, detail, team (u32), amount (f32), position (3 x f32), direction (3 x f32). `lib/bloodsim/events.blood` says what each kind puts in them.

### Arena data, version 1

`encodeArena` in `js/arena.mjs` writes it from a plain object; `js/arena.d.mts` describes that object, and `js/ring-arena.mjs` is an example. Ships hit a solid as spheres, and shots as lines.

| Part | Words | Fields |
| --- | --- | --- |
| Header | 6 | `BSAR`, version 1, number of solids (at most 256), 1 if there is ground (u32), soft and hard edge (f32) |
| Spawns | 10 x 7 | position, rotation |
| Solid | 12 | shape (u32), owner (u32, 0 or 1 for a team's flagship, else 0xffffffff), then ten f32 |
| Ground | 4 + 18 | mirror, number of waves, craters, trenches (u32); centre, radius, highest relief, pole, u axis, v axis, trench floor half width, rim half width, depth, fade start, fade end |
| Wave, crater, trench | 5, 4, 5 | as in `lib/bloodsim/ground.blood` |

| Shape | Numbers |
| --- | --- |
| 1 ball | centre, radius |
| 2 rod with round ends | end, end, radius |
| 3 box | centre, rotation, half sizes |
| 4 pipe | end, end, outer radius, inner radius (0 is solid) |
| 5 piece of a ring | centre, ring radius, outer radius, inner radius, start angle, sweep, in a plane of constant Z |

### Network frame, version 1

8 + 280 + 19 x shots bytes, at most 10,016. It is lossy: it leaves out turn rates, cooldowns, inputs and the random generator.

| Part | Bytes | Fields |
| --- | --- | --- |
| Header | 8 | `0xb5`, version 1, tick (u32), number of shots (u16) |
| Ship | 28 | flags (1), position (9), rotation (4), velocity (6), throttle, energy, shield, hull, heat (1 each), respawn, kills, deaths (1 each) |
| Shot | 19 | id (u16), owner (1), steps left (1), position (9), velocity (6) |

| Field | Encoding | Error at most |
| --- | --- | --- |
| Flags | bit 0 alive, 1 boosting, 2 overheated, 3 and up class | none |
| Position | 24 bits an axis, (metres x 256) + 2^23, limited to 32,767 m | 1/256 m an axis |
| Velocity | 16 bits an axis, (m/s x 16) + 2^15, limited to 2,047 m/s | 1/16 m/s an axis |
| Rotation | index of the largest part in bits 30 to 31, then the other three at 10 bits | 0.005 rad |
| Shares | 0 to 255 of the full value | 1/500 of full |
| Respawn | steps / 2, rounded up | 1 step up |
| Kills, deaths | limited to 255 | none below 255 |
| Shot id | low 16 bits | |

A frame with 300 shots is 5,988 bytes, more than one network packet. A game would send shots once, when they are fired, instead of in every frame.

## Fitting the Voidstrike `Sim` interface

Voidstrike is a 5v5 space fighter game in TypeScript. This library was made to find out if its simulation could move to Blood. **It is not a drop-in replacement yet.** Against the game's `Sim` interface:

| `Sim` member | Today | What is missing |
| --- | --- | --- |
| `step(inputs)` | `setInput` for each entry, then `step()`. Ships without an entry fly on their last input, as the interface asks. | The `SimEvent[]` it returns. Sound, effects and rumble need it, so this is the largest gap. `fireSecondary` and `cycleTarget` have nothing to act on. |
| `state` | Built from `ship(i)` and `shot(i)`: position, rotation, velocity, throttle, boost, hull, shield, energy, heat, alive, respawn, kills, deaths | Missiles, lock target and progress, flak, capital ships, phase, time left, score, winner |
| `snapshot()`, `restore(state)` | Yes, as bytes. Smaller to send than the object, but the interface wants a `WorldState`. | A changed signature, or a wrapper that keeps the bytes beside the object |
| `shipIdForPilot(id)` | No | Pilot ids and names are text. The wrapper should keep them in a `Map` from pilot to seat. |
| `setPilot(id, pilot)` | Only the ship class, with `setClass`, which also puts the ship back at its start | Bots, to fly a seat that no human has |

**Cost per frame.** Ten `setInput` calls, one step, and new JavaScript objects for ten ships and 300 shots took about 0.026 ms (median). The step itself is about 0.007 ms of that, so most of the time goes to building objects. A renderer that reads the `Float32Array` in place would avoid it.

## Speed

One step with ten ships and 300 shots, 20,000 steps, on an Apple silicon Mac that was also running other work:

| Build | Median | 99th percentile | Worst |
| --- | --- | --- | --- |
| Native | 0.0062 ms | 0.0070 ms | 0.078 ms |
| WebAssembly, Node 24 | 0.0073 ms | 0.019 ms | 0.13 ms |

The game's budget is 0.5 ms, but these numbers leave out bots, terrain and missiles, which will cost more than what is here. The module is 34 KB, or 13 KB gzipped.

## Why both builds agree

- Only `+ - * /` and square root, plus Blood's own sine, cosine, arctangent and exponential, which are Blood code and not the system's maths library.
- Blood does not merge a multiply and an add into one rounded operation (it passes `-ffp-contract=off`).
- Clamping uses plain comparisons, since processors differ on the minimum of 0 and -0. NaN never gets in: inputs and snapshots are checked.

The test `every target reaches the same hash` pins the SHA-256 of two 600-step matches. CI runs it on Linux and Windows (x86-64) and macOS (arm64), unoptimised and optimised. `js/check.mjs` compares WebAssembly with native over five matches, in open space and in the sample arena, the longest 36,000 steps.

## Build, test, measure

Install Blood 0.0.23 and Clang 16 or later. WebAssembly also needs `wasm-ld` from LLVM's lld; the script finds the copy inside a Rust toolchain if there is one.

```sh
blood pkg fetch                   # once, for the math package
blood check && blood test
mkdir -p out
blood build tool.main -o out/tool
tools/build-wasm.sh
node js/check.mjs                 # WebAssembly against native

out/tool scene 300 out/scene.bin
out/tool bench                    # native timing
node js/bench.mjs                 # WebAssembly timing
```

| Folder | What it is |
| --- | --- |
| `lib/bloodsim` | The simulation, the snapshot and the codec |
| `lib/bloodsim_c` | The C-style exports |
| `apps/tool` | Command line for checks and native timing |
| `js` | Wrapper, types, checks and WebAssembly timing |

## Credits and licence

MIT, the same as Blood. Vectors and quaternions come from Blood's own `math` package. See [THIRD-PARTY.md](THIRD-PARTY.md).
