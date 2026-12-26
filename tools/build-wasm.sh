#!/bin/sh
# Builds out/bloodsim.wasm. Needs a Clang that knows wasm32, and wasm-ld.
# Set BLOOD_CC or BLOOD_WASM_LD to choose them yourself.
set -eu
cd "$(dirname "$0")/.."
blood=${BLOOD:-blood}
command -v "$blood" >/dev/null 2>&1 || blood="$HOME/.blood/bin/blood"

if [ -z "${BLOOD_WASM_LD:-}" ] && ! command -v wasm-ld >/dev/null 2>&1; then
  # A linker older than Clang cannot read its output, so on Linux take the one of the same version.
  # A Rust toolchain from rustup has one inside.
  major=$("${BLOOD_CC:-clang}" -dumpversion | cut -d. -f1)
  for ld in /opt/homebrew/opt/lld/bin/wasm-ld "/usr/lib/llvm-$major/bin/wasm-ld" \
    "$HOME"/.rustup/toolchains/*/lib/rustlib/*/bin/gcc-ld/wasm-ld; do
    if [ -x "$ld" ]; then BLOOD_WASM_LD=$ld; export BLOOD_WASM_LD; break; fi
  done
  [ -n "${BLOOD_WASM_LD:-}" ] || { echo "wasm-ld not found: install lld, or set BLOOD_WASM_LD" >&2; exit 1; }
fi

mkdir -p out
"$blood" build bloodsim_c --target wasm32-unknown-unknown --emit cdylib -o out/bloodsim.wasm
printf 'out/bloodsim.wasm: %s bytes, %s gzipped\n' "$(wc -c < out/bloodsim.wasm | tr -d ' ')" "$(gzip -9 -c out/bloodsim.wasm | wc -c | tr -d ' ')"
