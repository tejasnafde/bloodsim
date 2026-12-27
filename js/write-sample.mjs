// Writes the sample arena into the library as Blood source, so that native code and tests have it
// without reading a file. Run it after a change to ring-arena.mjs: node js/write-sample.mjs
import { writeFileSync } from 'node:fs';
import { ringArena } from './ring-arena.mjs';

const bytes = ringArena();
const view = new DataView(bytes.buffer);
const words = Array.from({ length: bytes.length / 4 }, (_, i) => `0x${view.getUint32(i * 4, true).toString(16)}`);
const lines = [];
for (let i = 0; i < words.length; i += 10) lines.push(`    ${words.slice(i, i + 10).join(', ')}`);
writeFileSync(new URL('../lib/bloodsim/sample.blood', import.meta.url), `/// The sample arena. Made by \`node js/write-sample.mjs\` from js/ring-arena.mjs: do not edit.
namespace bloodsim

/// Bytes of the sample arena's data.
pub const SAMPLE_ARENA_SIZE: u64 = ${bytes.length}

priv const SAMPLE: [u32; ${words.length}] = [
${lines.join(',\n')},
]

/// The data of the sample arena: a broken ring station, two large ships with open hangars,
/// asteroids and a moon. Pass it to \`Arena.load\`.
pub fn sample_arena() -> Vec<u8> {
    let out = std.bytes.Bytes.zeroed(SAMPLE_ARENA_SIZE).into_vec()
    for i in 0u64..${words.length} { out.put_u32_le(i * 4, SAMPLE[i]) }
    out
}
`);
console.log(`lib/bloodsim/sample.blood: ${bytes.length} bytes, ${words.length} words`);
