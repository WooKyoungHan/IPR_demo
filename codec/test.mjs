// Run with Node 22+. Optionally set IPR_STREAM=/path/to/ipr_stream
// and IPR_PPM=/path/to/photo.ppm (packed P6, 8-bit, no comments).
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile, writeFile, mkdtemp, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {encode, decode, modelFor, ready} from "./iprl.js";

// Only the two public assets may be fetched. No web server required for this test.
globalThis.fetch = async url => {
  assert.ok(url.protocol === "file:" && /\/(iprl\.wasm|div2k-a32\.lnr3)$/.test(url.pathname));
  return new Response(await readFile(url));
};
const sha = data => createHash("sha256").update(data).digest("hex");

async function nativeParity(rgb, width, height, file, model) {
  const exe = process.env.IPR_STREAM;
  if (!exe) return;
  const dir = await mkdtemp(join(tmpdir(), "iprl-test-"));
  try {
    const fn = name => join(dir, name);
    const run = (...args) => execFileSync(exe, args, {
      stdio: "inherit", env: {...process.env, IPR_THREADS:"1", LC_CODER:"1", IPR_LOSSY:"0"},
    });
    const ppm = Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), rgb]);
    await writeFile(fn("src.ppm"), ppm);
    await writeFile(fn("table.lnr3"), model);
    await writeFile(fn("web.iprl"), file);
    run("init", fn("state"), fn("table.lnr3"));
    await writeFile(fn("state/lut.lnr3"), model);
    run("encode", fn("state"), fn("src.ppm"), fn("native.iprl"));
    assert.equal(sha(await readFile(fn("native.iprl"))), sha(file));
    run("decode", fn("state"), fn("web.iprl"), fn("reconstructed.ppm"));
    assert.equal(sha(await readFile(fn("reconstructed.ppm"))), sha(ppm));
  } finally {
    await rm(dir, {recursive:true, force:true});
  }
}

async function check(rgb, w, h, native = false) {
  const file = await encode(rgb,w,h);
  const {rgb: result,width,height} = await decode(file);
  assert.equal(width, w);
  assert.equal(height, h);
  assert.equal(sha(result), sha(rgb));
  const model = await modelFor(file);
  assert.equal(sha(model), Buffer.from(file.subarray(64,96)).toString("hex"));
  if (native) await nativeParity(rgb,w,h,file,model);
  const planes = model[8];
  console.log(`RGB OK  ${w} × ${h}   ${file.length} bytes   Q${planes}   ${sha(file).slice(0,16)}` +
      (native && process.env.IPR_STREAM ? "   native file identical" : ""));
  return file;
}

await Promise.all([ready(), ready()]);
for (const [w,h] of [[1,1],[1,79],[61,1],[64,64],[65,129],[256,128],[517,405]]) {
  const rgb = Uint8Array.from({length:3*w*h}, (_,i) => i%3 === 1 ? (i/3/w|0)&255 : ((i/3|0)%w)&255);
  await check(rgb,w,h,w >= 65 && h >= 65);
}
// Co / Cg checker forces the fallback beyond the natural-image range.
const checker = Uint8Array.from({length:3*128*128}, (_,i) => {
  const k = Math.floor(i/3);
  return ((k ^ (k>>7) ^ (i%3 === 2 ? 1 : 0)) & 1) ? 255 : 0;
});
const wide = await check(checker,128,128,true);
assert.equal((await modelFor(wide))[8], 15);
const file = await check(new Uint8Array(256*256*3),256,256,true);
assert.equal((await modelFor(file))[8],11);
for (const index of [0,4,8,12,16,20,25,32,64,96,100,104,108,112,file.length-1]) {
  const mutation = file.slice();
  mutation[index] ^= 1;
  await assert.rejects(decode(mutation));
}
await assert.rejects(decode(file.slice(0,90)));
await assert.rejects(decode(file.slice(0,-1)));
await assert.rejects(encode(new Uint8Array(30),0,10));
await assert.rejects(encode(new Uint8Array(30),10,10));
await assert.rejects(encode(new Uint8Array(30),5000,5000));
console.log("Rejected malformed dimensions, headers, checksums, payloads and truncated files.");
if (process.env.IPR_PPM) {
  const ppm = await readFile(process.env.IPR_PPM);
  const match = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(ppm.toString("latin1",0,100));
  assert.ok(match);
  await check(ppm.subarray(match[0].length),Number(match[1]),Number(match[2]),true);
}
