/* Fixed geometry IPR-L for RGB8. Container assembly and bounds checks are in
 * iprl.js. This module keeps only one tile in flight and never parses uploads. */
#include "native.h"

enum {
    SIDE = 128, N = SIDE * SIDE, CELLS = 39, LEVELS = 4,
    ENTRIES = CELLS << 13, PLANES = 11, VLO = -604,
    WIDE = 15, WIDE_VLO = VLO - 16384
};
static struct {
    int32_t header[11];
    uint16_t data[ENTRIES * WIDE];
} table;
static int32_t *cells;
static uint8_t patch[3*N], neighborhood[(SIDE+2)*(SIDE+2)], digest[32];
static uint16_t base[N], prefix[(SIDE+2)*(SIDE+2)];
static int64_t coeff[3*N];
// Each binary event renormalizes at most twice for frequencies in [1,65535].
static uint8_t compressed[3*N * WIDE * 2 + 5];

uint8_t *reserve(size_t n) { return malloc(n); }
void release(uint8_t *p) { free(p); }
void *model(void) { return &table; }
uint8_t *payload(void) { return compressed; }
uint8_t *sha(const uint8_t *data, size_t n) {
    lc_sha256(data, n, digest);
    return digest;
}

void init(void) {
    cells = make_sbmap(SIDE, LEVELS, CELLS / 3);
    // A rare synthetic pattern may exceed the calibrated 11-bit domain.
    // Extend only for these files. Offset the extra four planes by 1000b,
    // with the common upper prefix given a strong prior, and use a separate
    // model digest. The lower 11 tables are identical to the installed LUT.
    for (int q = PLANES; q < WIDE; ++q)
        for (int i = 0; i < ENTRIES; ++i)
            table.data[q * ENTRIES + i] = q == WIDE-1 ? 64 : 65472;
}

void select_model(int wide) {
    table.header[2] = wide ? WIDE : PLANES;
    table.header[10] = wide ? WIDE_VLO : VLO;
}

// Repeated reflection extends native mirror padding to sub-65-pixel sides.
static int reflect(int pos, int length) {
    if (pos < length) return pos;
    if (length == 1) return 0;
    int period = 2 * length - 2;
    pos %= period;
    return pos < length ? pos : period - pos;
}

int encode_tile(const uint8_t *rgb, int w, int h, int x0, int y0) {
    int q = table.header[2], vlo = table.header[10];
    for (int y = 0; y < SIDE; y++) {
        const uint8_t *row = rgb + 3 * reflect(y+y0, h) * w;
        for (int x = 0; x < SIDE; x++) {
            const uint8_t *p = row + 3 * reflect(x+x0, w);
            int i = y*SIDE + x;
            patch[i] = p[0]; patch[i + N] = p[1]; patch[i + 2*N] = p[2];
        }
    }
    fwd_transform(patch, SIDE, LEVELS, coeff);
    for (int i = 0; i < 3*N; i++)
        if (coeff[i] < vlo || coeff[i] >= vlo + (1 << q)) return -1;
    return encode_pm_ras_rc(coeff, table.data, 9, CELLS, cells, SIDE, q, vlo,
                            3, 3, base, prefix, neighborhood, compressed);
}

int decode_tile(uint8_t *rgb, int w, int h, int x0, int y0, int length) {
    if (length < 5 || length > (int)sizeof compressed || compressed[0] != 0) return -1;
    int rc = decode_pm_ras_rc(compressed, length, table.data, 9, CELLS, cells,
                              SIDE, table.header[2], table.header[10],
                              3, 3, base, prefix, neighborhood, coeff);
    if (rc) return rc;
    inv_transform(coeff, SIDE, LEVELS, patch);
    for (int y = 0; y < SIDE && y+y0 < h; ++y) {
        uint8_t *row = rgb + 3*((y+y0)*w + x0);
        for (int x = 0; x < SIDE && x+x0 < w; ++x) {
            int i = y*SIDE + x;
            row[3*x] = patch[i]; row[3*x+1] = patch[i+N]; row[3*x+2] = patch[i+2*N];
        }
    }
    return 0;
}
