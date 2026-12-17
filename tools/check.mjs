import { strict as assert } from 'node:assert';
import { readFile, readdir, stat } from 'node:fs/promises';
import { decode } from '../submission/decoder.js';
import { devices, clock, seconds, intro } from '../measurements.mjs';

const root = new URL('../',import.meta.url);
const asset = path => new URL(path,root);
globalThis.fetch = async url => {
  assert.equal(url.protocol, 'file:');
  assert(url.href.startsWith(root.href));
  return new Response(await readFile(url));
};
for (const d of devices) {
  assert.equal(clock(d,0),0);
  assert.equal(clock(d,intro),d.ipri.ms);
  assert(Math.abs(clock(d,seconds(d))-d.l3c.ms)<1e-6);
  for(const suffix of d.scene===d.input ? [''] : ['', '-input']) {
    for(const ext of ['mp4','webp']) {
      const path=asset('assets/media/'+d.id+suffix+'.'+ext);
      assert((await stat(path)).size>10000);
    }
  }
}
const samples = await readdir(asset('submission/samples/'));
let kodak;
assert.equal(samples.length,5);
for (const name of samples) {
  const data=await readFile(asset('submission/samples/'+name));
  const {w,h,bits,px,verification}=await decode(data);
  assert.equal(verification,1);
  assert.equal(px.length,w*h*3);
  if(name.startsWith('kodak_21.')) {
    if(kodak) assert.deepEqual(px,kodak);
    kodak=px;
  }
  console.log(name,w,h,bits,'verified');
}
const html=await readFile(asset('index.html'),'utf8');
for(const [,path] of html.matchAll(/(?:href|src|poster)="([^"#][^"]*)"/g)) {
  if (path === 'https://openreview.net/forum?id=y9LJythU4T') continue;
  assert((await stat(asset(path))).size>0,path);
}
console.log('Checked all sample digests, paired pixels, media, timing endpoints and linked assets.');
