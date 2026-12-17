const $ = id=>document.getElementById(id);
const sample = $('samples'), canvas = $('picture'), message = $('message');
let mode='decode', job=0, worker, abort, timeout, url, last, autoLoad=true;
const size = n=>n>=1e6 ? (n/1e6).toFixed(2)+' MB' : (n/1000).toFixed(1)+' kB';
const samplePath = name=>new URL('./submission/samples/'+name,import.meta.url);
const description = {
  decode:'Open the original demo samples or a file saved here. The decoder checks the RGB digest stored in the file.',
  encode:'Use an opaque RGB image up to 16 MP. Lossless verification covers browser-decoded RGB8 pixels. The 7 MB shared table is downloaded once and excluded from the .iprl file.'
};
function stop() {
  job++; worker?.terminate(); worker=null; abort?.abort(); clearTimeout(timeout);
}
function clear() {
  stop();
  if(url) URL.revokeObjectURL(url);
  last=url=null;
  $('get-file').removeAttribute('href');
  $('summary').hidden=canvas.hidden=true;
  canvas.width=canvas.height=1;
}
function show(text,type=''){
  message.textContent=text;
  message.className=type;
  message.hidden=false;
}
function fail(error){
  clear();
  show(error.message||'The file could not be read. Try another image.','error');
}
function paint({pixels,width,height,bits}) {
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false});
  const image=ctx.createImageData(width,height);
  const dest=image.data, shift=bits-8;
  for(let p=0,j=0;p<pixels.length;p+=3,j+=4){
    dest[j]=pixels[p]>>shift;
    dest[j+1]=pixels[p+1]>>shift;
    dest[j+2]=pixels[p+2]>>shift;
    dest[j+3]=255;
  }
  ctx.putImageData(image,0,0);
  canvas.hidden=false;
}
function display(name,data) {
  const {file,width,height,bits,method,verification}=data;
  if(mode==='decode') $('demo-focus').textContent=method==='IPR-L'?'Shared-table decoding':'Self-contained decoding';
  message.hidden=true;
  paint(data);
  const bytes=file.byteLength, raw=width*height*3*(bits/8);
  $('filename').textContent=name;
  $('dimensions').textContent = method+' · '+width+' × '+height+' · RGB'+bits+
      (bits===16?' · 8-bit preview, 16-bit verification':'');
  const badge=$('verified');
  badge.textContent=verification===1 ? (mode==='encode'?'RGB identical':'SHA-256 verified') :
    verification===0 ? 'FAIL · SHA-256 mismatch' : 'NOT CHECKED · No digest';
  badge.dataset.status=verification;
  $('size').textContent=size(bytes);
  $('size').title=bytes.toLocaleString('en-US')+' bytes';
  $('rate').textContent=(bytes*8/(width*height*3)).toFixed(3)+' bpsp';
  $('factor').textContent=(raw/bytes).toFixed(2)+'×';
  $('get-file').querySelector('span').textContent='Download '+({'IPR-I':'.ipri','IPR-L + MDL':'.iprt','IPR-L':'.iprl'})[method];
  $('get-file').href=url=URL.createObjectURL(new Blob([file],{type:'application/octet-stream'}));
  $('get-file').download=name;
  $('get-rgb').textContent=bits===16?'Save 16-bit PPM':'Save PNG';
  $('get-rgb').hidden=$('get-file').hidden=verification===0;
  $('summary').hidden=false;
  last={name:name.replace(/\.[^.]+$/,''),pixels:bits===16?data.pixels:null,width,height};
}
function download(blob,name){
  const a=document.createElement('a');
  a.download=name;a.href=URL.createObjectURL(blob);a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
$('get-rgb').onclick=()=>{
  if(!last)return;
  const {pixels,width,height,name}=last;
  if(pixels) {
    // P6 stores high-precision samples most significant byte first.
    const bytes=new Uint8Array(pixels.length*2);
    for(let i=0;i<pixels.length;i++){bytes[2*i]=pixels[i]>>8;bytes[2*i+1]=pixels[i]&255;}
    download(new Blob(['P6\n'+width+' '+height+'\n65535\n',bytes]),name+'.ppm');
  } else canvas.toBlob(blob=>blob ? download(blob,name+'.png') : fail(Error('PNG export failed.')),'image/png');
};

async function readPhoto(file) {
  const b=new Uint8Array(await file.slice(0,32).arrayBuffer());
  const png=b[0]===137 && b[1]===80 && b[2]===78 && b[3]===71;
  const jpeg=b[0]===255 && b[1]===216 && b[2]===255;
  const webp=String.fromCharCode(...b.subarray(8,12))==='WEBP';
  if(!png && !jpeg && !webp) throw Error('Choose a PNG, JPEG or WebP image.');
  if(png && b[24]===16) throw Error('16-bit PNG encoding is unavailable. Select an RGB8 image.');
  const image=new Image(), location=URL.createObjectURL(file);
  try {
    image.src=location;
    await image.decode();
    const width=image.naturalWidth,height=image.naturalHeight;
    if(!width || !height || width>16384 || height>16384 || width*height>16777216)
      throw Error('Choose an image up to 16 MP, with each side at most 16,384 pixels.');
    const source=document.createElement('canvas');
    source.width=width;source.height=height;
    const ctx=source.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0);
    const data=ctx.getImageData(0,0,width,height).data;
    source.width=source.height=1;
    const pixels=new Uint8Array(width*height*3);
    for(let i=0,j=0;i<data.length;i+=4,j+=3){
      if(data[i+3]!==255) throw Error('Transparency is unsupported. Choose an opaque RGB image.');
      pixels[j]=data[i];pixels[j+1]=data[i+1];pixels[j+2]=data[i+2];
    }
    return {pixels,width,height};
  } finally { URL.revokeObjectURL(location); }
}
async function run(file=null) {
  autoLoad=false;
  clear();
  const token=job;
  const encode=mode==='encode';
  if(file&&!encode) sample.value='';
  if(!file&&!sample.value) sample.value='kodak_21.ipri';
  let name=file?.name || (encode?'kodak_21.ipri':sample.value);
  show(encode?'Preparing IPR-L…':'Decoding the file…','working');
  const payload={mode};
  try {
    if(file && file.size>128*1024*1024) throw Error('Choose a file of 128 MiB or less.');
    if(file && encode) Object.assign(payload,await readPhoto(file));
    else {
      if(!file) {
        abort=new AbortController();
        const response=await fetch(samplePath(name),{signal:abort.signal});
        if(!response.ok)throw Error('Sample unavailable. Try another sample.');
        payload.file=new Uint8Array(await response.arrayBuffer());
      } else payload.file=new Uint8Array(await file.arrayBuffer());
    }
    if(token!==job) return;
    if(encode) name=name.replace(/\.[^.]+$/,'')+'.iprl';
    worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
    timeout=setTimeout(()=>fail(Error('Processing took too long. Please try a smaller file.')),120000);
    worker.onerror=()=>{if(token===job)fail(Error('The browser could not start the local codec. Reload over HTTP or HTTPS.'));};
    worker.onmessage=({data})=>{
      if(token!==job) return;
      if(data.status) return show(data.status,'working');
      stop();
      if(data.error) return fail(Error(data.error));
      try {display(name,data);} catch(e) {fail(e);}
    };
    worker.postMessage(payload,[(payload.file||payload.pixels).buffer]);
  } catch(e) {if(token===job)fail(e);}
}
function selectMode(next) {
  const isEncode=next==='encode';
  mode=next;
  $('demo-focus').textContent=isEncode?'On-device encoding':'Self-contained decoding';
  clear();
  $('decode').setAttribute('aria-pressed',!isEncode);
  $('encode').setAttribute('aria-pressed',isEncode);
  $('example-choice').hidden=isEncode;
  $('use-example').hidden=$('encoder-copy').hidden=!isEncode;
  $('file').accept=isEncode?'image/jpeg,image/png,image/webp':'.ipri,.iprt,.iprl';
  $('drop-text').textContent=isEncode?'Drop an image or browse':'Drop a file or browse';
  $('formats').textContent=isEncode?'PNG · JPEG · WebP':'.ipri · .iprt · .iprl';
  $('description').textContent=description[mode];
  if(isEncode) show('Your verified reconstruction will appear here.');
  else if(!autoLoad)run();
}
$('decode').onclick=()=>{autoLoad=false;selectMode('decode');};
$('encode').onclick=()=>{autoLoad=false;selectMode('encode');};
$('use-example').onclick=sample.onchange=()=>run();
$('dropzone').onclick=()=>$('file').click();
$('file').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file) run(file);};
const zone=$('dropzone');
zone.ondragover=e=>{e.preventDefault();zone.classList.add('active');};
zone.ondragleave=()=>zone.classList.remove('active');
zone.ondrop=e=>{
  e.preventDefault();zone.classList.remove('active');
  if(e.dataTransfer.files.length)run(e.dataTransfer.files[0]);
};
selectMode(mode);
const start=new IntersectionObserver(([entry])=>{
  if(!entry.isIntersecting)return;
  start.disconnect();
  if(autoLoad) run();
},{rootMargin:'150px'});
start.observe($('demo'));
