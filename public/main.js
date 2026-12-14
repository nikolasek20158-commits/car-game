import {social} from './social.js?v=race6';
import {levels} from './race.js?v=race6';
const $=id=>document.getElementById(id), all=q=>[...document.querySelectorAll(q)];
const cars=[
 {brand:'Chevrolet',name:'Corvette C8',color:'#16dc46',power:495,top:312,accel:10.4,grip:1.04},
 {brand:'Porsche',name:'911 GT3',color:'#ff3125',power:502,top:318,accel:9.6,grip:1.17},
 {brand:'Nissan',name:'GT-R',color:'#257afe',power:565,top:315,accel:11.2,grip:.99}
];
const cfg={car:0,volume:55,muted:false,camera:0,units:0,quality:1,assist:1,records:{}};
try{Object.assign(cfg,JSON.parse(localStorage.apexPass2||'{}'))}catch{}
function save(){try{localStorage.apexPass2=JSON.stringify(cfg)}catch{}}
let state='menu',from='menu',game,animation,menuIndex=0,toastTimer,load;
const pressed=new Set();
let engine;
function audio(){
 if(!window.AudioContext)return;
 if(!engine){
  const a=new AudioContext(), master=a.createGain(),bus=a.createGain(),low=a.createBiquadFilter(),wind=a.createGain(),skid=a.createGain();
  master.connect(a.destination);master.gain.value=0;bus.gain.value=0;low.type='lowpass';low.frequency.value=400;bus.connect(low).connect(master);
  const voices=[.5,1,1.008,2,3,4.03,6].map((h,i)=>{
    const g=a.createGain(),wave=a.createOscillator();wave.type=i<3?'sawtooth':'sine';
    g.gain.value=[.21,.37,.27,.25,.12,.08,.05][i];wave.connect(g).connect(bus);wave.start();return{h,wave}
  });
  const buf=a.createBuffer(1,a.sampleRate*2,a.sampleRate),d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  const noise=a.createBufferSource();noise.buffer=buf;noise.loop=true;noise.start();
  for(const [g,f,q] of [[wind,280,.7],[skid,1290,5]]){const filter=a.createBiquadFilter();filter.type='bandpass';filter.frequency.value=f;filter.Q.value=q;
    g.gain.value=0;noise.connect(filter).connect(g).connect(master)}
  const set=(p,v,t=.055)=>p.setTargetAtTime(v,a.currentTime,t);
  engine={a,update(rpm,speed,throttle,slide){
    for(let {h,wave} of voices)set(wave.frequency,rpm/60*[3.9,3.04,3.0][cfg.car]*h,.032);
    set(low.frequency,250+rpm*.1+(throttle?530:0));set(bus.gain,.15+(throttle?.22:0)+rpm*.000012);
    set(wind.gain,Math.abs(speed)*.006);set(skid.gain,slide?.57:0)
  },volume(){set(master.gain,cfg.muted?0:cfg.volume*.008)},stop(){for(const g of [wind,bus,skid])set(g.gain,0,.03)},
  ping(f=640){const g=a.createGain(),o=a.createOscillator();o.connect(g).connect(master);o.frequency.value=f;g.gain.value=.065;g.gain.exponentialRampToValueAtTime(.0001,a.currentTime+.095);o.start();o.stop(a.currentTime+.1)}};
 }
 engine.a.resume().catch(()=>{});engine.volume();return engine;
}
function ping(f){audio()?.ping(f)}
function show(s){
 cancelAnimationFrame(animation);state=s;menuIndex=0;pressed.clear();all('.held').forEach(e=>e.classList.remove('held'));
 document.activeElement?.blur();if(s!=='playing')engine?.stop();
 $('menu').hidden=['playing','paused','results'].includes(s)||s==='settings'&&from==='paused';
 $('menu').inert=s!=='menu'&&s!=='garage';$('menu').classList.toggle('garage',s==='garage');
 $('main').hidden=s==='garage';$('garagePanel').hidden=s!=='garage';$('hud').hidden=s!=='playing';
 $('overlay').hidden=!['settings','paused','wait','error'].includes(s);
 for(const id of ['paused','wait','error','settingsPanel'])$(id).hidden=(id==='settingsPanel'?'settings':id)!==s;
 if(s==='playing'){game?.resize();last=performance.now();animation=requestAnimationFrame(step)}
}
function choose(n,quiet=false){
 cfg.car=(n+cars.length)%cars.length;save();let c=cars[cfg.car];
 if(!quiet)ping(480);
 $('brand').textContent=c.brand;$('model').textContent=c.name;
 for(let q of ['#photos img','#indicator i','.car'])all(q).forEach((el,i)=>el.classList.toggle('active',i===cfg.car));
 $('stats').innerHTML=[['Power',c.power+' HP',c.power/6],['Top speed',cfg.units?Math.round(c.top*.621371)+' mph':c.top+' km/h',c.top/3.5],['Handling',Math.round(c.grip*84)+'/100',c.grip*84]].map(([label,v,w])=>'<div class="stat"><b>'+v+'</b>'+label+'<div><i style="width:'+w+'%"></i></div></div>').join('');
}
cars.forEach((c,i)=>{const el=document.createElement('button');el.className='car';el.innerHTML='<i style="background:'+c.color+'"></i>'+c.brand+' '+c.name;el.onclick=()=>choose(i);$('carList').append(el)});
choose(cfg.car,true);
$('prev').onclick=()=>choose(cfg.car-1);$('next').onclick=()=>choose(cfg.car+1);
$('cars').onclick=$('selected').onclick=()=>{ping();show('garage')};
function toast(text,ms=1600){clearTimeout(toastTimer);$('toast').hidden=false;$('toast').textContent=text;toastTimer=setTimeout(()=>$('toast').hidden=true,ms)}
const prefs=[['camera','Camera',['Chase','Cockpit','Hood']],['assist','Steering assist',['Off','On']],['units','Speed units',['km/h','mph']],['quality','Graphics',['Performance','High','Ultra']],['muted','Sound',['On','Off']],['volume','Volume']];
function update(){
 $('sound').querySelector('use').setAttribute('href',cfg.muted?'#mute':'#volume');$('sound').ariaLabel=cfg.muted?'Unmute':'Mute';
 for(const [k,l,opts] of prefs){
  if(opts)$('val-'+k).textContent=opts[+cfg[k]];
  else $('slider').value=cfg.volume;
 }
 $('unit').textContent=cfg.units?'MPH':'KM/H';engine?.volume();save();
}
for(const [k,label,opts] of prefs){
 let row=document.createElement('div');row.className='pref';row.innerHTML='<span>'+label+'</span>';let btn=document.createElement(opts?'button':'input');btn.ariaLabel=label;
 if(opts){btn.innerHTML='<svg class="left"><use href="#chev"/></svg><span id="val-'+k+'"></span><svg><use href="#chev"/></svg>';btn.onclick=e=>{let dir=e.clientX&&e.clientX<btn.getBoundingClientRect().left+35?-1:1;cfg[k]=(+cfg[k]+dir+opts.length)%opts.length;update();ping()}}
 else{btn.type='range';btn.id='slider';btn.oninput=()=>{cfg.volume=+btn.value;cfg.muted=false;update()};btn.onchange=()=>ping()}
 row.append(btn);$('prefsList').append(row)
}
update();
$('controls').innerHTML=[['Accelerate','W / ↑'],['Brake & reverse','S / ↓'],['Steer','A D / ← →'],['Handbrake','Space'],['Change camera','C'],['Look around','Drag in chase view'],['Reset to road','R'],['Mute / Fullscreen','M / F'],['Pause / Resume','Esc / P']].map(([l,r])=>'<div class="control">'+l+'<span>'+r+'</span></div>').join('');
function tab(keys){$('controls').hidden=!keys;$('prefsList').hidden=keys;$('keys').classList.toggle('active',keys);$('prefs').classList.toggle('active',!keys)}
$('prefs').onclick=()=>tab(false);$('keys').onclick=()=>tab(true);
$('options').onclick=$('tune').onclick=()=>{ping();from=state;tab(false);show('settings')};
$('sound').onclick=()=>{cfg.muted=!cfg.muted;update();ping()};
async function full(){try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else document.documentElement.webkitRequestFullscreen()}catch{$('fullscreen').hidden=true}}
$('fullscreen').onclick=full;if(!document.fullscreenEnabled&&!document.documentElement.webkitRequestFullscreen)$('fullscreen').hidden=true;
document.onfullscreenchange=()=>{$('fullscreen').querySelector('use').setAttribute('href',document.fullscreenElement?'#reduce':'#expand')};
function back(){ping(390);if(state==='settings')show(from);else if(state==='playing')show('paused');else if(state==='paused')show('playing');else if(state!=='wait')show('menu')}
all('[data-back]').forEach(e=>e.onclick=back);
const loadModule=()=>load??=import('./sim.js?v=race6');
const online=social($,cfg,()=>game,()=>state,start,toast);
let raceOptions=null;
const setup=$('raceSetup'),podium=$('podium');
const options={level:1,count:3,laps:1,...cfg.race};
function segments(container,key,values,base){
 const row=$(container);
 if(!Number.isInteger(options[key])||options[key]<base||options[key]>=values.length+base)options[key]=base;
 values.forEach((value,i)=>{
  const label=document.createElement('label'),input=document.createElement('input'),span=document.createElement('span');
  input.type='radio';input.name=key;input.value=base+i;input.checked=options[key]===base+i;
  input.onchange=()=>{options[key]=base+i;lengthLabel();ping(480)};
  span.textContent=value;label.append(input,span);row.append(label)
 })
}
function lengthLabel(){
 $('raceLength').textContent=(2.812*options.laps).toFixed(2)+' km  ·  '+options.laps+(options.laps===1?' lap':' laps')
}
segments('difficulty','level',levels,0);
segments('rivals','count',[1,2,3],1);
segments('laps','laps',[1,2,3],1);
$('race').onclick=()=>{
 ping();lengthLabel();$('raceCar').textContent=cars[cfg.car].name;
 $('course').style.backgroundImage='linear-gradient(90deg, #091018ed, #08101b73 65%, #070c13d1),url('+all('#photos img')[cfg.car].src+')';
 setup.showModal()
};
$('closeRace').onclick=()=>setup.close();
$('raceForm').onsubmit=e=>{
 e.preventDefault();cfg.race={...options};save();setup.close();start(null,cfg.race)
};
function results(race){
 show('results');
 ping(race.rank===1?950:505);
 $('raceRecap').textContent=levels[race.level]+'  /  '+race.laps+(race.laps===1?' lap':' laps')+'  /  Dolomites';
 $('placing').textContent=['Victory','2nd place','3rd place','4th place'][race.rank-1];
 const list=$('standings');list.replaceChildren();
 for(const [index,driver] of race.order().entries()){
  const row=document.createElement('div'),num=document.createElement('b'),who=document.createElement('strong'),car=document.createElement('small'),time=document.createElement('time');
  if(driver.name==='You')row.className='mine';
  num.textContent=index+1;who.textContent=driver.name;car.textContent=cars[driver.type].name;
  const total=Math.floor((driver.time??0)*100);
  time.textContent=driver.time!=null?Math.floor(total/6000)+':'+((total%6000)/100).toFixed(2).padStart(5,'0'):Math.ceil(race.finish-driver.dist)+' m left';
  row.append(num,who,car,time);list.append(row)
 }
 podium.showModal()
}
$('again').onclick=()=>{podium.close();start(null,raceOptions)};
$('leaveRace').onclick=()=>{podium.close();show('menu')};
podium.oncancel=()=>show('menu');
async function start(host,opts=null){
 if(online.blocked())return;
 if(state==='wait')return;
 ping(330);show('wait');
 try{
  if(!game){const {init}=await loadModule();game=await init(cfg,pressed,$,toast,save)}
  const spawn=typeof host==='string'?await online.enter(host):null;
  raceOptions=opts;
  $('restartLabel').textContent=opts?'Restart race':'Restart lap';
  game.start(cars[cfg.car],spawn,opts);$('toast').hidden=true;show('playing')
 }catch(e){online.leave();console.error(e);$('reason').textContent=e.message.includes('WebGL')?'This game needs WebGL 2. Try a browser with hardware acceleration enabled.':e.status?e.message:'Check your connection and try again. '+e.message;load=null;show('error')}
}
$('start').onclick=$('drive').onclick=start;$('resume').onclick=$('pauseGame').onclick=back;
$('restart').onclick=()=>start(null,raceOptions);$('quit').onclick=()=>{online.leave();ping(310);show('menu')};
$('resetCar').onclick=()=>{game.reset();toast('Back on the road')};
$('view').onclick=()=>{cfg.camera=(cfg.camera+1)%3;update();toast(prefs[0][2][cfg.camera])};
let last=0;
function step(now){
 if(state!=='playing')return;
 let dt=Math.min(.09,Math.max(0,(now-last)/1000));last=now;
 const done=game.frame(dt,engine);if(done){results(done);return}animation=requestAnimationFrame(step);
}
window.addEventListener('keydown',e=>{
 if(online.blocked()||setup.open||podium.open||state==='results')return;
 const k=e.code,gameplay=state==='playing';
 if(e.ctrlKey||e.metaKey||e.altKey||state==='wait')return;
 if(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(k)&&gameplay){e.preventDefault();pressed.add(k)}
 if(e.repeat)return;
 if(k==='Escape'||k==='KeyP'&&(gameplay||state==='paused')){e.preventDefault();back();return}
 if(k==='KeyF')full();
 if(k==='KeyM'){$('sound').click();if(gameplay)toast(cfg.muted?'Sound off':'Sound on')}
 if(gameplay){
  if(k==='KeyC')$('view').click();if(k==='KeyR')$('resetCar').click();return
 }
 if(state==='settings'||state==='error')return;
 if(k==='ArrowRight'||k==='ArrowLeft'){if(state!=='paused'){e.preventDefault();choose(cfg.car+(k==='ArrowLeft'?-1:1))}return}
 const items=all(state==='menu'?'#choices button':state==='garage'?'#garagePanel button':'#paused button:not([hidden])');
 if(k==='ArrowDown'||k==='ArrowUp'){
  e.preventDefault();let i=items.indexOf(document.activeElement);
  menuIndex=((i===-1?menuIndex:i)+(k==='ArrowDown'?1:-1)+items.length)%items.length;
  items[menuIndex].focus();ping(520)
 }else if(k==='Enter'&&document.activeElement?.tagName!=='BUTTON'){e.preventDefault();if(state==='garage')start();else items[menuIndex].click()}
});
window.addEventListener('keyup',e=>pressed.delete(e.code));
function blur(){pressed.clear();game?.release();if(state==='playing')show('paused')}
window.addEventListener('blur',blur);document.addEventListener('visibilitychange',()=>{if(document.hidden)blur()});
window.addEventListener('resize',()=>{if(state==='playing')game?.resize()});
// Driving uses pointer events, so the browser's separate touch gestures
// can be cancelled here without dropping rapid presses or two-thumb input.
document.documentElement.style.touchAction='manipulation';
function stopDriveGesture(event){
 if(state==='playing'&&event.cancelable)event.preventDefault();
}
for(const surface of [$('world'),$('touch')]){
 surface.style.touchAction='none';
 surface.style.webkitTouchCallout='none';
 surface.style.webkitUserSelect='none';
 for(const name of ['touchstart','touchmove','touchend','contextmenu']){
  surface.addEventListener(name,stopDriveGesture,{capture:true,passive:false});
 }
}
for(const name of ['gesturestart','gesturechange','gestureend','dblclick']){
 document.addEventListener(name,stopDriveGesture,{capture:true,passive:false});
}
for(const button of all('#hud button'))button.style.touchAction='none';
all('#touch button').forEach(b=>{
 const clear=()=>{pressed.delete(b.dataset.key);b.classList.remove('held')};
 b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);pressed.add(b.dataset.key);b.classList.add('held')};
 b.onpointercancel=b.onpointerup=b.onlostpointercapture=clear;
});
$('world').onpointerdown=e=>{if(state==='playing'&&cfg.camera===0){$('world').setPointerCapture(e.pointerId);game.orbit(e.clientX,e.clientY,true)}};
$('world').onpointermove=e=>{if($('world').hasPointerCapture(e.pointerId))game?.orbit(e.clientX,e.clientY)};
$('world').onlostpointercapture=()=>game?.release();
window.addEventListener('load',()=>setTimeout(()=>loadModule().catch(()=>{load=null}),500));
