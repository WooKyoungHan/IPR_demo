import {devices, clock, seconds, intro} from './measurements.mjs';

const $ = id => document.getElementById(id);
const video = $('clip'), player = $('player'), seek = $('timeline');
const tabs = [...$('devices').children];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let index = 0, actual = false, active = devices[0], inView = true;
let wantsPlay = !reduced.matches, seeking = false, animate;
let download, videoURL;
const format = (n, places) => n.toLocaleString('en-US',{minimumFractionDigits: places,maximumFractionDigits: places});

function update(t = video.currentTime) {
  const elapsed = clock(active,t);
  $('timer').textContent = (elapsed/1000).toFixed(3) + ' s';
  $('timer').title = t < intro ? 'Elapsed decode time (slow motion)' : 'Elapsed decode time';
  $('phase').textContent = t < intro ? 'Slow motion' : (t >= seconds(active) ? 'Complete' : 'Decoding');
  const progress = Math.min(t / seconds(active),1);
  if (!seeking) seek.value = Math.round(progress * 10000);
  seek.setAttribute('aria-valuetext',format(elapsed,1) + ' ms');
  player.style.setProperty('--progress',seek.value/100+'%');
  for (const [i,m] of document.querySelectorAll('meter').entries()) {
    m.value = Math.min(elapsed/(i ? active.ipri.ms : active.l3c.ms),1);
  }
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
  const d = active, mp = d.width*d.height*3;
  const illustrated = !actual && d.input!==d.scene;
  const scene = illustrated ? d.scene : d.input;
  const asset = 'assets/media/'+d.id+(d.input!==d.scene && actual ? '-input':'');
  tabs.forEach((el,j)=>el.setAttribute('aria-pressed',j===index));
  $('slide-index').textContent = '0'+(index+1)+' / 0'+devices.length;
  $('ratio').textContent = (d.l3c.ms/d.ipri.ms).toFixed(1)+'× faster';
  for(const [key,cls] of [['ipri','.ours'],['l3c','.baseline']]) {
    const m = d[key], rate = mp/1000/m.ms;
    document.querySelector('.names '+cls+' .duration').textContent = format(m.ms,m.ms>=1000?1:2)+' ms';
    document.querySelector('.measurements '+cls+' b').textContent = format(rate,2)+' MB/s';
    const size = document.querySelector('.measurements '+cls+' span');
    size.textContent = (m.bytes*8/mp).toFixed(3)+' bpsp';
    size.title = format(m.bytes,0)+' bytes';
  }
  $('device-caption').textContent = d.chip+' · DIV2K '+scene+' · '+d.width+' × '+d.height;
  $('swap-image').hidden = d.scene===d.input;
  $('swap-image').textContent = illustrated ? 'Show measured image' : 'Show scene 0806';
  $('scene-note').textContent = illustrated ? 'DIV2K 0806 illustrates playback. All measurements on this slide use DIV2K 0801 at the same resolution.' : '';
  $('method').textContent = 'Mean time to decode DIV2K '+d.input+' from a compressed file to RGB after warm-up. L3C used '+d.l3c.runs+' runs and IPR-I used '+d.ipri.runs+'. Model loading and start-up are excluded. IPR-I includes per-image probability table construction.';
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
  video.parentElement.style.aspectRatio = (d.width*2)+' / '+d.height;
  video.poster = asset+'.webp';
  $('direct-clip').href = $('clip-link').href = asset+'.mp4';
  video.setAttribute('aria-label', 'DIV2K '+scene+'. On '+d.label+', L3C finishes in '+d.l3c.ms.toFixed(1)+' ms and IPR-I in '+d.ipri.ms.toFixed(2)+' ms. Measurements use DIV2K '+d.input+'.');
  if(!initial) wantsPlay = !reduced.matches;
  update(0);
  // A local object URL also permits arbitrary seeking on static servers
  // that return HTTP 200 for Range requests.
  seek.disabled=true;
  try {
    const response=await fetch(asset+'.mp4',{signal:request.signal});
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
video.onseeked = () => update();
video.onerror = () => {if(videoURL){$('play-error').hidden=false;icon(false);}};
video.onloadedmetadata = () => {
  seek.disabled=false;
  video.playbackRate=Number($('speed').value);
  if(!wantsPlay && !video.currentTime) video.currentTime=intro+active.l3c.ms*.00052;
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
