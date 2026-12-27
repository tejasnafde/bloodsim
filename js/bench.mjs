// Times one step in WebAssembly. Build out/scene.bin first: out/tool scene 300 out/scene.bin
import { readFileSync } from 'node:fs';
import { loadBloodSim, SEATS, BUTTONS } from './bloodsim.mjs';
import { scriptInput } from './script.mjs';

const { create } = await loadBloodSim(readFileSync(new URL('../out/bloodsim.wasm', import.meta.url)));
const sim = create(7);
if (!sim.restore(readFileSync(new URL('../out/scene.bin', import.meta.url)))) throw new Error('out/scene.bin is not a snapshot');

const COUNT = 20000;
function time(work) {
  const times = new Float64Array(COUNT);
  for (let i = -1000; i < COUNT; i++) {
    const start = process.hrtime.bigint();
    work();
    const took = Number(process.hrtime.bigint() - start);
    if (i >= 0) times[i] = took;
  }
  times.sort();
  return `median ${times[COUNT / 2]} ns, p99 ${times[COUNT * 0.99]} ns, worst ${times[COUNT - 1]} ns`;
}

let inputs = [];
const plan = () => {
  inputs = Array.from({ length: SEATS }, (_, seat) => {
    const cmd = scriptInput(7, sim.tick, seat);
    cmd.buttons &= BUTTONS.boost | BUTTONS.brake;
    return cmd;
  });
};
const send = () => { for (let seat = 0; seat < SEATS; seat++) sim.setInput(seat, inputs[seat]); };
const read = () => {
  const ships = [];
  for (let seat = 0; seat < SEATS; seat++) ships.push(sim.ship(seat));
  const shots = [];
  for (let i = 0; i < sim.shotCount; i++) shots.push(sim.shot(i));
  return [ships, shots];
};

plan();
console.log(`wasm on Node ${process.version}, 10 ships and ${sim.shotCount} shots`);
console.log(`step alone:                ${time(() => sim.step())}`);
console.log(`10 inputs, step, read all: ${time(() => { send(); sim.step(); read(); })}`);
console.log(`snapshot:                  ${time(() => sim.snapshot())}`);
const saved = sim.snapshot();
console.log(`restore:                   ${time(() => sim.restore(saved))}`);
console.log(`network encode:            ${time(() => sim.netEncode())}`);
if (sim.shotCount !== 300) throw new Error('the scene lost shots');
