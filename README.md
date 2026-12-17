# Image Probability Representation

Static research page for *Self-Contained Probability Representation for Deployable Lossless Image Compression*.

[Open the interactive demo](https://wookyounghan.github.io/IPR_demo/) · [OpenReview](https://openreview.net/forum?id=y9LJythU4T) · [Download the demo and decoder source](submission/IPR-demo.zip)

## Preview and hosting

Serve this directory from any static HTTP server. There is no framework, backend, external CDN or analytics. All paths are relative, so the site can be mounted under a project subdirectory. The source and bundled codecs are ready to serve without a build step.

```sh
python3 -m http.server 8193 --bind 127.0.0.1
```

Open [the local site](http://127.0.0.1:8193/). Serve JavaScript and MJS files with a JavaScript MIME type. The interactive demo uses module workers, WebAssembly, Canvas and local object URLs. For offline use, generate a standalone HTML file with the command below. It embeds the complete videos, fonts, downloadable archives, samples and codecs. The paper link opens OpenReview online.

```sh
node tools/offline.mjs ../ipr-demo-preview/IPR.html
```

## Comparison

The carousel supports device tabs, previous/next buttons, horizontal swipes, keyboard arrows, scrubbing, replay, playback-rate selection and full screen. Motion pauses off screen. Reduced-motion mode waits for Play.

| Device | Benchmark | Scene | Reference time | IPR time |
| --- | --- | --- | ---: | ---: |
| RTX PRO 6000 Blackwell Max-Q | DIV2K 0803, 1920 × 1536 | 0803 | L3C 3194.85 ms | IPR-I 30.33 ms |
| DGX Spark GB10 | DIV2K 0801, 1920 × 1280 | 0801 | L3C 4693.93 ms | IPR-I 42.98 ms |
| Jetson AGX Orin | DIV2K 0801, 1920 × 1280 | 0806 or 0801 | L3C 9095.37 ms | IPR-I 252.15 ms |
| MacBook Air M3 | DIV2K 0801, 1920 × 1280 | 0808 or 0801 | FSAR ≈489.24 ms | IPR-I 301.35 ms |
| iPhone 13 Pro | DIV2K 0801, 1920 × 1280 | 0814 or 0801 | OmniZip-S ≈70017.09 ms | IPR-I 860.18 ms |
| Raspberry Pi 5 | DIV2K 0801, 1920 × 1280 | 0805 or 0801 | FSAR ≈2413.36 ms | IPR-I 1726.80 ms |
| Apple Watch SE 2 | Kodak24 mean, 256 × 256 | Kodak 03 | — | IPR-L 47.00 ms |

The three L3C comparisons use measured times and file sizes on matched crops. Mac, iPhone and Pi use 90 measured IPR-I CPU decodes per device. The ≈ symbol marks estimates for their reference codecs. FSAR throughput comes from dummy-weight runs adjusted to the published compressed size. OmniZip-S throughput combines model and coder times on Kodak 01. The player projects each throughput to 7.3728 MB of RGB data. The Apple Watch slide shows IPR-L alone with the shared table installed.

The videos illustrate decoding with RGB rows and successive coefficient prefixes. Select **Show measured image** to switch an illustrative DIV2K scene to the benchmark crop. Both sides follow the same clock in `measurements.mjs`. The L3C and iPhone comparisons slow the first 1.1 seconds of playback, then advance at real time for L3C or 10× for iPhone. Mac and Pi use constant slow motion. At 1× the watch reaches the final image at 47 ms, then holds it for viewing. The timeline lets you inspect each bit plane. Input MB/s uses decimal units and uncompressed RGB8 length. The rate denominator is the number of RGB samples. The decoder demo below the abstract uses real bitstreams in the portable profile.

Existing measurement records in the research archive, relative to `experiments/results/`:

- `1014/div2k0803_demo/{comparison,protocol}.json`
- `0920/{spark_ipri_minimum,jetson_ipri_minimum}/summary_div2k.json` and `0920/dec_recheck/inputs/div2k_crop.iprc`
- `0920/learned_file_e2e/{spark/l3c_run,jetson/l3c_stable}/final_decode.json`

The device results also use `benchmarks/device_remeasurements_0923/ipri_throughput.csv` and the device records in `paper/devices/` from the codec repository.

For video regeneration, install Node 22+, a C compiler, FFmpeg with libx264 and WebP, and supply the DIV2K validation HR and Kodak directories. The renderer takes top-left crops for DIV2K and resizes the central square of Kodak 03. It checks the full inverse transform against the input pixels. Rerender after changing the timing data.

```sh
node tools/render.mjs /path/to/DIV2K_valid_HR /path/to/kodak
```

## Figures

Figure 2(a) uses the original plot data. Each point gives the Kodak24 compression ratio (8 divided by bits per subpixel) and the round-trip throughput (raw MB divided by total encode and decode time). The JPEG-XL, WebP and PNG curves use Kodak24 timings. The other points use a 1920 × 1280 DIV2K server benchmark. Select a marker to see its values. The three IPR modes use the colors from the deployment diagram in Figure 7.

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
