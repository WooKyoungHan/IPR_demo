// Figure 2(a) data from make_pareto.py and classic_kodak_dials_0828.csv.
// Codec, encode MB/s, decode MB/s, Kodak bpsp, family, optional effort.
const measurements = [
  ["JPEG-LS", 63.3, 81.4, 4.36, "classic"],
  ["FLIF", 0.952, 8.878, 2.9, "classic"],
  ["ArIB-BPS", 0.339, 0.346, 2.78, "learned"],
  ["L3C", 2.847, 2.635, 3.25, "learned"],
  ["OmniZip-S", 1.02, 2.125, 3.31, "learned"],
  ["OmniZip-M", 0.483, 0.781, 3.1, "learned"],
  ["OmniZip-L", 0.208, 0.275, 2.93, "learned"],
  ["SReC", 2.725, 2.524, 3.04, "learned"],
  ["FNLIC", 0.001, 0.315, 2.88, "learned"],
  ["FSAR", 12.43, 8.65, 3.66, "learned"],
  ["IPR-I", 0.268, 447.1, 3.14, "ipr"],
  ["IPR-L", 656.5, 826.4, 3.1936803747106484, "ipr"],
  ["IPR-L+MDL", 53.2, 405.1, 3.18, "ipr"],
  ["JPEG-XL", 561.74, 274.34, 3.6418, "classic", "e1"],
  ["JPEG-XL", 97.49, 218.45, 3.4368, "classic", "e2"],
  ["JPEG-XL", 8.64, 64.11, 3.1205, "classic", "e4"],
  ["JPEG-XL", 5.08, 63.42, 3.0586, "classic", "e5"],
  ["JPEG-XL", 0.21, 55.12, 2.8654, "classic", "e10"],
  ["PNG", 48.55, 173.48, 4.6247, "classic", "L1"],
  ["PNG", 30.56, 181.48, 4.5258, "classic", "L3"],
  ["PNG", 19.96, 173.48, 4.5266, "classic", "L5"],
  ["PNG", 9.86, 176.07, 4.4678, "classic", "L7"],
  ["PNG", 6.12, 170.96, 4.457, "classic", "L9"],
  ["WebP", 77.1, 206.96, 3.4821, "classic", "z0"],
  ["WebP", 20.06, 203.39, 3.2711, "classic", "z2"],
  ["WebP", 11.02, 199.94, 3.2285, "classic", "z4"],
  ["WebP", 5.53, 199.94, 3.2031, "classic", "z6"],
  ["WebP", 5.54, 203.39, 3.2031, "classic", "z9"],
];

const plot=document.getElementById('plot'), tip=document.getElementById('point-info');
const colors={classic:'#637279',learned:'#77a1c2','IPR-I':'#224ec1','IPR-L':'#008365','IPR-L+MDL':'#cf5108'};
const points=measurements.map(([name,enc,dec,bpsp,family,setting])=>({
  name,setting,family,ratio:8/bpsp,speed:1/(1/enc+1/dec),color:colors[name]||colors[family]
}));
function svg(tag,attrs,parent=plot) {
  const n=document.createElementNS(plot.namespaceURI,tag);
  for(const [key,value] of Object.entries(attrs)) n.setAttribute(key,value);
  parent.append(n);
  return n;
}
function text(x,y,str,size,weight=450,anchor='middle',fill='#48585f',parent=plot) {
  const n=svg('text',{x,y,'font-size':size,'font-weight':weight,'text-anchor':anchor,fill},parent);
  n.textContent=str;
  return n;
}
function hideTip(){
  tip.hidden=true;
  plot.querySelector('.picked')?.classList.remove('picked');
}
function describe(p){
  const mb=p.speed<1 ? p.speed.toPrecision(3) : p.speed.toFixed(2);
  return [p.name+(p.setting?' · '+p.setting:''),p.ratio.toFixed(3)+'× compression · Kodak24',
    (p.name==='FNLIC'?'≤ ':'')+mb+' MB/s · '+(p.setting?'Kodak24':'DIV2K')].join('\n');
}
function showTip(p,g){
  hideTip();
  g.classList.add('picked');
  // Some operating points overlap even at desktop scale.
  tip.replaceChildren();
  for(const q of [p,...points.filter(q=>q!==p && Math.hypot(q.x-p.x,q.y-p.y)<9)]){
    const item=document.createElement('div');
    item.textContent=describe(q);
    tip.append(item);
  }
  tip.hidden=false;
  const r=plot.getBoundingClientRect(),x=p.x*r.width/plot.viewBox.baseVal.width,y=p.y*r.height/plot.viewBox.baseVal.height;
  tip.style.left=Math.max(0,Math.min(x-tip.offsetWidth/2,r.width-tip.offsetWidth))+'px';
  tip.style.top=(y<tip.offsetHeight+20?y+16:y-tip.offsetHeight-16)+'px';
}
function marker(parent,x,y,family,color,size) {
  if(family==='ipr'){
    const vertices=Array.from({length:10},(_,i)=>{
      const a=i*Math.PI/5, r=size*(i%2?.46:1);
      return [x+Math.sin(a)*r,y-Math.cos(a)*r].join(',');
    });
    svg('polygon',{points:vertices.join(' '),fill:color,stroke:'white','stroke-width':1.2},parent);
  }else if(family==='learned'){
    svg('rect',{x:x-size,y:y-size,width:2*size,height:2*size,rx:1,fill:color,stroke:'white','stroke-width':1},parent);
  }else svg('circle',{cx:x,cy:y,r:size,fill:color,stroke:'white','stroke-width':.8},parent);
}

