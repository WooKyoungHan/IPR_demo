import {devices, clock, seconds, intro} from './measurements.mjs?v=3';

const $ = id => document.getElementById(id);
const video = $('clip'), player = $('player'), seek = $('timeline');
const concept = $('concept-video'), film = $('how-video');
const tabs = [...$('devices').children];
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let index = 0, actual = false, active = devices[0], inView = false;
let wantsPlay = !reduced.matches, seeking = false, animate;
let conceptInView = false, wantsConcept = !reduced.matches;
let filmInView = false, wantsFilm = !reduced.matches, suspendingFilm = false;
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
    scale*speed<.999 ? '' : scale*speed>1.001 ? Number((scale*speed).toFixed(2))+'× time' : 'Real time';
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
    const rate=m.mbps ?? samples/1000/m.ms;
    const amounts=document.querySelector('.measurements '+cls);
    amounts.querySelector('meter').setAttribute('aria-label',name+' progress');
    amounts.querySelector('b').textContent=format(rate,rate<1?4:2)+' MB/s';
    const size=amounts.querySelector('span');
    const bpsp=m.bpsp ?? (m.bytes == null ? null : m.bytes*8/samples);
    size.textContent=bpsp == null ? '—' : bpsp.toFixed(3)+' bpsp';
    size.title=m.bytes?format(m.bytes,0)+' bytes':'';
  }
  $('device-caption').textContent=d.chip+' · '+label+' · '+d.width+' × '+d.height;
  $('swap-image').hidden = !d.input || d.scene===d.input;
  $('swap-image').textContent = illustrated ? 'Show measured image' : 'Show scene '+d.scene;
  video.setAttribute('aria-label',label+' on '+d.label+'. '+
    (solo?'':ref.name+' '+rateText(ref)+', ')+model+' '+rateText(ours)+'.');
}
function render() {
  update();
  if(!video.paused) animate = requestAnimationFrame(render);
}
function icon(playing) {
  $('play').setAttribute('aria-label',playing ? 'Pause' : 'Play');
  $('play').querySelector('use').setAttribute('href',playing?'#i-pause':'#i-play');
}
// Only pauses initiated by the page should resume as the film returns to view.
function suspendFilm() {
  if(film.paused) return;
  suspendingFilm = true;
  film.pause();
}
function playConcept() {
  concept.play().catch(err=>{
    if(err.name!=='AbortError') {wantsConcept=false;reconcile();}
  });
}
function conceptLabel() {
  const action = concept.ended ? 'Replay' : concept.paused ? 'Play' : 'Pause';
  $('concept').setAttribute('aria-label',action+' IPR concept animation');
}
// A native button provides click, Enter and Space without overlaying the diagram.
$('concept').onclick = () => {
  wantsConcept = concept.paused;
  if(!wantsConcept) return concept.pause();
  video.pause();
  suspendFilm();
  playConcept();
};
concept.onplay = concept.onpause = conceptLabel;
concept.onended = () => {
  wantsConcept = false;
  conceptLabel();
  reconcile();
};
film.onplay = () => {
  wantsFilm = true;
  concept.pause();
  video.pause();
};
film.onpause = () => {
  if(!suspendingFilm) wantsFilm = false;
  suspendingFilm = false;
};
film.onended = () => {wantsFilm=false;};
function reconcile() {
  if(!conceptInView || document.hidden) concept.pause();
  if(!filmInView || document.hidden) suspendFilm();
  if(!videoURL || seeking || !inView || document.hidden || !wantsPlay || !film.paused || !concept.paused) video.pause();
  else if(video.paused) video.play().catch(err=>{
    if(err.name!=='AbortError') {icon(false);wantsPlay=false;}
  });
  // When both diagrams fit, finish the short one first. Scrolling past it
  // or starting the longer film directly gives the latter priority.
  if(document.hidden || !video.paused || !film.paused || !concept.paused) return;
  if(conceptInView && wantsConcept && !concept.ended) playConcept();
  else if(filmInView && wantsFilm && !film.ended) {
    film.play().catch(err=>{if(err.name!=='AbortError') wantsFilm=false;});
  }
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
  if(clip.protocol!=='blob:') clip.search=d.id==='watch'?'?v=3':'?v=2';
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
  if(wantsPlay) {concept.pause();suspendFilm();}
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
$('replay').onclick = ()=>{video.currentTime=0;wantsPlay=true;concept.pause();suspendFilm();reconcile();};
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
reduced.addEventListener('change',()=>{
  if(reduced.matches) {
    wantsPlay = wantsFilm = wantsConcept = false;
    concept.pause();
    suspendFilm();
    reconcile();
  }
});
const visibility = new IntersectionObserver(entries=>{
  for(const entry of entries) {
    if(entry.target===film) filmInView=entry.intersectionRatio>=.5;
    else if(entry.target===concept) conceptInView=entry.intersectionRatio>=.6;
    else inView=entry.isIntersecting;
  }
  reconcile();
},{threshold:[0,.5,.6]});
visibility.observe(player);
visibility.observe(concept);
visibility.observe(film);
choose(0,false,true);
