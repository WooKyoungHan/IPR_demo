// Browser adapter for the supplementary IPR demo. The C decoder in IPR-demo.zip
// is unchanged. To build the site's viewer.wasm, run the archive's build.py
// with --initial-memory=17825792 and --max-memory=268435456 (17 and 256 MiB).
const wasmURL = new URL('./viewer.wasm', import.meta.url);
export const MAX_FILE_BYTES = 16 * 1024 * 1024;
let compiled;

function check(ok, message = 'Invalid or truncated IPR demo file.') {
  if (!ok) throw new Error(message);
}

// Bound the variable-length preorder tree before calling the recursive C parser.
// Context bits can only be split once along a path.
function checkTree(bytes, end, count, planes) {
  check(count > 0 && count <= 65535 && count % 2 === 1);
  const bitCount = (count + 1) / 2 * 17 + (count - 1) / 2 * 9;
  check(124 + Math.ceil(bitCount / 8) === end);
  let bit = 124 * 8, nodes = 0;
  const read = (n) => {
    check(bit + n <= end * 8);
    let value = 0;
    for (; n; n--, bit++) value = value * 2 + ((bytes[bit >>> 3] >>> (7 - bit % 8)) & 1);
    return value;
  };
  const visit = (used, depth) => {
    check(++nodes <= count && depth <= 48);
    if (read(1)) return check(read(16) > 0);
    const feature = read(4), threshold = read(4);
    check(threshold > 0 && threshold < ([planes, 13, 3][feature] ?? 2));
    if (feature >= 3) {
      check(!(used & (1 << feature)));
      used |= 1 << feature;
    }
    visit(used, depth + 1);
    visit(used, depth + 1);
  };
  visit(0, 0);
  check(nodes === count);
}

// The interactive page accepts the lossless profiles in the release samples.
// The archived standalone viewer is retained separately.
function inspect(bytes) {
  check(bytes.length >= 132);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = p => v.getUint32(p, true);
  const tag = p => String.fromCharCode(...bytes.subarray(p, p + 4));
  const magic = tag(0);
  check(magic === 'IPRI' || magic === 'IPRT', 'Choose an .ipri or .iprt demo file.');
  const w = u32(8), h = u32(12);
  const patches = Math.ceil(w / 128) * Math.ceil(h / 128);
  check(w >= 2 && h >= 2 && w <= 4096 && h <= 4096 && patches <= 256,
    'This demo supports up to 256 patches of 128 × 128 pixels and a maximum side of 4096.');
  const tree = magic === 'IPRT';
  const flags = u32(tree ? 20 : 28);
  const bits = flags & 0x1000 ? 16 : 8;
  check(!(flags & ~(tree ? 1 : 0x1001)), 'Only lossless demo profiles are supported.');
  const model = tree ? 72 : 64;
  const field = i => u32(model + 4 + i * 4);
  const q = field(1);
  check(q >= bits && q <= bits + 3 && q <= 18);
  const shape = tree
    ? [2, q, 39, 13, 3, 3, 128, 4, null, 13, null, 4]
    : [1, q, 39, 13, 3, 5, 128, 4, null, 32, 4, 32, 56 + q, 32, 512, patches];
  check(shape.every((n, i) => n === null || n === field(i)),
    'Unsupported model profile. Try one of the supplied samples.');
  let pos;
  if (tree) {
    check(u32(4) === 1, 'Unsupported IPRT wrapper version.');
    check(u32(16) + 64 === bytes.length && tag(64) === 'LNRA' && tag(72) === 'LNRT');
    pos = model + u32(68);
    check(pos + 12 <= bytes.length && tag(pos) === 'LNRC');
    check(u32(pos + 4) === w && u32(pos + 8) === h);
    checkTree(bytes, pos, field(10), q);
    pos += 12;
  } else {
    check(u32(4) === 2 && tag(64) === 'LNM1', 'This demo requires IPRI v2 with LNM1.');
    // Packed width-32 model and 101 bytes of spatial code per patch.
    check(u32(16) === 4791 + 48 * q && u32(20) === patches * 101);
    pos = model + u32(16) + u32(20);
    check(pos + u32(24) === bytes.length);
  }
  for (let i = 0; i < patches; i++) {
    check(pos + 4 <= bytes.length);
    const length = u32(pos);
    check(length > 0 && length <= 524288);
    pos += 4 + length;
  }
  check(pos === bytes.length);
  return {w, h, bits, fmt: tree ? 2 : 1};
}

async function getModule() {
  const response = await fetch(wasmURL);
  check(response.ok, 'The supplementary decoder could not be loaded.');
  return WebAssembly.compile(await response.arrayBuffer());
}

export async function decode(input) {
  check(input instanceof Uint8Array, 'Expected an IPR byte stream.');
  check(input.byteLength <= MAX_FILE_BYTES, 'Select a demo file up to 16 MiB.');
  const bytes = new Uint8Array(input);
  const info = inspect(bytes);
  const module = await (compiled ??= getModule().catch(error => {
    compiled = undefined;
    throw error;
  }));
  // Fresh WASM memory per operation. Only the compiled code is shared.
  let memory;
  const wasi = {
    environ_get() { return 0; },
    environ_sizes_get(n, size) {
      const view = new DataView(memory.buffer);
      view.setUint32(n, 0, true);
      view.setUint32(size, 0, true);
      return 0;
    },
    clock_time_get(id, precision, ptr) {
      new DataView(memory.buffer).setBigUint64(ptr, BigInt(Math.round(performance.now() * 1e6)), true);
      return 0;
    },
    proc_exit() { throw new Error('Decoder stopped before completing the image.'); },
  };
  const { exports: x } = await WebAssembly.instantiate(module, {wasi_snapshot_preview1: wasi});
  memory = x.memory;
  const p = x.a(bytes.length);
  check(p, 'Not enough memory for this file.');
  new Uint8Array(memory.buffer, p, bytes.length).set(bytes);
  try {
    check(x.c(p, bytes.length) === 0, 'The image could not be decoded.');
  } catch (error) {
    if (error instanceof WebAssembly.RuntimeError) {
      throw new Error('Decoding stopped. The file may be damaged or exceed the browser memory limit.');
    }
    throw error;
  } finally {
    x.b(p);
  }
  const {w, h, bits, fmt} = info;
  check(x.e() === w && x.f() === h && x.j() === bits && x.h_() === fmt && x.d());
  const RGB = bits === 16 ? Uint16Array : Uint8Array;
  const px = new RGB(memory.buffer, x.d(), w * h * 3).slice();
  return {...info, px, verification: x.g()};
}
