import {devices, clock, seconds, intro} from './measurements.mjs';

const $ = id => document.getElementById(id);
const video = $('clip'), player = $('player'), seek = $('timeline');
const tabs = [...$('devices').children];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let index = 0, actual = false, active = devices[0], inView = true;
let wantsPlay = !reduced.matches, seeking = false, animate;
let download, videoURL;
const format = (n, places) => n.toLocaleString('en-US',{minimumFractionDigits: places,maximumFractionDigits: places});

const movie = video.parentElement;
const screens = movie.querySelector('.shells');
const displays = Array.from(screens.querySelectorAll('canvas'),c=>c.getContext('2d',{alpha:false}));
let drawn = -1;

function showFrame(source) {
  if(screens.hidden) return;
  const width = (source.videoWidth || source.naturalWidth)/(active.baseline?2:1);
  const height = source.videoHeight || source.naturalHeight;
  if(!width || !height) return;
  const panels=active.baseline ? displays : [displays[1]];
  panels.forEach((ctx,i)=>{
    if(ctx.canvas.width!==width || ctx.canvas.height!==height) {
      ctx.canvas.width=width;
      ctx.canvas.height=height;
    }
    ctx.drawImage(source,i*width,0,width,height,0,0,width,height);
  });
}
function update(t = video.currentTime) {
  const elapsed = clock(active,t);
  const speed = Number($('speed').value);
  const scale = active.stretch ? 1/active.stretch :
    (t<intro ? active.ours.ms/1000/intro : active.tailSpeed || 1);
  $('timer').textContent = active.id==='watch' ? elapsed.toFixed(1)+' ms' : (elapsed/1000).toFixed(3)+' s';
  $('timer').title = 'Elapsed decode time';
  $('phase').textContent = t>=seconds(active)?'Complete' :
    scale*speed<.999 ? 'Slow motion' : scale*speed>1.001 ? Number((scale*speed).toFixed(2))+'× time' : 'Real time';
  const progress = Math.min(t / seconds(active),1);
  if (!seeking) seek.value = Math.round(progress * 10000);
  seek.setAttribute('aria-valuetext',format(elapsed,1) + ' ms');
  player.style.setProperty('--progress',seek.value/100+'%');
  if(active.baseline) document.querySelector('.baseline meter').value = Math.min(elapsed/active.baseline.ms,1);
  document.querySelector('.ours meter').value = Math.min(elapsed/active.ours.ms,1);
  const frame = active.baseline ? Math.floor(t*30) : Math.round(t*1000);
  if (!screens.hidden && video.readyState>=2 && !video.seeking && drawn!==frame) {
    showFrame(video);
    drawn=frame;
  }
}

