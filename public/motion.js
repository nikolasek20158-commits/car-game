// Maintain a short, ordered snapshot buffer per driver. Packet arrival time
// can jitter, so sample on the sender's timeline and ignore repeat reads.
const {abs,min,max,sin,cos,exp}=Math;
const clip=(x,l,h)=>max(l,min(h,x)), mix=(a,b,t)=>a+(b-a)*t;
const delta=(x,len)=>x-Math.round(x/len)*len;
export function pushPose(r,p,now,rtt,len,live=false){
 if(!live&&now-(r.lastLive??-Infinity)<430)return;
 if(live)r.lastLive=now;
 const stamp=p.stamp??Math.round(now-p.age);
 const q=r.samples??=[];
 const prev=q.at(-1);
 if(prev&&prev.live===live&&stamp<=prev.stamp)return;
 // Estimate the clock offset from the fastest recent deliveries.
 const delay=live?0:min(200,rtt*.5)+(p.age||0);
 const offset=now-delay-stamp;
 if(!prev||prev.live!==live||stamp-prev.stamp>1200){
  q.length=0;r.offset=offset
 }else r.offset=min(offset,r.offset+.002*(stamp-prev.stamp));
 const [x,d,a,v,turn,stop]=p.pose;
 const dist=r.dist+delta(x-r.dist,len);
 if(abs(dist-r.dist)>32){q.length=0;r.dist=dist;r.d=d;r.angle=a}
 q.push({stamp,dist,d,a,v,turn,stop,live});
 if(q.length>9)q.shift()
}
export function samplePose(r,dt,now){
 const q=r.samples,last=q.at(-1);
 const clock=now-r.offset-(last.live?57:55);
 while(q.length>1&&q[1].stamp<=clock)q.shift();
 let x,d,angle,v,turn,stop;
 const a=q[0],b=q[1];
 if(b){
  const t=clip((clock-a.stamp)/(b.stamp-a.stamp),0,1);
  x=mix(a.dist,b.dist,t);d=mix(a.d,b.d,t);angle=mix(a.a,b.a,t);
  v=mix(a.v,b.v,t);turn=mix(a.turn,b.turn,t);stop=t<.5?a.stop:b.stop
 }else{
  const age=max(0,(clock-a.stamp)/1000);
  const limit=a.live?.18:.36,lead=min(age,limit);
  v=age>limit?0:a.v;turn=a.turn;stop=a.stop;angle=a.a;
  x=a.dist+cos(angle)*a.v*lead;
  d=clip(a.d+sin(angle)*a.v*min(.13,lead),-5.12,5.12)
 }
 // Integrate continuously even on frames without packets. Blend residual
 // error instead of restarting a tween with every network response.
 const w=1-exp(-dt*(last.live?24:12));
 const ds=cos(angle)*v*dt;
 const move=ds+(x-r.dist-ds)*w;
 r.dist+=v>1?max(0,move):v< -1?min(0,move):move;
 r.d=mix(r.d,d,w);r.angle=mix(r.angle,angle,w);r.v=v;
 r.turn=mix(r.turn||0,turn,w);r.stop=stop
}
