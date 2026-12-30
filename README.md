# bloodsim

[![CI](https://github.com/tejasnafde/bloodsim/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/tejasnafde/bloodsim/actions/workflows/ci.yml)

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

`tools/build-wasm.sh` writes `out/bloodsim.wasm`. CI also attaches it to each run, and each [release](https://github.com/tejasnafde/bloodsim/releases) has it with its SHA-256.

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
| `w.events[i]`, `w.event_count` | read [linear memory](docs/formats.md#in-memory) | `sim.events()` |
| `w.ships[seat]`, `w.shots[i]` | read [linear memory](docs/formats.md#in-memory) | `sim.ship(seat)`, `sim.shot(i)` |
| `w.flagships[team]`, `w.parts[i]`, `w.score`, `w.phase` | read [linear memory](docs/formats.md#in-memory) | `sim.flagship(team)`, `sim.match()`, `sim.memory()` |
| size constants | `bs_world_size`, `bs_arena_size`, `bs_snapshot_max`, `bs_net_max`, `bs_abi_version` | used by the wrapper |

The caller owns the memory. Allocate `bs_arena_size()` bytes with `blood_alloc(size, 16)` and call `bs_arena_load` or `bs_arena_clear`. Do the same with `bs_world_size()` and `bs_reset`. Pass those pointers from then on, and free them with `blood_free(pointer, size)`. A null pointer traps. Many worlds can share an arena, which no step changes.

`restore` and `net_decode` check what they read. Bad bytes from a peer are refused and leave the world unchanged.

An input stays in force until the seat gets another one. Forward is -Z and up is +Y. Positive pitch is nose up, positive yaw is nose right, positive roll is clockwise from behind. Button bits: 1 boost, 2 brake, 4 fire, 8 dodge left, 16 dodge right, 32 launch a missile, 64 next target.

Ids are shared by events, targets and owners of shots: a ship is its seat, 0 to 9; the flagships are 100 and 200; their parts follow, 101 to 116 and 201 to 216, in the order of the arena data.

## Layouts

[docs/formats.md](docs/formats.md) has every byte. Everything is little-endian.

| Format | Size | What it is for |
| --- | --- | --- |
| [Exact snapshot](docs/formats.md#exact-snapshot-version-2) | 29,012 bytes at most | Saves a world, and restores it to the last bit |
| [Memory](docs/formats.md#in-memory) and [events](docs/formats.md#events) | 41,300 bytes | Reading a world in place, and what the last step did |
| [Arena data](docs/formats.md#arena-data-version-2) | depends on the arena | Solids, ground, spawns and flagships, written by `encodeArena` |
| [Network frame](docs/formats.md#network-frame-version-2) | 11,664 bytes at most | A lossy state for other players |

## The match adapter

Voidstrike is a 5v5 space fighter game in TypeScript, and this library exists to find out if its simulation can move to Blood. `js/sim.mjs` implements the game's `Sim` interface on top of the WebAssembly module. There are no bots, and the rules agree closely with the game's but not to the bit. [docs/match-adapter.md](docs/match-adapter.md) has an example, what a user will notice, and every difference.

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
| `docs` | The byte layouts and the match adapter |

[CONTRIBUTING.md](CONTRIBUTING.md) says what CI checks and what to run yourself, [AGENTS.md](AGENTS.md) says how to change the code, and [UPSTREAM.md](UPSTREAM.md) lists what was learned about the toolchain.

## Credits and licence

MIT, the same as Blood. Vectors and quaternions come from Blood's own `math` package. See [THIRD-PARTY.md](THIRD-PARTY.md).
