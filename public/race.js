// Cars use metres along the circuit and metres right of its centreline.
// Keep progress unwrapped for scoring, wrap only for traffic and road samples.
const {min,max,abs,sqrt,sin}=Math;
const clip=(x,l,h)=>max(l,min(x,h));
const gap=(x,len)=>x-Math.round(x/len)*len;
const skills=[
 {straight:25,corner:6.5,brake:5,launch:.55},
 {straight:37,corner:11,brake:8,launch:.78},
 {straight:52,corner:16.5,brake:11,launch:.94},
 {straight:67,corner:22,brake:14,launch:1}
];
export const levels=['Easy','Sport','Pro','Expert'];
export function grid(track,player,car,{level,count,laps}){
 const skill=skills[level],len=track.len,finish=len*laps-3;
 // Smooth the curvature over a wheelbase and propagate braking distances
 // backwards around the loop, including the corner across the timing stripe.
 const limits=new Float32Array(len),line=new Float32Array(len);
 for(let i=0;i<len;i++){
  const k=track.sample(i).bend;
  limits[i]=min(skill.straight,sqrt(skill.corner/max(.0001,abs(k))));
  line[i]=clip(k*65,-1.85,1.85)
 }
 for(let i=2*len-1;i>=0;i--){
  const j=i%len;
  limits[j]=min(limits[j],sqrt(limits[(j+1)%len]**2+2*skill.brake))
 }
 const at=(a,x)=>a[((Math.floor(x)%len)+len)%len];
 const bots=Array.from({length:count},(_,i)=>({
  name:['Luca','Mika','Sofia'][i],type:(car+i+1)%3,dist:[-7,-17,-14][i],d:i===1?2.12:-2.12,
  v:0,turn:0,angle:0,side:0,stop:false,acc:0,target:0,pass:0,hold:0,
  reaction:[.18,.27,.11][i]+(3-level)*.12,pace:[.97,.923,1][i],lane:0
 }));
 player.dist=-10;player.d=2.12;
 const you={name:'You',type:car},field=[you,...bots];
 const copy=()=>{you.dist=player.dist;you.v=player.v;you.d=player.d;you.side=sin(player.angle)*player.v};
 copy();
 let elapsed=-3.1,nextDecision=0;
 function plan(b){
  const traffic=[];
  let ahead,nearest=Infinity;
  for(const other of field){
   if(other===b)continue;
   const ds=gap(other.dist-b.dist,len);
   if(abs(ds)>90)continue;
   traffic.push({other,ds});
   if(ds>0&&ds<nearest&&abs(other.d-b.d)<2.45){nearest=ds;ahead=other}
  }
  const pace=at(limits,b.dist+2)*b.pace*[1,1.02,.99][b.type];
  const apex=at(line,b.dist+min(18,b.v*.48))+sin(b.dist*.021+b.type)*.27;
  // Commit to one side until clear. Reject gaps a fast car behind is entering.
  const closing=ahead?max(0,b.v-ahead.v):0;
  if(ahead&&nearest<max(15+b.v*.55,closing*1.35+9)&&pace>ahead.v-.7&&b.hold<=0){
   const choices=[-3.42,3.42,0].filter(x=>abs(x-ahead.d)>2.65&&traffic.every(({other:o,ds})=>
    abs(o.d-x)>2.42||ds>max(10,(b.v-o.v)*.9+7)||ds<min(-7,(b.v-o.v)*.9-5)));
   choices.sort((x,y)=>abs(x-b.d)+.4*abs(x-apex)-abs(y-b.d)-.4*abs(y-apex));
   if(choices.length){b.pass=choices[0];b.hold=1.5}
  }
  let lane=b.hold>0?b.pass:apex;
  let target=pace;
  for(const {other:o,ds} of traffic){
   const offset=b.d-o.d;
   if(abs(ds)<5.4&&abs(offset)>1.3){
    const sign=offset>=0?1:-1;
    if((lane-o.d)*sign<2.58)lane=o.d+sign*2.58
   }
   if(ds>0&&abs(offset)<2.25){
    const spare=max(0,ds-5.8);
    const safe=sqrt(max(0,o.v)**2+2*14*spare);
    target=min(target,safe,max(0,o.v+spare*1.25));
    if(ds<6)target=min(target,max(0,o.v-(6-ds)*3))
   }
  }
  b.lane=clip(lane,-4.05,4.05);
  b.target=elapsed<b.reaction?0:target;
 }
 function tick(dt){
  elapsed+=dt;
  if(elapsed<0||you.time!=null)return;
  copy();
  nextDecision-=dt;
  if(nextDecision<=0){for(const b of bots)plan(b);nextDecision+=1/20}
  for(const b of bots){
   b.hold-=dt;
   const accel=[10.4,9.6,11.2][b.type]*skill.launch/(1+.012*b.v)-.69-.00057*b.v*b.v;
   const wish=clip((b.target-b.v)*4,-16,accel);
   b.acc+=clip(wish-b.acc,-56*dt,42*dt);
   b.stop=b.acc<-1.6;
   b.v=max(0,b.v+b.acc*dt);
   const lateral=clip(13*(b.lane-b.d)-6.6*b.side,-9,9);
   const driftLimit=elapsed<b.reaction?0:min(4.5,max(b.v*.19,b.hold>0?1.8:0));
   b.side=clip(b.side+lateral*dt,-driftLimit,driftLimit);
   b.d=clip(b.d+b.side*dt,-4.1,4.1);
   const bend=track.sample(b.dist).bend;
   b.angle+=clip(Math.atan2(b.side,max(7,b.v))-b.angle,-dt*1.1,dt*1.1);
   b.turn+=(clip(6*bend+b.angle*1.7,-1,1)-b.turn)*dt*8;
   b.dist+=b.v*Math.cos(b.angle)*dt/max(.7,1-bend*b.d);
   // Last line of defence if a driver stops or cuts across a passing line.
   for(const o of field){
    if(o===b||abs(o.d-b.d)>2.04)continue;
    const ds=gap(o.dist-b.dist,len);
    if(ds>0&&ds<4.8){b.dist-=min(4.8-ds,b.v*dt);b.v=min(b.v,max(0,o.v));b.acc=min(0,b.acc)}
   }
  }
  for(const car of field)if(car.time==null&&car.dist>=finish)
   car.time=elapsed-clip((car.dist-finish)/max(.01,car.v),0,dt);
 }
 const order=()=>field.slice().sort((a,b)=>(a.time??Infinity)-(b.time??Infinity)||b.dist-a.dist);
 return {bots,tick,order,level,laps,finish,get elapsed(){return elapsed},get done(){return you.time!=null},
  get rank(){return order().indexOf(you)+1},
  get lap(){return clip(1+Math.floor(max(0,player.dist+3)/len),1,laps)}}
}
