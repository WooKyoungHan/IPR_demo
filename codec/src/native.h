/* IPR kernel excerpts from lc_imp 373fcdda5865376466d827ecbc249dc846a153de.
 * lut_dec.c:278–279,1192–1312. lut_rc.c:19–57,70–136. sha256.h through lc_sha256.
 * The range decoder also validates that the encoded interval finished exactly. */
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

static const int PM_DY[8] = {-1, 1, 0, 0, -1, -1, 1, 1};
static const int PM_DX[8] = {0, 0, -1, 1, -1, 1, -1, 1};
/* ---------------- inverse transform in C: CDF 5/3 DWT + YCoCg-R ------------------------- *
 * The python inverse (numpy) holds the GIL, so with many patch threads it -- not the coder
 * -- became the wall (S=64: C decode 18 ms, +python inverse 85 ms). Porting it makes the
 * whole decode GIL-free, so large images scale with cores. Exact integer port of
 * spatial_transform._cdf53_1d_inv / _dwt2_inv / rct_inv.                                   */

static void cdf53_1d_inv_row(int64_t *a, int n, int64_t *tmp) {
    int h = n / 2;
    int64_t *s = tmp, *d = tmp + h;
    for (int i = 0; i < h; i++) { s[i] = a[i]; d[i] = a[h + i]; }
    for (int i = h - 1; i >= 0; i--) {          /* s -= (d_prev + d + 2) >> 2 */
        int64_t dp = (i == 0) ? d[0] : d[i - 1];
        s[i] -= (dp + d[i] + 2) >> 2;
    }
    for (int i = 0; i < h; i++) {               /* d += (s + s_next) >> 1 */
        int64_t sn = (i == h - 1) ? s[h - 1] : s[i + 1];
        d[i] += (s[i] + sn) >> 1;
    }
    for (int i = 0; i < h; i++) { a[2 * i] = s[i]; a[2 * i + 1] = d[i]; }
}

/* cell map from S and levels alone: per level HL, LH, HH rectangles, then the final LL;
 * cell = channel * n_sb + subband id (mirrors highres_fullprefix.sid_map). Caller frees. */
int32_t *make_sbmap(int S, int levels, int n_sb) {
    long N1 = (long)S * S;
    int32_t *sid = (int32_t *)malloc(N1 * 4);
    int h = S, w = S, i = 0;
    for (int lv = 0; lv < levels; lv++) {
        int h2 = h / 2, w2 = w / 2;
        for (int y = 0; y < h2; y++) for (int x = w2; x < w; x++) sid[(long)y * S + x] = i;
        i++;
        for (int y = h2; y < h; y++) for (int x = 0; x < w2; x++) sid[(long)y * S + x] = i;
        i++;
        for (int y = h2; y < h; y++) for (int x = w2; x < w; x++) sid[(long)y * S + x] = i;
        i++;
        h = h2; w = w2;
    }
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) sid[(long)y * S + x] = i;
    int32_t *sbmap = (int32_t *)malloc(3 * N1 * 4);
    for (int c = 0; c < 3; c++)
        for (long p = 0; p < N1; p++) sbmap[c * N1 + p] = c * n_sb + sid[p];
    free(sid);
    return sbmap;
}

static void cdf53_1d_fwd_row(int64_t *a, int n, int64_t *tmp) {
    int h = n / 2;
    int64_t *s = tmp, *d = tmp + h;
    for (int i = 0; i < h; i++) { s[i] = a[2 * i]; d[i] = a[2 * i + 1]; }
    for (int i = 0; i < h; i++) {               /* predict: d -= (s + s_next) >> 1 */
        int64_t sn = (i == h - 1) ? s[h - 1] : s[i + 1];
        d[i] -= (s[i] + sn) >> 1;
    }
    for (int i = 0; i < h; i++) {               /* update: s += (d_prev + d + 2) >> 2 */
        int64_t dp = (i == 0) ? d[0] : d[i - 1];
        s[i] += (dp + d[i] + 2) >> 2;
    }
    for (int i = 0; i < h; i++) { a[i] = s[i]; a[h + i] = d[i]; }
}

/* rgb: (3, S, S) uint8 planar -> x: (3, S, S) int64 coefficients.
 * Exact mirror of inv_transform: YCoCg-R forward, then `levels` of CDF 5/3 on the LL corner,
 * columns axis (axis=2) before rows axis (axis=1) -- the reverse of the inverse's order. */
