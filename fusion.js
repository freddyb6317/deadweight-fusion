(()=>{
const $=s=>document.querySelector(s),lobby=$('#lobby'),dialog=$('#dialog'),stage=$('#stage'),bench=$('#bench'),loading=$('#loading');
const bays={floor:['Floor scale','5,000 lb · 4 cells','Corner test and calibrate.'],truck:['Truck scale','60 ft · 6 cells','Run a 48,000 lb section test.'],tank:['Batch tank','20,000 lb · 3 mounts','Check piping and load transfer.'],lab:['Load cell lab','3D · DW-510','Prove the fault before swapping a cell.']};
let frame,cleanup,timer,lastFocus;
for(const [k,[name,spec,desc]] of Object.entries(bays)){
 const b=document.createElement('button');b.dataset.bay=k;
 b.innerHTML='<small>'+spec+'</small><strong>'+name+'</strong><span>'+desc+'</span><b>Open '+(k==='lab'?'lab':'bay')+' &nbsp; →</b>'+art(k);
 b.onclick=()=>launch(k);$('#grid').append(b)
}
function popup(label,title,p,close='Close'){
 dialog.innerHTML='<div class="mono"></div><h2></h2><p></p><div class="pick"></div><button class="close"></button>';
 for(const [sel,val] of [['.mono',label],['h2',title],['p',p],['.close',close]])dialog.querySelector(sel).textContent=val;
 dialog.querySelector('.close').onclick=()=>dialog.close();dialog.showModal();
}
$('#help').onclick=()=>popup('Field guide','Start with the complaint','Try Guided floor call for your first job. Apply a known load at different positions and compare readings. In any bay, choose Cell lab to bench-test a specific channel without leaving the call. Return to the bay for the actual repair and verification. For independent blind electrical cases, open Load cell lab from here.');
const classic=document.createElement('button');classic.textContent='2D lab';classic.onclick=()=>launch('classic');$('.bar').prepend(classic);
$('#guided').onclick=()=>launch('floor','&mode=rookie');
$('#random').onclick=()=>launch(['floor','truck','tank'][Math.floor(Math.random()*3)],'&code=random');
function endBench(){
 const stop=cleanup;cleanup=null;stop?.();bench.replaceChildren();bench.hidden=true;
 if(frame){frame.contentWindow.postMessage({type:"fusion:resume"},location.origin);frame.inert=false;frame.focus()}
}
function home(){
 clearTimeout(timer);dialog.close();endBench();frame=null;stage.replaceChildren();loading.hidden=true;lobby.hidden=false;
 lastFocus?.focus({preventScroll:true});
}
loading.querySelector('button').onclick=home;
function lab(opts={}){
 let result=null;bench.hidden=false;if(frame){frame.inert=true;frame.contentWindow.postMessage({type:"fusion:pause"},location.origin)}
 cleanup=window.openFusionLab(bench,()=>{
   if(!frame)return home();
   endBench();
   if(result)popup(opts.label,'Bench decision', (result.replace?'Replace':'Keep')+' cell · '+(result.right?(result.proof?'Diagnosis proven.':'Correct finding, incomplete evidence.'):'Review your diagnosis.')+' The field scale is unchanged. Complete repairs and verify in the bay.','Resume call');
 },{...opts,onVerdict:r=>{result=r}});
}
function launch(k,extra=''){
 lastFocus=document.activeElement;lobby.hidden=true;
 if(k==='classic')return lab();
 loading.hidden=false;loading.querySelector('span').textContent='Opening '+bays[k][0].toLowerCase()+'…';
 frame=document.createElement('iframe');frame.title=bays[k][0];frame.src='bays.html?bay='+k+extra;stage.append(frame);
 timer=setTimeout(()=>{loading.querySelector('span').textContent='Still loading. Check WebGL or try the standalone lab.'},30000)
}
function linked(d,i){
 const prefix=d.bay==='tank'?'M':'C',id=prefix+(i+1);
 const related={cell:'weak',open:'open',moisture:d.bay==='floor'?'leak':'good',overload:'zero',yielded:'zero',cable:'open'};
 const supply=['exc','excitation'].includes(d.kind);
 const kind=d.fixed?'good':supply&&i===d.bad?'lug':i===d.bad?(related[d.kind]||'good'):'good';
 const fixture={cap:{floor:2500,tank:10000,truck:75000}[d.bay],source:10,rated:2,rin:385};
 if(kind==='open')fixture.pin=2;
 if(kind==='lug'){fixture.pin=0;fixture.lugVolts=Number.isFinite(d.excVolts)?d.excVolts:0}

 let seed=7;for(const c of [d.bay,d.code,d.kind,d.bad,d.fixed,i].join('/'))seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
 lab({seed,kind,fixture,label:bays[d.bay][0]+' · '+id+' / Bench simulation'});
}
window.addEventListener('message',e=>{
 if(!frame||e.source!==frame.contentWindow||e.origin!==location.origin)return;
 const d=e.data||{};
 if(d.type==='fusion:menu')return home();
 if(!['floor','truck','tank','lab'].includes(d.bay))return;
 if(d.type==='fusion:ready'){clearTimeout(timer);loading.hidden=true;if(bench.hidden)frame.focus()}
 if(d.type!=='fusion:test'||!bench.hidden||dialog.open)return;
 popup(bays[d.bay][0]+' / Cell lab','Which channel?','Test the selected cell and cable on a separate fixture. The exercise mirrors the fault type with bench readings. Mechanical and summing-board problems stay in the bay. Your field setup will be here when you return.','Back to call');
 const choice=document.createElement('label');choice.innerHTML='<input type="checkbox"> Use the 2D bench instead of 3D';const flat=choice.firstChild;dialog.querySelector('.pick').before(choice);
 for(let i=0;i<d.count;i++){
   const b=document.createElement('button');b.dataset.cell=i;b.textContent=(d.bay==='tank'?'M':'C')+(i+1);
   b.onclick=()=>{dialog.close();if(flat.checked)linked(d,i);else frame.contentWindow.postMessage({type:'fusion:pick',idx:i},location.origin)};dialog.querySelector('.pick').append(b)
 }
});
})();
