'use strict';
/** Local maintenance only. Explicit opt-in, separate listener and short-lived credentials.
 * The researcher's session cookie is never read here. A read-only research ticket
 * cannot authorize API operations. No arbitrary path, command or database input.
 */
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {randomBytes,timingSafeEqual}=require('node:crypto');
const {call,readJson,respond,fault}=require('./input-bridge.cjs');
const ROOT=path.resolve(__dirname,'..','web');
const ASSETS=new Map([['/','input-admin.html'],['/admin.js','input-admin.js'],
  ['/admin.css','input-admin.css'],['/input-json.js','input-json.js'],['/icons.js','vendor/ui/lucide.js'],['/katex.js','vendor/ui/katex.min.js']]);
const READER=new Set(['input.html','input.css','input.js','input-data.js','proof-canvas.css','vendor/ui/lucide.js']);
const hasReader=()=>[...READER].every(n=>fs.existsSync(path.join(ROOT,n)));
const accountOps=new Set(['accounts','provision','suspend','resume','revoke']);
const registryOps=new Set(['inventory','create','enable','disable','delete','restore']);
function equal(a,b){
  return typeof a==='string'&&typeof b==='string'&&a.length>0&&a.length===b.length&&
    /^[a-zA-Z0-9_-]+$/.test(a)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
function token(){return randomBytes(32).toString('base64url');}
function serveFile(res,file){
  const type=file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'text/html';
  const data=fs.readFileSync(path.join(ROOT,file));
  res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'});
  res.end(data);
}

async function listen(port,operator,{workspacePort=null,inspection=null,clock=Date.now,issue=code=>console.log('Input admin sign-in code (local, single use): '+code)}={}){
  if(!operator||!Number.isInteger(port)||port<1||port>65535)throw Error('A distinct local port and SQLite workspace are required.');
  const origin='http://127.0.0.1:'+port;
  let login='',until=0,attempts=0,reset=0,session,active=0;
  function rotate(){
    login=randomBytes(18).toString('base64url');
    until=clock()+10*60*1000;
    issue(login);
  }
  let expiry;
  function forget(){
    clearTimeout(expiry);
    if(inspection){inspection.latest=null;inspection.until=0;}
  }
  function valid(){
    if(session&&clock()>=session.expires)session=undefined;
    return Boolean(session);
  }
  const server=http.createServer({requestTimeout:15000,headersTimeout:10000},async(req,res)=>{
    try{
      res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'");
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('Cross-Origin-Resource-Policy','same-origin');
      if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!=='127.0.0.1:'+port)throw fault('origin',403);
      const route=req.url;
      if(req.method==='GET'&&ASSETS.has(route))return serveFile(res,ASSETS.get(route));
      if(req.method==='GET'&&route.startsWith('/read/')&&READER.has(route.slice(6))){
        const id=req.headers.cookie?.match(/(?:^|;\s*)av_read=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
        if(!valid()||!equal(id,session.read))throw fault('expired',401);
        if(!hasReader())throw fault('reader_unavailable',404);
        return serveFile(res,route.slice(6));
      }
      if(req.method!=='POST'||!['/unlock','/control'].includes(route))throw fault('not_found',404);
      if(req.headers.origin!==origin||req.headers['x-av-console']!=='input')throw fault('origin',403);
      if(route==='/unlock'){
        if(clock()>=reset){reset=clock()+60000;attempts=0;}
        if(++attempts>8)throw fault('too_many_attempts',429);
        const {code}=await readJson(req,512);
        if(clock()>=until){rotate();throw fault('expired_code',401);}
        if(!equal(code,login))throw fault('invalid_code',401);
        forget();session={id:token(),read:token(),expires:clock()+60*60*1000};
        // There is always a fresh code in the operator's terminal for a
        // future sign-in. A new sign-in revokes the prior session.
        rotate();
        res.setHeader('Set-Cookie','av_read='+session.read+'; HttpOnly; SameSite=Strict; Path=/read/; Max-Age=3600');
        return respond(res,200,{ticket:session.id,reader:hasReader(),workspacePort,ttlMs:session.expires-clock()});
      }
      const permitted=()=>valid()&&equal(req.headers['x-av-session'],session.id);
      if(!permitted())throw fault('expired',401);
      if(active>=3)throw fault('input_busy',429);
      active++;
      try{
        const {op,data}=await readJson(req,120000);
        if(!permitted())throw fault('expired',401);
        if(op==='lock'){
          forget();session=undefined;
          res.setHeader('Set-Cookie','av_read=; HttpOnly; SameSite=Strict; Path=/read/; Max-Age=0');
          return respond(res,200,{locked:true});
        }
        if(!data||typeof data!=='object'||Array.isArray(data))throw fault('bad_request');
        if(op==='inspect-model'&&inspection){
          if(data.stop===true){forget();return respond(res,200,{enabled:false});}
          if(data.start===true){
            inspection.until=Math.min(session.expires,clock()+600000);
            clearTimeout(expiry);expiry=setTimeout(forget,inspection.until-clock());expiry.unref();
          }
          const view=inspection.latest;
          if(!view||inspection.until<=clock())return respond(res,200,{enabled:inspection.until>clock(),until:inspection.until});
          const {packet,evidence,name,received}=view;
          const result={enabled:true,name,received,packet,until:inspection.until};
          if(packet.selection){
            try{
              const built=await call('editor','selection',{format:'av.math-request/1',selection:packet.selection,evidence,revision:packet.revision??0});
              if(built.anchor===packet.anchor&&built.typedMIR?.format==='av.typed-mir/1'&&built.typedMIR.authority==='candidate_only')
                result.packet={...packet,typedMIR:built.typedMIR};
              else result.stale=true;
            }catch{result.stale=true;}
          }
          if(!permitted()||inspection.latest!==view||inspection.until<=clock())throw fault('request_lost',409);
          return respond(res,200,result);
        }
        if(accountOps.has(op))return respond(res,200,await operator(op,data));
        if(['ai-inventory','ai-save','ai-publish','ai-preview','ai-version','ai-export','ai-inspect','ai-discard','ai-state','ai-links'].includes(op))
          return respond(res,200,require('./ai-registry.cjs').control(op,data));
        if(!registryOps.has(op))throw fault('not_found',404);
        return respond(res,200,await call('control',op,data));
      }finally{active--;}
    }catch(e){
      if(!res.headersSent)respond(res,e.status||503,{error:e.status?e.code:'control_unavailable'});
      else res.end();
    }
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,'127.0.0.1',resolve);
  });
  server.on('close',()=>{forget();login='';session=undefined;});
  console.log('AutoVISA Input developer console: '+origin+'/');
  rotate();
  return server;
}
module.exports={listen};
