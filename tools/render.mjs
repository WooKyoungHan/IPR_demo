// Regenerate the synchronized visualizations with Node, a C compiler and FFmpeg.
// node tools/render.mjs /path/to/DIV2K_valid_HR
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync,openSync,closeSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import {clock, intro, seconds, hold, devices} from '../measurements.mjs';
const input=resolve(process.argv[2]);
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
  const {width:w,height:h}=d, pw=w/2, ph=h/2;
  const name=join(root,'assets/media/'+d.id+(d.scene===scene?'':'-input'));
  const data=ff(['-i',join(input,scene+'.png'),'-vf','crop='+w+':'+h+':0:0','-pix_fmt','rgb24','-f','rawvideo','-'],null);
  const planes=run(join(folder,'planes'),[w,h,({'0803':-332,'0801':-325})[scene]||0].map(String),data);
  const frames=ff([...raw(w,h),'-i','-','-vf','scale=iw/2:ih/2:flags=lanczos','-pix_fmt','rgb24','-f','rawvideo','-'],planes);
  const n=pw*ph*3, k=frames.length/n, gray=Buffer.alloc(n);
  gray.fill(Buffer.from([158,167,178]));
  if (!Number.isInteger(k)) throw new Error('bad plane count');
  const image=frames.subarray(-n);
  function frame(t) {
    const elapsed=clock(d,t);
    const out=Buffer.allocUnsafe(2*n);
    const stop=Math.round(elapsed/d.l3c.ms*ph);
    const q=Math.min(k,Math.floor(k*Math.max(0,(t-.10)/(intro-.10))));
    const right=q?frames.subarray((q-1)*n,q*n):gray;
    for(let y=0;y<ph;y++){
      const p=3*y*pw;
      (y<stop ? image : gray).copy(out,2*p,p,p+3*pw);
      right.copy(out,2*p+3*pw,p,p+3*pw);
    }
    return out;
  }
  ff([...raw(w,ph),'-i','-','-frames:v','1','-quality','91',name+'.webp'],frame(intro+d.l3c.ms*.00052));
  const fps=30;
  const encoder=spawn(tool,[...opts,...raw(w,ph),'-framerate',String(fps),'-i','-','-an','-c:v','libx264',
    '-threads','4','-preset','fast','-crf','18','-pix_fmt','yuv420p','-g','30','-movflags','+faststart',name+'.mp4'],{stdio:['pipe','ignore','inherit']});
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
    await render(d,d.scene);
    if(d.input!==d.scene) await render(d,d.input);
  }
} finally {rmSync(folder,{force:true,recursive:true});}
