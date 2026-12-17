import { strict as assert } from 'node:assert';
import { readFile, readdir, stat } from 'node:fs/promises';
import { decode } from '../submission/decoder.js';
import { devices, clock, seconds, intro, last } from '../measurements.mjs';

const root = new URL('../',import.meta.url);
const asset = path => new URL(path,root);
globalThis.fetch = async url => {
  assert.equal(url.protocol, 'file:');
  assert(url.href.startsWith(root.href));
  return new Response(await readFile(url));
};
assert.equal(new Set(devices.map(d=>d.id)).size,7);
for (const d of devices) {
  assert.equal(clock(d,0),0);
  if(!d.stretch) assert.equal(clock(d,intro),d.ours.ms);
  assert.equal(clock(d,seconds(d)),last(d));
  assert.equal(d.baseline.ms < d.ours.ms,d.id==='watch');
  for(let t=0;t<seconds(d);t+=1/30) {
    assert(clock(d,t)<=clock(d,t+1/30));
    assert(clock(d,t)<=last(d));
  }
  for(const suffix of d.input && d.scene!==d.input ? ['', '-input'] : ['']) {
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
assert.deepEqual([...html.matchAll(/src="assets\/devices\/(\w+)\.svg"/g)].map(m=>m[1]),devices.map(d=>d.id));
assert.doesNotMatch(html,/\.pdf\b/i);
assert(html.includes('href="https://openreview.net/forum?id=y9LJythU4T"'));
for(const [,path] of html.matchAll(/(?:href|src|poster)="([^"#][^"]*)"/g)) {
  if (path === 'https://openreview.net/forum?id=y9LJythU4T') continue;
  assert((await stat(asset(path))).size>0,path);
}
console.log('Checked all sample digests, paired pixels, media, timing endpoints and linked assets.');
