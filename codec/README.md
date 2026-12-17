# IPR-L browser codec

The page uses the same integer transforms, context construction and byte range coder as the native IPR-L implementation. All coding runs inside a single worker. The only fetched resources are the local WebAssembly binary and the installed probability table. There is no upload API.

## Run

Serve the parent project over HTTP. The prebuilt runtime needs three files in the same directory.

- `iprl.js`
- `iprl.wasm`
- `div2k-a32.lnr3`

Example within a module worker:

```js
import {encode, decode} from "./codec/iprl.js";

const file = await encode(rgb, width, height);
const reconstructed = await decode(file);
```

- `rgb` is a `Uint8Array` of row-major, interleaved R, G and B samples. Each channel is 8 bits. The reconstruction target is this input buffer. PNG metadata, transparency, color profiles and JPEG file bytes are outside that target.
- `encode` returns the full `.iprl` file as a `Uint8Array`. `decode` returns `{width, height, rgb}` after verifying the RGB SHA-256 digest. It rejects files with unknown LUT identifiers.
- `ready()` loads the runtime and LUT in advance. `modelFor(file)` returns the matching installed model as LNR3 bytes for use by the native receiver.
- The demo accepts at most 16,777,216 RGB pixels, 16,384 pixels per side, and 128 MiB per file. The worker’s WebAssembly memory has a 256 MiB maximum. Run one job at a time on memory-constrained devices.

## Format and model

The native IPRL v1 wrapper occupies 96 bytes. It contains the dimensions, payload size, flags and two SHA-256 digests covering the original RGB pixels and the installed LNR3 table. The payload is a native LNRC stream with 128 × 128 tiles, a reversible YCoCg-R transform, four levels of integer CDF 5/3, and a byte range coder. The installed LUT is shared by sender and receiver and is excluded from the compressed file. File-size figures include the wrapper and all tile lengths.

The bundled table is the DIV2K calibration model from images 0801–0808. It uses the hybrid prior with α = 32, KT half-counts and a uniform average over the eight image models and their 32 codewords for unseen states. The 11-plane, 39-cell, 13-context-bit model is 7,028,780 bytes including its 44-byte LNR3 header. Its SHA-256 is `23accfe9f6fd6fc58e14c1d2e0032158a31a2fb114d2fa4c552ee6086a5e67e0`.

The calibrated transform range is −604 through 1443. If any coefficient exceeds it, the encoder retries the full image using a 15-plane LNR3 table with a lower bound of −16988. This preserves every integer coefficient. The original 11 planes are retained and the four additional planes use fixed zero frequencies of 65472, 65472, 65472 and 64 in ascending plane order. This extended table is generated locally and identified by its own SHA-256, `43829dbb9a72e32e3675e912a04c87bf208c954cb835bb049065f88922b19b25`. The file remains native IPRL v1 with the corresponding table. Very small images use repeated reflection at the boundary. The web decoder supports single-pixel sides that the native CLI rejects.

## Rebuild and verify

The bundled C source is sufficient to rebuild the WebAssembly module. `src/native.h` contains the integer transform, range coder and digest kernels from lc_imp revision `373fcdda5865376466d827ecbc249dc846a153de`. The decoder additionally checks range-coder termination. The browser adaptation in `src/iprl.c` handles tiling and the installed table.

```sh
python3 -m pip install ziglang==0.16.0
./build.sh
node test.mjs
```

Node 22.12+ is recommended for the tests. Set `ZIG` to the Zig executable to use an existing installation. No build tools are needed to run the static page.

If the native `ipr_stream` CLI is available, the optional interoperability test verifies identical compressed files and exact native reconstruction. Supply an optional 8-bit P6 photo without comments, with both dimensions at least 65.

```sh
IPR_STREAM=/path/to/ipr_stream IPR_PPM=/path/to/photo.ppm node test.mjs
```
