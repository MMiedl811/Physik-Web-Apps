'use strict';
const $=id=>document.getElementById(id);
const field=$('field'), preset=$('preset');
let charges=[], fixed=[], history=[], grid=[], tool='line', cursor=null, gesture=null, pending=0;
let voltagePair={a:null,b:null};
let potCanvas=null, potCtx=null;
const plates=()=>preset.value==='plates';
const finitePlates=()=>plates()&&$('fringe').checked;
const zeroAtNegativePlate=()=>plates()&&$('zeroPlate').checked;
const potentialOffset=()=>zeroAtNegativePlate()?60:0;
const modeName=()=>finitePlates()?'finite':plates()?'ideal':'charges';
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const volts=v=>(Math.abs(v)<.05?'0':v.toLocaleString('de-DE',{maximumFractionDigits:1}))+' V';
const formatE=e=>Number.isFinite(e)?e.toLocaleString('de-DE',{maximumFractionDigits:1})+' V/m':'— V/m';
const signedLevel=v=>v>0?'+'+v+' V':v<0?'−'+Math.abs(v)+' V':'0 V';
const tools=[...document.querySelectorAll('[data-tool]')];
function pathData(points){
  return points.map((p,i)=>(i?'L':'M')+p.x.toFixed(2)+' '+p.y.toFixed(2)).join('');
}
function stroke(d,color,width,dash=''){
  return '<path fill="none" stroke="'+color+'" stroke-width="'+width+'" stroke-dasharray="'+dash+'" d="'+d+'"/>';
}
function label(x,y,text,color,size=17,anchor='start'){
  return '<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" fill="'+color+'" font-size="'+size+'" font-weight="600" stroke="#f8fbfd" stroke-width="4" paint-order="stroke">'+text+'</text>';
}
function paths(vBase){
  if(plates()&&!finitePlates()){
    const x=360-4*vBase;
    return x<120||x>600?[]:[[{x,y:0},{x,y:HEIGHT}]];
  }
  return contours(grid,vBase);
}
function measure(p){
  if(!p) return null;
  if(finitePlates()){
    const onPlate=[strip.left,strip.right].some(x=>Math.abs(p.x-x)<=3 && p.y>=strip.top-3 && p.y<=strip.bottom+3);
    if(onPlate) return null;
  }else if((plates() ? p.x<=120||p.x>=600 : !charges.length||charges.some(c=>Math.hypot(c.x-p.x,c.y-p.y)<12))) return null;
  const raw=finitePlates()?stripSample(p):sample(p,charges,plates());
  return {v:raw.v+potentialOffset(),baseV:raw.v,ex:raw.ex,ey:raw.ey};
}
function currentLine(p,measurement=measure(p)){
  if(!measurement) return null;
  let nearest=null, distance=Infinity;
  for(const points of paths(measurement.baseV)){
    for(const a of points){
      const d=Math.hypot(a.x-p.x,a.y-p.y);
      if(d<distance){distance=d;nearest=points;}
    }
  }
  return nearest?{...measurement,...p,d:pathData(nearest)}:null;
}
function drawPotMap(){
  const enabled=$('potMap').checked;
  const offset=potentialOffset();
  $('potKey').hidden=!enabled;
  $('potKey').classList.toggle('nonneg',offset>0);
  $('potKeyText').textContent=offset>0?'0 V · Potenzial +':'− Potenzial +';
  if(!enabled || (!plates() && !charges.length)){
    $('potMapLayer').innerHTML='';
    return;
  }
  if(plates()&&!finitePlates()){
    $('potMapLayer').innerHTML='<rect x="120" y="0" width="480" height="440" fill="url(#'+(offset>0?'idealPotGradZero':'idealPotGrad')+')"/>';
    return;
  }
  const h=grid.length, w=grid[0]?.length||0;
  if(!w||!h){$('potMapLayer').innerHTML='';return;}
  if(!potCanvas){potCanvas=document.createElement("canvas");potCtx=potCanvas.getContext("2d");}
  if(potCanvas.width!==w||potCanvas.height!==h){potCanvas.width=w;potCanvas.height=h;}
  const img=potCtx.createImageData(w,h), data=img.data;
  const scale=offset>0?110:55;
  for(let j=0;j<h;j++) for(let i=0;i<w;i++){
    const v=grid[j][i]+offset, idx=(j*w+i)*4;
    const norm=Number.isFinite(v)?Math.tanh(v/scale):Math.sign(v);
    if(norm>0){data[idx]=183;data[idx+1]=62;data[idx+2]=60;data[idx+3]=Math.round(norm*82);}
    else if(norm<0){data[idx]=39;data[idx+1]=94;data[idx+2]=180;data[idx+3]=Math.round(-norm*82);}
    else{data[idx]=0;data[idx+1]=0;data[idx+2]=0;data[idx+3]=0;}
  }
  potCtx.putImageData(img,0,0);
  $('potMapLayer').innerHTML='<image href="'+potCanvas.toDataURL()+'" x="0" y="0" width="720" height="440" preserveAspectRatio="none"/>';
}
function pickLabelPoint(points, usedLabels){
  if(!points.length) return null;
  const startIdx=Math.floor(points.length/2);
  let best=null, bestScore=-Infinity;
  const step=Math.max(1,Math.floor(points.length/24));
  for(let k=0;k<points.length;k+=step){
    const p=points[(startIdx+k)%points.length];
    if(p.x<34||p.x>WIDTH-44||p.y<24||p.y>HEIGHT-14) continue;
    if(!plates()&&charges.some(c=>Math.hypot(c.x-p.x,c.y-p.y)<30)) continue;
    if(finitePlates()&&([strip.left,strip.right].some(sx=>Math.abs(p.x-sx)<34&&p.y>=strip.top-12&&p.y<=strip.bottom+12))) continue;
    if(usedLabels.some(u=>Math.hypot(u.x-p.x,u.y-p.y)<46)) continue;
    const margin=Math.min(p.x,WIDTH-p.x,p.y,HEIGHT-p.y);
    const centerBias=1-Math.abs(k/points.length-0.25);
    const score=Math.min(margin,80)+centerBias*20;
    if(score>bestScore){bestScore=score;best=p;}
  }
  return best;
}
function drawReference(){
  const regular=[], zero=[], labels=[], usedLabels=[];
  const show=$('interval').checked && (plates()||charges.length);
  const offset=potentialOffset();
  const labelLevels=new Set([-40,-20,0,20,40]);
  if(show){
    for(let vBase=-60;vBase<=60;vBase+=10){
      if(plates()&&Math.abs(vBase)===60) continue;
      const vDisp=vBase+offset;
      const list=paths(vBase);
      for(const points of list){
        const d=pathData(points);
        if(vDisp===0) zero.push(d);
        else regular.push(d);
        if(labelLevels.has(vBase)){
          if(plates()&&!finitePlates()){
            const x=360-4*vBase;
            labels.push(label(x,26,signedLevel(vDisp),vDisp===0?'#324a5e':'#566d80',12,'middle'));
          }else{
            const pt=pickLabelPoint(points,usedLabels);
            if(pt){
              usedLabels.push(pt);
              labels.push(label(pt.x,pt.y-4,signedLevel(vDisp),vDisp===0?'#324a5e':'#566d80',12,'middle'));
            }
          }
        }
      }
    }
  }
  $('reference').innerHTML=(regular.length?stroke(regular.join(''),'#768ea1',1.3):'')+(zero.length?stroke(zero.join(''),'#486176',1.9,'7 4'):'')+labels.join('');
  $('intervalKey').hidden=!$('interval').checked;
  $('zeroKey').hidden=!($('interval').checked && zero.length>0);
}
function drawFieldLines(){
  const enabled=$('lines').checked;
  $('fieldKey').hidden=!enabled;
  const lines=enabled?electricFieldLines(charges,modeName()):[];
  $('fieldLines').innerHTML=lines.map(points=>{
    const i=Math.floor((points.length-1)/2);
    const a=points[i],b=points[i+1];
    const angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
    const arrow='<g transform="translate('+((a.x+b.x)/2)+' '+((a.y+b.y)/2)+') rotate('+angle+')">'+stroke('M-5 -3L0 0 -5 3','#753d87',1.8)+'</g>';
    return stroke(pathData(points),'#753d87',1.4)+arrow;
  }).join('');
}
function renderVoltage(){
  const offset=potentialOffset();
  const a=voltagePair.a;
  const liveB=!voltagePair.b && tool==='voltage' && cursor ? measure(cursor) : null;
  const b=voltagePair.b || (liveB ? {x:cursor.x,y:cursor.y,baseV:liveB.baseV,preview:true} : null);
  let svgHtml="";
  if(a){
    if(b){
      svgHtml+=stroke("M"+a.x.toFixed(1)+" "+a.y.toFixed(1)+"L"+b.x.toFixed(1)+" "+b.y.toFixed(1),"#b45309",b.preview?1.8:2.4,"6 4");
    }
    svgHtml+='<circle cx="'+a.x.toFixed(1)+'" cy="'+a.y.toFixed(1)+'" r="6" fill="#fff" stroke="#b45309" stroke-width="2.5"/>'+label(clamp(a.x+9,8,WIDTH-22),clamp(a.y-8,18,HEIGHT-6),"A","#8a3d00",14);
    if(b){
      svgHtml+='<circle cx="'+b.x.toFixed(1)+'" cy="'+b.y.toFixed(1)+'" r="6" fill="'+(b.preview?"#fff8eb":"#fff")+'" stroke="#b45309" stroke-width="2.5"/>'+label(clamp(b.x+9,8,WIDTH-22),clamp(b.y-8,18,HEIGHT-6),"B","#8a3d00",14);
    }
  }
  $('voltageLayer').innerHTML=svgHtml;
  const showBar=Boolean(a)||tool==='voltage';
  const bar=$('voltageReadout');
  bar.hidden=!showBar;
  $('voltageKey').hidden=!Boolean(a);
  if(a && b){
    const vA=a.baseV+offset, vB=b.baseV+offset;
    const u=vA-vB;
    const eq=Math.abs(u)<0.05 && Math.hypot(a.x-b.x,a.y-b.y)>4;
    bar.innerHTML="<span>φ<sub>A</sub> = "+volts(vA)+"</span><span>φ<sub>B</sub> = "+volts(vB)+"</span><strong>U<sub>AB</sub> = φ<sub>A</sub> − φ<sub>B</sub> = "+volts(u)+"</strong>"+(eq?"<span>(gleiches Potenzial · W = 0)</span>":"");
  }else if(a){
    bar.innerHTML="<span>Punkt A: φ<sub>A</sub> = "+volts(a.baseV+offset)+"</span><span>Zweiten Punkt B im Feld wählen …</span>";
  }else if(showBar){
    bar.innerHTML="<span>Zwei Punkte A und B im Feld anklicken, um die Spannung U<sub>AB</sub> = φ<sub>A</sub> − φ<sub>B</sub> zu messen.</span>";
  }
  updateActions();
}
function updateActions(){
  $('undo').disabled=!history.length;
  $('clearLines').disabled=!(fixed.length||voltagePair.a);
}
function renderSourcesAndModel(){
  const offset=potentialOffset();
  const posLabel=offset>0?'+120 V':'+60 V';
  const negLabel=offset>0?'0 V':'−60 V';
  $('sources').innerHTML=finitePlates()?
    stroke('M'+strip.left+' '+strip.top+'V'+strip.bottom,'#b73e3c',6)+stroke('M'+strip.right+' '+strip.top+'V'+strip.bottom,'#275eb4',6)+label(strip.left-10,222,posLabel,'#9c3433',17,'end')+label(strip.right+10,222,negLabel,'#204b93',17,'start'):
    plates()?
    '<rect width="120" height="440" fill="#edf0f2"/><rect x="600" width="120" height="440" fill="#edf0f2"/>'+stroke('M120 0V440','#b73e3c',6)+stroke('M600 0V440','#275eb4',6)+label(106,34,posLabel,'#9c3433',17,'end')+label(614,34,negLabel,'#204b93',17,'start'):
    charges.map(c=>'<g transform="translate('+c.x+' '+c.y+')"><circle r="12" fill="'+(c.q>0?'#b73e3c':'#275eb4')+'"/><text y="6" fill="white" text-anchor="middle" font-size="20">'+(c.q>0?'+':'−')+'</text></g>').join('');
  $('model').innerHTML=finitePlates()?
    (offset>0?'Querschnitt durch zwei 6 m hohe Leiterplatten im Abstand von 2,4 m. In die Bildebene hinein sind sie unendlich ausgedehnt. Der Potenzialnullpunkt liegt an der negativen Platte (rechts 0 V, links +120 V; weit außerhalb nähert sich das Potenzial +60 V). Alle Potenziale sind um +60 V verschoben; Potenzialdifferenzen U<sub>AB</sub> und das elektrische Feld bleiben unverändert. Ein Rasterabstand entspricht hier 80 cm.':'Querschnitt durch zwei 6 m hohe Leiterplatten im Abstand von 2,4 m. In die Bildebene hinein sind sie unendlich ausgedehnt. Die Ladungsverteilung wird für feste Plattenpotenziale von +60 V und −60 V numerisch angenähert (Nullpunkt in der Mitte und im Unendlichen). Die Ansicht ist herausgezoomt. Ein Rasterabstand entspricht hier 80 cm.'):
    plates()?
    (offset>0?'Ausschnitt zwischen idealen parallelen Platten im Abstand von 2,4 m. Der Potenzialnullpunkt liegt an der negativen Platte (rechts 0 V, links +120 V). Alle Potenziale sind um +60 V verschoben; Potenzialdifferenzen U<sub>AB</sub> und Feldstärke (|E| = 50 V/m) bleiben unverändert. Randeffekte sind ausgeblendet.':'Ausschnitt zwischen idealen parallelen Platten im Abstand von 2,4 m. Links liegen +60 V an, rechts −60 V (Nullpunkt in der Mitte). Das Feld im Zwischenraum ist homogen (|E| = 50 V/m). Randeffekte sind ausgeblendet.'):
    'Jede Punktladung trägt +3 nC oder −3 nC. Die Einzelpotenziale addieren sich. Der Nullpunkt liegt im Unendlichen. Ein Rasterabstand entspricht 20 cm.';
}
function updatePotentialReference(){
  renderSourcesAndModel(); drawPotMap(); drawReference(); renderFixed(); renderVoltage(); drawProbe();
}
function renderScene(){
  grid=finitePlates()?finitePlateGrid():plates()?[]:makeGrid(charges);
  renderSourcesAndModel();
  drawPotMap(); drawFieldLines(); drawReference(); renderFixed(); renderVoltage(); drawProbe();
}
function renderFixed(){
  const offset=potentialOffset();
  $('fixed').innerHTML=fixed.map(l=>stroke(l.d,'#126864',3)+label(clamp(l.x+8,5,WIDTH-76),clamp(l.y-9,20,HEIGHT-5),volts(l.baseV+offset),'#125d59')).join('');
  $('count').textContent=fixed.length+(fixed.length===1?' fixierte Linie':' fixierte Linien');
  updateActions();
}
function drawProbe(){
  const measuring=tool==='line'||tool==='voltage';
  const reading=measuring?measure(cursor):null;
  const line=tool==='line' && reading && $('hoverLine').checked?currentLine(cursor,reading):null;
  $('previewKey').hidden=!$('hoverLine').checked;
  $('preview').innerHTML=line?stroke(line.d,'#56636f',2,'6 5'):'';
  $('value').textContent='φ = '+(reading?volts(reading.v):'— V');
  const eVm=reading?fieldStrengthVm(reading,modeName()):NaN;
  $('eValue').textContent='|E| = '+formatE(eVm);
  if(tool==='voltage' && voltagePair.a && !voltagePair.b) renderVoltage();
  let marker='';
  if(cursor && (reading||!measuring)){
    const {x,y}=cursor;
    marker='<circle cx="'+x+'" cy="'+y+'" r="4" fill="#212d39" stroke="white" stroke-width="1.5"/>';
    if(reading && $('arrow').checked && Math.hypot(reading.ex,reading.ey)>1e-10){
      const angle=Math.atan2(reading.ey,reading.ex)*180/Math.PI;
      const len=fieldArrowLength(eVm);
      if(len>=10){
        const h=Math.min(8,len*0.35);
        marker+='<g transform="translate('+x+' '+y+') rotate('+angle+')">'+stroke('M0 0H'+len.toFixed(1)+' M'+(len-h).toFixed(1)+' -5L'+len.toFixed(1)+' 0 '+(len-h).toFixed(1)+' 5','#753d87',3)+'</g>';
      }
    }
  }
  $('probe').innerHTML=marker;
}
function queueProbe(){
  if(!pending) pending=requestAnimationFrame(()=>{pending=0;drawProbe();});
}
function setTool(next){
  tool=next;cursor=null;
  for(const b of tools){
    const plateAllowed=b.dataset.tool==='line'||b.dataset.tool==='voltage';
    b.hidden=plates()&&!plateAllowed;
    b.setAttribute("aria-pressed",String(b.dataset.tool===next));
  }
  if(tool==='line'){
    $('hint').textContent=finitePlates()?'Vergleiche die Linien in der Mitte mit denen an den Plattenenden. Auch außerhalb der Platten kannst du messen.':plates()?'Im Zwischenraum messen. Klicken oder nach dem Berühren loslassen, um die Linie zu fixieren.':'Klicken oder nach dem Berühren loslassen, um eine Linie zu fixieren. Ladungen lassen sich direkt verschieben.';
  }else if(tool==='voltage'){
    $('hint').innerHTML=plates()?'Tippe nacheinander auf zwei Punkte A und B, um U<sub>AB</sub> = φ<sub>A</sub> − φ<sub>B</sub> zu messen. Schalte den Nullpunkt um und vergleiche φ<sub>A</sub>, φ<sub>B</sub> und U<sub>AB</sub>.':'Tippe nacheinander auf zwei Punkte A und B, um ihre Spannung U<sub>AB</sub> = φ<sub>A</sub> − φ<sub>B</sub> zu bestimmen.';
  }else if(tool==='remove'){
    $('hint').textContent='Tippe auf eine Ladung im Feld, um sie zu entfernen.';
  }else{
    $('hint').textContent='Ins Feld tippen, um eine '+(tool==='positive'?'positive':'negative')+' Ladung zu setzen. Danach mit „Linie fixieren“ oder „Spannung A → B“ messen.';
  }
  renderVoltage();
  drawProbe();
}
function reset(){
  const name=preset.value;
  $('fringeControl').hidden=!plates();
  $('zeroPlateControl').hidden=!plates();
  charges=name==='free'||plates()?[]:name==='dipole'||name==='equal'?[{x:240,y:220,q:1},{x:480,y:220,q:name==='equal'?1:-1}]:[{x:360,y:220,q:name==='negative'?-1:1}];
  fixed=[];voltagePair={a:null,b:null};history=[];gesture=null;cursor=null;
  setTool(name==='free'?'positive':'line');renderScene();
}
function remember(){
  history.push({
    charges:charges.map(c=>({...c})),
    fixed:[...fixed],
    voltagePair:{a:voltagePair.a?{...voltagePair.a}:null,b:voltagePair.b?{...voltagePair.b}:null},
    preset:preset.value
  });
}
function canPlace(p,skip){
  return charges.every((c,i)=>i===skip||Math.hypot(c.x-p.x,c.y-p.y)>=29);
}
function chargePoint(p){return {x:clamp(p.x,14,WIDTH-14),y:clamp(p.y,14,HEIGHT-14)};}
function removeCharge(index){
  if(index<0||index>=charges.length) return;
  remember();
  charges.splice(index,1);
  preset.value='free';fixed=[];voltagePair={a:null,b:null};
  renderScene();
}
function apply(p){
  if(tool==='line'){
    const line=currentLine(p);
    if(!line||fixed.some(l=>l.d===line.d)) return;
    remember();fixed.push(line);renderFixed();
  }else if(tool==='voltage'){
    const m=measure(p);
    if(!m) return;
    remember();
    if(!voltagePair.a||voltagePair.b) voltagePair={a:{x:p.x,y:p.y,baseV:m.baseV},b:null};
    else voltagePair={a:voltagePair.a,b:{x:p.x,y:p.y,baseV:m.baseV}};
    renderVoltage();
  }else if(tool==='remove'){
    const hit=charges.map((c,index)=>({index,d:Math.hypot(c.x-p.x,c.y-p.y)})).sort((a,b)=>a.d-b.d)[0];
    if(hit && hit.d<24) removeCharge(hit.index);
  }else{
    const target=chargePoint(p);
    if(!canPlace(target,-1)) return;
    remember();charges.push({...target,q:tool==='positive'?1:-1});
    preset.value='free';fixed=[];voltagePair={a:null,b:null};renderScene();
  }
}
function position(e){
  const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(field.getScreenCTM().inverse());
  return {x:point.x,y:point.y};
}
function inside(p){return p.x>=0&&p.x<=WIDTH&&p.y>=0&&p.y<=HEIGHT;}
field.onpointerdown=e=>{
  if(gesture||e.button!==0) return;
  const p=position(e);
  const hitRadius=Math.max(14,24*WIDTH/field.clientWidth);
  const hit=charges.map((c,index)=>({index,d:Math.hypot(c.x-p.x,c.y-p.y)})).sort((a,b)=>a.d-b.d)[0];
  const hitIndex=hit&&hit.d<hitRadius?hit.index:-1;
  gesture={id:e.pointerId,start:p,index:tool==='remove'?-1:hitIndex,removeIndex:tool==='remove'?hitIndex:-1,moved:false};
  field.setPointerCapture(e.pointerId);cursor=p;drawProbe();
};
field.onpointermove=e=>{
  if(gesture&&gesture.id!==e.pointerId) return;
  const p=position(e);
  if(gesture&&gesture.index>=0){
    const g=gesture;
    if(Math.hypot(p.x-g.start.x,p.y-g.start.y)<4&&!g.moved) return;
    const target=chargePoint(p);
    if(!canPlace(target,g.index)) return;
    if(!g.moved){remember();g.moved=true;fixed=[];voltagePair={a:null,b:null};preset.value='free';}
    Object.assign(charges[g.index],target);cursor=null;renderScene();
  }else{cursor=inside(p)?p:null;queueProbe();}
};
field.onpointerup=e=>{
  if(gesture?.id!==e.pointerId) return;
  const p=position(e);
  if(gesture.removeIndex>=0 && inside(p)) removeCharge(gesture.removeIndex);
  else if(!gesture.moved&&inside(p)) apply(p);
  gesture=null;cursor=e.pointerType==='mouse'&&inside(p)?p:null;drawProbe();
};
field.onpointercancel=()=>{gesture=null;cursor=null;drawProbe();};
field.onpointerleave=()=>{if(!gesture){cursor=null;drawProbe();}};
field.onkeydown=e=>{
  const steps={ArrowLeft:[-5,0],ArrowRight:[5,0],ArrowUp:[0,-5],ArrowDown:[0,5]};
  if(!(e.key in steps)&&e.key!=='Enter'&&e.key!==' ')return;
  e.preventDefault();cursor??={x:360,y:220};
  if(steps[e.key]){cursor={x:clamp(cursor.x+steps[e.key][0],0,WIDTH),y:clamp(cursor.y+steps[e.key][1],0,HEIGHT)};}
  else apply(cursor);
  drawProbe();
};
$('undo').onclick=()=>{
  const old=history.pop();if(!old)return;
  charges=old.charges;fixed=old.fixed;voltagePair=old.voltagePair||{a:null,b:null};preset.value=old.preset;cursor=null;
  $('fringeControl').hidden=!plates();
  $('zeroPlateControl').hidden=!plates();
  renderScene();
};
$('clearLines').onclick=()=>{
  if(!fixed.length && !voltagePair.a) return;
  remember();fixed=[];voltagePair={a:null,b:null};
  renderFixed();renderVoltage();
};
preset.onchange=()=>{$('fringe').checked=false;$('zeroPlate').checked=false;reset();};
$('fringe').onchange=reset;
$('zeroPlate').onchange=updatePotentialReference;
tools.forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
$('lines').onchange=drawFieldLines;$('hoverLine').onchange=drawProbe;
$('interval').onchange=drawReference;$('arrow').onchange=drawProbe;
$('potMap').onchange=drawPotMap;
reset();