function draw(width){
  hideTip();
  plot.replaceChildren();
  const W=Math.max(330,Math.round(width)),small=W<470,H=small?360:380;
  const left=small?30:37,right=W-(small?15:21),top=40,bottom=H-51;
  const X=s=>left+(Math.log10(s)+3.51)/6.6*(right-left);
  const Y=r=>top+(3.02-r)/1.41*(bottom-top);
  plot.setAttribute('viewBox','0 0 '+W+' '+H);
  const basic=small?11:12.5, tick=small?10.5:12;
  const grid=(x1,y1,x2,y2)=>svg('line',{x1,y1,x2,y2,stroke:'#dee7e6','stroke-width':1});
  for(let k=-3;k<=3;k++){
    const x=X(10**k);
    grid(x,top,x,bottom);
    text(x,bottom+18,String(10**k),tick);
  }
  for(let k=18;k<=30;k+=2){
    grid(left,Y(k/10),right,Y(k/10));
    text(left-7,Y(k/10)+4,(k/10).toFixed(1),tick,440,'end');
  }
  text(0,15,'Compression ratio ↑',basic+1,620,'start','#213336');
  text((left+right)/2,H-3,'Round-trip throughput (MB/s) →',basic+1,620,'middle','#213336');
  const keyY=small?H-115:15;
  const keyX=small?left+9:W-239;
  for(const [i,family,label] of [[0,'classic','Classic'],[1,'learned','Learned'],[2,'ipr','Ours']]){
    const x=small?keyX:keyX+i*86,y=small?keyY+18*i:keyY-4;
    marker(plot,x,y,family,colors[family]||colors['IPR-L'],i===2?8:4.5);
    text(x+11,y+4,label,basic,i===2?680:510,'start');
  }
  const wide=!small;
  // Align related operating points on their original log and linear scales.
  for(const p of points){p.x=X(p.speed);p.y=Y(p.ratio);}
  for(const name of ['JPEG-XL','PNG','WebP','OmniZip','IPR-']){
    const chain=points.filter(p=>p.name.startsWith(name)).sort((a,b)=>a.speed-b.speed);
    const ours=name==='IPR-';
    svg('polyline',{points:chain.map(p=>p.x+','+p.y).join(' '),fill:'none',
      stroke:ours?'#64968a':chain[0].color,opacity:ours?.9:.68,'stroke-width':ours?1.8:1.4,
      'stroke-dasharray':ours?'3 5':name==='OmniZip'?'2 4':'none'});
  }
  // Label each family once. Leader lines clear the dense center of the plot.
  const offsets={
    'FNLIC':[0,-12], 'ArIB-BPS':[-15,3,'end'], 'OmniZip-L':[-19,6,'end','OmniZip'],
    'FLIF':[wide?0:13,-18], 'SReC':wide?[-13,2,'end']:[-13,-5,'end'], 'L3C':[10,10,'start'],
    'JPEG-LS':[wide?8:-4,-11], 'FSAR':[wide?-15:-18,16,'end'],
    'WebP z2':[-21,27,'end'], 'JPEG-XL e1':[wide?-8:5,22,'end'], 'PNG L9':[-12,4,'end'],
    'IPR-I':[wide?-42:-26,wide?29:28,'end'],'IPR-L+MDL':[wide?-12:-9,-55],
    'IPR-L':[wide?0:6,-21]
  };
  const ordered=[...points].sort((a,b)=>(a.family==='ipr')-(b.family==='ipr'));
  for(const p of ordered){
    const {x,y,name,family,color,setting}=p, ours=family==='ipr';
    const loc=offsets[name+(setting?' '+setting:'')];
    const group=svg('g',{class:'point',tabindex:0,role:'img','aria-label':describe(p).replaceAll('\n',', '),color});
    if(loc){
      const [dx,dy,anchor='middle',str=name]=loc;
      if(Math.hypot(dx,dy)>17){
        svg('line',{x1:x,y1:y,x2:x+dx+(anchor==='end'?4:0),y2:y+dy+(dy<0?5:-4),stroke:ours?color:'#899699','stroke-width':1,opacity:.73},group);
      }
      const label=text(x+dx,y+dy,str,ours?basic+2:basic,ours?760:500,anchor,ours?color:'#42545b',group);
      label.classList.add('item-label');
    }
    if(ours) svg('circle',{cx:x,cy:y,r:small?11:13,fill:color,opacity:.12},group);
    marker(group,x,y,family,color,ours?(small?10:12):setting?3.1:4.9);
    svg('circle',{class:'focus-ring',cx:x,cy:y,r:ours?13:8},group);
    svg('circle',{cx:x,cy:y,r:ours?12:setting?5:7,fill:'transparent'},group);
    group.onpointerenter=group.onfocus=group.onclick=()=>showTip(p,group);
    group.onpointerleave=group.onblur=hideTip;
  }
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#plot .point'))hideTip();});
plot.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip();});
let lastWidth;
new ResizeObserver(([entry])=>{
  const width=Math.round(entry.contentRect.width);
  if(width!==lastWidth){lastWidth=width;draw(width);}
}).observe(plot.parentElement);
