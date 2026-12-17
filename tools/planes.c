/* RGB prefix previews for the comparison clips. Build against the same integer
   transform used by the browser codec. Input/output are interleaved RGB8. */
#include <stdio.h>
#include <assert.h>
#include "../codec/src/native.h"
enum { S = 128, N = S*S };
int main(int argc, char **argv) {
    assert(argc == 4);
    int w = atoi(argv[1]), h = atoi(argv[2]);
    assert((w == 1920 && (h == 1280 || h == 1536)) || (w == 256 && h == 256));
    int n = w*h*3, lo = 0, hi = 0;
    uint8_t *raw = malloc(n), *img = malloc(n), tile[3*N];
    int64_t *z = malloc(n * sizeof(int64_t)), tmp[3*N];
    assert(raw && img && z && fread(raw, 1, n, stdin) == (size_t)n);
    for (int y=0; y<h; y+=S) for (int x=0; x<w; x+=S) {
        int64_t *v = z+3*(y*w+x*S);
        for (int i=0;i<N;i++) for(int c=0;c<3;c++)
            tile[c*N+i] = raw[3*((y+i/S)*w + x+i%S)+c];
        fwd_transform(tile, S, 4, v);
        for(int i=0;i<3*N;i++){
            if (v[i] < lo) lo=v[i];
            if (v[i] > hi) hi=v[i];
        }
    }
    int offset=atoi(argv[3]);
    if (offset) { assert(lo>=offset); lo=offset; }
    int planes=1;
    while ((1<<planes) <= hi-lo) planes++;
    for (int q=planes-1; q>=0; q--) {
        for(int y=0; y<h; y+=S) for(int x=0; x<w; x+=S) {
            int64_t *v = z+3*(y*w+x*S);
            for(int i=0;i<3*N;i++) tmp[i] = (((v[i]-lo)>>q)<<q)+lo;
            inv_transform(tmp,S,4,tile);
            for(int i=0;i<N;i++) for(int c=0;c<3;c++)
                img[3*((y+i/S)*w+x+i%S)+c] = tile[c*N+i];
        }
        if (!q) assert(memcmp(img,raw,n)==0);
        assert(fwrite(img,1,n,stdout)==(size_t)n);
    }
    fprintf(stderr, "%d planes, [%d,%d], exact final RGB\n",planes,lo,hi);
    return 0;
}
