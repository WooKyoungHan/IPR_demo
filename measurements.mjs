// Durations are milliseconds for RGB8. Keep measured, estimated and
// dataset-average endpoints separate, even when a new scene is selected.
const crop = { input:'0801', width:1920, height:1280 };
const b4 = ms => ({ ms, bytes:2957746, runs:90 });
const projected = mbps => ({ ms:crop.width*crop.height*3/1000/mbps, mbps, estimated:true });
export const devices = [
  {
    id:'server', label:'GPU server', chip:'RTX PRO 6000 Blackwell Max-Q',
    input:'0803', scene:'0803', width:1920, height:1536,
    baseline:{ name:'L3C', ms:3194.851014733333, bytes:2664921, runs:30 },
    ours:{ ms:30.332106932, bytes:2636323, runs:30 }
  },
  {
    ...crop, id:'spark', label:'DGX Spark', chip:'NVIDIA GB10', scene:'0801',
    baseline:{ name:'L3C', ms:4693.927483733333, bytes:2945824, runs:30 },
    ours:{ ms:42.980512931633335, bytes:2955339, runs:90 }
  },
  {
    ...crop, id:'jetson', label:'Jetson AGX', chip:'Jetson AGX Orin 64 GB', scene:'0806',
    baseline:{ name:'L3C', ms:9095.3702833, bytes:2945822, runs:30 },
    ours:{ ms:252.1518176555889, bytes:2955339, runs:90 }
  },
  {
    ...crop, id:'mac', label:'MacBook Air', chip:'Apple M3 · macOS', scene:'0808',
    baseline:{ name:'FSAR', ...projected(15.07) },
    ours:b4(301.35218887856666), stretch:8
  },
  {
    ...crop, id:'iphone', label:'iPhone 13 Pro', chip:'A15 Bionic · iOS', scene:'0814',
    baseline:{ name:'OmniZip-S', ...projected(0.1053) },
    ours:b4(860.1798666623), tailSpeed:10
  },
  {
    ...crop, id:'pi', label:'Raspberry Pi 5', chip:'Broadcom BCM2712 · 4 GB', scene:'0805',
    baseline:{ name:'FSAR', ...projected(3.055) },
    ours:b4(1726.7985564888888), stretch:1.6
  },
  {
    id:'watch', label:'Apple Watch', chip:'Apple Watch SE 2 · S8', scene:'03',
    dataset:'Kodak24', width:256, height:256, stretch:100,
    baseline:{ name:'PNG', ms:196.608/20.1236, bpsp:3.8780, runs:24 },
    ours:{ name:'IPR-L', ms:47, bpsp:2.9730, runs:24 }
  },
];
export const intro=1.10, hold=.75;
export const last = d => Math.max(d.baseline.ms,d.ours.ms);
export const seconds = d => d.stretch ? last(d)*d.stretch/1000 :
  intro+(last(d)-d.ours.ms)/1000/(d.tailSpeed||1);
export function clock(d,t) {
  if(t>=seconds(d)) return last(d);
  if(d.stretch) return t*1000/d.stretch;
  return t<intro ? d.ours.ms*t/intro : d.ours.ms+(t-intro)*1000*(d.tailSpeed||1);
}