void fwd_transform(const uint8_t *rgb, int S, int levels, int64_t *x) {
    long N1 = (long)S * S;
    for (long i = 0; i < N1; i++) {             /* YCoCg-R forward */
        int64_t r = rgb[i], g = rgb[N1 + i], b = rgb[2 * N1 + i];
        int64_t co = r - b;
        int64_t t = b + (co >> 1);
        int64_t cg = g - t;
        x[i] = t + (cg >> 1); x[N1 + i] = co; x[2 * N1 + i] = cg;
    }
    int64_t *tmp = (int64_t *)malloc(sizeof(int64_t) * S);
    int64_t *col = (int64_t *)malloc(sizeof(int64_t) * S);
    for (int lv = 0; lv < levels; lv++) {
        int h = S >> lv, w = S >> lv;
        for (int c = 0; c < 3; c++) {
            int64_t *X = x + (long)c * N1;
            for (int i = 0; i < h; i++)         /* cols axis (axis=2) -> rows of length w */
                cdf53_1d_fwd_row(X + (long)i * S, w, tmp);
            for (int j = 0; j < w; j++) {       /* rows axis (axis=1) -> columns of length h */
                for (int i = 0; i < h; i++) col[i] = X[(long)i * S + j];
                cdf53_1d_fwd_row(col, h, tmp);
                for (int i = 0; i < h; i++) X[(long)i * S + j] = col[i];
            }
        }
    }
    free(tmp); free(col);
}

/* x: (3, S, S) int64 in-place; levels of inverse DWT on the LL corner, then inverse RCT. */
void inv_transform(int64_t *x, int S, int levels, uint8_t *out) {
    long N1 = (long)S * S;
    int64_t *tmp = (int64_t *)malloc(sizeof(int64_t) * S);
    int64_t *col = (int64_t *)malloc(sizeof(int64_t) * S);
    for (int lv = levels - 1; lv >= 0; lv--) {
        int h = S >> lv, w = S >> lv;
        for (int c = 0; c < 3; c++) {
            int64_t *X = x + (long)c * N1;
            for (int j = 0; j < w; j++) {       /* rows axis (axis=1) -> columns of length h */
                for (int i = 0; i < h; i++) col[i] = X[(long)i * S + j];
                cdf53_1d_inv_row(col, h, tmp);
                for (int i = 0; i < h; i++) X[(long)i * S + j] = col[i];
            }
            for (int i = 0; i < h; i++)         /* cols axis (axis=2) -> rows of length w */
                cdf53_1d_inv_row(X + (long)i * S, w, tmp);
        }
    }
    for (long i = 0; i < N1; i++) {             /* YCoCg-R inverse */
        int64_t y = x[i], co = x[N1 + i], cg = x[2 * N1 + i];
        int64_t t = y - (cg >> 1);
        int64_t g = cg + t;
        int64_t b = t - (co >> 1);
        int64_t r = co + b;
        /* clamp: a no-op for lossless coefficients (always 0..255), needed once the lossy mode
         * (0908) perturbs coefficients -- an unclamped cast wraps -1 to 255 */
        if (r < 0) r = 0; if (r > 255) r = 255; if (g < 0) g = 0; if (g > 255) g = 255; if (b < 0) b = 0; if (b > 255) b = 255;
        out[i] = (uint8_t)r; out[N1 + i] = (uint8_t)g; out[2 * N1 + i] = (uint8_t)b;
    }
    free(tmp); free(col);
}
typedef struct { uint64_t low; uint32_t range; uint8_t cache; int64_t cacheSize;
                 uint8_t *out; long n; } RC;
typedef struct { const uint8_t *d; long n, pos; uint32_t range, code; } RCD;

