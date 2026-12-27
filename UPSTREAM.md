# Notes for the Blood project

What this library ran into while it was written, with Blood 0.0.23 (d1b78d0b). Nothing here has been sent to anyone: the owner of this repository decides what is.

**No compiler, toolchain or standard library bug was hit** in about 2,700 lines of library code: native builds on three systems and WebAssembly agree to the last bit, unoptimised and optimised. The entries are a rough edge and two wishes.

## 1. An older wasm-ld fails with an unclear message

- **Kind:** toolchain, error text.
- **Seen:** on Linux in CI, with a newer Clang than `wasm-ld`. Found while the first version was written and not reproduced again since.
- **Reproduce:** put a `wasm-ld` that is older than the Clang in use on the path, then `blood build bloodsim_c --target wasm32-unknown-unknown --emit cdylib -o out.wasm`.
- **Happens:** the link stops with `Invalid record`. Blood hands the linker LLVM bitcode, which an older LLVM cannot read, but nothing says so.
- **Workaround:** `tools/build-wasm.sh` looks for the `wasm-ld` of the same major version and sets `BLOOD_WASM_LD`.
- **Would help:** compare the two versions before linking, and name both.

## 2. No documented way to put a data file into a program

- **Kind:** documentation.
- **Reproduce:** none of the topics in `blood guide list` that were read (language, style, testing, perf, ffi, traps) mentions one. The compiler's own sources do mention `@include_bytes`, without a description for users. It was not tried here.
- **Workaround:** `js/write-sample.mjs` writes the sample arena as a `[u32; N]` constant in Blood source.
- **Would help:** a line in the guide, either that it is supported or that it is not.

## 3. `math.Quat.mul_vec3` normalises on every call

- **Kind:** standard package, performance wish.
- **Reproduce:** read `Quat.mul_vec3` in `pkg/math/quat.blood`: each call scales by the largest part and takes a square root. Code that keeps its rotations at length 1 pays that for every vector.
- **Workaround:** `turned` in `lib/bloodsim/vec.blood`, the same formula without the first step.
- **Would help:** a `mul_vec3_unit`, or a note in the documentation of the cost.
