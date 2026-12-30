# Contributing

Bug reports and small fixes are welcome. For a bigger change, open an issue first.

You need exactly Blood 0.0.23, which `workspace.blood` pins, and Clang 16 or later. The WebAssembly build also needs `wasm-ld`, and its checks need Node.

```sh
blood pkg fetch             # once, for the math package
blood check
blood lint                  # should print nothing but advice
blood test                  # unoptimised
blood test --release        # optimised; must pass too
mkdir -p out
blood build tool.main -o out/tool
tools/build-wasm.sh         # writes out/bloodsim.wasm
node js/check.mjs           # WebAssembly against native, needs both builds
node js/sim-check.mjs       # whole matches through the match adapter
```

## What CI proves

For every pull request, on Linux and Windows (x86-64) and macOS (arm64): `blood check` passes, and both test runs reach the same pinned hash. On Linux and Windows it also builds the WebAssembly module and compares it with native. The macOS runner has no `wasm-ld`, so that part is left out there. CI does not run `blood lint`.

## Rules

- Keep it deterministic: no clock, no system maths functions, and random numbers only from `random(mut w)`.
- If the pinned hash changed and you did not mean it to, something broke. If you did mean it to, raise `SNAPSHOT_VERSION` too.
- A new `Ship`, `Shot` or `World` field belongs in several places, including [docs/formats.md](docs/formats.md). AGENTS.md lists them.
- `restore` and `net_decode` read bytes from other players. Check every value.
- A step must not allocate.
- Plain words, no em dashes, no emoji. Names must be original.
- Merge, never rebase.

[AGENTS.md](AGENTS.md) has all the rules, where things are, and the traps in Blood. It is worth reading for people too. Report security problems as [SECURITY.md](SECURITY.md) says.