function present(d, illustrated, scene) {
  const ref=d.baseline, ours=d.ours, model=ours.name||'IPR-I';
  const solo=!ref;
  player.classList.toggle('solo',solo);
  seek.setAttribute('aria-label',solo?'Seek IPR-L decoding':'Seek comparison');
  $('direct-clip').textContent=solo?'Download the IPR-L clip':'Download the comparison clip';
  const samples=d.width*d.height*3;
  const ratio = solo ? '' :
    (ref.estimated?'≈ ':'')+(ref.ms/ours.ms).toFixed(1)+'× faster';
  const rateText = m => format(m.ms,m.ms>=1000?1:2)+' ms';
  const label = solo ? 'Kodak '+scene : 'DIV2K '+scene;
  document.querySelector('.baseline h2').textContent=ref?.name || '';
  $('ipr-name').textContent=model;
  $('ratio').textContent=ratio;
  $('ratio').hidden=solo;
  for(const [m,cls,name] of [[ours,'.ours',model],[ref,'.baseline',ref?.name]]) {
    const duration=document.querySelector('.names '+cls+' .duration');
    if(!m) {
      duration.textContent='';
      document.querySelector('.measurements '+cls+' b').textContent='';
      document.querySelector('.measurements '+cls+' span').textContent='';
      continue;
    }
    duration.textContent=rateText(m);
    if(m.estimated) {
      const estimate=document.createElement('em');
      estimate.textContent='Est. ';
      duration.prepend(estimate);
    }
    const rate=m.mbps ?? samples/1000/m.ms;
    const amounts=document.querySelector('.measurements '+cls);
    amounts.querySelector('meter').setAttribute('aria-label',name+' progress');
    amounts.querySelector('b').textContent=format(rate,rate<1?4:2)+' MB/s';
    const size=amounts.querySelector('span');
    size.textContent=m.estimated?'Table 1 estimate':(m.bpsp ?? m.bytes*8/samples).toFixed(3)+' bpsp';
    size.title=m.bytes?format(m.bytes,0)+' bytes':'';
  }
  $('device-caption').textContent=d.chip+' · '+label+' · '+d.width+' × '+d.height;
  $('swap-image').hidden = !d.input || d.scene===d.input;
  $('swap-image').textContent = illustrated ? 'Show measured image' : 'Show scene '+d.scene;
  let note=illustrated ? label+' illustrates playback. ' : '';
  let method, timing;
  if(solo){
    note='IPR-L decodes a 256 × 256 image in 47 ms on average across Kodak24.';
    method='The Apple Watch SE 2 uses two CPU threads and a preinstalled lookup table. Results are averages over 24 center-cropped Kodak images resized to 256 × 256 after warm-up.';
  } else if(ref.estimated){
    const fsar=ref.name==='FSAR';
    note+='IPR-I was measured on DIV2K 0801. '+(fsar ? 'FSAR uses the adjusted throughput in Table 1.' : 'OmniZip-S time is projected from Kodak 01 throughput.');
    method='IPR-I is the mean of 90 CPU file-to-RGB decodes of the B4 stream. '+
      (fsar ? 'FSAR uses a dummy-weight run adjusted to the published compressed size, assuming latency scales with file length. This favors FSAR.' :
      'The OmniZip-S estimate combines model and coder times on Kodak 01 and scales them to the DIV2K crop by raw byte count.')+
      ' The estimated time divides the 7.3728 MB input by the reference throughput. No reference file size is inferred.';
  } else {
    if(illustrated) note+='Measurements use DIV2K '+d.input+' at the same resolution.';
    method='Mean time to decode DIV2K '+d.input+' from a compressed file to RGB after warm-up. L3C used '+ref.runs+' runs and IPR-I used '+ours.runs+'. Model loading and start-up are excluded. IPR-I includes per-image probability table construction.';
  }
  timing=d.stretch?'Both sides play '+d.stretch+'× slower than real time at the default speed.' :
    'Playback slows until IPR-I finishes, then switches to '+(d.tailSpeed?d.tailSpeed+'× speed':'real time')+' at the default setting.';
  $('scene-note').textContent=note;
  $('method').textContent=method;
  $('playback-note').textContent=solo ?
    'At 1×, the bit-plane animation reaches the full image at 47 ms. Drag the timeline to inspect individual stages.' :
    'The row reveal and bit-plane previews illustrate progress on a shared clock. '+timing+' The timer shows elapsed decoding time.';
  video.setAttribute('aria-label',solo ? label+' on '+d.label+'. '+note :
    label+'. On '+d.label+', '+ref.name+' '+(ref.estimated?'estimated at ':'takes ')+rateText(ref)+' and '+model+' takes '+rateText(ours)+'. '+note);
}
function render() {
  update();
  if(!video.paused) animate = requestAnimationFrame(render);
}
function icon(playing) {
  $('play').setAttribute('aria-label',playing ? 'Pause' : 'Play');
  $('play').querySelector('use').setAttribute('href',playing?'#i-pause':'#i-play');
}
function reconcile() {
  if(!videoURL) return;
  if (seeking || !inView || document.hidden || !wantsPlay) return video.pause();
  video.play().catch(err=>{
    if(err.name!=='AbortError') {icon(false);wantsPlay=false;}
  });
}
async function choose(i, showInput=false, initial=false) {
  index = (i+devices.length)%devices.length;
  actual = showInput;
  active = devices[index];
  const d = active;
  const illustrated = Boolean(d.input && !actual && d.input!==d.scene);
  const scene = illustrated || !d.input ? d.scene : d.input;
  const asset = 'assets/media/'+(d.clip||d.id)+(d.input && d.input!==d.scene && actual ? '-input':'');
  tabs.forEach((el,j)=>el.setAttribute('aria-pressed',j===index));
  $('slide-index').textContent = String(index+1).padStart(2,'0')+' / '+String(devices.length).padStart(2,'0');
  present(d,illustrated,scene);
  $('play-error').hidden = true;
  download?.abort();
  const request = download = new AbortController();
  video.pause();
  video.removeAttribute('src');
  video.load();
  if(videoURL) URL.revokeObjectURL(videoURL);
  videoURL = null;
  video.loop = true;
  video.muted = true;
  const framed=['watch','mac','iphone'].includes(d.id);
  movie.classList.toggle('framed',framed);
  movie.dataset.model=d.id;
  movie.style.aspectRatio=framed?'':(d.width*2)+' / '+d.height;
  screens.hidden=!framed;
  drawn=-1;
  // Keep both panes at the same neutral start while the video loads.
  video.removeAttribute('poster');
  if(reduced.matches) video.poster=asset+'.webp';
  if(framed) {
    for(const ctx of displays) {
      ctx.canvas.width=d.width/(d.baseline?2:1);
      ctx.canvas.height=d.height/(d.baseline?2:1);
      ctx.fillStyle='#9ea7b2';
      ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
    }
    if(reduced.matches){
      const poster=new Image();
      poster.onload=()=>{if(request===download && !video.currentTime && !wantsPlay)showFrame(poster);};
      poster.src=video.poster;
    }
  }
  const clip=new URL(asset+'.mp4',document.baseURI);
  if(clip.protocol!=='blob:') clip.search='?v=2';
  $('direct-clip').href = $('clip-link').href = clip.href;
  if(!initial) wantsPlay = !reduced.matches;
  update(0);
  // A local object URL also permits arbitrary seeking on static servers
  // that return HTTP 200 for Range requests.
  seek.disabled=true;
  try {
    const response=await fetch(clip,{signal:request.signal});
    if(!response.ok) throw Error('Video unavailable');
    const blob=await response.blob();
    if(request!==download) return;
    videoURL=URL.createObjectURL(blob.slice(0,blob.size,'video/mp4'));
    video.src=videoURL;
  } catch(err) {
    if(!request.signal.aborted) $('play-error').hidden=false;
    return;
  }
  video.defaultPlaybackRate = video.playbackRate = Number($('speed').value);
  reconcile();
}
function toggle() {
  wantsPlay = video.paused;
  reconcile();
}
video.onplaying = () => {icon(true);cancelAnimationFrame(animate);render();};
video.onpause = () => {icon(false);cancelAnimationFrame(animate);};
video.onloadeddata = video.onseeked = () => {drawn=-1;update();};
video.onerror = () => {if(videoURL){$('play-error').hidden=false;icon(false);}};
video.onloadedmetadata = () => {
  seek.disabled=false;
  video.playbackRate=Number($('speed').value);
};
$('speed').onchange = e=>{video.playbackRate=Number(e.target.value);};
$('play').onclick = toggle;
$('replay').onclick = ()=>{video.currentTime=0;wantsPlay=true;reconcile();};
seek.onpointerdown = ()=>{seeking=true;video.pause();};
function finishSeek(){ if(seeking){seeking=false;reconcile();} }
seek.onpointerup = seek.onchange = seek.onpointercancel = finishSeek;
window.addEventListener('pointerup',finishSeek);
seek.oninput = ()=>{video.currentTime = seconds(active)*Number(seek.value)/10000;update();};
tabs.forEach((tab,i)=>tab.onclick=()=>choose(i));
$('next').onclick = ()=>choose(index+1);
$('prev').onclick = ()=>choose(index-1);
$('swap-image').onclick = ()=>choose(index,!actual);
$('comparison').addEventListener('keydown',e=>{
  if (e.target.matches('select, input') || e.altKey || e.ctrlKey || e.metaKey) return;
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    e.preventDefault();
    choose(index+(e.key==='ArrowLeft'?-1:1));
    if(tabs.includes(e.target)) tabs[index].focus({preventScroll:true});
  }
  if(e.key===' ' && !e.target.closest('button,a')){e.preventDefault();toggle();}
});
let contact;
$('scene').addEventListener('pointerdown',e=>{contact=[e.clientX,e.clientY];});
$('scene').addEventListener('pointerup',e=>{
  if(!contact)return;
  const dx=e.clientX-contact[0], dy=e.clientY-contact[1];
  contact=null;
  if(Math.abs(dx)>45 && Math.abs(dx)>1.3*Math.abs(dy)) choose(index+(dx>0?-1:1));
  else if(Math.abs(dx)+Math.abs(dy)<10 && e.target.closest('.movie')) toggle();
});
$('scene').onpointercancel=()=>{contact=null;};
$('info-toggle').onclick = e=>{
  $('timing').hidden=!$('timing').hidden;
  e.currentTarget.setAttribute('aria-expanded',!$('timing').hidden);
};
function fullLabel(){
  const full = Boolean(document.fullscreenElement)||player.classList.contains('enlarged');
  $('expand').setAttribute('aria-label',full?'Exit full screen':'Full screen');
}
$('expand').onclick = async()=>{
  if(document.fullscreenElement) return document.exitFullscreen();
  if(player.classList.contains('enlarged')) player.classList.remove('enlarged');
  else {
    try { await player.requestFullscreen(); }
    catch {player.classList.add('enlarged');}
  }
  fullLabel();
};
document.addEventListener('fullscreenchange',fullLabel);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){player.classList.remove('enlarged');fullLabel();}
});
document.addEventListener('visibilitychange',reconcile);
new IntersectionObserver(([entry])=>{inView=entry.isIntersecting;reconcile();}).observe(player);
choose(0,false,true);
