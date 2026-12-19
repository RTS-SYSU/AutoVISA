'use strict';
// The editor can only retrieve the public choice domain and project a selection.
// Control operations have a separate listener, access boundary and dispatcher.
const {spawn}=require('node:child_process');
const path=require('node:path');
const parseInputJSON=require('../web/input-json.js');
const root=path.resolve(__dirname,'..','input');

function fault(code,status=400){
  return Object.assign(new Error(code),{code,status});
}

function respond(res,status,value){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
  res.end(JSON.stringify(value));
}

async function readJson(req,limit=32768){
  if(req.headers['content-type']?.split(';')[0]!=='application/json')throw fault('json_only',415);
  let size=0;
  const chunks=[];
  for await(const piece of req.iterator({destroyOnReturn:false})){
    size+=piece.length;
    if(size>limit){req.resume();throw fault('payload_limit',413);}
    chunks.push(piece);
  }
  try{
    const data=parseInputJSON(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
    if(data&&typeof data==='object'&&!Array.isArray(data))return data;
  }catch{}
  throw fault('bad_request');
}

let active=0;
function call(channel,op,data){
  if(active>=6)throw fault('input_busy',429);
  const file=path.resolve(process.env.AUTOVISA_INPUT_DB||path.join(root,'../artifacts/input-control.sqlite'));
  const python=process.env.AUTOVISA_INPUT_PYTHON||(process.platform==='win32'?'python':'python3');
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>
    ['PATH','SYSTEMROOT','WINDIR','TEMP','TMP','TMPDIR','HOME','LANG','LC_ALL','PATHEXT'].includes(k.toUpperCase())));
  const request=Buffer.from(JSON.stringify({op,data}));
  if(request.length>270000)throw fault('payload_limit',413);
  return new Promise((resolve,reject)=>{
    const child=spawn(python,['-I','-B','-X','utf8',path.join(root,'gateway.py'),channel,file],
      {cwd:root,env,windowsHide:true,stdio:['pipe','pipe','ignore'],shell:false});
    active++;
    const parts=[];
    let size=0,aborted=false;
    const timer=setTimeout(()=>{aborted=true;child.kill();},12000);
    child.stdout.on('data',b=>{
      size+=b.length;
      if(size>3000000){aborted=true;child.kill();}else parts.push(b);
    });
    child.stdin.on('error',()=>{});
    child.on('error',()=>reject(fault('input_runtime_unavailable',503)));
    child.on('close',code=>{
      clearTimeout(timer);active--;
      if(code!==0||aborted)return reject(fault('input_runtime_unavailable',503));
      let result;
      try{ result=JSON.parse(Buffer.concat(parts)); }catch{return reject(fault('input_runtime_unavailable',503));}
      if(result?.ok===true)return resolve(result.value);
      const reason=/^[a-z_0-9]{1,80}$/.test(result.code)?result.code:'invalid_answer';
      reject(fault(reason,reason.startsWith('stale')?409:reason==='service_unavailable'?503:422));
    });
    child.stdin.end(request);
  });
}

async function serveSelection(req,res,route,origin){
  try{
    if(req.headers.origin&&req.headers.origin!==origin)throw fault('origin',403);
    if(route==='/api/input/choices'&&req.method==='GET')return respond(res,200,await call('editor','choices',{}));
    if(route!=='/api/input/selection'||req.method!=='POST')throw fault('not_found',404);
    if(req.headers.origin!==origin)throw fault('origin',403);
    respond(res,200,await call('editor','selection',await readJson(req,8192)));
  }catch(e){respond(res,e.status||503,{error:e.status?e.code:'input_unavailable'});}
}
module.exports={call,fault,readJson,respond,serveSelection};
