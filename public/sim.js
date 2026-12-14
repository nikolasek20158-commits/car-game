import * as T from './three.js';
import {circuit,landscape,delta} from './road.js';
import {vehicle,cockpit} from './car.js?v=race6';
import {grid} from './race.js?v=race6';
import {pushPose,samplePose} from './motion.js?v=race6';
const {abs,sign,min,max,sin,cos,PI,floor}=Math,V=T.Vector3,clamp=T.MathUtils.clamp;
const damp=(a,b,k,dt)=>T.MathUtils.lerp(a,b,1-Math.exp(-dt*k));
const clock=t=>floor(t/60)+':'+String(floor(t%60)).padStart(2,'0')+'.'+String(floor(t*100)%100).padStart(2,'0');
export function advance(s,c,track,input,assist,dt){
 const {throttle,brake,hand,dir}=input;
 const {bend,slope}=track.sample(s.dist);
 const absV=abs(s.v),moving=absV>.04,drag=(.69+.00057*absV*absV)*sign(s.v),before=s.v;
 let a=throttle?c.accel/(1+.012*absV):brake?-6.5:0;
 if(brake&&s.v>0||throttle&&s.v<0)a=-17*sign(s.v);
 if(hand)a=-sign(s.v)*12;
 if(moving)a-=drag+9.81*slope*.8;
 if(abs(s.d)>5.26)a-=sign(s.v)*4;
 s.v=clamp(s.v+a*dt,-13.8,c.top/3.6);
 if((hand||!brake&&!throttle)&&(before*s.v<=0||abs(s.v)<.07))s.v=0;
 s.turn=damp(s.turn,dir,dir?6.7:10.4,dt);
 // Assist compensates for mild bends, while tire grip limits correction at speed.
 const grip=c.grip*(hand?.76:1);
 const maxRate=absV*.097*grip/(1+(absV/16)**1.68);
 const follow=assist?clamp(bend*s.v*.87,-19*grip/max(absV,1),19*grip/max(absV,1)):0;
 const rotate=sign(s.v)*s.turn*maxRate*(hand?1.77:1);
 const resistance=min(1,absV*.13)*(assist?(hand?1.1:2.45):.54);
 let ds=s.v*cos(s.angle)*dt/max(.6,1-bend*s.d);
 s.angle=clamp(s.angle+(rotate+follow-s.angle*resistance)*dt-bend*ds,-1.23,1.23);
 s.d+=sin(s.angle)*s.v*dt;s.dist+=ds;
 const limit=5.12-.72*abs(sin(s.angle));
 s.impact=max(0,s.impact-dt*4);
 if(abs(s.d)>limit){
  const k=sign(s.d);s.d=k*(limit-.045);
  s.impact=min(1,abs(s.v*sin(s.angle))*.06);s.v*=max(.39,.92-abs(sin(s.angle))*.45);
  s.angle=-.054*k*sign(s.v);s.turn*=.45
 }
 s.slide=absV>8&&(hand||abs(s.turn)>.76&&absV>32);
 s.drift=damp(s.drift,(hand?.29:.043)*s.turn*min(1,absV/15)*sign(s.v),5,dt);
 s.sway=damp(s.sway,.034*(rotate+follow)*absV*.06,5,dt);
 s.pitch=damp(s.pitch,clamp(a*.0017,-.024,.018),6,dt);
 s.stop=hand||brake&&s.v>=0||throttle&&s.v<0;
 if(absV>.01||s.time>0)s.time+=dt;
}
export async function init(cfg,keys,$,toast,save){
 let renderer=new T.WebGLRenderer({canvas:$('world'),antialias:true,powerPreference:'high-performance'});
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,1,.065,1250);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.autoClear=false;
 const track=circuit(),world=await landscape(scene,track,renderer);
 // One probe shared by all three paint jobs. Capture the mountains, sky and tarmac
 // without the vehicle so that glass, trim and paint have a continuous reflection.
 const probe=new T.WebGLCubeRenderTarget(256,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
 const probeCamera=new T.CubeCamera(.08,1250,probe);
 probeCamera.position.set(1.75,1.01,0);world.update(probeCamera,new V(1.75,0,0),0);
 renderer.autoClear=true;renderer.shadowMap.autoUpdate=false;
 probeCamera.update(renderer,scene);
 renderer.shadowMap.autoUpdate=true;renderer.autoClear=false;
 const cab=cockpit(probe.texture,track),rearCam=new T.PerspectiveCamera(36,384/112,.26,1250),garage=[];
 let current,model,sim,drag=null,spin=0,rise=0,frames=0,mirrorFrame=0,yaw=0;
 const map=$('map'),ctx=map.getContext('2d'),path=new Path2D();
 for(let i=0;i<track.len;i+=4){let p=track.q[i];path.lineTo(p.x,p.z)}path.closePath();
 const others=new Map(),pool=[[],[],[]];
 let partial=false,race=null;
 function drop(name){
  const r=others.get(name);if(!r)return;
  r.tag.remove();scene.remove(r.car.root);pool[r.type].push(r.car);others.delete(name)
 }
 function clearPeers(){for(const name of others.keys())drop(name)}
 function addDriver(name,type,dist,d,angle,bot){
  const car=pool[type].pop()||vehicle(type,probe.texture,true);
  const tag=document.createElement('span');tag.textContent=name;tag.hidden=true;
  if(bot)tag.className='bot';
  $('tags').append(tag);scene.add(car.root);car.root.visible=false;
  const r={car,type,tag,dist,d,angle,bot};
  others.set(name,r);
  return r
 }
 function receive(peers,rtt,live=false){
  if(race)return;
  const count=others.size;
  if(!live)for(const name of others.keys())if(!peers.some(x=>x.name===name))drop(name);
  const now=performance.now();
  for(const p of peers){
   const {name,pose}=p;
   const [dist,d,angle,,,,type]=pose;
   if(others.get(name)?.type!==type)drop(name);
   const r=others.get(name)||addDriver(name,type,dist,d,angle);
   pushPose(r,p,now,rtt,track.len,live)
  }
  if(!!count!==!!others.size)resize()
 }
 function updatePeers(dt,p){
  const now=performance.now();
  for(const r of others.values()){
   if(r.bot){
    const b=r.bot;
    r.dist=b.dist;r.d=b.d;r.angle=b.angle;r.turn=b.turn;r.v=b.v;r.stop=b.stop
   }else samplePose(r,dt,now);
   const point=track.sample(r.dist,r.d),root=r.car.root;
   root.position.copy(point.p);root.position.y+=.016;
   root.rotation.set(Math.atan(point.slope*cos(r.angle)),-point.a-r.angle,0,'YXZ');
   const distance=point.p.distanceTo(p);
   root.visible=distance<(cfg.quality?210:120)&&distance>1.92&&point.p.distanceTo(camera.position)>2.25;
   if(root.visible)r.car.update(dt,r.v,r.turn,!!r.stop,-r.turn*.025,0,distance);
   const t=point.p.clone();t.y+=2.05+distance*.018;t.project(camera);
   r.tag.hidden=!root.visible||distance>120||t.z>=1||t.z<=-1||abs(t.x)>.96||abs(t.y)>.94;
   if(!r.tag.hidden)r.tag.style.transform='translate('+((t.x+1)*innerWidth/2)+'px,'+((1-t.y)*innerHeight/2)+'px) translate(-50%,-100%)'
  }
 }
 function relocate(dist,d){
  sim.dist=dist;sim.time=0;partial=true;reset();sim.d=d;
 }
 function pose(playing){
  const s=sim;return [s.dist,s.d,s.angle+s.drift,playing?s.v:0,s.turn,+(!playing||s.stop),cfg.car].map(x=>Math.round(x*1000)/1000)
 }
 function drawMap(pos,heading){
  ctx.clearRect(0,0,460,460);ctx.save();ctx.translate(230,230);
  ctx.beginPath();ctx.arc(0,0,224,0,PI*2);ctx.fillStyle='#06101bc4';ctx.fill();ctx.strokeStyle='#ffffff7a';ctx.lineWidth=3;ctx.stroke();ctx.clip();
  ctx.save();ctx.rotate(-heading);ctx.scale(1.53,1.53);ctx.translate(-pos.x,-pos.z);
  ctx.lineWidth=23;ctx.lineJoin='round';ctx.strokeStyle='#0c101b';ctx.stroke(path);ctx.lineWidth=13;ctx.strokeStyle='#f0f3f5';ctx.stroke(path);
  ctx.beginPath();ctx.moveTo(-14,-3);ctx.lineTo(14,-3);ctx.strokeStyle='#d2ff29';ctx.lineWidth=5;ctx.stroke();
  for(const r of others.values()){
   const q=r.car.root.position,dx=q.x-pos.x,dz=q.z-pos.z;
   const k=clamp(Math.hypot(dx,dz),18,132)/max(.001,Math.hypot(dx,dz));
   ctx.beginPath();ctx.arc(pos.x+dx*k,pos.z+dz*k,10,0,2*PI);
   ctx.fillStyle=r.bot?'#ff9b50':'#57deff';ctx.strokeStyle='#05101c';ctx.lineWidth=4;ctx.stroke();ctx.fill()
  }
  ctx.restore();
  ctx.beginPath();ctx.moveTo(0,-32);ctx.lineTo(22,23);ctx.lineTo(0,14);ctx.lineTo(-22,23);ctx.closePath();
  ctx.fillStyle='#d2ff29';ctx.strokeStyle='#151a1f';ctx.lineWidth=8;ctx.stroke();ctx.fill();ctx.restore()
 }
 function resize(){
  const ratio=innerWidth/innerHeight;
  renderer.setPixelRatio(min(devicePixelRatio,[1,1.5,2][cfg.quality],Math.sqrt((race||others.size?[840000,1800000,3800000]:[1150000,2500000,5200000])[cfg.quality]/(innerWidth*innerHeight))));
  renderer.setSize(innerWidth,innerHeight,false);camera.aspect=ratio;camera.updateProjectionMatrix();renderer.shadowMap.enabled=cfg.quality>0;
  $('guide').style.display=innerWidth<1030?'none':'';
 }
 function reset(){
  Object.assign(sim,{v:0,d:1.75,angle:0,turn:0,drift:0,impact:0,pitch:0,sway:0,stop:false,slide:false,gear:1,rpm:960});
  if(race)for(const b of race.bots)if(abs(b.dist-sim.dist)<5&&abs(b.d-sim.d)<2.1)sim.d=b.d>0?-2.4:2.4;
  drag=null;spin=rise=0;yaw=track.sample(sim.dist).a
 }
 function start(c,spawn,opts){
  clearPeers();partial=false;race=null;
  if(model)scene.remove(model.root);current=c;
  model=garage[cfg.car]??=vehicle(cfg.car,probe.texture);scene.add(model.root);
  sim={dist:0,time:0,lap:1};reset();frames=0;if(spawn&&spawn[0]!==0)relocate(spawn[0],spawn[1]);
  race=opts?grid(track,sim,cfg.car,opts):null;
  $('hud').classList.toggle('racing',!!race);
  $('countdown').hidden=!race;
  if(race){
   $('countdown').textContent='';
   yaw=track.sample(sim.dist).a;
   for(const b of race.bots)addDriver(b.name,b.type,b.dist,b.d,b.angle,b)
  }
  $('guide').style.opacity=1;
  $('best').textContent=cfg.records[cfg.car]?'BEST   '+clock(cfg.records[cfg.car]):'';
  resize()
 }
 function frame(dt,sound){
  const key=(a,b)=>keys.has(a)||keys.has(b),throttle=key('KeyW','ArrowUp'),brake=key('KeyS','ArrowDown'),hand=keys.has('Space');
  const dir=+key('KeyD','ArrowRight')-key('KeyA','ArrowLeft');
  const s=sim,steps=max(1,Math.ceil(dt*120));
  const h=dt/steps;
  for(let i=0;i<steps;i++){
   if(!race||race.elapsed>=0){
    const old=s.dist,side=s.d;
    advance(s,current,track,{throttle,brake,hand,dir},cfg.assist,h);
    if(race)for(const b of race.bots){
     const x=b.dist-old,ds=x-Math.round(x/track.len)*track.len;
     if(abs(ds)<4.7&&abs(b.d-s.d)<2.06&&abs(b.d-side)>=2.05){
      s.d=side;s.angle*=.75
     }else if(ds>=4.6&&ds<7&&abs(b.d-s.d)<2.04&&s.dist-old>ds-4.65+b.v*h){
      s.dist=old+max(0,ds-4.65+b.v*h);s.v=min(s.v,b.v);s.impact=.22
     }
    }
   }
   if(race){race.tick(h);if(race.done)break}
  }
  if(race){
   const t=race.elapsed,cd=$('countdown'),word=t<0?String(min(3,Math.ceil(-t))):'GO!';
   cd.hidden=t>.8;
   if(!cd.hidden&&cd.textContent!==word){
    cd.textContent=word;cd.classList.toggle('go',t>=0);sound?.ping(t<0?465:930)
   }
   $('lap').textContent='LAP '+race.lap+'/'+race.laps;
   $('time').textContent=clock(max(0,t));
   $('best').textContent='POS  '+race.rank+' / '+(race.bots.length+1)
  }else{
   if(s.dist>=track.len-3){
   s.dist-=track.len;s.lap++;
   let best=cfg.records[cfg.car]||Infinity;
   if(!partial&&s.time<best){cfg.records[cfg.car]=s.time;save();$('best').textContent='BEST   '+clock(s.time)}
   if(partial){partial=false;toast('New lap')}else toast((s.time<best?'New best  ·  ':'Lap complete  ·  ')+clock(s.time),3700);s.time=0
  }
  $('lap').textContent='LAP '+String(s.lap).padStart(2,'0');$('time').textContent=clock(s.time);
  }
  if(s.time>4)$('guide').style.opacity='0';
  const kmh=abs(s.v)*3.6,speed=Math.round(kmh*(cfg.units?.621371:1));
  const ratios=[70,118,166,212,261,321];
  if(s.gear<6&&kmh>ratios[s.gear-1])s.gear++;
  if(s.gear>1&&kmh<ratios[s.gear-2]-10)s.gear--;
  let gear=s.v<-.02?'R':s.gear;
  s.rpm=damp(s.rpm,min(8190,max(970+sin(performance.now()*.012)*21,kmh/(gear==='R'?55:ratios[s.gear-1])*7600+(throttle?510:0))),10,dt);
  sound?.update(s.rpm,s.v,throttle,s.slide||s.impact>.3);
  $('speed').textContent=String(speed).padStart(3,'0');$('gear').textContent=gear;$('rev').style.setProperty('--rpm',s.rpm/82+'%');
  const {p,a,slope}=track.sample(s.dist,s.d),heading=a+s.angle+s.drift;
  model.root.position.copy(p);model.root.position.y+=.016;
  model.root.rotation.set(Math.atan(slope*cos(s.angle)),-heading,0,'YXZ');
  model.update(dt,s.v,s.turn,s.stop,s.sway,s.pitch);
  if(!drag){spin=damp(spin,0,5,dt);rise=damp(rise,0,5,dt)}
  yaw+=delta(a+s.angle*.76-yaw)*(1-Math.exp(-dt*8));
  let bob=s.impact*.05*sin(performance.now()*.06)+min(1,kmh/220)*.006*sin(s.dist*2.83);
  let speedFov=min(kmh/210,1)*7,aspect=camera.aspect;
  const forward=(theta,length,y=0)=>new V(sin(theta)*length,y,-cos(theta)*length);
  model.root.visible=cfg.camera!==1;
  if(cfg.camera===0){
   const zoom=1+max(0,1.18-aspect)*.68;
   const distance=(6.52+min(.9,kmh*.003))*zoom,dir=yaw+spin;
   camera.position.copy(p).add(forward(dir,-distance,(2.18+rise)*zoom-distance*slope*cos(spin)+bob));
   const target=p.clone().add(forward(dir,6.6,.72+6.6*slope*cos(spin)-rise*.38));
   camera.lookAt(target);camera.rotateZ(-s.sway*.27);camera.fov=52+speedFov
  }else{
   const cabin=cfg.camera===1;
   let dir=heading-s.drift*.34;
   camera.position.copy(p).add(forward(dir,cabin?-.19:.72,cabin?1.16+bob:1.27+bob));
   if(cabin){camera.position.x-=cos(dir)*.338;camera.position.z-=sin(dir)*.338}
   else camera.position.y+=slope*.72;
   camera.rotation.set(Math.atan(slope)-.054+s.pitch*.71,-dir,s.sway*.5,'YXZ');camera.fov=(cabin?61:57)+speedFov+max(0,.96-aspect)*22
  }
  camera.updateProjectionMatrix();world.update(camera,p,a);
  if(others.size){camera.updateMatrixWorld();updatePeers(dt,p)}
  if(cfg.camera===1&&aspect>1.32&&mirrorFrame++%3===0){
   rearCam.position.copy(p).add(forward(heading,-2.36,1.16-slope*2.36));rearCam.rotation.set(-slope-.065,-heading+PI,0,'YXZ');
   renderer.shadowMap.autoUpdate=false;renderer.setRenderTarget(cab.rearTarget);renderer.clear();renderer.render(scene,rearCam);renderer.setRenderTarget(null);renderer.shadowMap.autoUpdate=true
  }
  renderer.clear();renderer.render(scene,camera);
  $('hud').classList.toggle('cabin',cfg.camera===1);
  $('speedDial').hidden=cfg.camera===1&&innerHeight>=440;
  map.hidden=cfg.camera===1&&aspect>=1.64&&others.size===0;
  $('guide').hidden=cfg.camera===1;
  if(cfg.camera===1){
   cab.update(aspect,s.turn,speed,s.rpm,gear,cfg,new V(-sin(heading+.24),1,-cos(heading+.24)),s.dist,s.d,s.angle);
   renderer.clearDepth();renderer.render(cab.scene,cab.camera)
  }
  if(!map.hidden&&frames++%2===0)drawMap(p,heading);
  if(race?.done)return race
 }
 return {resize,frame,start,reset,pose,clearPeers,receive,relocate,orbit(x,y,first){
  if(first)drag={x,y,spin,rise};
  else if(drag){spin=clamp(drag.spin+(x-drag.x)*.008,-PI,PI);rise=clamp(drag.rise+(y-drag.y)*.009,-1.35,3.8)}
 },release(){drag=null}}
}
