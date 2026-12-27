// The flight plan of the check match. Must stay the same as lib/bloodsim/script.blood.
import { BUTTONS, SEATS } from './bloodsim.mjs';

export function scriptInput(plan, tick, seat) {
  let h = (Math.imul(Math.floor(tick / 20), 0x9e3779b1) + Math.imul(seat, 0x85ebca6b) + Math.imul(plan, 0xc2b2ae35) + 1) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  let buttons = 0;
  if (((h >>> 12) & 3) === 0) buttons |= BUTTONS.boost;
  if (((h >>> 14) & 7) === 0) buttons |= BUTTONS.brake;
  if (((h >>> 17) & 3) !== 0) buttons |= BUTTONS.fire;
  if (((h >>> 19) & 7) === 1) buttons |= BUTTONS.evadeLeft;
  if (((h >>> 19) & 7) === 2) buttons |= BUTTONS.evadeRight;
  const opening = tick < 240;
  if (opening) buttons &= BUTTONS.boost | BUTTONS.brake | BUTTONS.fire;
  const soft = opening ? 4096 : 16;
  return {
    pitch: ((h & 7) - 3.5) / soft,
    yaw: (((h >>> 3) & 7) - 3.5) / soft,
    roll: (((h >>> 6) & 7) - 3.5) / 4,
    throttle: ((h >>> 9) & 7) / 8,
    buttons,
  };
}

export function runScript(sim, plan, steps) {
  let seen = 0;
  for (let i = 0; i < steps; i++) {
    const tick = sim.tick;
    for (let seat = 0; seat < SEATS; seat++) sim.setInput(seat, scriptInput(plan, tick, seat));
    sim.step();
    seen = sim.hashEvents(seen);
  }
  return seen;
}

/** A whole match on the demo pilot. */
export function runDemo(sim, steps) {
  let seen = 0;
  for (let i = 0; i < steps; i++) {
    sim.demoInputs();
    sim.step();
    seen = sim.hashEvents(seen);
  }
  return seen;
}
