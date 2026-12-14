import * as T from './three.js';
const {PI,sin,cos,abs,min,max,sqrt}=Math,V=T.Vector3;
const metal=(color,roughness=.38,metalness=.2,more={})=>new T.MeshStandardMaterial({color,roughness,metalness,side:T.DoubleSide,...more});
const solid=(color,opt={})=>new T.MeshBasicMaterial({color,side:T.DoubleSide,...opt});
const carbon=metal(0x15181e,.34,.38),glass=metal(0x091323,.14,.53,{envMapIntensity:1.04}),rubber=metal(0x121217,.85,0),chrome=metal(0xe4e4e6,.24,.89),black=metal(0x060607,.54,0),rim=metal(0x39383a,.22,.75),steel=metal(0x878482,.42,.64);
const cube=new T.BoxGeometry(),ball=new T.SphereGeometry(1,32,14),plane=new T.PlaneGeometry(1,1);
function add(g,geo,mat,x=0,y=0,z=0,w=1,h=1,d=1){
 let obj=new T.Mesh(geo,mat);obj.scale.set(w,h,d);obj.position.set(x,y,z);obj.castShadow=!mat.transparent;obj.receiveShadow=true;g.add(obj);return obj
}
const box=(g,m,...params)=>add(g,cube,m,...params),orb=(g,m,...params)=>add(g,ball,m,...params);
function line(g,mat,v,r=.01,loop=false){
 const path=new T.CatmullRomCurve3(v.map(p=>new V(...p)),loop);
 return add(g,new T.TubeGeometry(path,max(v.length*5,12),r,6,loop),mat)
}
function surface(g,mat,rows,closed=false){
 let pts=[],idx=[],w=rows[0].length;
 rows.forEach((row,i)=>row.forEach((p,j)=>{
  let n=i*w+j;pts.push(...p);
  if(i&&(j||closed)){let a=j?n-1:n+w-1;idx.push(a-w,n-w,n,a-w,n,a)}
 }));
 let geo=new T.BufferGeometry();geo.setIndex(idx);geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));geo.computeVertexNormals();
 return add(g,geo,mat)
}
function panel(g,mat,points,depth=.009){
 let shape=new T.Shape(points.map(p=>new T.Vector2(p[0],p[1])));
 return add(g,new T.ExtrudeGeometry(shape,{depth,bevelSegments:2,bevelThickness:.004,bevelSize:.004}),mat)
}
function stamp(text,w=512,h=96,color='#f4f4ef',back='#101015',family='Black'){
 let c=document.createElement('canvas');c.width=w;c.height=h;let ctx=c.getContext('2d');
 ctx.fillStyle=back;ctx.fillRect(0,0,w,h);ctx.fillStyle=color;ctx.font=h*.74+'px '+family;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,w/2,h*.54,w*.94);
 let map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;return solid(0xffffff,{map,transparent:true})
}
function halo(){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
 const c=canvas.getContext('2d'),grad=c.createRadialGradient(64,64,0,64,64,63);
 for(let [s,a] of [[0,1],[.2,.7],[.5,.19],[1,0]])grad.addColorStop(s,'rgba(255,255,255,'+a+')');
 c.fillStyle=grad;c.fillRect(0,0,128,128);return new T.CanvasTexture(canvas)
}