static void rc_init(RC *e, uint8_t *out) {
    /* LZMA convention: cacheSize starts at 1 with cache 0, so the stream opens with one dummy
     * byte that the decoder shifts straight out again. */
    e->low = 0; e->range = 0xFFFFFFFFu; e->cache = 0; e->cacheSize = 1; e->out = out; e->n = 0;
}
static void rc_shift_low(RC *e) {
    if ((uint32_t)(e->low >> 32) != 0 || e->low < 0xFF000000ULL) {
        int64_t k = e->cacheSize; uint8_t c = e->cache, carry = (uint8_t)(e->low >> 32);
        e->out[e->n++] = (uint8_t)(c + carry);
        for (k--; k > 0; k--) e->out[e->n++] = (uint8_t)(0xFF + carry);
        e->cache = (uint8_t)(e->low >> 24); e->cacheSize = 0;
    }
    e->cacheSize++; e->low = (e->low << 8) & 0xFFFFFFFFULL;
}
static inline void rc_bit(RC *e, uint32_t f0, int bit) {
    uint32_t bound = (e->range >> 16) * f0;
    if (!bit) e->range = bound; else { e->low += bound; e->range -= bound; }
    while (e->range < (1u << 24)) { e->range <<= 8; rc_shift_low(e); }
}
static long rc_flush(RC *e) { for (int i = 0; i < 5; i++) rc_shift_low(e); return e->n; }
static void rcd_init(RCD *d, const uint8_t *p, long n) {
    d->d = p; d->n = n; d->pos = 0; d->range = 0xFFFFFFFFu; d->code = 0;
    for (int i = 0; i < 5; i++) d->code = (d->code << 8) | (uint32_t)(d->pos < n ? d->d[d->pos++] : 0);
}
static inline int rcd_bit(RCD *d, uint32_t f0) {
    uint32_t bound = (d->range >> 16) * f0; int bit;
    if (d->code < bound) { d->range = bound; bit = 0; }
    else { d->code -= bound; d->range -= bound; bit = 1; }
    while (d->range < (1u << 24)) {
        d->range <<= 8;
        d->code = (d->code << 8) | (uint32_t)(d->pos < d->n ? d->d[d->pos++] : 0);
    }
    return bit;
}

/* ---- same-plane (ras) traversal, nsp == 4 (W, N, NW, NE) -- identical to decode_pm_ras_fast */
#define RC_RAS_BODY(CODE_ONE)                                                              \
    long N1 = (long)Sdim * Sdim, N3 = 3 * N1, szp = (long)1 << (bits0 + 4);                \
    int P = Sdim + 2;                                                                      \
    uint32_t own_mask = (1u << own_bits) - 1;                                              \
    for (int q = Qn - 1; q >= 0; q--) {                                                    \
        const uint16_t *tq = tb + (long)q * n_cell * szp;                                  \
        for (int c = 0; c < 3; c++) {                                                      \
            int64_t *Oc = O + (long)c * N1;                                                \
            const int32_t *sb = sbmap + (long)c * N1;                                      \
            memset(hbuf, 0, (long)P * P * 2); memset(spb, 0, (long)P * P);                 \
            for (int y = 0; y < Sdim; y++) {                                               \
                uint16_t *h = hbuf + (long)(y + 1) * P + 1;                                \
                for (int x = 0; x < Sdim; x++)                                             \
                    h[x] = (uint16_t)(Oc[(long)y * Sdim + x] >> (q + 1));                  \
            }                                                                              \
            for (int y = 0; y < Sdim; y++) {                                               \
                const uint16_t *h = hbuf + (long)(y + 1) * P + 1;                          \
                uint16_t *bo = base + (long)y * Sdim;                                      \
                for (int x = 0; x < Sdim; x++) {                                           \
                    uint32_t idx = h[x] & own_mask; int shf = own_bits;                    \
                    for (int r = 0; r < n_nbr; r++) {                                      \
                        uint32_t v = h[(long)PM_DY[r] * P + PM_DX[r] + x];                 \
                        idx |= ((v & 1) | ((v >= 2) << 1)) << shf; shf += 2;               \
                    }                                                                      \
                    bo[x] = (uint16_t)idx;                                                 \
                }                                                                          \
            }                                                                              \
            for (int y = 0; y < Sdim; y++) {                                               \
                const uint16_t *bo = base + (long)y * Sdim;                                \
                const int32_t *sbr = sb + (long)y * Sdim;                                  \
                int64_t *row = Oc + (long)y * Sdim;                                        \
                uint8_t *s_ = spb + (long)(y + 1) * P + 1, *sN = s_ - P;                   \
                for (int x = 0; x < Sdim; x++) {                                           \
                    uint32_t ctx = bo[x] | ((uint32_t)s_[x - 1] << bits0)                  \
                                         | ((uint32_t)sN[x] << (bits0 + 1))                \
                                         | ((uint32_t)sN[x - 1] << (bits0 + 2))            \
                                         | ((uint32_t)sN[x + 1] << (bits0 + 3));           \
                    uint32_t f0 = TABLE_AT;                                                \
                    CODE_ONE;                                                              \
                }                                                                          \
            }                                                                              \
        }                                                                                  \
    }

