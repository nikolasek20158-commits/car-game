export function social($,cfg,getGame,state,start,toast){
 const storage='apex-driver-v1',dialog=$('lobby'),input=$('handle'),hint=$('hint'),help=hint.textContent;
 let user,restore=false,pending,room,busy=false,version=0,previous='';
 try{user=JSON.parse(localStorage.getItem(storage))}catch{}
 const clearCode=()=>{$('recoveryCode').textContent='';$('secret').hidden=true};
 async function api(action,data={},token=user.token){
  const res=await fetch('/api/drive',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,token,...data}),keepalive:action==='leave',signal:AbortSignal.timeout(8000)});
  const result=await res.json();
  if(!res.ok)throw Object.assign(new Error(result.error||'Try again.'),{status:res.status});
  return result
 }
 const message=e=>e.status?e.message:'Can’t connect. Check your internet and try again.';
 function ready(){
  document.body.classList.remove('first');
  $('myName').textContent='@'+user.name;input.value='';input.blur()
 }
 $('recover').onclick=()=>{
  restore=!restore;input.value='';input.maxLength=restore?32:16;input.type=restore?'password':'text';
  $('signupLabel').textContent=restore?'Restore driver':'Choose a username';
  input.placeholder=restore?'Recovery code':'Username';
  hint.textContent=restore?'Enter your private code from the Multiplayer menu.':help;
  $('recover').textContent=restore?'Create a new driver':'Use a recovery code';
  $('create').firstChild.nodeValue=restore?'Restore driver ':'Create driver ';input.focus()
 };
 $('signup').onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const name=input.value.trim();
  if(restore?!/^[a-f0-9]{32}$/i.test(name):!/^[a-zA-Z0-9_]{3,16}$/.test(name)){
   hint.textContent=restore?'Enter all 32 characters of your code.':'Use 3–16 letters, numbers or underscores.';return
  }
  busy=true;$('create').disabled=$('recover').disabled=true;hint.textContent='Connecting…';
  try{
   const token=restore?name.toLowerCase():pending??=crypto.randomUUID().replaceAll('-','');
   const data=await api(restore?'list':'register',restore?{}:{name},token);
   user={name:data.name,token};
   try{localStorage.setItem(storage,JSON.stringify(user))}catch{alert('Storage is disabled. Save your recovery code in Multiplayer before you leave.')}
   ready();render(data)
  }catch(e){hint.textContent=message(e)}
  finally{busy=false;$('create').disabled=$('recover').disabled=false}
 };
 function el(tag,text){const n=document.createElement(tag);n.textContent=text;return n}
 function render({people}){
  const count=people.filter(p=>p.status==='incoming').length;
  $('badge').hidden=!count;$('badge').textContent=count;
  const key=JSON.stringify(people);if(key===previous)return;
  previous=key;const all=$('roster');all.replaceChildren();
  for(const [status,label] of [['incoming','Requests'],['friend','Friends'],['sent','Sent requests']]){
   const rows=people.filter(p=>p.status===status);
   if(!rows.length&&status!=='friend')continue;
   all.append(el('h3',label+'  ·  '+rows.length));
   if(!rows.length)all.append(el('p','Add a driver above to get started.'));
   for(const p of rows){
    const row=el('div',''),name=el('strong',p.name);row.append(name);
    function button(text,run,bright=false){
     const b=el('button',text);b.onclick=run;b.classList.toggle('bright',bright);row.append(b);
    }
    const act=a=>()=>change(a,p.name);
    if(status==='incoming'){button('Accept',act('accept'),true);button('Decline',act('remove'))}
    else if(status==='sent')button('Cancel',act('remove'));
    else{
     name.append(el('small',p.hosting?'Hosting a drive':'Not hosting'));
     if(p.hosting)button('Join',()=>launch(p.name),true);
     button('Remove',()=>{if(confirm('Remove '+p.name+' from friends?'))change('remove',p.name)})
    }
    all.append(row)
   }
  }
 }
 async function refresh(){
  if(!user||room||busy||document.hidden||state()!=='menu')return;
  const v=++version;
  try{const data=await api('list');if(v===version){render(data);if($('feedback').dataset.retry==='yes')feedback('')}}
  catch(e){
   if(v!==version)return;
   if(e.status===401){user=null;dialog.close();document.body.classList.add('first');hint.textContent='Create a driver or use your recovery code.'}
   else feedback(message(e),true)
  }
 }
 function feedback(text,retry=false){$('feedback').textContent=text;$('feedback').dataset.retry=retry?'yes':''}
 async function change(action,name){
  if(busy)return;busy=true;version++;feedback('Saving…');
  try{render(await api(action,{name}));feedback(action==='add'?'Request sent to '+name:action==='accept'?'You and '+name+' are friends.':'');if(action==='add')$('searchName').value=''}
  catch(e){feedback(message(e))}finally{busy=false}
 }
 $('invite').onsubmit=e=>{e.preventDefault();change('add',$('searchName').value.trim())};
 $('friends').onclick=()=>{feedback('');dialog.showModal();refresh()};
 $('closeLobby').onclick=()=>dialog.close();dialog.onclose=clearCode;
 $('backup').onclick=()=>{if(!$('secret').hidden)return clearCode();$('secret').hidden=false;$('recoveryCode').textContent=user.token};
 function launch(host){if(busy)return;dialog.close();start(host)}
 $('host').onclick=()=>launch(user.name);
 function leave(){
  if(!room)return;
  const {ticket}=room;clearInterval(room.sender);room.socket?.close();room=null;clearTimeout(timer);getGame()?.clearPeers();
  $('onlineStatus').hidden=true;$('regroup').hidden=true;$('restart').hidden=false;
  api('leave',{ticket}).catch(()=>{})
 }
 let timer;
 async function enter(host){
  const data=await api('enter',{name:host,pose:[0,1.75,0,0,0,0,cfg.car]});
  room={host,ticket:data.ticket,peers:[],fresh:new Map()};
  $('onlineStatus').hidden=false;$('onlineStatus').textContent='Connecting…';
  $('restart').hidden=true;$('regroup').hidden=false;
  timer=setTimeout(sync,0);
  return data.spawn
 }
 function connect(snapshot){
  if(snapshot.socket||performance.now()<(snapshot.retry||0)||!window.WebSocket)return;
  const url=new URL('/drive-live',location.href);
  url.protocol=location.protocol==='https:'?'wss:':'ws:';
  let socket;
  try{socket=new WebSocket(url)}catch{return}
  snapshot.socket=socket;
  socket.onopen=()=>{if(room===snapshot)socket.send(room.ticket);else socket.close()};
  socket.onclose=()=>{
   clearInterval(snapshot.sender);snapshot.socket=null;snapshot.retry=performance.now()+2400;
   snapshot.fresh.clear()
  };
  socket.onmessage=({data})=>{
   if(room!==snapshot)return;
   if(data==='ready'){
    let last=-Infinity;
    snapshot.sender=setInterval(()=>{
     const now=performance.now(),playing=state()==='playing';
     if(room!==snapshot||socket.readyState!==1||socket.bufferedAmount>1024||!room.peers.length)return;
     if(!playing&&now-last<240)return;
     last=now;socket.send(JSON.stringify({pose:getGame().pose(playing),sent:Math.round(now)}))
    },50);
    return
   }
   const p=JSON.parse(data);
   const peer=room.peers.find(x=>x.name===p.name);
   if(!peer)return;
   peer.pose=p.pose;snapshot.fresh.set(p.name,performance.now());
   getGame().receive([p],0,true)
  }
 }
 async function sync(){
  const snapshot=room;if(!snapshot)return;
  const {ticket,host}=room,playing=state()==='playing',game=getGame(),now=performance.now();
  let interval=230;
  try{
   const {peers,live}=await api('sync',{ticket,pose:game.pose(playing)});
   if(snapshot!==room)return;
   const byName=(p,list)=>list.some(x=>x.name===p.name);
   for(const p of peers)if(!byName(p,room.peers))toast(p.name+' joined');
   for(const p of room.peers)if(!byName(p,peers))toast(p.name+' left');
   if(live)connect(snapshot);
   const fast=peers.length&&peers.every(p=>performance.now()-(snapshot.fresh.get(p.name)??-Infinity)<410);
   room.peers=peers;
   game.receive(peers,performance.now()-now);
   $('onlineStatus').textContent=(host===user.name?'Hosting':host+'’s drive')+'  ·  '+(peers.length+1)+'/4'+(fast?'  ·  Live':'');
   interval=!playing?950:!peers.length?500:fast?630:105
  }catch(e){
   if(snapshot!==room)return;
   if(e.status===410||e.status===401){leave();toast('Drive ended · Continuing solo',4000);return}
   $('onlineStatus').textContent='Reconnecting…';interval=1600
  }
  timer=setTimeout(sync,Math.max(12,interval-(performance.now()-now)))
 }
 $('regroup').onclick=()=>{
  const peer=room?.peers.find(x=>x.lead)||room?.peers[0];
  if(peer)getGame().relocate(peer.pose[0]-8,peer.pose[1]>0?-1.8:1.8);
  $('resume').click();toast(peer?'Near '+peer.name:'Waiting for friends')
 };
 window.addEventListener('pagehide',leave);
 document.addEventListener('visibilitychange',refresh);
 if(user?.name&&user?.token){ready();refresh()}
 setInterval(refresh,4500);
 return{enter,leave,blocked:()=>!user||dialog.open}
}