// Sample cubic longitudinal sections in metres. The extra rows around creases
// preserve the highlights at the edge of a stamping without a faceted silhouette.
const mix=(x,y,t)=>x+(y-x)*t, sat=x=>max(0,min(1,x)), soft=t=>sat(t)**2*(3-2*sat(t));
function spline(rows,x){
 let i=0;
 while(i<rows.length-2&&x>rows[i+1][0])i++;
 const a=rows[max(0,i-1)],b=rows[i],c=rows[i+1],d=rows[min(rows.length-1,i+2)];
 const u=c[0]-b[0],t=sat((x-b[0])/u),h=t*(1-t);
 return b.slice(1).map((_,k)=>{
  k++;return mix(b[k],c[k],t*t*(3-2*t))+u*h*((1-t)*(c[k]-a[k])/(c[0]-a[0])-t*(d[k]-b[k])/(d[0]-b[0]))
 })
}
const series=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n,i));
function meshGrid(group,m,nu,nv,fn){
 const o=surface(group,m,series(nv,v=>series(nu,u=>fn(u,v))));
 const uv=series(nv,v=>series(nu,u=>[u,v])).flat(2);
 o.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));return o
}
// Consolidate rigid parts in each moving assembly, while keeping transparent layers separate.
function batch(group){
 const bins=new Map();
 for(const child of [...group.children]){
  if(!child.isMesh||child.material.transparent)continue;
  const m=child.material;child.updateMatrix();
  if(!bins.has(m))bins.set(m,[]);
  bins.get(m).push(child)
 }
 for(const [m,objects] of bins){
  if(objects.length<2)continue;
  let points=[],ns=[],uv=[],ids=[];
  for(const o of objects){
   const geo=o.geometry,a=geo.attributes,idx=geo.index,normal=new T.Matrix3().getNormalMatrix(o.matrix);
   const v=new V(),off=points.length/3,reverse=o.matrix.determinant()<0;
   for(let i=0;i<a.position.count;i++){
    v.fromBufferAttribute(a.position,i).applyMatrix4(o.matrix);points.push(v.x,v.y,v.z);
    v.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal);ns.push(v.x,v.y,v.z);
    uv.push(a.uv?.getX(i)??0,a.uv?.getY(i)??0)
   }
   for(let i=0;i<(idx?idx.count:a.position.count);i+=3){
    for(let k of reverse?[2,1,0]:[0,1,2])ids.push(off+(idx?idx.getX(i+k):i+k))
   }
   group.remove(o)
  }
  const geo=new T.BufferGeometry();geo.setIndex(ids);
  for(const [key,data,n] of [['position',points,3],['normal',ns,3],['uv',uv,2]])geo.setAttribute(key,new T.Float32BufferAttribute(data,n));
  add(group,geo,m);
 }
}
function perforations(){
 let c=document.createElement('canvas');c.width=128;c.height=222;let ctx=c.getContext('2d');
 ctx.fillStyle='#07080a';ctx.fillRect(0,0,128,222);ctx.lineWidth=7;
 for(let j=-1;j<4;j++)for(let i=-1;i<3;i++){
  const x=i*128+64*(j%2),y=j*111;
  for(let k=0;k<6;k++){
   let t=k*PI/3+PI/6;
   ctx.strokeStyle=['#191d23','#0c0d0e','#23292e','#383c40','#4a4b4c','#36383a'][k];
   ctx.beginPath();ctx.moveTo(x+72*cos(t),y+72*sin(t));ctx.lineTo(x+72*cos(t+PI/3),y+72*sin(t+PI/3));ctx.stroke()
  }
 }
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;
 return solid(0xffffff,{map:tex})
}
function wheelAssembly(group,spinning,type,signX,rear){
 const deep=metal(0x161a20,.29,.69),spoke=metal([0x34383d,0x444344,0x434a54][type],.21,.77),machined=metal(0xb7bdc7,.23,.84);
 const caliper=metal([0xf2310d,0xffc312,0xff7811][type],.26,.33);
 const radius=rear?.353:.344,half=rear?.151:.128;
 const x=d=>signX*(half+d);
 const rings=(mat,profile)=>{
  return meshGrid(spinning,mat,64,profile.length-1,(u,v)=>{
   const [r,d]=profile[Math.round(v*(profile.length-1))],theta=u*2*PI;
   return [x(d),r*sin(theta),r*cos(theta)]
  })
 };
 const disc=(target,mat,r,d,depth,y=0,z=0,n=48)=>{
  let o=add(target,new T.CylinderGeometry(r,r,depth,n),mat,x(d),y,z);o.rotation.z=PI/2;return o
 };
 let tread=[[.245,-2*half],[.304,-2*half],[radius-.015,-2*half+.008],[radius,-2*half+.021]];
 for(let i=1;i<=4;i++){
  let a=-2*half+i*2*half/5;tread.push([radius,a-.005],[radius-.007,a-.003],[radius-.007,a+.003],[radius,a+.005])
 }
 tread.push([radius,-.021],[radius-.005,-.011],[radius-.019,.001],[.303,.005],[.289,.006],[.279,.002],[.271,.002],[.26,-.011]);
 rings(rubber,tread);
 for(let i=0;i<3;i++)rings(rubber,[[.283+i*.004,.004],[.285+i*.004,.007],[.286+i*.004,.004]]);
 for(let j=0;j<36;j++)meshGrid(spinning,rubber,1,2,(u,v)=>{
  const t=(j+.26*v+.1*u)*PI/18;return [x(.004-.009*v),(.313+.021*v)*cos(t),(.313+.021*v)*sin(t)]
 });
 rings(deep,[[.274,-half*1.98],[.274,-.019],[.271,.004],[.266,.009],[.253,.009],[.25,.006],[.25,-2*half]]);
 rings(machined,[[.268,.008],[.265,.01],[.262,.01]]);
 disc(spinning,black,.249,-half*1.74,.01);
 disc(spinning,steel,.212,-.069,.018);
 disc(spinning,deep,.121,-.055,.019);
 for(let i=0;i<32;i++)for(let r of [.166,.19]){
  let a=i*PI/16+r*5;disc(spinning,black,.004,-.059,.004,r*cos(a),r*sin(a),6)
 }
 const brakeZ=(rear?-1:1)*.178;
 orb(group,caliper,x(-.038),0,brakeZ,.037,.119,.052);
 box(group,caliper,x(-.027),0,brakeZ,.025,.166,.089);
 box(group,carbon,x(-.011),0,brakeZ,.004,.09,.009);
 const spokes=type===1?10:5;
 for(let j=0;j<spokes;j++){
  const t=j*2*PI/spokes;
  for(let split of (type===1?[0]:[-1,1])){
   const edge=type===2?.121:.173;
   const surf=(shade,a,b,extra)=>meshGrid(spinning,shade,2,7,(u,v)=>{
    let r=.044+.218*v,theta=t+split*edge*soft(v*1.33)+.102*v*signX;
    let w=mix(.021,type===2?.015:.009,v),offset=w*mix(a,b,u);
    return [x(-.029+.038*sin(v*1.89)+extra),r*cos(theta)-offset*sin(theta),r*sin(theta)+offset*cos(theta)]
   });
   surf(spoke,-1,1,0);surf(type===1?spoke:machined,-1,-.60,.0013);
   for(let k of [-1,1])meshGrid(spinning,deep,1,7,(u,v)=>{
     let r=.044+.218*v,theta=t+split*edge*soft(v*1.33)+.102*v*signX,offset=k*mix(.021,type===2?.015:.009,v);
     return [x(-.029+.038*sin(v*1.89)-.022*u),r*cos(theta)-offset*sin(theta),r*sin(theta)+offset*cos(theta)]
   })
  }
 }
 disc(spinning,deep,.067,-.022,.032);disc(spinning,spoke,.061,-.009,.013);
 disc(spinning,machined,.027,-.001,.008);disc(spinning,black,.023,.004,.006);
 if(type===1)disc(spinning,caliper,.018,.009,.006,0,0,6);
 else for(let j=0;j<5;j++){
  let a=j*2*PI/5;disc(spinning,machined,.008,.001,.012,.044*cos(a),.044*sin(a),6)
 }
 batch(spinning);batch(group)
}
// Keep the same body profiles and lights, but simplify sub-pixel geometry
// on other drivers. Each one can be reused by a subsequent race.
const fineGrid=meshGrid,fineLine=line;
export function vehicle(type,environment,rival=false){
 const meshGrid=rival?(g,m,u,v,f)=>fineGrid(g,m,u>12?Math.ceil(u*.44):u,v>10?Math.ceil(v*.52):v,f):fineGrid;
 const line=rival?(g,m,v,r=.01,loop=false)=>{
  if(r<.005)return;
  return add(g,new T.TubeGeometry(new T.CatmullRomCurve3(v.map(p=>new V(...p)),loop),max(6,Math.ceil(v.length*.75)),r,4,loop),m)
 }:fineLine;
 const c8=type===0,gt=type===1,gtr=type===2;
 const root=new T.Group(),body=new T.Group(),wheels=[],flares=[];
 root.add(body);
 const paint=new T.MeshPhysicalMaterial({
  color:[0x08eb46,0xff2117,0x0866f7][type],metalness:.48,roughness:.185,clearcoat:1,clearcoatRoughness:.052,
  side:T.DoubleSide,envMap:environment,envMapIntensity:2.26,
  emissive:[0x003308,0x330100,0x000e43][type],emissiveIntensity:.39
 });
 // Darken the rocker returns and the undercut below each door. Keep clearcoat
 // reflections bright over the darker base layer as the car changes direction.
 paint.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec3 panelPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n panelPosition = position;');
  shader.fragmentShader='varying vec3 panelPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   float y=panelPosition.y;
   float x=abs(panelPosition.x);
   float lift=smoothstep(.115,.715,y);
   float door=smoothstep(.79,.97,x)*(1.-smoothstep(.42,.89,abs(panelPosition.z)));
   float inset=1.-.26*door*exp(-pow(abs(y-.354)*9.,2.));
   diffuseColor.rgb*=mix(.47,1.08,lift)*inset;`)
 };
 const glazing=metal(0x11202b,.082,.35,{envMap:environment,envMapIntensity:1.65});
 const windows=metal(0x142535,.076,.31,{envMap:environment,envMapIntensity:1.8,transparent:true,opacity:.57,depthWrite:false});
 windows.forceSinglePass=true;
 const piano=metal(0x101217,.14,.56,{envMap:environment,envMapIntensity:1.22}),diffuser=metal(0x20232b,.32,.5);
 const seam=metal(0x0b1014,.44,.29),voidMat=solid(0x050608),grille=perforations();
 const brake=solid(0xff3524),redLED=solid(0xf81106),inner=solid(0x820511);
 const lens=metal(0x510004,.13,.43,{emissive:0x350001}),led=solid(0xe6fcff),whiteCore=solid(0xffd099);
 const glow=halo();
 const ao=add(root,plane,solid(0x020004,{map:glow,transparent:true,opacity:.96,depthWrite:false}),0,.015,0,4.0,7.8);ao.rotation.x=-PI/2;
 const shadow=add(root,plane,solid(0x010108,{map:glow,transparent:true,opacity:1,depthWrite:false}),0,.017,0,3.54,6.1);shadow.rotation.x=-PI/2;
 // Length, axle locations, belt line, roof and overhangs differ on each car.
 const [nose,tail,front,rear,roof]=[[-2.32,2.284,-1.34,1.38,1.226],[-2.27,2.214,-1.266,1.193,1.29],[-2.365,2.334,-1.395,1.385,1.357]][type];
 // z, half width, center deck, peak of fender
 const sections=[
 [[nose,.928,.496,.524],[-2.11,.967,.564,.628],[-1.85,.991,.613,.739],[-1.57,.998,.645,.817],[-1.31,.992,.678,.84],[-1,.967,.719,.821],[-.655,.935,.768,.804],[-.1,.926,.789,.797],[.37,.955,.805,.841],[.74,1.004,.832,.907],[1.24,1.042,.857,.953],[1.57,1.038,.875,.961],[1.923,1.01,.896,.949],[tail,.964,.922,.936]],
 [[nose,.872,.458,.516],[-2.131,.918,.49,.59],[-1.94,.941,.533,.699],[-1.65,.95,.573,.791],[-1.29,.949,.631,.833],[-.986,.914,.695,.813],[-.62,.893,.748,.78],[0,.881,.761,.772],[.389,.906,.78,.805],[.81,.971,.788,.886],[1.19,.998,.813,.928],[1.51,.989,.836,.919],[1.856,.96,.874,.893],[2.074,.939,.878,.844],[tail,.904,.831,.794]],
 [[nose,.897,.662,.648],[-2.17,.944,.714,.747],[-1.8,.967,.753,.839],[-1.43,.994,.792,.876],[-1.157,.987,.824,.879],[-.814,.951,.857,.87],[-.418,.942,.863,.867],[.1,.939,.874,.879],[.55,.967,.889,.933],[1.12,.997,.922,.982],[1.47,1.004,.943,1.001],[1.95,.995,.982,1.019],[tail,.971,1.006,1.002]]
 ][type];
 const bell=(n,w)=>Math.exp(-((n/w)**2));
 const section=z=>{
  let [w,h,e]=spline(sections,z);
  const bustle=bell(z-rear,.5),door=bell(z-.02,.695),arch=bell(z-front,.42),tip=soft((nose+.58-z)/.58);
  if(gt){w+=.009*bustle-.038*door-.046*tip;e+=.039*arch+.024*bustle-.015*door;h-=.033*arch+.018*door}
  if(c8){w+=.017*bustle-.04*door-.024*tip;e+=.019*arch+.03*bustle-.016*door;h-=.037*arch+.012*bustle}
  if(gtr){w+=.021*arch+.014*bustle-.025*door;e+=.023*arch+.014*bustle;h-=.022*arch}
  return [w,h,e]
 };
 const rounding=(rearward,t)=>{t=min(1,abs(t));return (rearward?(gt?.185:c8?.105:.116):.158)*t*t+(rearward?.118:.179)*t**8};
 const tailRow=[[[.106,-.183],[.21,-.06],[.323,.018],[.427,.053],[.498,.061],[.548,.057],[.63,.016],[.726,-.002],[.815,.024],[.868,.04],[.916,.008],[.939,-.032]],
 [[.105,-.162],[.21,-.046],[.335,.033],[.422,.062],[.523,.076],[.634,.062],[.684,.048],[.737,.024],[.803,-.01],[.853,-.063]],
 [[.1,-.148],[.216,-.015],[.378,.037],[.465,.058],[.5,.054],[.566,.013],[.74,-.008],[.88,-.012],[.95,.003],[1,-.008],[1.016,-.05]]][type];
 const noseRow=[[.1,-.034],[.196,.021],[.325,.044],[.416,.056],[.464,.038],[.568,-.036],[.65,-.051],[.71,-.099]];
 const depth=(back,h)=>spline(back?tailRow:noseRow,h)[0];
 const zOffset=(z,x,y,w)=>soft((z-tail+.67)/.67)*(depth(true,y)-rounding(true,x/w))-soft((nose+.83-z)/.83)*(depth(false,y)-rounding(false,x/w));
 const innerH=(z,u)=>{
  let [w,h,e]=section(z),o=abs(u),hood=soft((-z-.72)/.6),ridge=c8?.86:gt?.81:.85;
  const f=soft((o-(gt?.415:.34))/(ridge-(gt?.415:.34)));
  const haunch=bell(z-rear,.62)+.82*bell(z-front,.5);
  const detail=gt?.024*haunch*bell(o-.758,.144)-.024*bell(o-.52,.11)*hood:
   c8?.021*bell(o-.814,.085)*haunch-.022*bell(o-.635,.087)*haunch:
   .019*bell(o-.738,.108)*haunch-.017*bell(o-.473,.05)*hood;
  return detail+mix(h,e,f)-.016*o*o-(gt?.085:.058)*soft((o-ridge)/(1-ridge))**1.15+
   hood*((!gt?.023:0)*Math.exp(-((o-.595)**2)/.0019)-.014*Math.exp(-((o-.487)**2)/.006))
 };
 const deck=(z,u,lift=0)=>{
  const w=section(z)[0],h=innerH(z,u),x=u*w;
  return [x,h+lift,z+zOffset(z,x,h,w)]
 };
 const sideShape=(z,y)=>{
  let [w,h,e]=section(z),f=soft((z-nose)/.45)*soft((tail-z)/.47);
  const waist=soft((z-front-.192)/.356)*soft((rear-.143-z)/.613);
  const arch=min(abs(z-front),abs(z-rear)),lip=soft(1-abs(Math.hypot(arch,max(0,y-.346))-.387)/.05);
  return w+f*((gt?.008:.017)*lip-(gt?.067:.041)*soft((.486-y)/.348)
    -(c8?.093:gt?.048:.065)*waist*bell(y-.347,.184)
    +(gt?.024:.013)*bell(arch,.47)*bell(y-e+.186,.153)
    -(gt?.026:.012)*bell(y-e+.062,.05)
    +(gtr?.016:c8?.021:.006)*waist*bell(y-.624-.108*z,.034)
    -(c8?.081*bell(z-.592,.137)*bell(y-.562,.15):0)
    +.011*waist*Math.exp(-((y-e+.158)**2)/.00078)-.023*soft((y-e+.18)/.12)+.023*soft((y-e+.106)/.034))
 };
 const side=(s,z,y,d=0)=>{
  let w=section(z)[0],x=sideShape(z,y);
  return [s*(x+d),y,z+zOffset(z,x,y,w)]
 };
 const topY=z=>innerH(z,1);
 const archBase=z=>{
  let r=.383,d=min(abs(z-front),abs(z-rear));
  return d<r?.349+sqrt(max(0,r*r-d*d)):.136
 };
 const zs=[...new Set([...series(rival?68:162,t=>mix(nose,tail,t)),...[front,rear].flatMap(a=>series(rival?16:40,t=>a+.383*cos(PI*t)).concat([a-.3831,a+.3831]))])].sort((a,b)=>a-b);
 const cross=zs.map(z=>{
  let e=topY(z),b=min(archBase(z),e-.006),w=section(z)[0];
  const arc=series(rival?19:52,t=>{
   const p=deck(z,t);
   // Drop the floor inside the cabin below the seats and the window line.
   const inside=soft((z+.946)/.18)*soft(((c8?.72:1.29)-z)/.21)*soft((.855-t)/.11);
   p[1]-=.278*inside;return p
  });
  const vertical=series(rival?9:19,t=>side(1,z,mix(e,b,t))).slice(1);
  const row=arc.concat(vertical),p=row.at(-1);
  row.push([p[0]-.009,b-.005,p[2]],[w-.065,b-.005,p[2]]);
  return [...row.slice(1).reverse().map(([x,y,z])=>[-x,y,z]),...row]
 });
 surface(body,paint,cross);
 box(body,black,0,.315,0,1.49,.361,3.54);
 box(body,carbon,0,.122,0,1.68,.049,3.83);
 // Front and rear bumper returns share the terminal body sections.
 const face=(back,x,y,d=0)=>{
  const z=back?tail:nose,w=section(z)[0],l=back?1:-1;
  return [x,y,z+l*(depth(back,y)-rounding(back,x/w)+d)]
 };
 const R=(x,y,d=0)=>face(true,x,y,d),F=(x,y,d=0)=>face(false,x,y,d);
 for(const back of [true,false]){
  const z=back?tail:nose,w=section(z)[0];
  meshGrid(body,paint,64,40,(u,v)=>{
    const x=(u*2-1)*w;
    return face(back,x,mix(.134,innerH(z,x/w),v))
  });
 }
 // Ribbons of fascia detail conform to the doubly curved bumper instead of sitting on a flat cap.
 function ribbon(fn,mat,nodes,stand=.004,steps=24){
  let [a,b]=[nodes[0][0],nodes.at(-1)[0]];
  const o=meshGrid(body,mat,steps,6,(u,v)=>{
   let x=mix(a,b,u),[bot,top]=spline(nodes,x);
   if(c8||gtr){
    let i=0;while(i<nodes.length-2&&x>nodes[i+1][0])i++;
    let a0=nodes[i],a1=nodes[i+1],f=(x-a0[0])/(a1[0]-a0[0]);
    const crease=mat===brake||mat===inner||mat===lens?.95:.76;
    bot=mix(bot,mix(a0[1],a1[1],f),crease);top=mix(top,mix(a0[2],a1[2],f),crease)
   }
   return fn(x,mix(bot,top,v),stand)
  });
  if(mat===grille){
    const p=o.geometry.attributes.position,uv=o.geometry.attributes.uv;
    for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)*38,p.getY(i)*22);
  }
  return o
 }
 const strip=(fn,mat,points,r=.006,d=.012)=>line(body,mat,points.map(([x,y])=>fn(x,y,d)),r);
 const twice=arr=>arr.slice(1).reverse().map(([x,b,t])=>[-x,b,t]).concat(arr);
 const vent=(fn,arr,d=.004)=>ribbon(fn,grille,arr,d);
 const flare=(x,y,z,w,h)=>{
   const f=new T.Sprite(new T.SpriteMaterial({map:glow,color:0xff1002,transparent:true,opacity:.29,blending:T.AdditiveBlending,depthWrite:false}));
   f.position.set(x,y,z);f.scale.set(w,h,1);body.add(f);flares.push(f)
 };


 // Roof arch, compound windscreen curvature, sail panels and flush side glass.
 const cab=[
 [[-1.10,.712,.729],[-.991,.777,.769],[-.634,.733,.989],[-.27,.655,1.18],[-.075,.64,1.214],[.28,.642,1.216],[.496,.645,1.197],[.695,.633,1.152],[1.23,.572,1.01],[1.847,.543,.897]],
 [[-1.02,.755,.7],[-.918,.772,.75],[-.535,.694,1.041],[-.26,.656,1.208],[-.012,.639,1.274],[.286,.638,1.298],[.577,.632,1.273],[.862,.613,1.205],[1.225,.591,1.065],[1.718,.569,.87]],
 [[-1.115,.759,.816],[-.95,.782,.898],[-.55,.74,1.166],[-.293,.703,1.303],[-.09,.677,1.355],[.473,.685,1.366],[.731,.677,1.334],[.99,.645,1.242],[1.4,.619,1.053],[1.695,.599,.945]]
 ][type];
 const c0=cab[0][0],c1=cab.at(-1)[0],r0=gt?-.201:gtr?-.204:-.22,r1=gt?.65:gtr?.76:.505;
 function canopy(z,u,off=0){
  let [w,y]=spline(cab,z),bias=soft((r0-z+.15)/.72)*.102-soft((z-r1)/.75)*.114;
  return [u*w,y-.052*u*u-.017*u**8+off,z+bias*u*u]
 }
 const glassRun=(m,a,b,r=.997,raise=0)=>meshGrid(body,m,26,32,(u,v)=>canopy(mix(a,b,v),(u*2-1)*r,raise));
 glassRun(windows,c0,r0);
 glassRun(windows,r1,c1);
 // Dashboard, deep tub, two bucket seats and padded head restraints visible through the glass.
 const fabric=metal(0x202126,.74,.03),seatTrim=metal([0x235634,0xb02a23,0x8c1f23][type],.5,.05);
 box(body,black,0,.526,0,1.53,.125,1.7);
 box(body,carbon,0,gtr?.781:.707,-.729,1.51,.114,.34);
 box(body,black,0,.71,c8?.581:1.042,1.42,.37,.11);
 box(body,black,0,.661,0,.244,.234,1.15);
 for(const s of [-1,1]){
  const y=roof-.197;
  orb(body,fabric,s*.371,y-.208,.303,.226,.261,.084).rotation.x=.19;
  orb(body,black,s*.371,y,.345,.128,.116,.08);
  for(const a of [-1,1]){
   orb(body,fabric,s*.371+a*.171,y-.225,.216,.063,.17,.142).rotation.x=.24;
   line(body,seatTrim,[[s*.371+a*.168,y-.376,.095],[s*.371+a*.166,y-.175,.089],[s*.371+a*.104,y-.092,.24]],.012);
  }
  box(body,black,s*.749,gtr?.721:.65,0,.115,.245,1.47)
 }
 const helm=add(body,new T.TorusGeometry(.164,.019,8,36),fabric,-.369,gtr?.876:.813,-.396);helm.rotation.x=-.25;
 orb(body,carbon,-.369,gtr?.876:.813,-.39,.074,.069,.046);
 line(body,piano,series(32,t=>canopy(c0+.132,1.88*t-.94,.007)),.013);
 for(const x of [-.49,.36])line(body,carbon,series(12,t=>canopy(c0+.14+t*.036,x-.369+t*.74,.024)),.008);
 glassRun(paint,r0,r1,1,.008);
 for(const z of [r0,r1])line(body,piano,series(22,u=>canopy(z,2*u-1,.006)),.009);
 for(const s of [-1,1]){
  const lower=(z,d=0)=>{
   const p=deck(z,s*.879,d);
   return p
  };
  const window=(z,v,d=0)=>{
   let a=canopy(z,s),b=lower(a[2]);
   return [s*d+mix(a[0],b[0],v)+s*.014*sin(v*PI),mix(a[1],b[1]-.02,v),a[2]]
  };
  const fall=gt?.57:gtr?.607:.373;
  meshGrid(body,windows,64,10,(u,v)=>window(mix(c0,c1,u),v));
  line(body,gtr?piano:paint,series(24,t=>canopy(mix(c0+.035,r1+.06,t),s,.001)),gt?.026:.029);
  line(body,seam,series(22,t=>window(mix(c0+.047,r1-.008,t),.067,.006)),.01);
  line(body,seam,series(24,t=>lower(mix(-.812,r1+.021,t),.004)),.006);
  meshGrid(body,piano,4,8,(u,v)=>window(fall-.04+.069*u+v*.088,v,.008));
  const quarter=gt?1.19:gtr?1.128:.62;
  const edge=v=>r1-.036+(quarter-r1+.036)*(gt?sin(v*PI*.54)**.62:gtr?soft(v*1.28):v*.88);
  if(gtr)line(body,piano,series(28,t=>window(mix(c0+.14,quarter,t),.943,.018)),.016);
  line(body,piano,series(24,t=>window(edge(t),t,.019)),.012);
  line(body,piano,series(50,t=>window(mix(c0+.166,quarter,t),.943,.015)),.009);
  const finA=r1-.005,finB=c1-.004;
  meshGrid(body,paint,32,12,(u,v)=>{
   let z=mix(finA,finB,u),outer=window(z,v,.005),bound=gt?.71:c8?.56:.69;
   let inner=canopy(z,s*mix(.997,bound,soft(u*2.7)),.01);
   const p=v<.42?inner.map((x,i)=>mix(x,window(z,0,.011)[i],v/.42)):window(mix(edge((v-.42)/.58),finB,u),(v-.42)/.58,.021);
   p[1]+=(gt?.035:.024)*sin(v*PI)*sin(u*PI);return p
  });
  line(body,paint,series(25,u=>canopy(mix(finA,finB,u),s*mix(.995,gt?.71:c8?.56:.69,soft(u*2.7)),.013)),.014);
  // Mirror stalk, body-colour cap and dark glass.
  let my=gtr?.972:.899;
  line(body,piano,[[s*.806,my-.107,-.721],[s*.954,my-.054,-.741],[s*1.028,my,-.742]],.025);
  orb(body,piano,1.064*s,my+.012,-.74,.148,.066,.094);
  orb(body,paint,1.064*s,my+.033,-.759,.149,.055,.086);
  orb(body,chrome,1.064*s,my+.016,-.68,.109,.044,.024);
  line(body,led,[[s*1.196,my+.02,-.78],[s*1.141,my+.013,-.837],[s*1.064,my+.009,-.85]],.004);
  // Sills, door shuts and recessed handles.
  const S=(z,y,d)=>side(s,z,y,d);
  const shut=[[-.838,topY(-.838)],[-.823,.611],[-.8,.371],[-.681,.224],[-.311,.199],[.148,.208],[.353,.253],...(c8?[[.501,.31],[.576,.412]]:[[.493,.49],[.516,.574],[.532,.63],[.545,.695],[.564,topY(.564)]])];
  const join=new T.CatmullRomCurve3(shut.map(([z,y])=>new V(z,y,0)));
  line(body,seam,series(54,t=>{const p=join.getPoint(t);return S(p.x,p.y,.004)}),.0033);
  const handle=S(.36,topY(.36)-.055,.004);
  orb(body,piano,...handle,.014,.017,.089);
  orb(body,c8?carbon:chrome,handle[0]+s*.009,handle[1]+.006,handle[2],.013,.007,.072);
  meshGrid(body,diffuser,40,4,(u,v)=>{
   const z=mix(front+.39,rear-.39,u);
   return S(z,.094+v*.1,.01+.053*(1-v)+.039*u**6)
  });
  line(body,paint,series(25,t=>S(mix(front+.39,rear-.39,t),.189+.05*t**8,.011)),.011);
  if(c8){
   let intake=[[.04,.707,.709],[.27,.662,.734],[.445,.535,.751],[.58,.311,.777],[.68,.352,.763],[.818,.626,.743],[.866,.706,.706]];
   meshGrid(body,paint,32,12,(u,v)=>{
    let a=spline([[0,.035,.711],[.27,.378,.66],[.63,.526,.505],[1,.581,.302]],u);
    return S(a[0]-.23*v,a[1]-.061*v,.005+.077*(1-v)**2*sin(PI*u))
   });
   ribbon(S,piano,intake,.016);vent(S,[[.492,.637,.693],[.551,.485,.692],[.611,.428,.706],[.736,.68,.704]],.018);
   line(body,piano,series(24,t=>{const [z,y]=spline([[0,.035,.711],[.27,.378,.66],[.63,.526,.505],[1,.581,.302]],t);return S(z,y,.013+.076*sin(t*PI))}),.012);
   strip(S,paint,[[-.55,.226],[.052,.247],[.43,.272],[.591,.324]],.012,.021);
   strip(S,paint,[[.031,.714],[.4,.753],[.79,.784],[.9,.749]],.015,.023);
  }
  if(gtr){
   ribbon(S,piano,[[-.931,.578,.679],[-.82,.423,.744],[-.658,.662,.691]],.013);
   strip(S,chrome,[[-.913,.654],[-.822,.452],[-.696,.679]],.011,.023)
  }
  for(const z of [front,rear]){
   const back=z===rear,track=section(z)[0]-(back?.153:.133);
   const g=new T.Group(),roll=new T.Group();g.add(roll);root.add(g);g.position.set(s*track,back?.349:.34,z);
   wheels.push({g,roll,steer:!back});if(!rival)wheelAssembly(g,roll,type,s,back);
   else{
    const radius=back?.353:.344,half=back?.151:.128;
    const disc=(m,r,d,w)=>{add(roll,new T.CylinderGeometry(r,r,w,22),m,d*s).rotation.z=PI/2};
    disc(rubber,radius,0,half*2);disc(rim,.268,half,.012);disc(black,.24,half+.008,.008);
    for(let i=0;i<5;i++){
     const a=i*PI/5;
     box(roll,steel,s*(half+.014),0,0,.01,.48,.024).rotation.x=a
    }
    batch(roll)
   }
   // Continuous lips and shadowed wheel liners.
   const arch=t=>[z+.383*cos(PI*t),.349+.383*sin(PI*t)];
   line(body,seam,series(44,t=>S(...arch(t),-.006)),.013);line(body,paint,series(44,t=>S(...arch(t),.002)),.008);
   meshGrid(body,rubber,48,3,(u,v)=>S(...arch(u),-.018-.287*v));
   const shade=add(root,plane,solid(0x040407,{map:glow,transparent:true,opacity:.99,depthWrite:false}),s*track,.02,z,.82,1.3);shade.rotation.x=-PI/2
  }
  // Hood creases and perimeter seams are indexed on the actual curved skin.
  line(body,seam,series(24,t=>deck(mix(nose+.106,-.975,t),s*(gt?.58:.472+.178*t),.002)),.0033);
  if(gt||gtr){
   let vz=gt?-1.954:-1.64;
   meshGrid(body,piano,10,8,(u,v)=>deck(vz+(gt?.112:.275)*v,s*((gt?.123:.312)+u*(gt?.25:.12)*(1-.41*v)),.006))
  }
 }
 if(c8){
  // Sloped glass engine cover with separate louvres and side air channels.
  for(let s of [-1,1]){
   meshGrid(body,piano,20,5,(u,v)=>canopy(.791+u*.932,s*(.555+v*.156),.052));
   for(let j=0;j<10;j++)line(body,rim,series(5,t=>canopy(.841+j*.087,s*(.565+t*.141),.056)),.012)
  }
  // Detailed intake runners sit beneath the sloped engine glass.
  const manifold=metal(0x971f1a,.31,.31);
  meshGrid(body,black,20,20,(u,v)=>canopy(.56+1.23*v,(2*u-1)*.597,-.036));
  for(let s of [-1,1]){
   meshGrid(body,manifold,12,24,(u,v)=>canopy(.856+.684*v,s*(.17+.234*u+.023*sin(v*PI)),-.021+.011*sin(u*PI)));
   for(let j=0;j<4;j++){
    meshGrid(body,carbon,8,7,(u,v)=>canopy(.884+.16*j+v*.108,s*(.012+u*.181),-.012+.01*sin(v*PI)));
    line(body,steel,series(7,t=>canopy(.894+.16*j+.074*t,s*.422,-.007)),.008)
   }
   for(let j=0;j<3;j++)line(body,rim,series(10,t=>canopy(.89+.58*t,s*(.316+.028*j),-.007)),.004);
   line(body,steel,series(15,t=>canopy(.888+.604*t,s*.284,-.009)),.008);
   for(let j=0;j<5;j++){
    line(body,carbon,series(8,t=>canopy(.862+j*.138,s*(.052+t*.109),-.016)),.018);
    line(body,rim,series(6,t=>canopy(.858+j*.138,s*(.426+t*.079),-.004)),.011)
   }
  }
  for(const z of [.762,1.609,1.685,1.761])meshGrid(body,carbon,26,3,(u,v)=>canopy(z+.033*v,(u*2-1)*.537,.006+.016*v))

 }
 if(gt){
  meshGrid(body,carbon,38,10,(u,v)=>deck(1.695+.286*v,(u*2-1)*.42,.012));
  for(let i=0;i<22;i++)line(body,rim,series(7,t=>deck(1.687+.302*t,(i-10.5)*.038,.021)),.009);
  line(body,brake,series(20,t=>canopy(1.571,(2*t-1)*.32,.014)),.009)
 }


 // Recesses, bezels, light guides and reflectors on the rear.
 if(gt){
  ribbon(R,piano,twice([[0,.616,.737],[.397,.63,.735],[.706,.621,.759],[.853,.639,.755],[.896,.698,.74]]),.009,72);
  ribbon(R,lens,twice([[0,.69,.732],[.512,.684,.728],[.805,.664,.745],[.892,.709,.731]]),.014,68);
  strip(R,brake,series(40,t=>{let x=(t*2-1)*.892;return [x,.716-.012*sin(x*3.48)**2+.006*x**4]}),.009,.025)
 }
 if(c8){
  ribbon(R,piano,twice([[0,.378,.548],[.214,.38,.547],[.273,.39,.516],[.376,.437,.461]]),.007);
  strip(R,seam,series(32,u=>[(u-.5)*1.84,.836+.018*(u-.5)**2]),.004,.01);
  ribbon(R,paint,twice([[0,.575,.62],[.27,.574,.617],[.39,.574,.598],[.49,.561,.566]]),.006);
  strip(R,carbon,[[-.286,.402],[-.273,.54],[0,.55],[.273,.54],[.286,.402]],.008,.016);
  strip(R,brake,[[0-.208,.883],[0,.883],[.208,.883]],.007,.014)
 }
 if(gtr){
  ribbon(R,carbon,twice([[0,.346,.554],[.226,.347,.554],[.3,.389,.526],[.474,.475,.509]]),.008);
  strip(R,seam,series(40,t=>[(t-.5)*1.847,.935]),.004,.007);
  strip(R,redLED,[[0-.145,.967],[0,.967],[.145,.967]],.009,.012);
  const badge=R(0,.813,.018);
  add(body,new T.TorusGeometry(.051,.007,7,32),chrome,...badge);
  box(body,steel,badge[0],badge[1],badge[2]+.006,.125,.023,.012);
  add(body,plane,stamp('NISSAN',300,76,'#16191b','#0000'),0,.813,badge[2]+.014,.109,.024)
 }
 // Sculpted dark lower bumper with mesh and separate fins.
 const low=gt?[[0,.127,.37],[.346,.131,.358],[.586,.145,.339],[.794,.181,.339],[.895,.17,.242]]:
  c8?[[0,.112,.344],[.307,.117,.357],[.507,.136,.395],[.786,.136,.397],[.895,.158,.355],[.948,.175,.273]]:
  [[0,.117,.322],[.298,.122,.348],[.48,.133,.411],[.771,.141,.405],[.943,.172,.315]];
 ribbon(R,diffuser,twice(low),.012,80);
 ribbon(R,piano,twice([[0,.126,.309],[.288,.114,.295],[.39,.113,.238],[.497,.128,.145]]),.019);
 vent(R,twice([[0,.231,.311],[.245,.23,.308],[.342,.228,.275],[.376,.223,.227]]),.027);
 for(let i of [-3,-2,-1,1,2,3]){
  let x=i*.123,y=.128+.021*abs(i);
  meshGrid(body,diffuser,3,7,(u,v)=>[x*(.96+v*.092),mix(.091,y+.069,u),tail-.306+.328*v-.021*u]);
  line(body,rim,[[x*.968,.091,tail-.30],[x*1.03,.091,tail+.019],[x*1.05,y+.047,tail+.012]],.009)
 }
 for(let s of [-1,1]){
  const rearMap=(x,y,d)=>R(s*x,y,d),frontMap=(x,y,d)=>F(s*x,y,d);
  if(c8){
   // The C8 has two independent, folded boomerang guides per light.
   ribbon(rearMap,piano,[[.274,.755,.775],[.375,.657,.786],[.48,.606,.802],[.692,.632,.822],[.88,.689,.84],[.936,.78,.821]],.009);
   for(let j=0;j<2;j++){
    const step=j*.28,Y=j*.026,X=.332+step;
    const eye=(u,v,d)=>rearMap(X+u,Y+v,d);
    ribbon(eye,lens,[[0,.76,.769],[.065,.651,.781],[.168,.651,.789],[.225,.667,.793],[.27,.776,.797]],.018);
    ribbon(eye,inner,[[.02,.746,.757],[.081,.669,.765],[.199,.683,.773],[.25,.756,.78]],.027);
    ribbon(eye,brake,[[.008,.756,.767],[.034,.741,.775],[.206,.753,.785],[.253,.769,.793],[.266,.785,.794]],.034);
    ribbon(eye,brake,[[.01,.753,.76],[.065,.665,.703],[.178,.668,.691],[.217,.68,.707],[.26,.775,.784]],.032);
    ribbon(eye,voidMat,[[.054,.731,.739],[.093,.70,.738],[.183,.706,.743],[.223,.748,.75]],.041);
    strip(eye,redLED,[[.021,.76],[.129,.771],[.258,.787]],.004,.043)
   }
   vent(rearMap,[[.685,.55,.563],[.769,.426,.628],[.82,.391,.654],[.876,.398,.671],[.932,.656,.693]],.009);
   strip(rearMap,piano,[[.691,.553],[.765,.432],[.813,.402],[.875,.412],[.927,.66]],.012,.018);
   for(let j=0;j<5;j++)strip(rearMap,rim,[[.791-j*.017,.452+j*.034],[.871+j*.005,.467+j*.034]],.005,.023);
   strip(rearMap,seam,[[.387,.627],[.462,.578],[.688,.552]],.004,.011);
   flare(...rearMap(.609,.717,.088),.75,.315);
  }
  if(gt){
   ribbon(rearMap,brake,[[.526,.68,.69],[.604,.654,.672],[.765,.65,.667],[.881,.706,.716]],.025);
   ribbon(rearMap,lens,[[.656,.331,.337],[.76,.324,.351],[.87,.324,.35],[.892,.332,.337]],.022);
   vent(rearMap,[[.733,.372,.485],[.81,.364,.514],[.854,.377,.538],[.895,.417,.542]],.009);
   for(let i=0;i<3;i++)strip(rearMap,rim,[[.744,.396+.034*i],[.879,.412+.043*i]],.006,.017);
   strip(rearMap,seam,[[.504,.628],[.499,.593],[.432,.581],[.001,.579]],.0031,.013);
   flare(...rearMap(.641,.681,.071),.76,.231)
  }
  if(gtr){
   for(let j=0;j<2;j++){
    const r=j?.137:.117,x=.457+j*.284,y=.757;
    const ring=(m,lo,hi,lift,bow=0)=>{
     meshGrid(body,m,56,4,(u,v)=>{
      let k=mix(lo,hi,v)*r,t=2*PI*u;
      return rearMap(x+cos(t)*k,y+sin(t)*k,lift+bow*sin(PI*v))
     })
    };
    ring(piano,0,1.08,.007,.024);ring(rim,.975,1.069,.021,.012);ring(lens,0,.988,.034,.01);
    ring(inner,.51,.925,.048,.009);ring(brake,.637,.841,.057,.003);ring(redLED,.848,.887,.059);
    ring(lens,0,.58,.057,.015);ring(j?lens:chrome,0,.36,.069,.009);ring(j?inner:glass,0,.278,.081);
    flare(...rearMap(x,y,.108),.48,.458)
   }
   strip(rearMap,seam,[[.31,.915],[.307,.693],[.359,.587],[.626,.566],[.809,.559],[.928,.551]],.003,.015);
   ribbon(rearMap,lens,[[.467,.378,.395],[.579,.393,.413],[.879,.343,.368]],.022)
  }
  // Heat-darkened exhaust barrels, rolled metal lips and deep black bores.
  if(c8){
   strip(rearMap,rim,[[.307,.762],[.538,.796],[.82,.821],[.915,.809]],.005,.035);
   strip(rearMap,chrome,[[.72,.725],[.811,.737]],.008,.053);
  }
  if(gt){
   for(let j=0;j<15;j++){
    const x=.545+.0215*j;
    strip(rearMap,inner,[[x,.677],[x+.009,.698]],.002,.027)
   }
  }
  const sockets=gt?[.09]:c8?[.626,.777]:[.605,.787];
  for(let x of sockets){
   let r=gt?.079:gtr?.083:.068,y=gt?.242:.243;
   const endX=gt?.086:.094;
   ribbon(rearMap,piano,[[x-endX,.198,.291],[x-.048,.154,.326],[x+.047,.156,.329],[x+endX,.198,.291]],.032);
   const [px,py,pz]=rearMap(x,y,.095);
   const barrel=(m,profile)=>meshGrid(body,m,36,profile.length-1,(u,v)=>{
     const [rad,axial]=profile[Math.round(v*(profile.length-1))],theta=u*2*PI;
     return [px+r*rad*cos(theta),py+r*rad*(c8?.89:1)*sin(theta),pz+axial-.012*cos(theta)*s]
   });
   barrel(steel,[[1,-.153],[1,-.024],[.992,-.005],[.976,.001]]);
   barrel(chrome,[[1.01,-.015],[1.015,-.004],[.96,.004],[.879,.004],[.838,-.003]]);
   barrel(black,[[.858,.001],[.828,-.034],[.732,-.059]]);
   barrel(voidMat,[[.844,-.016],[0,-.023]]);
  }
  if(c8)strip(rearMap,lens,[[.537,.36],[.777,.359],[.851,.348]],.012,.031);
  if(gtr)strip(rearMap,redLED,[[.487,.39],[.578,.401],[.868,.354]],.006,.033);
  // A small inset badge on the nose.
  if(c8){
   meshGrid(body,piano,5,4,(u,v)=>deck(-2.187+.079*u+.041*v,s*u*.087,.007));
   meshGrid(body,s>0?lens:chrome,5,3,(u,v)=>deck(-2.178+.077*u+.021*v,s*u*.077,.01))
  }
  // Projector housings follow the fenders in both axes.
  const hoodPt=(z,f,h)=>deck(z,f*s,h);
  if(gt){
   // Fair the oval lamp surround into the two raised fender crowns.
   const bowl=(x,y,d)=>{
    const dome=.034*(1-x*x-y*y)+d;
    return [s*(.688+.147*x+.014*y),.622+.129*y+.012*x+.597*dome,-2.042+.148*y+.033*x-.803*dome]
   };
   const ring=(m,lo,hi,d,bulge=0)=>meshGrid(body,m,64,5,(u,v)=>{
    const r=mix(lo,hi,v),a=2*u*PI;
    return bowl(cos(a)*r,sin(a)*r,d+bulge*sin(PI*v))
   });
   meshGrid(body,paint,64,8,(u,v)=>{
    let a=cos(u*2*PI),b=sin(u*2*PI),t=soft(v),p=bowl(a,b,0);
    let z=-1.978+.294*b,q=hoodPt(z,.745+.216*a+.024*b,.003);
    return p.map((val,i)=>mix(val,q[i],v)+(i===1?.016:0)*sin(PI*v))
   });
   ring(piano,0,1.022,.006,.003);ring(chrome,.954,.988,.009);ring(glazing,0,.958,.012);
   ring(led,.819,.861,.014);ring(rim,.36,.404,.015);ring(glass,0,.361,.017,.007);
   for(const a of [-1,1])for(const b of [-1,1]){
    let p=bowl(.35*a,.35*b,.019);
    orb(body,chrome,...p,.023,.021,.015);orb(body,led,p[0],p[1]+.006,p[2]-.01,.018,.014,.011)
   }
  }else{
   const cover=(u,v,d)=>{
    const z=nose+.025+(c8?.521:.581)*u;
    const x=mix(c8?.465:.541,c8?.943:.944,u)+sin(PI*u)**.7*mix(c8?-.097:-.156,c8?.114:.111,v);
    const p=hoodPt(z,x,d);
    p[1]-=(1-u)**3*(c8?.021:.045)*(1-.66*v);
    p[2]-=d+.024*(1-u)**2;
    return p
   };
   meshGrid(body,piano,32,12,(u,v)=>cover(u,v,.01));
   for(const k of [0,1])meshGrid(body,carbon,32,3,(u,v)=>cover(u,k,.011-.049*v));
   line(body,chrome,series(17,t=>cover(.08+.852*t,.912,.023)),.004);
   meshGrid(body,glazing,30,8,(u,v)=>cover(.038+.918*u,.083+v*.813,.015));
   line(body,led,series(16,t=>cover(.036+t*.902,.14,.026)),.009);
   line(body,led,series(11,t=>cover(.627+t*.269,.16+.58*t,.028)),.008);
   for(let i=0;i<3;i++){
    let p=cover(.275+i*.133,.594,.021);
    orb(body,chrome,...p,.032,.01,.039);orb(body,glazing,p[0],p[1]+.007,p[2],.026,.009,.027)
   }
   line(body,solid(0xff8419),series(7,t=>cover(.713+t*.209,.881,.026)),.006)
  }
  if(gt){
   vent(frontMap,[[.546,.167,.334],[.615,.162,.371],[.809,.177,.379],[.88,.238,.339]]);
   strip(frontMap,led,[[.593,.363],[.753,.369],[.846,.356]],.01,.021)
  }else{
   vent(frontMap,[[.468,.167,.192],[.61,.167,.357],[.815,.168,.405],[.876,.21,.391]]);
   for(let j=0;j<3;j++)strip(frontMap,rim,[[.599,.197+j*.044],[.862,.207+j*.061]],.009,.019);
   if(c8){
    ribbon(frontMap,piano,[[.331,.407,.418],[.54,.386,.422],[.804,.4,.452],[.89,.415,.451]],.021);
    ribbon(frontMap,paint,[[.457,.162,.188],[.548,.165,.29],[.673,.164,.391],[.698,.184,.396]],.024);
    strip(frontMap,paint,[[.425,.159],[.559,.176],[.673,.194],[.865,.177]],.013,.028);
    strip(frontMap,chrome,[[.594,.405],[.78,.42],[.843,.428]],.004,.034)
   }else{
    for(let i=0;i<5;i++)orb(body,led,...frontMap(.58+.063*i,.403+i*.003,.029),.016,.009,.009);
    strip(frontMap,carbon,[[.49,.182],[.565,.362],[.857,.385]],.018,.021)
   }
   strip(frontMap,gtr?led:carbon,[[.457,.373],[.652,.403],[.864,.424]],gtr?.013:.01,.016)
  }
 }
 if(gt){
  meshGrid(body,metal(0xe9b544,.22,.61),12,5,(u,v)=>deck(-2.073+.064*v,(u-.5)*.064*sqrt(v),.008))
 }
 if(gtr){
  vent(F,twice([[0,.172,.607],[.376,.168,.603],[.492,.304,.594],[.592,.56,.594]]),.01);
  ribbon(F,piano,twice([[0,.32,.42],[.386,.323,.425],[.477,.369,.398]]),.024);
  const emblem=add(body,plane,stamp('GT-R',192,94,'white','#100e10','Sport'),0,.508,F(0,.508,.055)[2],.151,.073);emblem.rotation.y=PI;
  strip(F,chrome,[[-.56,.576],[-.387,.363],[0,.354],[.387,.363],[.56,.576]],.014,.034)
 }else{
  vent(F,twice([[0,.164,.362],[.283,.166,.367],[.368,.171,.374],[.482,.327,.365]]),.01);
  for(let i=-1;i<=1;i++)strip(F,rim,[[i*.271,.177],[i*.316,.347]],.009,.026)
 }
 if(!gtr){
  ribbon(F,piano,twice([[0,.355,.383],[.181,.359,.388],[.37,.367,.388],[.501,.365,.382]]),.012);
  strip(F,seam,series(34,t=>[(t-.5)*1.047,.424+.005*cos(t*PI*2)]),.003,.009)
 }
 meshGrid(body,diffuser,64,5,(u,v)=>F((2*u-1)*section(nose)[0],.09+.056*v,.058-.034*v));
 const name=stamp(['C O R V E T T E','P O R S C H E','GT-R'][type],gtr?234:590,88,c8?'#141516':'#faf9f2','#0000');
 const nameY=gt?.66:gtr?.712:.692;
 const nameWidth=gtr?.133:gt?.709:.467;
 meshGrid(body,name,32,2,(u,v)=>R((u-.5)*nameWidth+(gtr?.179:0),nameY+(v-.5)*.056,.045));
 if(gt)add(body,plane,stamp('GT3',240,76,'#1c181b','#0000','Sport'),0,.537,R(0,.537,.015)[2],.148,.051);
 const plateY=gt?.435:gtr?.458:.464;
 const plate=R(0,plateY,.039);
 box(body,piano,...plate,.456,.144,.034);
 box(body,steel,plate[0],plate[1],plate[2]+.017,.439,.132,.007);
 add(body,plane,stamp('APEX  PASS',512,132,'#f1f0dc','#0b0f14','Cond,Arial,sans-serif'),0,plateY,plate[2]+.023,.425,.121);
 for(let s of [-1,1])orb(body,chrome,.189*s,plateY+.039,plate[2]+.026,.006,.006,.004);
 // Tapered wing profiles. The GT3 has two swan-neck mounts, the GT-R uses a bridged pedestal.
 const span=c8?.937:gt?.974:.888;
 function foil(u,v,y){
  let x=2*u-1,k=abs(x),chord=gt?.306:c8?.136:.254;
  return [x*span,(c8?.991:gt?1.179:1.188)+y+.029*k**3+.044*(v-.5)+.013*sin(PI*v),
    tail-(c8?.032:gt?.117:.208)-.096*k**3+(v-.5)*chord*(1-.28*k)]
 }
 const wingMat=gtr?paint:piano;
 for(let h of [-.028,0])meshGrid(body,wingMat,44,10,(u,v)=>foil(u,v,h));
 for(let edge of [0,1]){
  meshGrid(body,wingMat,44,2,(u,v)=>foil(u,edge,-.028*v));
  meshGrid(body,wingMat,2,12,(u,v)=>foil(edge,v,-.028*u))
 }
 for(let s of [-1,1]){
  if(gt){
   for(let j=0;j<3;j++)orb(body,steel,s*.977,1.185+.022*j,tail-.3+.093*j,.004,.006,.006);
   strip((x,y,d)=>R(x*s,y,d),carbon,[[.662,.326],[.755,.349],[.876,.355]],.012,.025);
  }
  const supports=gt?[[1.878,.85],[1.889,1.133],[1.979,1.211],[2.102,1.208],[2.136,1.19]]:gtr?[[1.847,.937],[1.865,1.005],[2.002,1.113],[2.047,1.16]]:[[2.069,.914],[2.157,.954],[2.238,.968]];
  const x=s*(gt?.458:c8?.59:.71),thick=gt?.022:c8?.022:.069;
  const path=new T.CatmullRomCurve3(supports.map(([z,y])=>new V(x,y,z)));
  meshGrid(body,gtr?paint:carbon,8,24,(u,v)=>{
   const p=path.getPoint(v),t=path.getTangent(v),a=u*2*PI;
   let d=(gt?.039:c8?.037:.078)*sin(a);
   return [p.x+thick*cos(a),p.y-t.z*d,p.z+t.y*d]
  });
  if(gtr){
   orb(body,paint,s*.71,.986,1.915,.107,.041,.177);
   orb(body,paint,s*.71,1.16,2.053,.085,.033,.095)
  }
  if(gt){
   let wing=panel(body,carbon,[[-.153,-.046],[.131,-.036],[.153,.014],[.134,.093],[-.125,.051]]);
   wing.rotation.y=PI/2;wing.position.set(s*span,1.185,tail-.199)
  }
 }
 // Curved body shut lines, side markers and wheel trim.
 for(const s of [-1,1]){
  const S=(z,y,w)=>side(s,z,y,w);
  const fuel=gt?front+.082:rear-.141;
  if((gtr&&s>0)||(c8&&s<0)||(gt&&s>0)){
   const h=topY(fuel)-.054;
   line(body,seam,series(36,t=>S(fuel+.081*cos(t*PI*2),h+.057*sin(t*PI*2),.004)),.0025)
  }
  const marker=(z,y,w,m)=>{line(body,piano,series(10,t=>S(z+t*w,y+t*.015,.006)),.014);line(body,m,series(10,t=>S(z+t*w,y+t*.015,.011)),.008)};
  marker(front-.62,.412,.154,solid(0xec7725));marker(rear+.454,.412,.132,lens);
  line(body,piano,series(24,t=>S(rear+.413+t*(tail-rear-.41),.171+.033*t,.003)),.011);
  if(gtr){
   for(let i=0;i<4;i++)line(body,rim,series(8,t=>S(-.901+.037*i+t*.052,.657+t*.043,.021)),.005);
  }
 }
 if(c8){
  for(const s of [-1,1]){
   line(body,seam,series(20,u=>deck(mix(1.76,tail-.084,u),s*(.46+.43*u),.005)),.004);
   meshGrid(body,piano,22,6,(u,v)=>deck(1.49+.426*u,s*(.63+.11*v-.121*u),.005));
   for(let j=0;j<6;j++)line(body,rim,series(6,v=>deck(1.51+.064*j,s*(.643+.09*v-.02*j),.014)),.007);
  }
 }
 batch(body);
 if(rival)root.traverse(o=>{if(o.isMesh)o.castShadow=o.material===paint||o.material===rubber});
 // At long range use the same roof and body contours with a handful of draw calls.
 let far,near;
 if(rival){
  near=[...root.children];far=new T.Group();root.add(far);far.visible=false;
  const rows=series(18,t=>{
   const z=mix(nose,tail,t),w=section(z)[0],y=topY(z);
   return [[-w*.89,.13,z],[-w,y,z],deck(z,-.72),deck(z,0),deck(z,.72),[w,y,z],[w*.89,.13,z]]
  });
  surface(far,paint,rows);
  meshGrid(far,glazing,10,14,(u,v)=>canopy(mix(c0,c1,v),u*2-1));
  meshGrid(far,paint,8,5,(u,v)=>canopy(mix(r0,r1,v),u*2-1,.014));
  box(far,black,0,.39,0,1.76,.53,4.35);
  for(const z of [nose,tail])box(far,paint,0,.46,z,1.8,z===tail?.68:.53,.054);
  for(const sign of [-1,1]){
   box(far,brake,sign*.59,.7,tail+.046,.56,.11,.035);
   box(far,led,sign*.59,.56,nose-.04,.48,.074,.035);
   for(const z of [front,rear])add(far,new T.CylinderGeometry(.35,.35,.29,10),rubber,sign*.85,.35,z).rotation.z=PI/2
  }
  if(!c8)box(far,carbon,0,gt?1.19:1.04,tail-.1,1.83,.07,.29);
  batch(far);
  far.traverse(o=>{if(o.isMesh)o.castShadow=false})
 }
 return {root,body,update(dt,v,turn,stop,sway,pitch,distance=0){
   if(far){
    const small=distance>(far.visible?47:54);
    if(far.visible!==small){far.visible=small;for(const child of near)child.visible=!small}
   }
   body.rotation.z=sway;body.rotation.x=pitch;brake.color.setHex(stop?0xff9271:0xff3120);
   for(let f of flares)f.material.opacity=stop?.98:.32;
   for(let w of wheels){w.roll.rotation.x-=v*dt/.345;if(w.steer)w.g.rotation.y=-turn*.39}
 }}
}

// The interior is rendered with a separate near camera. Only build a trim
// variant when its driver enters cockpit mode for the first time.
function drawing(w,h,draw){
 const c=document.createElement('canvas');c.width=w;c.height=h;
 const ctx=c.getContext('2d');draw?.(ctx);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
 return {tex,ctx,mat:solid(0xffffff,{map:tex})}
}
function dial(c,x,y,r,limit,value,step,red,needle='#f83924',digits=true){
 c.save();c.translate(x,y);
 const arc=(size,a,b,color,width)=>{
  c.beginPath();c.arc(0,0,r*size,a,b);c.strokeStyle=color;c.lineWidth=r*width;c.stroke()
 };
 const g=c.createLinearGradient(0,-r,0,r);
 g.addColorStop(0,'#838e94');g.addColorStop(.24,'#1c2028');g.addColorStop(.84,'#343a42');g.addColorStop(1,'#bcc6cc');
 c.beginPath();c.arc(0,0,r,0,PI*2);c.fillStyle='#07090d';c.fill();
 arc(.986,0,PI*2,g,.036);arc(.932,0,PI*2,'#303944',.008);
 const a=n=>(.746+1.51*n/limit)*PI;
 if(red<limit)arc(.853,a(red),a(limit),'#ab1b19',.125);
 c.textAlign='center';c.textBaseline='middle';c.font='600 '+r*(limit>=100?.145:.186)+'px Arial';
 for(let i=0;i<=Math.round(limit/step*5);i++){
  let t=a(i*step/5),major=i%5===0;
  c.fillStyle=major?'#f5f6f7':'#a9b5b9';c.save();c.rotate(t);
  c.fillRect(r*(major?.779:.852),-r*.008,r*(major?.125:.049),r*(major?.023:.012));c.restore();
  if(major&&digits)c.fillText(Math.round(i*step/5),cos(t)*r*.65,sin(t)*r*.65)
 }
 c.rotate(a(min(limit,value)));c.fillStyle=needle;c.beginPath();c.moveTo(-r*.137,-r*.041);c.lineTo(r*.87,-r*.008);c.lineTo(r*.87,r*.009);c.lineTo(-r*.137,r*.038);c.fill();
 arc(.071,0,PI*2,'#969fa7',.023);arc(.036,0,PI*2,'#25272c',.06);c.restore();
}
function cluster(c,type,speed,rpm,gear,units,turn){
 const white='#fbfdff',red='#ff412b',grey='#a3afbf',unit=units?'MPH':'KM/H';
 const text=(v,x,y,sz,color=white)=>{c.fillStyle=color;c.font='italic 700 '+sz+'px Arial';c.fillText(v,x,y)};
 c.textAlign='center';c.textBaseline='middle';
 const g=c.createLinearGradient(0,0,0,400);g.addColorStop(0,'#12202c');g.addColorStop(.56,'#080b10');g.addColorStop(1,type===0?'#472122':'#12161a');
 c.fillStyle=g;c.fillRect(0,0,1216,400);
 if(!type){
  for(let i=0;i<100;i++){
   c.fillStyle='#ff413320';c.fillRect(40+i*12,355,7,2)
  }
  for(let i=0;i<73;i++){
   const h=i%9===0?36:20,x=116+i*13.6,y=119-52*soft(i/24);
   c.fillStyle=i/72<rpm/8200?i>60?red:'#fbf6ec':i>60?'#942621':'#363e47';
   c.fillRect(x,y,11,h);if(i%9===0)text(i/9,x,y-21,26)
  }
  text(speed,593,160,103);text(unit,590,220,25,grey);
  text(gear==='R'?gear:'M'+gear,801,171,58,red);text('SPORT',355,188,33,'#f8784c');
  for(const s of [-1,1]){
   const x=607+s*476;text(s<0?'RPM':'STEER',x,226,25,grey);
   text(s<0?Math.round(rpm):Math.round(turn*100)+'°',x,172,40);
   for(let j=0;j<12;j++){c.fillStyle=j<(s<0?rpm/685:abs(turn)*12)?'#f55238':'#404c5d';c.fillRect(x-82+14*j,259,10,19)}
  }
  text('C O R V E T T E',608,342,23)
 }else if(type===1){
  const yellow='#ffcd4c';
  dial(c,601,199,192,10,rpm/1000,1,9,yellow);
  dial(c,267,203,136,units?200:350,speed,units?40:50,400,yellow);
  dial(c,943,203,136,100,abs(turn)*100,20,110,yellow);
  for(let x of [70,1140])dial(c,x,201,60,8,x===70?rpm/1000:3.2,2,7,yellow,false);
  c.fillStyle='#07090d';c.fillRect(530,115,146,69);text('GT3',596,258,23);text(gear,678,193,42,yellow);text(speed,593,139,63);text(unit,596,176,16,grey);
  text('STEER',943,262,18,grey);text(unit,267,263,18,grey)
 }else{
  dial(c,580,206,182,9,rpm/1000,1,7.1);dial(c,251,214,138,units?220:360,speed,units?20:40,400);
  dial(c,974,250,81,100,abs(turn)*100,20,100,red,false);
  dial(c,1089,151,65,8,rpm/1000,2,7.4,red,false);
  c.fillStyle='#163a84';c.fillRect(802,96,102,94);
  text(gear,853,143,69);c.fillStyle='#07090d';c.fillRect(517,116,124,76);text('x1000 r/min',575,265,19,grey);text(speed,579,146,60);text(unit,580,182,18,grey);text('GT-R',251,264,24);text('STEER',974,279,15)
 }
}
function navigation(c,track,type,dist,side,angle,speed,rpm,gear,units){
 const accent=['#ff7651','#72ceff','#f34e42'][type];
 const label=(txt,x,y,size,color='#e7edf4')=>{c.font='600 '+size+'px Arial';c.fillStyle=color;c.fillText(txt,x,y)};
 c.fillStyle='#10171e';c.fillRect(0,0,720,360);
 c.save();c.beginPath();c.rect(0,0,720,304);c.clip();c.translate(357,182);
 const point=track.sample(dist,side);
 c.scale(1.11,1.11);c.rotate(-point.a-angle);c.translate(-point.p.x,-point.p.z);
 for(let i=-21;i<30;i++){
  c.beginPath();for(let x=-480;x<1220;x+=8){
   let y=i*34+17*sin(x*.02+i*.23)+36*sin(x*.011-i*.13)+10*cos(x*.031);
   c.lineTo(x,y)
  }c.strokeStyle='#25343a';c.lineWidth=1.6;c.stroke()
 }
 c.beginPath();for(let i=0;i<track.len;i+=4)c.lineTo(track.q[i].x,track.q[i].z);
 c.closePath();c.strokeStyle='#030509';c.lineWidth=14;c.stroke();c.strokeStyle=accent;c.lineWidth=6;c.stroke();
 c.restore();
 c.beginPath();c.moveTo(357,156);c.lineTo(376,206);c.lineTo(357,196);c.lineTo(338,206);c.closePath();c.lineWidth=6;c.strokeStyle='#031019';c.stroke();c.fillStyle='white';c.fill();
 c.fillStyle='#060b12df';c.fillRect(0,0,720,61);c.fillRect(0,304,720,56);
 label('NAV',32,42,27,accent);label('Dolomites',121,42,28);label(['STINGRAY','911 GT3','GT-R'][type],545,42,26);
 label(gear==='R'?gear:'M'+gear,32,342,27,accent);label(speed+(units?' MPH':' KM/H'),112,342,27);label(Math.round(rpm)+' RPM',490,342,27)
}
function medallion(type){
 const {mat}=drawing(288,260,c=>{
  c.lineWidth=8;c.lineJoin='round';c.strokeStyle='#d3c9b3';
  const poly=(pts,color,edge=true)=>{
   c.beginPath();for(const [x,y] of pts)c.lineTo(x,y);c.closePath();c.fillStyle=color;c.fill();if(edge)c.stroke()
  };
  if(!type){
   for(let side of [-1,1]){
    c.save();c.translate(144,0);c.scale(side,1);
    poly([[0,166],[125,48],[99,124],[0,212]],side<0?'white':'#d92216');c.clip();
    if(side<0){c.transform(1,-.87,0,1,0,167);for(let i=0;i<8;i++)for(let j=0;j<4;j++)if((i+j)%2){c.fillStyle='black';c.fillRect(i*18,j*17,18,17)}}
    else{c.fillStyle='#ffce54';c.font='bold 34px Arial';c.fillText('✦',46,152)}
    c.restore()
   }
  }else if(type===1){
   poly([[44,33],[144,13],[244,33],[234,155],[205,205],[144,246],[83,205],[54,155]],'#d59534');
   c.fillStyle='#121012';c.textAlign='center';c.font='bold 27px Arial';c.fillText('PORSCHE',144,62);
   for(let i=0;i<4;i++){c.fillStyle=i%2?'#da2214':'#181314';c.fillRect(145,70+i*16,85,16);c.fillRect(74,136+i*13,71,13)}
   poly([[102,95],[183,95],[178,154],[144,186],[107,152]],'#eba936');c.fillStyle='black';c.font='62px serif';c.fillText('♞',144,151)
  }else{
   c.textAlign='center';c.font='italic 1000 104px Arial';c.fillStyle='#ced0d5';c.fillText('GT',148,108);c.font='italic 1000 161px Arial';c.strokeText('R',149,223);c.fillStyle='#cd0c1e';c.fillText('R',149,223)
  }
 });
 mat.transparent=true;return mat
}

function makeCabin(type,track,env){
 const c8=!type,gt=type===1,nissan=type===2;
 const group=new T.Group(),dash=new T.Group(),wheel=new T.Group(),rotor=new T.Group();
 group.add(dash,wheel);wheel.add(rotor);
 const grain=drawing(256,256,c=>{
  for(let i=0;i<65536;i++){const b=146+Math.random()*106;c.fillStyle='rgb('+b+','+b+','+b+')';c.fillRect(i%256,i>>8,1,1)}
 }).tex;
 grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.repeat.set(5,3);
 const leather=metal(0x303036,.72,.03,{map:grain});
 const suede=metal(gt?0x47454a:0x28272c,gt?.9:.55,.04,{map:grain});
 const shell=metal(0x17181b,.52,.18);
 const aluminum=metal(0xaaaeb5,.32,.72,{envMap:env,envMapIntensity:1.04});
 const graphite=metal(0x40434b,.31,.52,{envMap:env,envMapIntensity:1.08});
 const red=metal(c8?0x941b14:nissan?0x70231d:0x24242c,.54,.04);
 const thread=solid(gt?0xafa99a:c8?0xc7482e:0xd85446);
 const edge=metal(0x111217,.19,.3,{envMap:env,envMapIntensity:.74});
 const beveled=(group,mat,x,y,z,w,h,d,r=.015)=>{
  let shape=new T.Shape();r=min(r,h*.47,w*.47);
  for(let i=0;i<4;i++){
   let a=i*PI/2;shape.absarc(Math.sign(cos(a+.5))*(w/2-r),Math.sign(sin(a+.5))*(h/2-r),r,a,a+PI/2,false)
  }
  return add(group,new T.ExtrudeGeometry(shape,{depth:d,bevelSegments:3,bevelSize:min(.004,r*.42),bevelThickness:.003,curveSegments:5}),mat,x,y,z-d)
 };
 const stitches=(g,mat,points,r,n)=>{
  const path=new T.CatmullRomCurve3(points.map(p=>new V(...p)));
  const geo=new T.CylinderGeometry(r,r,1,5),up=new V(0,1,0);
  for(let i=0;i<n;i++){
   const a=path.getPoint(i/n),b=path.getPoint((i+.61)/n),p=a.clone().lerp(b,.5);
   const o=add(g,geo,mat,p.x,p.y,p.z,1,a.distanceTo(b),1);
   o.quaternion.setFromUnitVectors(up,b.sub(a).normalize())
  }
 };
 const clusterFace=drawing(1216,400),map=drawing(720,360);
 for(const d of [clusterFace,map]){d.tex.generateMipmaps=false;d.tex.minFilter=T.LinearFilter}
 const width=c8?.77:gt?.81:.72;
 // Cowl and vents at the base of the windscreen.
 meshGrid(dash,shell,56,8,(u,v)=>{const x=(2*u-1)*2.1;return [x,-.26-.019*v-.009*x*x,-1.703+v*.54]});
 for(let s of [-1,1]){
  const rail=t=>[s*(.994+.65*t),-.325-.171*t,-.932+.24*t];
  line(dash,leather,series(18,rail),.061);
  orb(dash,leather,...rail(0),.068,.064,.067);
  line(dash,edge,series(18,t=>{const [x,y,z]=rail(t);return [x,y+.046,z]}),.014);
  const pts=series(16,t=>{const [x,y,z]=rail(t);return [x,y-.025,z+.054]});
  stitches(dash,thread,pts,.0017,54);
 }
 // Curved fascia and recessed instrument hood, with a leather return at the windscreen.
 const contour=x=>-.313+(c8?.088*soft((.558-abs(x))/.184):.127*Math.exp(-((x/.424)**4)))+.026*abs(x);
 const brow=(x,t)=>{
  const a=abs(x);
  return [x,contour(x)-.042*t*t+.029*sin(PI*t),-1.026-.589*t+.063*a*a]
 };
 meshGrid(dash,leather,92,16,(u,v)=>brow(4.4*u-2.2,v));
 meshGrid(dash,shell,100,10,(u,v)=>{
  const x=4.4*u-2.2,p=brow(x,0);
  return [x,mix(p[1],-.814,v),p[2]-.047*sin(PI*v)]
 });
 const seamLine=series(62,t=>{let [x,y,z]=brow(t*2.7-1.35,.034);return [x,y+.002,z]});
 stitches(dash,thread,seamLine,.00152,207);
 line(dash,c8?red:suede,series(76,t=>brow(2.94*t-1.47,0)),.012);
 for(let s of [-1,1]){
  line(dash,black,[[s*.012,-.24,-1.62],[s*.447,-.263,-1.58],[s*1.49,-.248,-1.64]],.017);
  line(dash,graphite,[[s*.015,-.241,-1.621],[s*.492,-.258,-1.575],[s*1.45,-.249,-1.65]],.005);
  line(dash,c8?red:graphite,[[s*.299,-.534,-1.008],[s*.563,-.542,-.99],[s*1.357,-.526,-.897]],.044);
  line(dash,aluminum,[[s*.29,-.492,-.974],[s*.571,-.497,-.964],[s*1.38,-.485,-.886]],.005);
 }
 const cy=c8?-.335:-.326;
 beveled(dash,edge,0,cy,-.989,width+.031,.259,.07,.032);
 beveled(dash,black,0,cy,-.98,width+.004,.241,.015,.021);
 add(dash,plane,clusterFace.mat,0,cy,-.972,width-.012,.231);
 if(!c8){
  const tachX=gt?-.005:-.017,r=gt?.113:.108;
  add(dash,new T.TorusGeometry(r,.004,9,64),aluminum,tachX,cy,-.966);
  add(dash,new T.TorusGeometry(r+.007,.004,9,64),edge,tachX,cy,-.967)
 }
 const module=(x,y,z,angle)=>{
  const g=new T.Group();dash.add(g);g.position.set(x,y,z);g.rotation.y=angle;return g
 };
 // Driver-facing centre console with an actual rotating map.
 const nav=module(c8?.629:gt?.682:.621,c8?-.35:gt?-.364:-.36,c8?-.956:-.96,c8?-.245:-.135);
 const mw=gt?.401:c8?.397:.334,mh=mw*.5;
 beveled(nav,leather,0,0,-.013,mw+.107,mh+.089,.11,.036);
 beveled(nav,graphite,0,0,.001,mw+.072,mh+.043,.021,.022);
 beveled(nav,edge,0,0,.011,mw+.065,mh+.035,.021,.02);
 add(nav,plane,map.mat,0,0,.018,mw,mh);
 for(let s of [-1,1]){
  const x=s*(mw/2+.016);
  if(nissan){
   for(let j=0;j<4;j++)box(nav,aluminum,x,.067-j*.027,.021,.012,.002,.003);
   orb(nav,graphite,x,-.054,.024,.016,.016,.011);
   orb(nav,black,x,-.054,.031,.011,.011,.009)
  }
 }
 for(let i=-3;i<4;i++)beveled(nav,i===0?red:graphite,i*.042,-mh*.5-.045,.01,.036,.016,.014,.003);
 batch(nav);
 const vent=module(c8?-.77:gt?-.559:-.504,-.374,-.966,.24);
 if(nissan){
  orb(vent,black,0,0,0,.099,.099,.02);
  add(vent,new T.TorusGeometry(.098,.011,10,54),aluminum);
  add(vent,new T.TorusGeometry(.078,.005,7,48),graphite,0,0,.015);
  for(let i=0;i<8;i++){const a=i*PI/4;box(vent,graphite,.045*cos(a),.045*sin(a),.023,.075,.007,.015).rotation.z=a+.18}
  orb(vent,aluminum,0,0,.037,.023,.023,.018)
 }else{
  beveled(vent,graphite,0,0,0,.217,.138,.074,.025);
  beveled(vent,black,0,0,.008,.201,.12,.021);
  for(let i=0;i<6;i++)box(vent,graphite,0,-.046+i*.018,.021,.192,.005,.02).rotation.x=.29;
  box(vent,aluminum,0,0,.038,.045,.009,.021)
 }
 batch(vent);
 if(c8){
  const left=module(-.538,-.343,-.955,.32);
  beveled(left,edge,0,0,.002,.241,.251,.061,.024);
  const aux=drawing(320,312,c=>{
   const g=c.createLinearGradient(0,0,0,312);g.addColorStop(0,'#0e111a');g.addColorStop(.85,'#193952');g.addColorStop(1,'#0a1a2a');c.fillStyle=g;c.fillRect(0,0,320,312);
   c.textAlign='center';c.font='bold 22px Arial';c.fillStyle='white';c.fillText('DRIVE MODE',160,54);
   c.strokeStyle='#e65a3a';c.lineWidth=5;c.beginPath();c.arc(160,166,86,.76*PI,2.24*PI);c.stroke();
   c.font='italic bold 40px Arial';c.fillText('SPORT',160,178);c.font='bold 23px Arial';c.fillText('Z',160,266);
  });
  add(left,plane,aux.mat,0,0,.01,.217,.218)
 }
 if(gt){
  const clock=module(.653,-.198,-1.317,-.21);
  orb(clock,suede,0,0,-.034,.091,.087,.089);
  add(clock,new T.TorusGeometry(.069,.007,10,48),aluminum,0,0,.062);
  const face=drawing(192,192,c=>dial(c,96,96,95,60,55,10,61,'#ffec93'));
  face.mat.transparent=true;add(clock,plane,face.mat,0,0,.071,.137,.137);
  box(dash,black,.72,-.507,-.964,.419,.042,.034)
 }
 for(let s of [-1,1]){
  const paddle=module(.196*s,-.369,-.899,0);paddle.rotation.z=-s*.237;
  beveled(paddle,aluminum,0,0,0,.044,c8?.208:.139,.016,.012);
  beveled(paddle,graphite,0,0,.006,.035,c8?.193:.124,.013,.012);
  add(paddle,plane,stamp(s>0?'+':'–',90,90,'white','#0000'),0,c8?.067:.037,.011,.024,.027);
  const stalk=module(s*.237,-.39,-.91,0);stalk.rotation.z=s*.308;
  beveled(stalk,shell,0,0,0,.164,.035,.038);
  for(let j=0;j<3;j++)box(stalk,graphite,s*(.064-.012*j),0,.003,.004,.035,.007);
  add(stalk,plane,stamp(s>0?'AUTO':'◀  ▶',150,48,'#ccc','#0000','Arial'),0,0,.005,.043,.012)
 }
 batch(dash);

 // Sculpt the rim around a rounded rectangle, a circular hoop or a D-shaped hoop.
 const rimAt=(a,d=0,z=0)=>{
  const k=c8?(abs(cos(a))**3.25+abs(sin(a))**3.25)**(-1/3.25):1;
  let x=cos(a)*(.237+d)*k,y=sin(a)*((c8?.226:.245)+d)*k;
  if(nissan)y=max(y,-.196-d);
  return [x,y,z]
 };
 const thick=a=>.026+.004*(abs(cos(a))**6)+.009*Math.exp(-(((sin(a)-.36)/.16)**2));
 const band=(m,lo,hi,extra=0,n=120)=>meshGrid(rotor,m,n,16,(u,v)=>{
  const a=mix(lo,hi,u),r=thick(a)+extra;
  return rimAt(a,r*cos(v*PI*2),r*sin(v*PI*2)*1.14)
 });
 band(suede,0,PI*2);
 if(!nissan)band(gt?metal(0xe4b738):red,PI/2-.052,PI/2+.052,.0015,8);
 for(const a of [.62,PI-.62,PI+.68,2*PI-.68])band(black,a-.008,a+.008,.00085,3);
 stitches(rotor,thread,series(92,u=>rimAt(PI*u*2,-.019,.021)),.00125,193);
 for(let s of [-1,1]){
  const pts=c8?[[.045,.066],[.091,.055],[.181,-.004],[.214,-.054],[.196,-.097],[.105,-.069],[.042,-.03]]:
  [[.051,.045],[.125,.046],[.214,.023],[.213,-.032],[.141,-.031],[.044,-.026]];
  const spoke=(mat,f,h)=>{
   const o=panel(rotor,mat,pts.map(([x,y])=>[s*(.14+(x-.14)*f),y*f]),.009);o.position.z=h
  };
  spoke(graphite,1.04,-.011);spoke(aluminum,.975,.002);spoke(shell,.88,.009);
  const control=new T.Group();rotor.add(control);control.position.set(s*.149,c8?-.028:.007,.026);
  control.rotation.z=-s*(c8?.43:.081);
  beveled(control,edge,0,0,0,.084,.043,.01,.012);
  for(let k of [-1,1]){
   beveled(control,shell,k*.029,0,.006,.02,.031,.009,.006);
   add(control,plane,stamp(k>0?'›':'‹',56,60,'#eee','#0000','Arial'),k*.029,0,.012,.014,.02)
  }
  beveled(control,graphite,0,0,.011,.024,.021,.01,.004);
  for(let i=-2;i<3;i++)box(control,aluminum,i*.004,0,.015,.001,.017,.002);
  batch(control);
  if(!c8){
   line(rotor,gt?graphite:aluminum,[[.063*s,-.056,-.004],[s*.036,-.104,0],[s*.026,-.197,.002]],.017);
   line(rotor,shell,[[.064*s,-.056,.012],[s*.037,-.104,.017],[s*.026,-.197,.017]],.01)
  }
 }
 if(gt){
  orb(rotor,graphite,.132,-.069,.003,.035,.035,.021);
  orb(rotor,shell,.132,-.069,.016,.029,.029,.018);
  add(rotor,plane,stamp('MODE',128,46,'white','#0000','Arial'),.132,-.067,.037,.039,.014)
 }
 const shape=gt?series(35,t=>[.102*cos(2*t*PI),.102*sin(2*t*PI)]).slice(1):
 [[-.096,.029],[-.081,.067],[-.046,.084],[0,.087],[.046,.084],[.081,.067],[.096,.029],[.067,-.072],[.041,-.093],[-.041,-.093],[-.067,-.072]];
 const hub=(m,f,h)=>{const a=panel(rotor,m,shape.map(([x,y])=>[x*f*.896,y*f*.896]),.018);a.position.z=h};
 hub(shell,1.06,.01);hub(leather,1,.028);hub(gt?shell:aluminum,c8?.68:.813,.049);hub(shell,c8?.643:.77,.055);
 if(c8)stitches(rotor,thread,shape.concat([shape[0]]).map(([x,y])=>[x*.806,y*.806,.052]),.0011,62);
 add(rotor,plane,medallion(type),0,.004,.079,gt?.062:.087,gt?.056:.079);
 batch(rotor);
 let last='',navTime=-1;
 return {group,update(aspect,turn,speed,rpm,gear,units,dist,side,angle){
  const shift=-.062*sat((aspect-1)*1.39);
  dash.position.x=shift;wheel.position.set(shift*.82,c8?-.407:-.42,-.838);
  wheel.rotation.x=-.169;rotor.rotation.z=-turn*1.795;
  const key=[speed,Math.round(rpm/48),gear,units,Math.round(turn*100)].join();
  if(last!==key){
   cluster(clusterFace.ctx,type,speed,rpm,gear,units,turn);clusterFace.tex.needsUpdate=true;last=key
  }
  const now=performance.now();
  if(navTime<0||now-navTime>95){
   navigation(map.ctx,track,type,dist,side,angle,speed,rpm,gear,units);
   map.tex.needsUpdate=true;navTime=now
  }
 }}
}
export function cockpit(environment,track){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.033,6);
 const light=new T.DirectionalLight(0xffdbac,2.4);scene.add(light,new T.HemisphereLight(0xd0e2ff,0xa88e82,1.48));
 const fill=new T.DirectionalLight(0xcfdffc,1.18);fill.position.set(-2,4,3);scene.add(fill);
 scene.environment=environment;scene.environmentIntensity=.38;
 const pillarMat=metal(0x23252b,.82,.04),pillars=[],cabins=[];
 for(const s of [-1,1]){
  const pillar=new T.Group();pillars.push(pillar);scene.add(pillar);
  const outline=t=>[s*(.331*t+.048*sin(t*PI)-.226),.68-t*1.16,-.84-t*.227];
  meshGrid(pillar,pillarMat,12,24,(u,t)=>{
   const [x,y,z]=outline(t),a=2*PI*u;
   return [x+(.059+.057*t**3)*cos(a),y,z+.072*sin(a)]
  });
  line(pillar,black,series(25,t=>{const [x,y,z]=outline(t);return [x-s*(.048+.036*t*t),y,z+.039]}),.014);
  line(pillar,carbon,series(25,t=>{const [x,y,z]=outline(t);return [x-s*.015,y,z+.075]}),.004);
  batch(pillar)
 }
 const mirror=new T.Group();scene.add(mirror);
 box(mirror,black,0,.124,-1,.059,.172,.051);
 const rearTarget=new T.WebGLRenderTarget(512,148);
 const outline=series(58,t=>{
  const x=cos(2*PI*t),y=sin(2*PI*t),a=(x**8+y**8)**(-.125);
  return [.226*a*x,.063*a*y,-.991]
 });
 line(mirror,carbon,outline.slice(1),.012,true);
 line(mirror,black,outline.slice(1).map(([x,y,z])=>[x*.967,y*.919,z+.005]),.008,true);
 const pane=solid(0xe5edee,{map:rearTarget.texture});
 meshGrid(mirror,pane,40,4,(u,v)=>{
  const x=1-2*u;
  return [.223*x,(2*v-1)*.059*(1-.18*x**12),-.987-.003*x*x]
 });
 // Upper windscreen lining.
 meshGrid(scene,pillarMat,32,3,(u,v)=>{const x=(2*u-1)*1.9;return [x,.559-.036*x*x+v*.18,-1+.17*v]});
 let current;
 return {scene,camera,rearTarget,update(aspect,turn,speed,rpm,gear,cfg,sun,dist=0,side=0,angle=0){
  const id=cfg.car;
  if(current!==cabins[id]||!current){
   if(current)scene.remove(current.group);
   current=cabins[id]??=makeCabin(id,track,environment);scene.add(current.group)
  }
  camera.aspect=aspect;camera.updateProjectionMatrix();light.position.copy(sun);light.position.y=1.3;
  const span=aspect*.577;
  pillars.forEach((g,i)=>{g.scale.x=min(1,aspect*.58);g.position.x=(i?1:-1)*span*(i?1.047:.965)});
  mirror.position.set(min(.42,span*.423),.447,0);mirror.visible=aspect>1.32;
  current.update(aspect,turn,speed,rpm,gear,cfg.units,dist,side,angle)
 }}
}