#define TABLE_AT tq[(long)sbr[x] * szp + ctx]
long encode_pm_ras_rc(const int64_t *Zin, const uint16_t *tb, int bits0, int n_cell,
                      const int32_t *sbmap, int Sdim, int Qn, long VLO, int own_bits, int n_nbr,
                      uint16_t *base, uint16_t *hbuf, uint8_t *spb, uint8_t *out) {
    RC e; rc_init(&e, out);
    int64_t *O = (int64_t *)malloc(sizeof(int64_t) * 3L * Sdim * Sdim);
    for (long i = 0; i < 3L * Sdim * Sdim; i++) O[i] = Zin[i] - VLO;
    RC_RAS_BODY({ int bit = (int)((row[x] >> q) & 1); rc_bit(&e, f0, bit); if (bit) s_[x] = 1; })
    free(O);
    return rc_flush(&e);
}
int decode_pm_ras_rc(const uint8_t *pay, long nb, const uint16_t *tb, int bits0, int n_cell,
                     const int32_t *sbmap, int Sdim, int Qn, long VLO, int own_bits, int n_nbr,
                     uint16_t *base, uint16_t *hbuf, uint8_t *spb, int64_t *Zout) {
    RCD d; rcd_init(&d, pay, nb);
    int64_t *O = Zout;
    for (long i = 0; i < 3L * Sdim * Sdim; i++) O[i] = 0;
    RC_RAS_BODY({ if (rcd_bit(&d, f0)) { row[x] |= ((int64_t)1 << q); s_[x] = 1; } })
    for (long i = 0; i < 3L * Sdim * Sdim; i++) O[i] += VLO;
    return (d.pos == nb && d.code == 0) ? 0 : -1;
}
#undef TABLE_AT
static const uint32_t SHA256K_[64] = {
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2 };
#define SHA256ROR_(x,n) (((x) >> (n)) | ((x) << (32 - (n))))
static void lc_sha256(const uint8_t *msg, size_t len, uint8_t out[32]) {
    uint32_t H[8] = { 0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
                      0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19 };
    size_t total = ((len + 8) / 64 + 1) * 64;
    uint8_t *buf = calloc(total, 1);
    memcpy(buf, msg, len);
    buf[len] = 0x80;
    uint64_t bits = (uint64_t)len * 8;
    for (int i = 0; i < 8; i++) buf[total - 1 - i] = (uint8_t)(bits >> (8 * i));
    for (size_t off = 0; off < total; off += 64) {
        uint32_t w[64];
        for (int i = 0; i < 16; i++)
            w[i] = (uint32_t)buf[off + 4 * i] << 24 | (uint32_t)buf[off + 4 * i + 1] << 16
                 | (uint32_t)buf[off + 4 * i + 2] << 8 | buf[off + 4 * i + 3];
        for (int i = 16; i < 64; i++) {
            uint32_t s0 = SHA256ROR_(w[i - 15], 7) ^ SHA256ROR_(w[i - 15], 18) ^ (w[i - 15] >> 3);
            uint32_t s1 = SHA256ROR_(w[i - 2], 17) ^ SHA256ROR_(w[i - 2], 19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16] + s0 + w[i - 7] + s1;
        }
        uint32_t a = H[0], b = H[1], c = H[2], d = H[3],
                 e = H[4], f = H[5], g = H[6], h = H[7];
        for (int i = 0; i < 64; i++) {
            uint32_t S1 = SHA256ROR_(e, 6) ^ SHA256ROR_(e, 11) ^ SHA256ROR_(e, 25);
            uint32_t ch = (e & f) ^ (~e & g);
            uint32_t t1 = h + S1 + ch + SHA256K_[i] + w[i];
            uint32_t S0 = SHA256ROR_(a, 2) ^ SHA256ROR_(a, 13) ^ SHA256ROR_(a, 22);
            uint32_t mj = (a & b) ^ (a & c) ^ (b & c);
            uint32_t t2 = S0 + mj;
            h = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2;
        }
        H[0] += a; H[1] += b; H[2] += c; H[3] += d;
        H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    for (int i = 0; i < 8; i++) {
        out[4 * i] = (uint8_t)(H[i] >> 24); out[4 * i + 1] = (uint8_t)(H[i] >> 16);
        out[4 * i + 2] = (uint8_t)(H[i] >> 8); out[4 * i + 3] = (uint8_t)H[i];
    }
    free(buf);
}
