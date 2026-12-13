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
http.createServer(async(req,res)=>{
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
  res.writeHead(reply.status).end(JSON.stringify(result))
 }catch{res.writeHead(503).end('{"error":"Multiplayer unavailable. Please try again."}')}
}).listen(Number(process.env.PORT||10000),process.env.HOST||'0.0.0.0');

