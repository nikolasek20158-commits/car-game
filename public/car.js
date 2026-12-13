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
export function vehicle(type,environment){
 const c8=type===0,gt=type===1,gtr=type===2;
 const root=new T.Group(),body=new T.Group(),wheels=[],flares=[];
 root.add(body);
 const paint=new T.MeshPhysicalMaterial({
  color:[0x05f83f,0xfe1510,0x056cff][type],metalness:.37,roughness:.235,clearcoat:1,clearcoatRoughness:.052,
  side:T.DoubleSide,envMap:environment,envMapIntensity:1.55,
  emissive:[0x003308,0x330100,0x000e43][type],emissiveIntensity:.39
 });
 const glazing=metal(0x09131a,.093,.43,{envMap:environment,envMapIntensity:.91});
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
 const section=z=>spline(sections,z);
 const rounding=(rearward,t)=>{t=min(1,abs(t));return (rearward?(gt?.185:c8?.105:.116):.158)*t*t+(rearward?.118:.179)*t**8};
 const tailRow=[[[.106,-.183],[.21,-.06],[.323,.018],[.427,.053],[.498,.061],[.548,.057],[.63,.016],[.726,-.002],[.815,.024],[.868,.04],[.916,.008],[.939,-.032]],
 [[.105,-.162],[.21,-.046],[.335,.033],[.422,.062],[.523,.076],[.634,.062],[.684,.048],[.737,.024],[.803,-.01],[.853,-.063]],
 [[.1,-.148],[.216,-.015],[.378,.037],[.465,.058],[.5,.054],[.566,.013],[.74,-.008],[.88,-.012],[.95,.003],[1,-.008],[1.016,-.05]]][type];
 const noseRow=[[.1,-.034],[.196,.021],[.325,.044],[.416,.056],[.464,.038],[.568,-.036],[.65,-.051],[.71,-.099]];
 const depth=(back,h)=>spline(back?tailRow:noseRow,h)[0];
 const zOffset=(z,x,y,w)=>soft((z-tail+.67)/.67)*(depth(true,y)-rounding(true,x/w))-soft((nose+.83-z)/.83)*(depth(false,y)-rounding(false,x/w));
 const innerH=(z,u)=>{
  let [w,h,e]=section(z),o=abs(u),hood=soft((-z-.72)/.6),ridge=c8?.86:gt?.81:.85;
  const f=soft((o-.32)/(ridge-.32));
  return mix(h,e,f)-.016*o*o-.058*soft((o-ridge)/(1-ridge))**1.15+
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
  return w+f*(.013*lip-.042*soft((.452-y)/.32)-.052*waist*Math.exp(-((y-.337)**2)/.031)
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
 const zs=[...new Set([...series(162,t=>mix(nose,tail,t)),...[front,rear].flatMap(a=>series(40,t=>a+.383*cos(PI*t)).concat([a-.3831,a+.3831]))])].sort((a,b)=>a-b);
 const cross=zs.map(z=>{
  let e=topY(z),b=min(archBase(z),e-.006),w=section(z)[0];
  const arc=series(36,t=>deck(z,t));
  const vertical=series(19,t=>side(1,z,mix(e,b,t))).slice(1);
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
 [[-1.10,.712,.729],[-.991,.777,.782],[-.634,.733,1.049],[-.36,.681,1.196],[-.19,.67,1.229],[.28,.678,1.229],[.496,.68,1.212],[.695,.68,1.169],[1.23,.663,1.023],[1.847,.609,.897]],
 [[-1.02,.755,.7],[-.93,.772,.795],[-.49,.681,1.161],[-.31,.658,1.254],[-.056,.664,1.288],[.267,.684,1.289],[.508,.692,1.263],[.823,.694,1.186],[1.21,.66,1.047],[1.68,.584,.877]],
 [[-1.115,.759,.816],[-.95,.782,.947],[-.55,.722,1.238],[-.381,.694,1.312],[-.111,.69,1.356],[.466,.692,1.35],[.743,.703,1.301],[.964,.7,1.227],[1.4,.708,1.037],[1.673,.7,.938]]
 ][type];
 const c0=cab[0][0],c1=cab.at(-1)[0],r0=gt?-.307:gtr?-.343:-.309,r1=gt?.576:gtr?.718:.487;
 function canopy(z,u,off=0){
  let [w,y]=spline(cab,z),bias=soft((r0-z+.15)/.72)*.102-soft((z-r1)/.75)*.114;
  return [u*w,y-.052*u*u-.017*u**8+off,z+bias*u*u]
 }
 const glassRun=(m,a,b,r=.997,raise=0)=>meshGrid(body,m,26,32,(u,v)=>canopy(mix(a,b,v),(u*2-1)*r,raise));
 glassRun(glazing,c0,c1);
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
  meshGrid(body,glazing,51,7,(u,v)=>window(mix(c0,c1,u),v));
  line(body,paint,series(24,t=>canopy(mix(c0+.035,r1+.06,t),s,.001)),gt?.023:.026);
  line(body,seam,series(22,t=>window(mix(c0+.047,r1-.008,t),.067,.006)),.01);
  line(body,seam,series(24,t=>lower(mix(-.812,r1+.021,t),.004)),.006);
  meshGrid(body,piano,4,8,(u,v)=>window(fall-.04+.069*u+v*.088,v,.008));
  const finA=r1-.005,finB=c1-.004;
  meshGrid(body,paint,32,12,(u,v)=>{
   let z=mix(finA,finB,u),outer=window(z,v,.005),bound=gt?.71:c8?.56:.69;
   let inner=canopy(z,s*mix(.997,bound,soft(u*2.7)),.01);
   const p=v<.42?inner.map((x,i)=>mix(x,window(z,0,.011)[i],v/.42)):window(z,(v-.42)/.58,.011);
   p[1]+=.024*sin(v*PI)*sin(u*PI);return p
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
  line(body,seam,[[-.838,topY(-.838)],[-.823,.611],[-.8,.371],[-.681,.224],[-.311,.199],[.148,.208],[.353,.253],[.493,.49],[.516,.574],[.532,.63],[.545,.695],[.564,topY(.564)]].map(([z,y])=>S(z,y,.005)),.004);
  const handle=S(.36,topY(.36)-.055,.004);
  orb(body,piano,...handle,.014,.017,.089);
  orb(body,c8?carbon:chrome,handle[0]+s*.009,handle[1]+.006,handle[2],.013,.007,.072);
  meshGrid(body,diffuser,40,4,(u,v)=>{
   const z=mix(front+.39,rear-.39,u);
   return S(z,.094+v*.1,.01+.053*(1-v)+.039*u**6)
  });
  line(body,paint,series(25,t=>S(mix(front+.39,rear-.39,t),.189+.05*t**8,.011)),.011);
  if(c8){
   let intake=[[.024,.713,.713],[.27,.643,.735],[.445,.479,.751],[.583,.312,.768],[.68,.362,.765],[.826,.707,.742],[.85,.734,.734]];
   ribbon(S,piano,intake,.01);vent(S,[[.492,.637,.693],[.551,.485,.692],[.611,.428,.706],[.736,.68,.704]],.018);
   strip(S,paint,[[.049,.716],[.391,.665],[.52,.598],[.592,.322]],.019,.029);
   strip(S,paint,[[.031,.714],[.4,.753],[.79,.784],[.9,.749]],.015,.023);
  }
  if(gtr){
   ribbon(S,piano,[[-.931,.578,.679],[-.82,.423,.744],[-.658,.662,.691]],.013);
   strip(S,chrome,[[-.913,.654],[-.822,.452],[-.696,.679]],.011,.023)
  }
  for(const z of [front,rear]){
   const back=z===rear,track=section(z)[0]-(back?.153:.133);
   const g=new T.Group(),roll=new T.Group();g.add(roll);root.add(g);g.position.set(s*track,back?.349:.34,z);
   wheels.push({g,roll,steer:!back});wheelAssembly(g,roll,type,s,back);
   // Continuous lips and shadowed wheel liners.
   const arch=t=>[z+.383*cos(PI*t),.349+.383*sin(PI*t)];
   line(body,paint,series(44,t=>S(...arch(t),.002)),.008);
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
  for(let j=0;j<5;j++)meshGrid(body,carbon,18,3,(u,v)=>canopy(1.284+j*.106+v*.056,(u*2-1)*.52,.011+.017*v))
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
  const sockets=gt?[.09]:c8?[.626,.777]:[.605,.787];
  for(let x of sockets){
   let r=gt?.078:gtr?.079:.068,y=gt?.242:.243;
   const [px,py,pz]=rearMap(x,y,.083);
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
   const lampRing=(m,lo,hi,height,bulge)=>meshGrid(body,m,52,5,(u,v)=>{
    let r=mix(lo,hi,v),t=u*PI*2;
    return hoodPt(-1.899+.251*r*sin(t),.748+.137*r*cos(t)+.031*r*sin(t),height+bulge*sin(v*PI))
   });
   lampRing(piano,0,1.038,.014,.017);lampRing(chrome,.91,.99,.028,.004);lampRing(glazing,0,.925,.031,.009);
   lampRing(led,.79,.854,.044,.002);
   for(let k of [-1,1])for(let t of [-1,1])orb(body,led,...hoodPt(-1.897+k*.079,.748+t*.043,.049),.022,.009,.031);
  }else{
   const cover=(u,v,d)=>{
    let z=(c8?-2.158:-2.179)+(c8?.467:.494)*u;
    let x=mix(c8?.464:.554,c8?.938:.933,u)+sin(PI*u)*mix(-.144,.125,v);
    return hoodPt(z,x,d)
   };
   meshGrid(body,piano,32,12,(u,v)=>cover(u,v,.009));
   meshGrid(body,glazing,30,8,(u,v)=>cover(.038+.918*u,.083+v*.813,.015));
   line(body,led,series(16,t=>cover(.036+t*.902,.14,.026)),.009);
   line(body,led,series(9,t=>cover(.501+t*.393,.43+.239*t,.026)),.008);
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
 for(const s of [-1,1])strip(F,piano,[[s*.122,.429],[s*.331,.428],[s*.528,.422]],.004,.01);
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
 batch(body);
 return {root,body,update(dt,v,turn,stop,sway,pitch){
   body.rotation.z=sway;body.rotation.x=pitch;brake.color.setHex(stop?0xff9271:0xff3120);
   for(let f of flares)f.material.opacity=stop?.98:.32;
   for(let w of wheels){w.roll.rotation.x-=v*dt/.345;if(w.steer)w.g.rotation.y=-turn*.39}
 }}
}

// Separate near-field pass keeps the cabin and its instruments crisp at any draw distance.
export function cockpit(){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.033,6);
 const leather=metal(0x191a20,.82,0),alloy=metal(0x91959e,.31,.52),textured=metal(0x24252a,.47,.2),trim=metal(0x1ac24f,.27,.25);
 const light=new T.DirectionalLight(0xffdb9c,3);light.position.set(-2,3,1);scene.add(light,new T.HemisphereLight(0xe4eeff,0xaabaff,1.8));
 let group=new T.Group();scene.add(group);
 const L=(mat,...pts)=>line(group,mat,...pts);
 box(group,leather,0,-.725,-1.62,5,.96,.53);
 box(group,carbon,0,-.65,-1.38,4,.65,.38);
 orb(group,leather,0,-.432,-1.49,.623,.251,.327);
 orb(group,carbon,0,-.432,-1.411,.602,.223,.327);
 L(alloy,[[-1.88,-.367,-1.165],[-.54,-.368,-1.167],[-.38,-.256,-1.2],[0,-.219,-1.21],[.38,-.256,-1.2],[.54,-.368,-1.167],[1.84,-.35,-1.147]],.012);
 L(trim,[[-1.97,-.403,-1.172],[-.525,-.4,-1.178],[0,-.61,-1.172],[.537,-.407,-1.18],[1.89,-.394,-1.168]],.007);
 L(leather,[[-1.9,-.249,-1.594],[-.65,-.25,-1.591],[0,-.235,-1.562],[.65,-.253,-1.574],[2,-.25,-1.599]],.043);
 const pillars=[];
 for(let s of [-1,1]){
  let pillar=new T.Group();scene.add(pillar);pillars.push(pillar);
  line(pillar,leather,[[s*-.275,.59,-.923],[s*-.22,.34,-1.016],[s*-.025,-.114,-1.15],[s*.078,-.229,-1.19]],.082);
  line(pillar,textured,[[s*-.348,.595,-.928],[s*-.29,.34,-1.015],[s*-.085,-.114,-1.138],[s*.01,-.227,-1.185]],.018);
  box(group,chrome,s*.632,-.48,-1.155,.187,.134,.037);box(group,black,s*.632,-.48,-1.129,.176,.121,.037);
  for(let i=0;i<5;i++)box(group,rim,s*.632,-.436-i*.021,-1.1,.171,.008,.024);
  box(group,alloy,s*.632,-.477,-1.079,.062,.015,.023);
  box(group,alloy,s*.199,-.374,-.919,.058,.221,.038).rotation.z=-.194*s;
  add(group,plane,stamp(s>0?'+':'–',90,90,'white','#0000'),s*.216,-.3,-.89,.038,.038)
 }
 const mirror=new T.Group();scene.add(mirror);
 box(mirror,black,0,.129,-.985,.037,.155,.05);
 box(mirror,carbon,0,0,-.982,.476,.141,.04);box(mirror,rim,0,0,-.963,.469,.132,.029);
 const rearTarget=new T.WebGLRenderTarget(384,112);
 add(mirror,plane,solid(0xdddddf,{map:rearTarget.texture}),0,0,-.946,-.452,.121);
 const wheel=new T.Group();scene.add(wheel);wheel.position.set(0,-.43,-.817);wheel.rotation.x=-.14;
 let rotor=new T.Group();wheel.add(rotor);
 add(rotor,new T.TorusGeometry(.24,.027,16,80),leather);
 add(rotor,new T.TorusGeometry(.213,.004,6,80),trim);
 add(rotor,new T.TorusGeometry(.24,.028,12,8,.078),trim).rotation.z=PI/2-.039;
 for(let s of [-1,1]){
  orb(rotor,leather,s*.221,.055,0,.037,.066,.029).rotation.z=.34*s;
  box(rotor,rim,s*.145,.01,0,.179,.077,.034).rotation.z=s*.155;
  box(rotor,alloy,s*.15,-.021,.009,.165,.014,.025).rotation.z=s*.236;
  box(rotor,black,s*.146,.015,.019,.096,.061,.012);
  for(let j=0;j<3;j++)box(rotor,steel,s*(.12+j*.026),.019,.028,.017,.007,.006);
  orb(rotor,s<0?metal(0xdc2325):trim,s*.138,-.012,.03,.013,.013,.007);
  box(rotor,alloy,.049*s,-.133,.008,.034,.18,.019).rotation.z=-.19*s
 }
 orb(rotor,carbon,0,0,.008,.113,.099,.034);
 add(rotor,new T.TorusGeometry(.047,.003,8,36),alloy,0,0,.041);
 add(rotor,plane,stamp('APEX',256,86,'#fff','#0000'),0,0,.045,.077,.027);
 let canvas=document.createElement('canvas');canvas.width=960;canvas.height=378;let ctx=canvas.getContext('2d');
 let tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
 box(group,black,0,-.414,-1.089,.842,.31,.036);
 add(group,plane,solid(0xffffff,{map:tex}),0,-.399,-1.064,.798,.285);
 let last='';
 function instruments(speed,rpm,gear,units){
  let key=[speed,Math.round(rpm/60),gear,units].join();if(key===last)return;last=key;
  ctx.fillStyle='#07090d';ctx.fillRect(0,0,960,378);ctx.textAlign='center';ctx.textBaseline='middle';
  const arc=(r,a,b,col,lw)=>{ctx.beginPath();ctx.arc(480,195,r,a*PI,b*PI);ctx.strokeStyle=col;ctx.lineWidth=lw;ctx.stroke()};
  arc(154,.76,2.24,'#35424a',18);arc(154,.76,.76+rpm/8200*1.48,'#d2ff29',18);arc(154,2.09,2.24,'#f34c2d',19);
  for(let i=0;i<41;i++){
   let a=(.76+i*.037)*PI;ctx.save();ctx.translate(480,195);ctx.rotate(a);ctx.fillStyle='#fafae8';ctx.fillRect(140,0,i%5?7:22,2);ctx.restore()
  }
  ctx.fillStyle='#fafcff';ctx.font='100px Cond';ctx.fillText(speed,480,156);
  ctx.font='30px Inter';ctx.fillStyle='#9eabbc';ctx.fillText(units?'MPH':'KM/H',480,226);
  ctx.font='850 29px Inter';ctx.fillStyle='#fefefe';ctx.fillText('SPORT',188,146);ctx.fillText('GEAR',775,146);
  ctx.fillStyle='#d2ff29';ctx.font='66px Cond';ctx.fillText(gear,775,213);
  for(let i=0;i<6;i++)ctx.fillRect(126+i*21,199,15,27);
  tex.needsUpdate=true
 }
 return {scene,camera,rearTarget,update(aspect,turn,speed,rpm,gear,cfg,sunVector){
  camera.aspect=aspect;camera.updateProjectionMatrix();trim.color.setHex([0x19cd40,0xff2921,0x3377ff][cfg.car]);
  light.position.copy(sunVector);light.position.y=1.3;
  const span=aspect*.577;wheel.position.z=-.85-max(0,.91-aspect)*.42;wheel.position.y=-.428-max(0,.91-aspect)*.25;
  const sideScale=T.MathUtils.clamp(aspect*.65,.22,1);
  for(let pillar of pillars)pillar.scale.x=sideScale;
  pillars[0].position.x=-span*1.122;pillars[1].position.x=span*1.19;
  mirror.position.set(min(.35,span*.23),.45,0);mirror.visible=aspect>1.32;
  rotor.rotation.z=-turn*1.8;instruments(speed,rpm,gear,cfg.units)
 }}
}

