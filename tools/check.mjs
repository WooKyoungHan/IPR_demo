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
  if(d.id==='watch') {
    assert.equal(d.baseline,undefined);
    assert.equal(seconds(d),2);
    assert.equal(clock(d,1),23.5);
    assert.equal(clock(d,2),47);
  } else assert(d.baseline.ms > d.ours.ms);
  for(let t=0;t<seconds(d);t+=1/30) {
    assert(clock(d,t)<=clock(d,t+1/30));
    assert(clock(d,t)<=last(d));
  }
  for(const suffix of d.input && d.scene!==d.input ? ['', '-input'] : ['']) {
    for(const ext of ['mp4','webp']) {
      const path=asset('assets/media/'+(d.clip||d.id)+suffix+'.'+ext);
      assert((await stat(path)).size>(ext==='mp4'?10000:5000));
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
assert.equal((html.match(/<figure>/g)||[]).length,2);
assert.deepEqual([...html.matchAll(/<section id="([^"]+)"/g)].map(m=>m[1]),
  ['comparison','demo','abstract','figures','how-it-works']);
assert.match(html,/<section id="figures"[\s\S]*?<\/section>\s*<button type="button" id="concept"[^>]*>\s*<video id="concept-video"[^>]*><\/video>\s*<\/button>\s*<section id="how-it-works"/);
const concept=html.match(/<video id="concept-video"[^>]*>/)[0];
assert.match(concept,/muted playsinline/);
assert.doesNotMatch(concept,/\b(?:autoplay|loop|controls)\b/);
assert(concept.includes('poster="assets/media/ipr-concept.webp"'));
assert(concept.includes('src="assets/media/ipr-concept.mp4"'));
const film=html.match(/<video id="how-video"[^>]*>/)?.[0]||'';
assert.match(film,/controls muted playsinline/);
assert.doesNotMatch(film,/\b(?:autoplay|loop)\b/);
assert(film.includes('poster="assets/media/ipr-how-it-works.webp"'));
assert(film.includes('src="assets/media/ipr-how-it-works.mp4"'));
assert.match(html,/TL;DR/);
assert.doesNotMatch(html,/Timing details|Fig\.\s*\d/i);
assert.deepEqual([...html.matchAll(/src="assets\/devices\/(\w+)\.svg"/g)].map(m=>m[1]),devices.map(d=>d.id));
assert.doesNotMatch(html,/\.pdf\b/i);
assert(html.includes('href="https://openreview.net/forum?id=y9LJythU4T"'));
for(const [,path] of html.matchAll(/(?:href|src|poster)="([^"#][^"]*)"/g)) {
  if (path === 'https://openreview.net/forum?id=y9LJythU4T') continue;
  assert((await stat(asset(path.split('?')[0]))).size>0,path);
}
console.log('Checked all sample digests, paired pixels, media, timing endpoints and linked assets.');
