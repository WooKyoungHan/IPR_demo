// Single-file, local preview. No network, dependency manager or web server required.
// Static hosting should use index.html so browsers can stream just the selected assets.
import {readFileSync, readdirSync, writeFileSync, mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('../',import.meta.url));
const target = resolve(process.argv[2]||root+'../ipr-demo-preview/IPR.html');
mkdirSync(dirname(target),{recursive:true});
const text = path=>readFileSync(root+path,'utf8');
const b64 = path=>readFileSync(root+path,'base64');
const inline = (path,mime)=>'data:'+mime+';base64,'+b64(path);
const local = (src,match,replacement)=>{
  if(!src.includes(match))throw new Error('Update offline path for '+match);
  return src.replaceAll(match,()=>replacement);
};
let html=text('index.html').replace(/^.*(?:rel="preload"|<script type="module").+$/gm,'');
let style=text('style.css');
for(const type of ['inter','manrope']){
  const path='assets/fonts/'+type;
  style=local(style,path+'.woff2',inline(path+'.woff2','font/woff2'));
  style+='\n/* '+text(path+'-LICENSE.txt')+' */';
}
html=local(html,'<link rel="stylesheet" href="style.css?v=5">','<style>'+style+'</style>');
html=local(html,'assets/mark.svg',inline('assets/mark.svg','image/svg+xml'));
html=local(html,'assets/figures/deployment.png',inline('assets/figures/deployment.png','image/png'));
html=html.replace(/(poster|src)="(assets\/media\/[^"]+)"/g,'data-$1="$2"');
for (const file of readdirSync(root+'assets/devices')) {
  const path='assets/devices/'+file;
  html=local(html,path,inline(path,'image/svg+xml'));
}
const downloads=['submission/ipri_viewer.html'];
for(const file of downloads){
  html=local(html,'href="'+file+'"','data-file="'+file+'"');
}
const types={webp:'image/webp',mp4:'video/mp4',html:'text/html',wasm:'application/wasm'};
const assets=[...downloads,'submission/viewer.wasm','codec/iprl.wasm','codec/div2k-a32.lnr3'];
for(const dir of ['assets/media','submission/samples']){
  for(const f of readdirSync(root+dir)) assets.push(dir+'/'+f);
}
const tags=assets.map(path=>'<script type="application/octet-stream" id="'+path+'" data-mime="'+(types[path.split('.').pop()]||'application/octet-stream')+'">'+b64(path)+'</script>').join('\n');
function loadAsset(path){
  const node=document.getElementById(path);
  if(!node.dataset.src){
    const encoded=node.textContent;
    const binary=Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) : (()=>{
      const decoded=atob(encoded), bytes=new Uint8Array(decoded.length);
      for(let i=0;i<decoded.length;i++) bytes[i]=decoded.charCodeAt(i);
      return bytes;
    })();
    node.binary=new Blob([binary],{type:node.dataset.mime});
    node.dataset.src=URL.createObjectURL(node.binary);
    node.textContent='';
  }
  return node.dataset.src;
}
function bindLinks(){
  for(const video of document.querySelectorAll('video[data-src]')){
    video.poster=loadAsset(video.dataset.poster);
    video.src=loadAsset(video.dataset.src);
  }
  for(const link of document.querySelectorAll('[data-file]')){
    if(link.hasAttribute('download')) link.download=link.dataset.file.split('/').pop();
    link.href=loadAsset(link.dataset.file);
  }
}
const source=path=>text(path).replace(/^export /gm,'');
const codec=local(source('codec/iprl.js'),'fetch(new URL(name, import.meta.url))','new Response(assets[name])');
const portable=local(local(source('submission/decoder.js'),"new URL('./viewer.wasm', import.meta.url)","'viewer.wasm'"),'fetch(wasmURL)','new Response(assets[wasmURL])');
const worker='const codec=(()=>{'+codec+'\nreturn {encode,decode,ready}})();\n'+
  'const portable=(()=>{'+portable+'\nreturn {decode}})();\n'+text('worker.js').replace(/^import .*$/gm,'');
// file: pages have opaque origins. Use a classic worker with structured-cloned
// Blobs, so the worker never resolves another module or fetches a file URL.
const workerBoot='let assets;\n';
const boot='const packaged = path=>{loadAsset(path);return document.getElementById(path).binary;};\n'+
  'const files={"viewer.wasm":packaged("submission/viewer.wasm"),"iprl.wasm":packaged("codec/iprl.wasm"),"div2k-a32.lnr3":packaged("codec/div2k-a32.lnr3")};\n'+
  'const workerPath=URL.createObjectURL(new Blob(['+JSON.stringify(workerBoot+local(worker,'self.onmessage = async ({data}) => {','self.onmessage = async ({data}) => {assets=data.assets;'))+'],{type:"text/javascript"}));\n';
let main=text('comparison.js').replace(/^import .*$/gm,'');
for(const ext of ['mp4','webp']) main=local(main,"asset+'."+ext+"'","loadAsset(asset+'."+ext+"')");
let lab=local(text('demo.js'),"new URL('./worker.js',import.meta.url),{type:'module'}",'workerPath');
lab=local(lab,'worker.postMessage(payload,','worker.postMessage({...payload,assets:files},');
lab=local(lab,"new URL('./submission/samples/'+name,import.meta.url)","loadAsset('submission/samples/'+name)");
lab=local(lab,'The 7 MB shared table is downloaded once','The 7 MB shared table is bundled here');
const js=loadAsset.toString()+'\n('+bindLinks.toString()+')();\n'+boot+
  '(()=>{'+source('measurements.mjs')+main+'})();\n(()=>{'+text('figures.js')+'})();\n(()=>{'+lab+'})();';
html=local(html,'</body>',tags+'\n<script type="module">'+js+'</script>\n</body>');
writeFileSync(target,html);
console.log(target,html.length);
