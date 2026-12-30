# Working on bloodsim

Read `README.md` first for the API, and `docs/formats.md` for the byte layouts. `docs/match-adapter.md` covers `js/sim.mjs`.

## Commands

```sh
blood pkg fetch             # once after cloning, or check fails on package.lock
blood check                 # types; run it before anything else
blood lint                  # should print nothing but advice
blood test                  # unoptimised
blood test --release        # optimised; must pass too
blood build tool.main -o out/tool
tools/build-wasm.sh         # writes out/bloodsim.wasm
node js/check.mjs           # WebAssembly against native, needs both builds
node js/sim-check.mjs       # whole matches through the match adapter
```

Blood is pre-alpha and changes fast. Trust `blood guide <topic>` and the compiler over memory. `blood map --sig std.text` lists real signatures.

## Where things are

| File in `lib/bloodsim` | What it holds |
| --- | --- |
| `world.blood` | `World`, `Ship`, `Shot`, and `World.step`, which calls the rest in order |
| `rules.blood` | Phases, clock, score, winner |
| `flight.blood` | One ship's movement, the edge, touching solid things |
| `combat.blood` | A ship's weapons and timers, shots in flight, damage, ships that touch |
| `weapons.blood` | Target locks, missiles, turrets, flak |
| `flagship.blood` | Flagships, their parts, and ids |
| `arena.blood`, `shapes.blood`, `ground.blood` | The static world: loading, the search grid, distances |
| `events.blood` | The event list |
| `classes.blood` | The numbers of each ship class |
| `snapshot.blood`, `net.blood` | The exact and the lossy format |
| `script.blood` | Inputs for checks: `script_input` and the demo pilot |
| `sample.blood` | Generated: the sample arena |

To add a rule: change the step, emit an `Event` if a player should notice it, put new state into the snapshot, add a test, and run all of the commands above.

## Rules

- **Keep it deterministic.** No clock, no system maths functions, no `std.f32.min` or `max` in the simulation (use `clamp`), no iteration over hash maps. Random numbers come only from `random(mut w)`, and the order of its calls is part of the format.
- **Any change to the flight rules changes the pinned hash.** Raise `SNAPSHOT_VERSION`, then update the hash in `bloodsim_tests.blood`. If the hash changed and you did not mean it to, you broke something.
- **A new `Ship`, `Shot` or `World` field** must also go into `put_ship`/`get_ship` (or the shot pair), the size constants, the field lists in `js/bloodsim.mjs`, and the tables in `docs/formats.md`. Keep fields four bytes wide so there is no padding. Raise `bs_abi_version` and `ABI_VERSION` too.
- **The sample arena is generated.** Edit `js/ring-arena.mjs`, run `node js/write-sample.mjs`, then update the pinned hash.
- **`script_input` exists twice**, in `lib/bloodsim/script.blood` and `js/script.mjs`. Change both.
- **The class numbers exist twice**: `classes.blood` and `FULL` in `js/sim.mjs`.
- **The match adapter copies its types** from the game's `src/shared/types.ts`. Compare them when the game changes.
- `restore` and `net_decode` read bytes from other players. Check every value before it reaches the world.
- A step must not allocate. A test checks it.
- Plain words, no em dashes, no emoji. Names must be original, not from any film or game.

## Traps in Blood 0.0.23

`UPSTREAM.md` holds what is worth telling the Blood project. These are only habits to keep:

- `priv fn World.f` is private to its file. A plain `priv fn f(mut w: World)` can be used by the whole package.
- A closure with typed parameters needs its return type: `{ (x: f32) -> f32 => x }`. A named helper function is often clearer.
- `std.sys.Host` needs every capability. A program that lists `caps` should write `needs { std.sys.Fs, .. }` on `main`. `std.os.args()` needs `std.sys.Env`.
- Numbers parse with `std.num.parse_u32`, not `std.u32.parse`.
- Shipping `source: .Blood` dependencies means `package.lock` must be committed: `blood pkg lock`.
- Apple's Clang can compile wasm32, but Xcode has no `wasm-ld`. Set `BLOOD_WASM_LD` if the script does not find one.
- `wasm-ld` must not be much older than Clang, or the link fails with `Invalid record`. Blood hands it LLVM bitcode.
- `Quat.integrate` takes the turn rate in world axes. Ship rates are in the ship's axes, so rotate them first.
- `Quat.mul_vec3` normalises the quaternion on every call. That is safe but not free, so the library has its own `turned`.
- Private free functions share one namespace with the tests: a test helper cannot reuse a name from the library.
