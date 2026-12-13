import * as T from './three.js';
const {sin,cos,hypot,atan2,abs,min,max,PI,floor}=Math;
const V=T.Vector3, clamp=T.MathUtils.clamp;
export const delta=x=>atan2(sin(x),cos(x));
export function circuit(){
 // A clockwise alpine circuit. Sample at approximately one metre intervals and interpolate by distance.
 const pts=[[0,0,0],[1,-3,-77],[28,-7,-163],[18,-9,-245],[-34,-4,-300],[-66,0,-353],[-48,5,-420],[48,13,-451],[108,18,-498],[168,19,-500],[226,15,-445],[306,9,-426],[397,2,-441],[458,-4,-405],[472,-11,-329],[433,-17,-270],[338,-23,-252],[299,-25,-197],[343,-19,-149],[442,-11,-136],[535,-3,-81],[542,2,-17],[490,6,36],[430,10,117],[441,13,203],[419,14,262],[337,10,293],[268,5,243],[247,4,162],[208,10,119],[153,15,134],[105,15,205],[39,13,213],[-18,9,175],[-26,6,110],[-4,3,51]];
 const curve=new T.CatmullRomCurve3(pts.map(p=>new V(...p)),true);
 curve.arcLengthDivisions=6000;const len=Math.round(curve.getLength()),q=curve.getSpacedPoints(len);
 const at=i=>q[(i%len+len)%len];
 const yaw=q.map((p,i)=>atan2(at(i+1).x-at(i-1).x,at(i-1).z-at(i+1).z));
 function sample(s,d=0,h=0){
  s=(s%len+len)%len;const i=floor(s),u=s-i,a=yaw[i]+delta(yaw[i+1]-yaw[i])*u;
  const p=q[i].clone().lerp(q[i+1],u);p.x+=d*cos(a);p.z+=d*sin(a);p.y+=h;
  return {p,a,slope:(at(i+2).y-at(i-2).y)*.25,bend:delta(yaw[(i+3)%len]-yaw[(i+len-3)%len])/6}
 }
 return {sample,len,q,yaw}
}
export async function landscape(scene,route,renderer){
 let seed=381;const rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296};
 const {sample,len,q,yaw}=route,loader=new T.TextureLoader();
 const [sky,tree,asphalt,normal,grass,alpine,rock,rockNormal]=await Promise.all(['sky.webp','tree.webp','asphalt.jpg','asphalt-n.jpg','grass.jpg','alpine.jpg','granite.jpg','granite-n.jpg'].map(async(f,i)=>{
  const t=await loader.loadAsync('assets/'+f);
  if(i!==3&&i!==7)t.colorSpace=T.SRGBColorSpace;
  if(i>1){t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=min(8,renderer.capabilities.getMaxAnisotropy())}return t
 }));
 sky.wrapS=T.MirroredRepeatWrapping;
 // Wrap the panoramic image above the mesh peaks. World direction keeps the sun fixed on every bend.
 const globe=new T.Mesh(new T.SphereGeometry(980,64,32),new T.ShaderMaterial({
  uniforms:{viewMap:{value:sky}},side:T.BackSide,depthWrite:false,
  vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec3 ray;uniform sampler2D viewMap;
  void main(){vec3 r=normalize(ray);float u=atan(r.x,-r.z)/3.14159265+.675;
    vec3 col=texture2D(viewMap,vec2(u,clamp(.268+asin(r.y)*.87,0.,1.))).rgb;
    float seam=abs(atan(r.x,-r.z))/3.14159265;
    vec3 alt=texture2D(viewMap,vec2(u<.5?u+2.:u-2.,clamp(.268+asin(r.y)*.87,0.,1.))).rgb;
    col=mix(col,alt,smoothstep(.97,1.,seam)*.5);
    float dl=length(r-normalize(vec3(-.246,.146,-1.)));
    col+=vec3(1.,.51,.17)*(.022/(dl+.022)+.46*exp(-dl*20.));
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
  }`
 }));
 globe.renderOrder=-5;scene.add(globe);
 const sun=new T.DirectionalLight(0xffdfad,3.8);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
 Object.assign(sun.shadow.camera,{left:-44,right:44,top:44,bottom:-44,near:1,far:240});sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.027;sun.shadow.bias=-.0002;sun.shadow.radius=2;
 scene.add(sun,sun.target,new T.HemisphereLight(0xc8dfff,0xc0ad9c,1.36));
 scene.fog=new T.FogExp2(0x9caec2,.00235);
 const env=sky.clone();env.mapping=T.EquirectangularReflectionMapping;env.needsUpdate=true;
 scene.environment=env;scene.environmentIntensity=.62;
 // Corridor strips use continuous station / cross-road UVs, keeping paint and tire wear aligned.
 const std=(color,opt={})=>new T.MeshStandardMaterial({color,side:T.DoubleSide,...opt});
 const mesh=(geom,mat,cast=false,receive=true)=>{let o=new T.Mesh(geom,mat);o.castShadow=cast;o.receiveShadow=receive;scene.add(o);return o};
 function strip(profile,mat,scale=4,step=2,from=0,to=len,cast=false){
  const pos=[],uv=[],idx=[],w=profile.length,n=Math.ceil((to-from)/step);
  for(let i=0;i<=n;i++){
   let s=from+(to-from)*i/n;
   profile.forEach(([d,h],j)=>{
    let {p}=sample(s,d,h);pos.push(p.x,p.y,p.z);uv.push((d+h)/scale,s/scale);
    if(i>0&&j>0){let a=w*i+j;idx.push(a-w-1,a-w,a,a-w-1,a,a-1)}
   })
  }
  const geo=new T.BufferGeometry();geo.setIndex(idx);geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.computeVertexNormals();return mesh(geo,mat,cast)
 }
 let road=std(0x6a707b,{map:asphalt,normalMap:normal,normalScale:new T.Vector2(.47,.47),roughness:.63,metalness:.08});
 road.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
  float xRoad=abs(vMapUv.x*5.);
  float wear=1.-smoothstep(.08,.58,abs(abs(xRoad-2.67)-.88));
  float grit=texture2D(map,vMapUv*vec2(.73,.09)).g;
  diffuseColor.rgb*=1.18-wear*.135+.48*(grit-.33)-smoothstep(4.5,6.1,xRoad)*.38;`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
  roughnessFactor=clamp(.69-.125*wear-.21*grit,.36,.78);`)
 };
 strip([[-6.12,-.02],[-5.7,0],[5.7,0],[6.12,-.02]],road,5);
 const shoulder=std(0xb8aea1,{map:alpine});
 strip([[-8.3,-.24],[-6,-.031],[6,-.031],[8.3,-.24]],shoulder,3.1);
 const edge=std(0xeee9d9,{roughness:.78,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const divider=std(0xffc257,{roughness:.75,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
 for(let side of [-1,1]){
  strip([[5.16*side,.011],[5.32*side,.011]],edge);
  strip([[.053*side,.013],[.176*side,.013]],divider);
 }
 const rail=std(0x9ba0a2,{metalness:.61,roughness:.44}),dark=std(0x363232),white=std(0xefe9dc),red=std(0xfa3a13,{emissive:0x9c1603});
 const batches=new Map(), dummy=new T.Object3D(),cube=new T.BoxGeometry();
 function inst(geo,mat,p,a,sx,sy,sz,col=null,tilt=0,cast=true){
  const id=geo.uuid+mat.uuid+(cast?1:0)+':'+floor(p.x/150)+':'+floor(p.z/150);
  if(!batches.has(id))batches.set(id,{geo,mat,cast,entries:[]});
  dummy.position.copy(p);dummy.rotation.set(tilt,-a,0,'YXZ');dummy.scale.set(sx,sy,sz);dummy.updateMatrix();
  batches.get(id).entries.push([dummy.matrix.clone(),col])
 }
 function block(s,d,h,w,y,l,mat,angle=0){let {p,a}=sample(s,d,h);inst(cube,mat,p,a+angle,w,y,l)}
 const signTex=document.createElement('canvas');signTex.width=signTex.height=128;
 const pen=signTex.getContext('2d');pen.fillStyle='#ffcb35';pen.fillRect(0,0,128,128);pen.fillStyle='#101014';pen.fill(new Path2D('M8 3H58L119 64 58 125H8L69 64Z'));
 const sign=new T.CanvasTexture(signTex);sign.colorSpace=T.SRGBColorSpace;
 const board=std(0xffffff,{map:sign,emissiveMap:sign,emissive:0x454545});
 const flipSign=sign.clone();flipSign.wrapS=T.RepeatWrapping;flipSign.repeat.x=-1;flipSign.needsUpdate=true;
 const leftBoard=std(0xffffff,{map:flipSign,emissiveMap:flipSign,emissive:0x454545});
 for(const side of [-1,1]){
  strip([[6.27,.45],[6.15,.52],[6.23,.6],[6.15,.68],[6.23,.77],[6.29,.77]].map(([x,y])=>[x*side,y]),rail,1,2,0,len,true);
  for(let i=0;i<len;i+=4){
   block(i,side*6.32,.26,.115,1,.12,rail);
   if(i%20===0){
    block(i,side*6.38,.68,.155,1.55,.13,white);block(i,side*6.38,1.24,.161,.28,.14,dark);
    block(i,side*6.38,1.24,.128,.145,.16,side>0?red:white)
   }
   if(i%12===0&&sample(i).bend*side<-.014){
    block(i,side*6.8,1,.09,2.4,.09,rail);block(i,side*6.8,1.97,1.13,1.13,.08,side>0?leftBoard:board,side>0?.24:-.24)
   }
  }
 }
 // Build a distance field from the road to blend shoulders into cliffs without holes at the hairpins.
 const spacing=3,cols=337,rows=382,X=-246,Z=-670,count=cols*rows;
 const near=new Float32Array(count).fill(1e8),station=new Int32Array(count);
 for(let i=0;i<len;i+=2){
  let x=(q[i].x-X)/spacing,z=(q[i].z-Z)/spacing;
  for(let j=max(0,floor(z)-55);j<=min(rows-1,floor(z)+55);j++)for(let k=max(0,floor(x)-55);k<=min(cols-1,floor(x)+55);k++){
   let n=j*cols+k,dist=(x-k)**2+(z-j)**2;if(dist<near[n]){near[n]=dist;station[n]=i}
  }
 }
 let heights=new Float32Array(count),colors=new Float32Array(count*3),rough=new Float32Array(count);
 const mountain=(x,z)=>sin(x*.057+sin(z*.033))+sin(z*.081+.4*cos(x*.14))+.38*sin(x*.21-z*.22)+.27*sin(z*.44+x*.17);
 for(let j=0;j<rows;j++)for(let k=0;k<cols;k++){
  const n=j*cols+k,x=X+k*spacing,z=Z+j*spacing,i=station[n],point=q[i],d=Math.sqrt(near[n])*spacing;
  const side=(x-point.x)*cos(yaw[i])+(z-point.z)*sin(yaw[i])>0?1:-1;
  let m=mountain(x,z),factor=clamp((d-8.5)/22,0,1),h=max(0,d-8.8);
  const overall=clamp((d-70)/80,0,1);
  let steep=clamp(.87+.43*sin(i*.011)+.38*cos(i*.0191)+.13*m,.09,1.5);
  if(side<0)steep=-.84+.25*sin(i*.024);
  let y=point.y-.32+steep*h+factor*(m*3.1+rand()*2.9);
  if(d<9.5)y=point.y-.32+(x-point.x)*sin(yaw[i])*sample(i).slope-(z-point.z)*cos(yaw[i])*sample(i).slope;
  heights[n]=T.MathUtils.lerp(y,-95+12*m,overall);
  rough[n]=clamp((steep-.52)*1.8+m*.14,0,1);
  const v=(.67+rand()*.16+m*.082)*(1-.3*clamp((d-24)/70,0,1));colors.set([v,v*.97,v*.89],n*3);
 }
 const ground=std(0xffffff,{map:grass,vertexColors:true,roughness:.95});
 ground.onBeforeCompile=s=>{
  s.uniforms.cliffTex={value:rock};s.uniforms.valleyTex={value:alpine};
  s.vertexShader='attribute float cliff; varying float stony; varying vec3 localP;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n stony=cliff;localP=position;');
  s.fragmentShader='uniform sampler2D cliffTex,valleyTex; varying float stony; varying vec3 localP;\n'+s.fragmentShader.replace('#include <map_fragment>',`
  vec2 groundUV=localP.xz*.074;
  vec3 b=texture2D(map,groundUV).rgb*vec3(.8,1.08,.72);
  vec3 c=texture2D(valleyTex,groundUV*1.73).rgb;
  vec3 rockCol=mix(texture2D(cliffTex,localP.xy*.075).rgb,texture2D(cliffTex,localP.zy*.075).rgb,abs(normalize(cross(dFdx(localP),dFdy(localP))).x));
  diffuseColor.rgb*=mix(mix(b,c,.33),rockCol*1.18,smoothstep(.18,.84,stony+b.g*.42));`)
 };
 // Tile meshes to let the GPU cull large stretches of the valley.
 for(let zz=0;zz<rows-1;zz+=64)for(let xx=0;xx<cols-1;xx+=64){
  let points=[],indices=[],colsRGB=[],val=[],w=min(cols-xx,65);
  for(let j=zz;j<min(zz+65,rows);j++)for(let k=xx;k<min(xx+65,cols);k++){
   let n=j*cols+k,m=val.length;points.push(X+k*spacing,heights[n],Z+j*spacing);
   val.push(rough[n]);colsRGB.push(colors[3*n],colors[3*n+1],colors[3*n+2]);
   if(k>xx&&j>zz)indices.push(m-w-1,m-1,m,m-w-1,m,m-w)
  }
  let geo=new T.BufferGeometry();geo.setIndex(indices);geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.setAttribute('color',new T.Float32BufferAttribute(colsRGB,3));geo.setAttribute('cliff',new T.Float32BufferAttribute(val,1));geo.computeVertexNormals();mesh(geo,ground)
 }
 const pine=new T.PlaneGeometry(1,1);pine.translate(0,.5,0);
 const leaves=new T.MeshLambertMaterial({color:0xc2ceb7,map:tree,alphaTest:.41,side:T.DoubleSide,emissive:0x080f13});
 const stone=new T.DodecahedronGeometry(1,1),stoneMat=std(0xcfd4d9,{map:rock,normalMap:rockNormal,normalScale:new T.Vector2(.7,.7),roughness:.9,flatShading:true});
 stoneMat.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 worldStone;\n'+s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n worldStone=(instanceMatrix*vec4(position,1.)).xyz;');
  s.fragmentShader='varying vec3 worldStone;\n'+s.fragmentShader.replace('#include <map_fragment>',`
  vec3 faceN=abs(normalize(cross(dFdx(worldStone),dFdy(worldStone))));
  vec3 wts=pow(faceN,vec3(3.));
  wts/=max(.001,wts.x+wts.y+wts.z);
  vec3 albedo=wts.x*texture2D(map,worldStone.zy*.17).rgb+wts.y*texture2D(map,worldStone.xz*.17).rgb+wts.z*texture2D(map,worldStone.xy*.17).rgb;
  diffuseColor.rgb*=pow(albedo,vec3(1.05))*1.18;`)
 };
 const vert=stone.attributes.position;for(let j=0;j<vert.count;j++){let v=new V().fromBufferAttribute(vert,j);v.multiplyScalar(1+mountain(v.x*12,v.z*13)*.082);vert.setXYZ(j,v.x,v.y,v.z)}
 for(let i=0;i<count;i++){
  const d=Math.sqrt(near[i])*spacing;
  if(d<10.5||d>140)continue;
  const x=X+i%cols*spacing,z=Z+floor(i/cols)*spacing,y=heights[i];
  const pos=new V(x,y-.8,z),m=mountain(x,z);
  if(rand()<.18*(.95+.38*m)&&rough[i]<.85){
   let h=(5+rand()*13)*min(1,d/17),w=h*(.34+rand()*.18),t=rand()*PI;
   const shade=new T.Color().setScalar(.46+rand()*.66);
   for(let j=0;j<(d>65?2:3);j++)inst(pine,leaves,pos,t+j*PI/(d>65?2:3),w,h,1,shade,0,d<38)
  }else if(d<52&&rand()<.042+rough[i]*.153){
   const f=min((d-7.9)*.54,1+rand()**2*(1+rough[i]*6));inst(stone,stoneMat,pos,rand()*.64,f*1.13,f*(.66+rand()*.86),f*.98,new T.Color().setScalar(.54+rand()*.59),rand()*.62,d<30)
  }
 }
 for(let i=0;i<3200;i++){
  let s=rand()*len,side=rand()<.5?1:-1,f=rand()**3*.62+.06,{p,a}=sample(s,side*(7.2+rand()*2),-.27);
  inst(stone,stoneMat,p,a,f*1.4,f,f*1.2,null,rand(),false)
 }
 // Grass tufts and seed heads along the exposed shoulders.
 const blades=new T.BufferGeometry(),pts=[],idx=[],cl=[];
 for(let i=0;i<18;i++){
  const x=rand()*2-1,z=rand()*2-1,a=rand()*6.28,h=.3+rand()*.8,o=.045+rand()*.034;
  pts.push(x-o*cos(a),0,z-o*sin(a),x+o*cos(a),0,z+o*sin(a),x+cos(a)*.31,h,z+sin(a)*.31);
  cl.push(.12,.133,.05,.17,.164,.044,.86,.62,.22);idx.push(i*3,i*3+1,i*3+2)
 }
 blades.setIndex(idx);blades.setAttribute('position',new T.Float32BufferAttribute(pts,3));blades.setAttribute('color',new T.Float32BufferAttribute(cl,3));blades.computeVertexNormals();
 const grassMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 for(let i=0;i<7200;i++){
  const side=rand()<.5?1:-1,s=rand()*len,place=sample(s,side*(6.55+rand()*1.89),-.23);
  const height=(.22+rand()*.78)*(.72+sin(s*.36)*.3);
  inst(blades,grassMat,place.p,rand()*6,.58,height,.76,new T.Color().setScalar(.24+.62*rand()),0,false)
 }
 // Start and timing stripe.
 for(let i=0;i<32;i++)for(let k=0;k<2;k++)block(len-3-k*.32,(i-15.5)*.32,.017,.32,.012,.32,(i+k)%2?white:dark);
 for(let {geo,mat,cast,entries} of batches.values()){
  const m=new T.InstancedMesh(geo,mat,entries.length);entries.forEach(([matrix,col],i)=>{m.setMatrixAt(i,matrix);if(col)m.setColorAt(i,col)});
  m.castShadow=cast;m.receiveShadow=true;m.computeBoundingSphere();scene.add(m)
 }
 const lightDir=new V(-25,39,-100);
 return {update(cam,location,heading){
  globe.position.copy(cam.position);
  const focus=location.clone().add(new V(sin(heading)*18,0,-cos(heading)*18));sun.target.position.copy(focus);sun.position.copy(focus).add(lightDir)
 }}
}
