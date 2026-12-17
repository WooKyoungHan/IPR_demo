#!/bin/sh
# python3 -m pip install ziglang==0.16.0
set -eu
cd "$(dirname "$0")"
set -- cc -target wasm32-wasi -O3 -mexec-model=reactor -Wl,--strip-all -Wl,--gc-sections -Wl,--max-memory=268435456
for symbol in reserve release model payload sha init select_model encode_tile decode_tile; do
    set -- "$@" "-Wl,--export=$symbol"
done
if [ -n "${ZIG:-}" ]; then
    "$ZIG" "$@" -o iprl.wasm src/iprl.c
else
    python3 -m ziglang "$@" -o iprl.wasm src/iprl.c
fi
