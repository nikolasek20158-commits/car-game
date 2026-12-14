const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const error=(message,status=400)=>reply({error:message},status);
const valid=x=>typeof x==='string' && /^[A-Za-z0-9_]{3,16}$/.test(x);
const key=x=>typeof x==='string' && /^[a-f0-9]{32}$/.test(x);
const pair=(x,y)=>[x,y].sort().join(':');
const active=18000;
const poseOK=p=>Array.isArray(p)&&p.length===7&&[1e7,5.3,1.6,92,1,1,2].every((v,i)=>Number.isFinite(p[i])&&Math.abs(p[i])<=v)&&[0,1,2].includes(p[6]);
export async function drive(request,db){
 if(request.method!=='POST'||!request.headers.get('content-type')?.startsWith('application/json'))return error('Expected JSON.',405);
 const raw=await request.text();
 if(raw.length>1300)return error('Too much data.');
 let input;
 try{input=JSON.parse(raw)}catch{return error('Invalid request.')}
 if(!key(input?.token))return error('Invalid driver code.',401);
 const {action,name,token,ticket,pose}=input;
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,'0')).join('');
 const q=(sql,...args)=>db.prepare(sql).bind(...args);
 const now=Date.now(), cutoff=now-active;
 if(action==='register'){
  if(!valid(name))return error('Use 3–16 letters, numbers or underscores.');
  await q('INSERT OR IGNORE INTO drivers VALUES (?,?,?)',name.toLowerCase(),name,digest).run();
 }
 const me=await q('SELECT id,name FROM drivers WHERE digest=?',digest).first();
 if(!me)return action==='register'?error('Name taken. Try another one.',409):error('Driver code not found.',401);
 const id=me.id, other=valid(name)?name.toLowerCase():null;
 if(['add','accept','remove'].includes(action)){
  if(!other||other===id)return error('Enter another driver’s username.');
  const link=pair(id,other);
  if(action==='add'){
   const res=await q(`INSERT OR IGNORE INTO friends (pair,sender,recipient)
    SELECT ?,?,id FROM drivers WHERE id=? AND
    (SELECT count(*) FROM friends WHERE sender=? AND accepted=0)<30`,link,id,other,id).run();
   if(!res.meta.changes){
    if(!(await q('SELECT name FROM drivers WHERE id=?',other).first()))return error('No driver found. Check the username.');
    const row=await q('SELECT * FROM friends WHERE pair=?',link).first();
    return error(!row?'Too many pending requests.':row.accepted?'Already friends.':row.recipient===id?'They already sent you a request.':'Request already sent.');
   }
  }else if(action==='accept'){
   const res=await q('UPDATE friends SET accepted=1 WHERE pair=? AND recipient=?',link,id).run();
   if(!res.meta.changes)return error('Request no longer available.');
  }else{
   await db.batch([q('DELETE FROM friends WHERE pair=?',link),
    q('DELETE FROM drives WHERE (driver=? AND host=?) OR (driver=? AND host=?)',id,other,other,id)]);
  }
 }else if(action==='enter'){
  if(!poseOK(pose)||!other)return error('Invalid drive.');
  const pass=crypto.randomUUID(), host=other;
  if(host===id){
   await q('INSERT OR REPLACE INTO drives VALUES (?,?,?,?,?,?)',id,id,crypto.randomUUID(),pass,now,JSON.stringify(pose)).run();
   return reply({ticket:pass,spawn:pose});
  }
  // The host must still be present, be friends with the joining driver and have space.
  const row=await q(`INSERT OR REPLACE INTO drives
   SELECT ?,h.host,h.room,?,?,h.pose FROM drives h JOIN friends f ON f.pair=? AND f.accepted=1
   WHERE h.driver=? AND h.host=h.driver AND h.updated>? AND
   (SELECT count(*) FROM drives d WHERE d.room=h.room AND d.updated>? AND d.driver<>?)<4 RETURNING pose,room`,
   id,pass,now,pair(id,host),host,cutoff,cutoff,id).first();
  if(!row)return error('Drive full or no longer available.',409);
  const count=await q('SELECT count(*) AS n FROM drives WHERE room=? AND updated>?',row.room,cutoff).first();
  let [dist,d,,,]=JSON.parse(row.pose);
  return reply({ticket:pass,spawn:[dist-7*(count.n-1),d>=0?-1.8:1.8,0,0,0,0,pose[6]]});
 }else if(action==='sync'||action==='leave'){
  if(typeof ticket!=='string')return error('Invalid session.');
  if(action==='leave'){
   await q('DELETE FROM drives WHERE driver=? AND ticket=?',id,ticket).run();
   return reply({});
  }
  if(!poseOK(pose))return error('Invalid position.');
  const [write,list]=await db.batch([
   q('UPDATE drives SET updated=?,pose=? WHERE driver=? AND ticket=? AND updated>?',now,JSON.stringify(pose),id,ticket,cutoff),
   q(`SELECT d.room,u.name,d.pose,d.updated,d.host=d.driver AS leader FROM drives m
     JOIN drives d ON m.room=d.room JOIN drivers u ON d.driver=u.id
     WHERE m.driver=? AND m.ticket=? AND d.updated>?`,id,ticket,cutoff)
  ]);
  if(!write.meta.changes||!list.results.some(r=>r.leader))return error('Drive ended.',410);
  return reply({self:me.name,channel:list.results[0].room,now,peers:list.results.filter(r=>r.name!==me.name).map(r=>({name:r.name,stamp:r.updated,age:Math.max(0,now-r.updated),lead:r.leader,pose:JSON.parse(r.pose)}))});
 }else if(!['register','list'].includes(action))return error('Unknown action.');
 const list=await q(`SELECT u.name, CASE WHEN f.accepted=1 THEN 'friend' WHEN f.sender=? THEN 'sent' ELSE 'incoming' END AS status,
  CASE WHEN f.accepted=1 AND d.updated>? AND d.host=d.driver THEN 1 ELSE 0 END AS hosting
  FROM friends f JOIN drivers u ON u.id=CASE WHEN f.sender=? THEN f.recipient ELSE f.sender END
  LEFT JOIN drives d ON d.driver=u.id WHERE f.sender=? OR f.recipient=? ORDER BY hosting DESC,u.id`,id,cutoff,id,id,id).all();
 return reply({name:me.name,people:list.results});
}
