# IPR supplementary demo

Open `ipri_viewer.html` offline in a WebAssembly-capable browser and drop a file from `samples/` into the viewer. The browser decodes locally. **PASS** indicates that the decoded RGB bytes match the SHA-256 digest in the file. The two Kodak 21 files should have identical decoded RGB values.

| Sample | Mode | Size | RGB depth |
| --- | --- | --- | --- |
| kodak_21.ipri | IPR-I | 768 × 512 | 8-bit |
| kodak_21.iprt | IPR-L+MDL | 768 × 512 | 8-bit |
| kodak_13.ipri | IPR-I | 768 × 512 | 8-bit |
| div2k_0803.ipri | IPR-I | 1920 × 1536 | 8-bit |
| testimages_ducks.ipri | IPR-I | 1152 × 1152 | 16-bit |

The archive pairs the five original supplementary sample streams with the updated offline viewer and its decoder source. The IPR-I examples use the portable width-32 IPRI/LNM1 profile for exact reconstruction. Browser timings do not represent GPU benchmark throughput. The preview displays the high eight bits of 16-bit data and verifies the full precision.

## Decoder source in IPR-demo.zip

Extract the archive. The HTML already embeds the decoder. To rebuild from the included C source and run the verification tests, use Python with Zig 0.16.0 and Node.js 18+.

```sh
python -m pip install ziglang==0.16.0
python build.py
node validate.js samples
```

The tests check all five RGB digests, probability cache evaluation counts, the missing and mismatched digest indicators, and rejection of unsupported IPRT versions.
