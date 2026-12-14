import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {drive} from './drive.js';

const endpoint='https://apex-pass-drive.eloquentmorningglory17.chatgpt.site/api/drive';
const root=path.join(import.meta.dirname,'public');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain'};
const files=new Map();
for(const name of fs.readdirSync(root,{recursive:true})){
 const type=types[path.extname(name)];
 if(type)files.set('/'+name.split(path.sep).join('/'),{type,body:fs.readFileSync(path.join(root,name))});
}
files.set('/',files.get('/index.html'));

// Only enable this mode with a persistent data directory.
async function localStore(directory){
 const {DatabaseSync}=await import('node:sqlite');
 fs.mkdirSync(directory,{recursive:true});
 const db=new DatabaseSync(path.join(directory,'drivers.sqlite'));
 db.exec('PRAGMA journal_mode=WAL');
 if(!db.prepare('PRAGMA user_version').get().user_version){
  db.exec('BEGIN;'+fs.readFileSync(new URL('./schema.sql',import.meta.url),'utf8')+'; PRAGMA user_version=1; COMMIT;');
 }
 return {
  prepare(sql){
   const stmt=db.prepare(sql);
   return {bind(...args){return {
    first:()=>stmt.get(...args),
    all:()=>({results:stmt.all(...args)}),
    run:()=>({meta:stmt.run(...args)}),
    exec:()=>stmt.columns().length?{results:stmt.all(...args)}:{meta:stmt.run(...args)}
   }}}
  },
  batch(queries){
   db.exec('BEGIN');
   try{const values=queries.map(q=>q.exec());db.exec('COMMIT');return values}
   catch(e){db.exec('ROLLBACK');throw e}
  }
 }
}
const store=process.env.APEX_DATA_DIR?await localStore(process.env.APEX_DATA_DIR):null;
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 const url=req.url.split('?')[0];
 if(url==='/health')return res.end('OK');
 if(url!=='/api/drive'){
  const file=files.get(url);
  if(!file||!['GET','HEAD'].includes(req.method))return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':file.type,'Cache-Control':'no-cache','Content-Length':file.body.length});
  return res.end(file.body)
 }
 res.setHeader('Content-Type','application/json');
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return res.writeHead(405).end('{}');
 try{
  let body='';
  req.setEncoding('utf8');
  for await(const part of req){
   body+=part;
   if(body.length>1300)return res.writeHead(413).end('{}');
  }
  const request=new Request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body,redirect:'error',signal:AbortSignal.timeout(7200)});
  const reply=store?await drive(request,store):await fetch(request);
  const result=await reply.json();
  if(reply.ok)trackSession(JSON.parse(body),result);
  res.writeHead(reply.status).end(JSON.stringify(result))
 }catch{res.writeHead(503).end('{"error":"Multiplayer unavailable. Please try again."}')}
}).listen(Number(process.env.PORT||10000),process.env.HOST||'0.0.0.0');


// A successful drive sync is the only authority for identity and room membership.
// Sockets carry position samples only. The existing API still owns lobby state.
import {createRequire} from 'node:module';
const {WebSocketServer}=createRequire(import.meta.url)('./ws.cjs');
const live=new WebSocketServer({noServer:true,maxPayload:512,perMessageDeflate:false});
const sessions=new Map(),groups=new Map();
function forget(ticket){
 const s=sessions.get(ticket);if(!s)return;
 sessions.delete(ticket);
 const members=groups.get(s.channel);
 members.delete(s);
 if(!members.size)groups.delete(s.channel);
 s.ws?.terminate()
}
function trackSession(input,result){
 const {action,ticket}=input;
 if(action==='leave'){forget(ticket);return}
 if(action!=='sync'||!result.self||!result.channel)return;
 let s=sessions.get(ticket);
 if(!s){
  const {channel,self}=result;
  if(!groups.has(channel))groups.set(channel,new Set());
  const members=groups.get(channel);
  for(const old of members)if(old.self===self)forget(old.ticket);
  if(!groups.has(channel))groups.set(channel,members);
  s={ticket,self,channel};sessions.set(ticket,s);members.add(s)
 }
 s.valid=Date.now()+6500;
 s.peers=new Set(result.peers.map(p=>p.name));
 result.live=true;
 delete result.channel
}
setInterval(()=>{for(const [id,s] of sessions)if(s.valid<Date.now())forget(id)},2000).unref();
server.on('upgrade',(req,socket,head)=>{
 let same=false;
 try{same=new URL(req.headers.origin).host===req.headers.host}catch{}
 if(!same||req.url!=='/drive-live'){socket.destroy();return}
 live.handleUpgrade(req,socket,head,ws=>{
  let s,last=0;
  const timer=setTimeout(()=>ws.terminate(),4000);
  ws.on('error',()=>ws.terminate());
  ws.on('close',()=>{clearTimeout(timer);if(s?.ws===ws)s.ws=null});
  ws.on('message',(data,binary)=>{
   if(binary)return ws.terminate();
   const now=Date.now();
   if(!s){
    s=sessions.get(data.toString());
    if(!s||s.valid<now)return ws.terminate();
    clearTimeout(timer);
    s.ws?.terminate();s.ws=ws;s.origin=s.stamp=null;ws.send('ready');return
   }
   if(s.ws!==ws||s.valid<now)return ws.terminate();
   if(now-last>=1000){last=now;s.burst=0}
   if(++s.burst>32)return;
   let raw;
   try{raw=JSON.parse(data.toString())}catch{return ws.terminate()}
   const pose=raw?.pose;
   if(!Array.isArray(pose)||pose.length!==7||![1e7,5.3,1.6,92,1,1,2].every((v,i)=>Number.isFinite(pose[i])&&Math.abs(pose[i])<=v)||![0,1,2].includes(pose[6]))return;
   // Preserve the interval between samples even if the uplink delivers a burst.
   if(!Number.isSafeInteger(raw.sent)||raw.sent<0)return;
   if(s.origin==null)s.origin=now-raw.sent;
   s.origin=Math.min(s.origin,now-raw.sent);
   const stamp=raw.sent+s.origin;
   if(stamp<now-380||stamp<=s.stamp)return;
   s.stamp=stamp;
   const packet=JSON.stringify({name:s.self,pose,stamp});
   for(const to of groups.get(s.channel)||[]){
    if(to.ws?.readyState===1&&to.valid>now&&to.ws.bufferedAmount<2048&&to.peers.has(s.self)&&s.peers.has(to.self))to.ws.send(packet)
   }
  })
 })
});
