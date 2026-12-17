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
  const name=join(root,'assets/media/'+(d.clip||d.id)+(d.scene===scene?'':'-input'));
  const file=watch?join(kodak,'kodim'+scene+'.png'):join(input,scene+'.png');
  const filter=watch?'crop=512:512,scale=256:256:flags=bicubic:param0=1:param1=0':'crop='+w+':'+h+':0:0';
  const data=ff(['-i',file,'-vf',filter,'-pix_fmt','rgb24','-f','rawvideo','-'],null);
  const planes=run(join(folder,'planes'),[w,h,watch?-604:({'0803':-332,'0801':-325})[scene]||0].map(String),data);
  const frames=watch?planes:ff([...raw(w,h),'-i','-','-vf','scale=iw/2:ih/2:flags=lanczos','-pix_fmt','rgb24','-f','rawvideo','-'],planes);
  const n=pw*ph*3, k=frames.length/n, gray=Buffer.alloc(n);
  gray.fill(Buffer.from([158,167,178]));
  if (!Number.isInteger(k)) throw new Error('bad plane count');
  const image=frames.subarray(-n);
  if(watch) {
    // Start on gray. Present all k bit-plane prefixes in the measured interval,
    // then hold the final frame for viewing before the loop repeats.
    ff([...raw(pw,ph),'-i','-','-frames:v','1','-quality','91',name+'.webp'],image);
    const pts="settb=1/1000,setpts='if(lte(N,"+k+"),round(N*"+d.ours.ms+"/"+k+"),"+d.ours.ms+"+(N-"+k+")*40)'";
    ff([...raw(pw,ph),'-framerate','25','-i','-','-vf',pts,'-fps_mode','vfr','-enc_time_base','1:1000',
        '-c:v','libx264','-crf','15','-bf','0','-pix_fmt','yuv420p','-movflags','+faststart',name+'.mp4'],
        Buffer.concat([gray,frames,...Array(60).fill(image)]));
    return;
  }
  function frame(t) {
    const elapsed=clock(d,t);
    const out=Buffer.allocUnsafe(2*n);
    // Both decoders start at zero. Show rows of the current bit plane while
    // it is being decoded, including the first one, on the same elapsed clock.
    const stop=Math.min(ph,Math.ceil(elapsed/d.baseline.ms*ph));
    const planesDone=Math.min(k,elapsed/d.ours.ms*k);
    const q=Math.floor(planesDone);
    const partial=Math.floor((planesDone-q)*ph);
    const prefix=q?frames.subarray((q-1)*n,q*n):gray;
    const next=frames.subarray(q*n,(q+1)*n);
    for(let y=0;y<ph;y++){
      const p=3*y*pw;
      (y<stop ? image : gray).copy(out,2*p,p,p+3*pw);
      (y<partial ? next : prefix).copy(out,2*p+3*pw,p,p+3*pw);
      // The first rows can be subpixel at phone scale. Mark the moving edge.
      if(stop>0 && stop<ph && y>=stop && y<stop+4)
        out.fill(scan,2*p,2*p+3*pw);
    }
    return out;
  }
  const fps=30;
  const scan=Buffer.from([49,89,155]);
  const start=frame(0), first=frame(1/fps);
  for(const side of [0,1]){
    const offset=side*pw*3;
    if(!start.subarray(offset,offset+pw*3).equals(gray.subarray(0,pw*3)) ||
        first.subarray(offset,offset+pw*3).equals(start.subarray(offset,offset+pw*3)))
      throw new Error('Unsynchronized start on '+name);
  }
  ff([...raw(pw*2,ph),'-i','-','-frames:v','1','-quality','91',name+'.webp'],frame(d.stretch?seconds(d)*.82:(intro+seconds(d))*.5));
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
