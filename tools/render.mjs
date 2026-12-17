// Regenerate the synchronized visualizations with Node, a C compiler and FFmpeg.
// node tools/render.mjs /path/to/DIV2K_valid_HR /path/to/kodak [device ...]
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync,openSync,closeSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import {clock, intro, seconds, hold, devices} from '../measurements.mjs';
const input=resolve(process.argv[2]);
const kodak=resolve(process.argv[3]);
const selected=process.argv.slice(4);
const root=fileURLToPath(new URL('../',import.meta.url));
const folder=mkdtempSync(join(tmpdir(),'ipr-frames-'));
const run=(bin,args,input) => {
  const src=join(folder,'source'), dst=join(folder,'output');
  if(input) writeFileSync(src,input);
  const stdin=input?openSync(src,'r'):'ignore', stdout=openSync(dst,'w');
  const p=spawnSync(bin,args,{stdio:[stdin,stdout,'inherit'],timeout:90000});
  closeSync(stdout);
  if(input) closeSync(stdin);
  if(p.status!==0) throw p.error ?? new Error(bin+' stopped');
  return readFileSync(dst);
};
const tool=process.env.FFMPEG || 'ffmpeg';
const opts=['-loglevel','error','-y','-threads','3','-filter_threads','2'];
const ff=(args,data) => run(tool,[...opts,...args],data);
const raw=(w,h)=>['-f','rawvideo','-s',w+'x'+h,'-pix_fmt','rgb24'];
async function render(d, scene){
  const {width:w,height:h}=d, watch=d.id==='watch', pw=watch?w:w/2, ph=watch?h:h/2;
  const name=join(root,'assets/media/'+d.id+(d.scene===scene?'':'-input'));
  const file=watch?join(kodak,'kodim'+scene+'.png'):join(input,scene+'.png');
  const filter=watch?'crop=512:512,scale=256:256:flags=bicubic:param0=1:param1=0':'crop='+w+':'+h+':0:0';
  const data=ff(['-i',file,'-vf',filter,'-pix_fmt','rgb24','-f','rawvideo','-'],null);
  const planes=run(join(folder,'planes'),[w,h,watch?-604:({'0803':-332,'0801':-325})[scene]||0].map(String),data);
  const frames=watch?planes:ff([...raw(w,h),'-i','-','-vf','scale=iw/2:ih/2:flags=lanczos','-pix_fmt','rgb24','-f','rawvideo','-'],planes);
  const n=pw*ph*3, k=frames.length/n, gray=Buffer.alloc(n);
  gray.fill(Buffer.from([158,167,178]));
  if (!Number.isInteger(k)) throw new Error('bad plane count');
  const image=frames.subarray(-n);
  function frame(t) {
    const elapsed=clock(d,t);
    const out=Buffer.allocUnsafe(2*n);
    const stop=Math.min(ph,Math.round(elapsed/d.baseline.ms*ph));
    const fraction=d.stretch ? elapsed/d.ours.ms : (t-.10)/(intro-.10);
    const q=Math.min(k,Math.floor(k*Math.max(0,fraction)+1e-8));
    const right=q?frames.subarray((q-1)*n,q*n):gray;
    for(let y=0;y<ph;y++){
      const p=3*y*pw;
      (y<stop ? image : gray).copy(out,2*p,p,p+3*pw);
      right.copy(out,2*p+3*pw,p,p+3*pw);
    }
    return out;
  }
  ff([...raw(pw*2,ph),'-i','-','-frames:v','1','-quality','91',name+'.webp'],frame(d.stretch?seconds(d)*.82:(intro+seconds(d))*.5));
  const fps=30;
  const encoder=spawn(tool,[...opts,...raw(pw*2,ph),'-framerate',String(fps),'-i','-','-an','-c:v','libx264',
    '-threads','4','-preset','fast','-crf','18','-pix_fmt','yuv420p','-g','60','-movflags','+faststart',name+'.mp4'],{stdio:['pipe','ignore','inherit']});
  const done=once(encoder,'close');
  for(let i=0;i<Math.ceil((seconds(d)+hold)*fps);i++){
    if(!encoder.stdin.write(frame(i/fps))) await once(encoder.stdin,'drain');
  }
  encoder.stdin.end();
  if ((await done)[0]) throw new Error('video encode failed');
  console.log(name);
}
try {
  run('cc',['-std=c11','-O3',join(root,'tools/planes.c'),'-o',join(folder,'planes'),'-lm']);
  for(const d of devices){
    if(selected.length && !selected.includes(d.id)) continue;
    await render(d,d.scene);
    if(d.input && d.input!==d.scene) await render(d,d.input);
  }
} finally {rmSync(folder,{force:true,recursive:true});}
