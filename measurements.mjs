// Endpoints are stored per measured file. A scene may illustrate a different
// same-resolution image, but it never changes the benchmark or its label.
export const devices = [
  {
    id: 'server', label: 'GPU server', chip: 'RTX PRO 6000 Blackwell Max-Q',
    input: '0803', scene: '0803', width: 1920, height: 1536,
    l3c: { ms: 3194.851014733333, bytes: 2664921, runs: 30 },
    ipri: { ms: 30.332106932, bytes: 2636323, runs: 30 }
  },
  {
    id: 'spark', label: 'DGX Spark', chip: 'NVIDIA GB10',
    input: '0801', scene: '0801', width: 1920, height: 1280,
    l3c: { ms: 4693.927483733333, bytes: 2945824, runs: 30 },
    ipri: { ms: 42.980512931633335, bytes: 2955339, runs: 90 }
  },
  {
    id: 'jetson', label: 'Jetson AGX', chip: 'Jetson AGX Orin 64 GB',
    input: '0801', scene: '0806', width: 1920, height: 1280,
    l3c: { ms: 9095.3702833, bytes: 2945822, runs: 30 },
    ipri: { ms: 252.1518176555889, bytes: 2955339, runs: 90 }
  },
];

export const intro = 1.10; // slow motion, both sides share a clock
export const hold = .75;
export const seconds = d => intro + (d.l3c.ms - d.ipri.ms) / 1000;
export const clock = (d,t) => t < intro ? d.ipri.ms * t / intro :
    Math.min(d.l3c.ms, d.ipri.ms + (t - intro) * 1000);
