// Browser-side IPR-L. Import in a module worker to keep the UI responsive.
// No server APIs, WASI imports, WebCrypto dependency or user-image uploads.
const SIDE = 128;
export const MAX_PIXELS = 16_777_216;
export const MAX_SIDE = 16_384;
export const MAX_BYTES = 128 * 1024 * 1024;
const WRAPPER = 96;
const HEADER = WRAPPER + 12;
const PLANES = [11, 15];
const MODEL_IDS = [
  "23accfe9f6fd6fc58e14c1d2e0032158a31a2fb114d2fa4c552ee6086a5e67e0",
  "43829dbb9a72e32e3675e912a04c87bf208c954cb835bb049065f88922b19b25",
].map(hex => Uint8Array.from(hex.match(/../g), s => parseInt(s, 16)));

const modelLength = profile => 44 + PLANES[profile] * 39 * 8192 * 2;
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const view = arr => new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
const at = (wasm, ptr, len) => new Uint8Array(wasm.memory.buffer, ptr, len);
const hash = (wasm, ptr, len) => at(wasm, wasm.sha(ptr, len), 32).slice();

function dimensions(w, h) {
  if (![w,h].every(n => Number.isSafeInteger(n) && n > 0 && n <= MAX_SIDE) ||
      w * h > MAX_PIXELS) {
    throw new Error("Use an RGB image up to 16,777,216 pixels and 16,384 pixels per side.");
  }
  return w*h*3;
}

async function asset(name) {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw new Error("Could not load the IPR-L codec asset " + name);
  return response.arrayBuffer();
}

async function load() {
  const [binary, model] = await Promise.all([asset("iprl.wasm"), asset("div2k-a32.lnr3")]);
  const {instance} = await WebAssembly.instantiate(binary);
  const wasm = instance.exports;
  wasm._initialize();
  if (model.byteLength !== modelLength(0)) throw new Error("Incomplete IPR-L table.");
  at(wasm, wasm.model(), model.byteLength).set(new Uint8Array(model));
  if (!same(hash(wasm, wasm.model(), model.byteLength), MODEL_IDS[0])) {
    throw new Error("The installed IPR-L table failed SHA-256 verification.");
  }
  wasm.init();
  return wasm;
}

let pending;
function engine() {
  return pending ??= load().catch(error => {
    pending = undefined;
    throw error;
  });
}

export async function ready() {
  await engine();
}

function encodeStream(wasm, ptr, w, h, profile) {
  wasm.select_model(profile);
  const chunks = [];
  let size = HEADER;
  for (let y = 0; y < h; y += SIDE) {
    for (let x = 0; x < w; x += SIDE) {
      const n = wasm.encode_tile(ptr, w, h, x, y);
      if (n === -1) return null; // coefficient out of domain, retry with the wide model
      size += 4 + n;
      if (n < 5 || size > MAX_BYTES) throw new Error("Compressed data exceeds the demo limit.");
      chunks.push(at(wasm, wasm.payload(), n).slice());
    }
  }
  const file = new Uint8Array(size);
  const v = view(file);
  const put = (i, n) => v.setUint32(i, n, true);
  file.set([73, 80, 82, 76]); // IPRL version 1
  put(4, 1);
  put(8, w);
  put(12, h);
  put(16, size - WRAPPER);
  put(20, 1); // RGB SHA-256 present, no dropped planes
  file.set(hash(wasm, ptr, w*h*3), 32);
  file.set(MODEL_IDS[profile], 64);
  file.set([76, 78, 82, 67], WRAPPER); // LNRC
  put(100, w);
  put(104, h);
  let pos = HEADER;
  for (const bytes of chunks) {
    put(pos, bytes.length);
    file.set(bytes, pos + 4);
    pos += 4 + bytes.length;
  }
  return file;
}

/** Encode row-major RGB8. Returns a complete, downloadable .iprl file. */
export async function encode(rgb, width, height) {
  const length = dimensions(width, height);
  if (!(rgb instanceof Uint8Array) || rgb.length !== length) {
    throw new Error("Expected three interleaved bytes per pixel.");
  }
  const wasm = await engine();
  const ptr = wasm.reserve(length);
  if (!ptr) throw new Error("Not enough memory for this image.");
  try {
    at(wasm, ptr, length).set(rgb);
    const file = encodeStream(wasm, ptr, width, height, 0) ||
                 encodeStream(wasm, ptr, width, height, 1);
    if (!file) throw new Error("Coefficient exceeds the supported IPR-L range.");
    return file;
  } finally {
    wasm.release(ptr);
  }
}

function parse(file) {
  const invalid = () => new Error("Invalid or truncated lossless IPR-L file.");
  if (!(file instanceof Uint8Array) || file.length < HEADER || file.length > MAX_BYTES) throw invalid();
  const v = view(file);
  const get = i => v.getUint32(i, true);
  if (get(0) !== 0x4c525049 || get(4) !== 1 || get(16) !== file.length - WRAPPER ||
      get(20) !== 1 || get(24) !== 0 || get(28) !== 0 || get(96) !== 0x43524e4c ||
      get(8) !== get(100) || get(12) !== get(104)) throw invalid();
  const width = get(8), height = get(12);
  const length = dimensions(width, height);
  const profile = MODEL_IDS.findIndex(id => same(id, file.subarray(64, 96)));
  if (profile < 0) throw new Error("This IPR-L file needs a different installed probability table.");
  const tiles = [];
  let pos = HEADER;
  const limit = SIDE * SIDE * 3 * PLANES[profile] * 2 + 5;
  for (let y = 0; y < height; y += SIDE) {
    for (let x = 0; x < width; x += SIDE) {
      if (pos + 4 > file.length) throw invalid();
      const n = get(pos);
      pos += 4;
      if (n < 5 || n > limit || pos + n > file.length || file[pos] !== 0) throw invalid();
      tiles.push({x, y, bytes: file.subarray(pos, pos+n)});
      pos += n;
    }
  }
  if (pos !== file.length) throw invalid();
  return {width, height, length, profile, tiles};
}

/** Decode and verify both the table identity and all reconstructed RGB bytes. */
export async function decode(file) {
  const {width, height, length, profile, tiles} = parse(file);
  const wasm = await engine();
  wasm.select_model(profile);
  const ptr = wasm.reserve(length);
  if (!ptr) throw new Error("Not enough memory for this image.");
  try {
    for (const {x, y, bytes} of tiles) {
      at(wasm, wasm.payload(), bytes.length).set(bytes);
      if (wasm.decode_tile(ptr, width, height, x, y, bytes.length)) {
        throw new Error("Damaged range-coded tile.");
      }
    }
    if (!same(hash(wasm, ptr, length), file.subarray(32,64))) {
      throw new Error("The decoded RGB pixels failed SHA-256 verification.");
    }
    return {rgb: at(wasm, ptr, length).slice(), width, height};
  } finally {
    wasm.release(ptr);
  }
}

/** Export the exact matching LNR3 model for use with the native receiver. */
export async function modelFor(file) {
  const {profile} = parse(file);
  const wasm = await engine();
  wasm.select_model(profile);
  return at(wasm, wasm.model(), modelLength(profile)).slice();
}
