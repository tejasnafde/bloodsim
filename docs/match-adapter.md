# The match adapter

Paths are from the root of the repository. The [README](../README.md) has the API.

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

## Where the rules differ from the game's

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
