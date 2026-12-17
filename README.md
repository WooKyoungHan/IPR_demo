# Image Probability Representation

Static research page for *Self-Contained Probability Representation for Deployable Lossless Image Compression*.

[Open the interactive demo](https://wookyounghan.github.io/IPR_demo/) · [OpenReview](https://openreview.net/forum?id=y9LJythU4T) · [Download the demo and decoder source](submission/IPR-demo.zip)

## Preview and hosting

Serve this directory from any static HTTP server. There is no framework, backend, external CDN or analytics. All paths are relative, so the site can be mounted under a project subdirectory. The source and bundled codecs are ready to serve without a build step.

```sh
python3 -m http.server 8193 --bind 127.0.0.1
```

Open [the local site](http://127.0.0.1:8193/). Serve JavaScript and MJS files with a JavaScript MIME type. The interactive demo uses module workers, WebAssembly, Canvas and local object URLs. For offline use, generate a standalone HTML file with the command below. It embeds the complete videos, paper, fonts, downloadable archives, samples and codecs.

```sh
node tools/offline.mjs ../ipr-demo-preview/IPR.html
```

## Comparison

The carousel supports device tabs, previous/next buttons, horizontal swipes, keyboard arrows, scrubbing, replay, playback-rate selection and full screen. Motion pauses off screen. Reduced-motion mode waits for Play.

| Device | Benchmark crop | Scene | L3C mean | IPR-I mean |
| --- | --- | --- | ---: | ---: |
| RTX PRO 6000 Blackwell Max-Q | DIV2K 0803, 1920 × 1536 | 0803 | 3194.85 ms | 30.33 ms |
| DGX Spark GB10 | DIV2K 0801, 1920 × 1280 | 0801 | 4693.93 ms | 42.98 ms |
| Jetson AGX Orin | DIV2K 0801, 1920 × 1280 | 0806 or 0801 | 9095.37 ms | 252.15 ms |

The GPU server slide uses the dedicated DIV2K 0803 comparison. Spark and Jetson use the 0801 rechecks. Both hardware measurements and file sizes are paired on a common crop. The Jetson scene 0806 illustrates the same clock and can be switched to 0801. The video is a conceptual visualization. It reveals joint RGB rows for L3C and displays successively reconstructed coefficient prefixes for IPR-I. Its MP4 frames are for display only. The decoder demo below the abstract operates directly on real bitstreams.

The timing clock in `measurements.mjs` maps 1.1 seconds of initial playback to the measured IPR-I duration, then advances in real time at 1×. Input MB/s uses decimal units and uncompressed RGB8 length. The rate denominator is the number of RGB samples. The portable demo files and the accelerated timing streams use different profiles.

Existing measurement records in the research archive, relative to `experiments/results/`:

- `1014/div2k0803_demo/{comparison,protocol}.json`
- `0920/{spark_ipri_minimum,jetson_ipri_minimum}/summary_div2k.json` and `0920/dec_recheck/inputs/div2k_crop.iprc`
- `0920/learned_file_e2e/{spark/l3c_run,jetson/l3c_stable}/final_decode.json`

For video regeneration, install Node 22+, a C compiler, FFmpeg with libx264 and WebP, and supply the DIV2K validation HR directory. The renderer takes top-left crops and checks the full inverse transform against the original pixels. Rerender after changing the timing data.

```sh
node tools/render.mjs /path/to/DIV2K_valid_HR
```

## Local demos

- [Supplementary decoder](submission/README.md) includes the five sample streams, patched standalone viewer, C source and build instructions. The download is a repackaged demo bundle. The live viewer supports IPRI v2 / LNM1 and IPRT v1 sample profiles. The 16-bit example uses an 8-bit preview and exports the full RGB16 image as PPM.
- [IPR-L](codec/README.md) includes the WebAssembly encoder and decoder, DIV2K α=32 LUT and native interop tests. The site accepts opaque PNG, JPEG and WebP images. Verification covers every RGB8 sample after the browser reads the image. JPEG or PNG container bytes, file metadata and alpha are outside that comparison. Files with transparency or 16-bit PNG samples are rejected. Downloaded .iprl files can be reopened on the Decode tab with the same table.
- Rebuild the IPR-L ZIP after changing the codec. The demo ZIP has its own viewer source and build instructions.

```sh
node codec/test.mjs
node tools/check.mjs
zip -q -r assets/IPR-L-source.zip codec
```

Inter and Manrope are distributed with their license notices in `assets/fonts/`.
