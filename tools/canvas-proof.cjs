const fs=require('node:fs'), path=require('node:path'), http=require('node:http');
const {createHash,randomUUID}=require('node:crypto');
const {execFile}=require('node:child_process');
const {planGraph}=require('../web/proof-graph.js');
const projects=require('./project-cleanup.cjs');
const config=require('../configs/toolchain.json');
const {workspace,workspacePath,workspaceMap}=require('./workspace-context.cjs');
const {withProofLimit}=require('./hosted-limits.cjs');
const {runHostedChecker}=require('./hosted-checker.cjs');
const dir=()=>workspacePath('canvas-proofs');
const hash=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
const jobs=workspaceMap();
projects.track(jobs,j=>j.stage==='running');
function file(key){return path.join(dir(),key+'.json');}
function read(key){try{return JSON.parse(fs.readFileSync(file(key),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;return null;}}
function write(key,value){
  fs.mkdirSync(dir(),{recursive:true});
  const tmp=file(key)+'.'+randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(value));fs.renameSync(tmp,file(key));
}
function exec(exe,args,input='',timeout=265000){
  return new Promise((resolve,reject)=>{
    const p=execFile(exe,args,{windowsHide:true,timeout,maxBuffer:1024*1024},(e,o,err)=>e?reject(Error((err.replace(/\0/g,'')||e.message).slice(-1400))):resolve(o.trim()));
    p.stdin.on('error',()=>{});p.stdin.end(input);
  });
}
async function check(source,timeout=265000){
  if(workspace())return runHostedChecker('check_canvas_module.py',{source},timeout);
  const py=path.join(__dirname,'check_canvas_module.py'),input=JSON.stringify({source});
  if(process.platform!=='win32')return JSON.parse(await exec('python3',[py],input,timeout));
  const args=['-d',config.distribution,'--exec'];
  const mapped=await exec('wsl.exe',[...args,'wslpath','-u',py],'',timeout);
  return JSON.parse(await exec('wsl.exe',[...args,'python3',mapped],input,timeout));
}
function proofText(n,names){
  const term=n.formal.trim().replace(/\.\s*$/,'');
  const forbidden=/\b(?:ltac\d*|eval|external|native_compute|vm_compute)\b/i;
  if(!term||term.length>6000||!/^[A-Za-z0-9_'\s()[\]:,@%|+*<>=~\\/\-]+$/.test(term)||term.includes('(*')||forbidden.test(term))throw Error('Supply one Gallina proposition using local identifiers. Module qualification, commands and embedded tactics are unsupported.');
  const script=n.code.trim().replace(/^Proof\.\s*/,'').replace(/\s*Qed\.\s*$/,'');
  if(script){
    const tactics=script.split(/[.;]/).map(s=>s.trim()).filter(Boolean);
    if(script.length>5000||!script.endsWith('.')||!tactics.length||tactics.some(t=>
      !/^(?:(?:intros?|destruct|induction|assert|replace|change|specialize|apply|exact|rewrite|unfold|split|left|right|assumption|reflexivity|lra|nra|lia|ring|tauto|auto|eauto|simpl|constructor)\b)[\w'\s()[\],:@%|<>=+*\\\-/]*$/.test(t)||t.includes('(*')||forbidden.test(t)||/\babstract\b/i.test(t)))throw Error('Unsupported proof syntax. Use simple tactics with no bullets, module qualification, embedded tactics or declarations.');
  }
  const aliases=names.map((name,i)=>'pose proof '+name+' as premise_'+(i+1)+'.').join('\n');
  return {term,proof:aliases+'\n'+(script||'intros. first [ solve [eauto] | solve [tauto] | solve [lra] | solve [nra] ].')};
}
function validate(s){
  if(!s||typeof s.project!=='string'||! /^(example|[a-f0-9-]{36})$/i.test(s.project)||typeof s.run!=='string'||!Array.isArray(s.nodes)||!s.nodes.length||s.nodes.length>500||!Array.isArray(s.routes)||s.routes.length>2000)throw Error('Invalid proof snapshot.');
  projects.requireLive(s.project);
  const ids=new Set();
  for(const n of s.nodes){
    if(!/^[\w-]{1,150}$/.test(n.id)||ids.has(n.id)||!['formal','code','statement','reason','title','alignment'].every(k=>typeof n[k]==='string'))throw Error('Invalid proof node.');
    ids.add(n.id);
  }
  for(const r of s.routes){
    if(!ids.has(r.target)||!Array.isArray(r.premises)||!r.premises.every(id=>ids.has(id)))throw Error('Unknown premise.');
    if(r.alternatives&&(!Array.isArray(r.alternatives)||!r.alternatives.every(a=>Array.isArray(a)&&a.length>=2&&a.every(id=>r.premises.includes(id)))))throw Error('Invalid alternative group.');
  }
  planGraph(s.nodes,s.routes,s.target);
}
function need(n){
  if(n.alignment==='Gap'||n.kind==='Open Obligation')return n.reason||'Supply a lemma that establishes this obligation in the current model.';
  if(n.alignment==='Conditional')return n.reason||'Derive the stated condition from this target’s assumptions.';
  return 'Bind a formal proposition to this statement so Rocq can check it. A matched passage alone does not establish the claim.';
}
// Cache identity follows the proof generator, the kernel driver and the pinned environment.
const checkerVersion=hash([proofText.toString(),moduleSource.toString(),fs.readFileSync(path.join(__dirname,'check_canvas_module.py'),'utf8'),config]);
function moduleSource(ancestors,name,term,proof){
  const formatted=term.replace(/\s+->\s+/g,' ->\n    ');
  const steps=proof.trim().replace(/\.\s+(?=[a-z])/g,'.\n').split('\n').filter(Boolean);
  ancestors.set(name,'Lemma '+name+' :\n  ('+formatted+').\nProof.\n'+steps.map(step=>'  '+step.trim()).join('\n')+'\nQed.');
  return 'From Stdlib Require Import Reals Lra Psatz Lia.\nOpen Scope R_scope.\n\n'+[...ancestors.values()].join('\n\n')+'\n\nPrint Assumptions '+name+'.\n';
}
// Curated local Rocq source. Uploaded prose and AI responses never become a module body.
const auditSource=fs.readFileSync(path.resolve(__dirname,'../proofs/papers/EdfLoadGap.v'),'utf8');
// Reviewed correspondence to the original run. Editing its statement or scope
// breaks this binding. The counterexample never establishes the EDF certificate.
const counterexampleStatement='F4 meets B5 using an upper envelope but does not establish the literal maximum left open by B9. For periods and implicit deadlines 1 and √2 with positive execution requirements, no finite length attains the limiting sum of utilizations.';
const counterexampleFormula=String.raw`\forall t>0:\quad \frac{C_1\lfloor t\rfloor+C_2\lfloor t/\sqrt2\rfloor}{t}<C_1+C_2/\sqrt2,\qquad \lim_{t\to\infty}\frac{C_1\lfloor t\rfloor+C_2\lfloor t/\sqrt2\rfloor}{t}=C_1+C_2/\sqrt2.`;
function originalMatch(n){
  return n.statement===counterexampleStatement&&n.math===counterexampleFormula&&
    !n.assumptions&&!n.variables&&!n.formal;
}
const loadFacts=[
  ['load_sup_exists','The total demand ratio has a least upper bound'],
  ['max_equals_sup','An attained maximum equals the supremum'],
  ['non_carry_bound','The non-carry-in demand estimate uses only an upper bound'],
  ['no_max_without_common_tick','Two unit-cost implicit-deadline tasks without a common tick have no maximum']
];
const auditPending=workspaceMap();
async function checkLoadEvidence(s,id){
  validate(s);
  const n=s.nodes.find(n=>n.id===id);
  if(!n||!planGraph(s.nodes,s.routes,s.target).order.includes(id))throw Error('Select an obligation in this target.');
  const k=auditKey(s,n);
  const saved=read(k);
  const summary={receipt:k,facts:loadFacts,original:originalMatch(n)?'edf_paper_gap':null};
  if(saved?.kernel===0)return summary;
  if(!auditPending.has(k))auditPending.set(k,withProofLimit(()=>withKernel(async()=>{
    const audit=await check(auditSource);
    if(!audit.ok)throw Error(audit.compiler||'Kernel replay failed.');
    projects.requireLive(s.project);
    write(k,{...audit,source:auditSource,at:new Date().toISOString(),project:s.project,run:s.run,node:id,revision:n.revision,
      original:{statement:n.statement,math:n.math,assumptions:n.assumptions,variables:n.variables},facts:loadFacts});
  })).finally(()=>auditPending.delete(k)));
  await auditPending.get(k);
  return summary;
}
function auditKey(s,n){
  return hash([checkerVersion,auditSource,s.project,s.run,n.id,n.statement,n.math,n.assumptions,n.variables,n.contextRevision]);
}
const slots=[];
let checking=0;
async function withKernel(work){
  if(checking>=2)await new Promise(resolve=>slots.push(resolve));else checking++;
  try{return await work();}
  finally{const next=slots.shift();if(next)next();else checking--;}
}
async function run(s,key,j,deadline){
  const nodes=new Map(s.nodes.map(n=>[n.id,n])),results=j.results;
  const persist=()=>write(key,j);
  const known=new Map(),records=new Map(),active=new Set();
  const setActive=(id,add)=>{if(add)active.add(id);else active.delete(id);j.current=[...active][0]||null;j.active=[...active];};
  try{
    for(let pass=0;pass<=s.routes.length;pass++){
      const plan=planGraph(s.nodes,s.routes,s.target,results);
      j.order=plan.order;j.deps=Object.fromEntries(plan.order.map(id=>[id,plan.deps[id]]));j.choices=plan.choices;
      const ready=new Map();
      for(const id of plan.order){
        const n=nodes.get(id),deps=plan.deps[id];
        const fingerprint=hash([checkerVersion,s.project,s.run,n,deps.map(k=>[k,known.get(k)])]);
        const same=known.get(id)===fingerprint;
        known.set(id,fingerprint);
        if(same&&['verified','failed','attention'].includes(results[id]?.state)){ready.set(id,Promise.resolve());continue;}
        results[id]={state:'queued'};
        ready.set(id,Promise.all(deps.map(k=>ready.get(k))).then(async()=>{
          if(n.bindingReceipt&&originalMatch(n)&&n.bindingReceipt===auditKey(s,n)){
            const rec=read(n.bindingReceipt);
            if(rec?.kernel===0&&rec.source===auditSource){
              results[id]={state:'verified',receipt:n.bindingReceipt,version:rec.version,at:rec.at,
                theorem:'edf_paper_gap',scopePending:true,message:'The counterexample is verified. Choose the LOAD convention for the parent certificate.'};
              return;
            }
          }
          const blocked=deps.filter(k=>results[k]?.state!=='verified'||results[k]?.scopePending);
          if(blocked.length||!n.formal.trim()){
            const needsInput=!n.formal.trim()&&(!blocked.length||n.alignment==='Gap'||n.kind==='Open Obligation');
            results[id]={state:needsInput?'attention':'waiting',message:needsInput?need(n):'Waiting for the direct premises listed below.',blocked};
            return;
          }
          try{
            const ancestors=new Map();
            for(const k of deps)for(const [name,definition] of records.get(k))ancestors.set(name,definition);
            const {term,proof}=proofText(n,deps.map(k=>'claim_'+known.get(k)));
            const source=moduleSource(ancestors,'claim_'+fingerprint,term,proof);
            let rec=read(fingerprint);
            if(!rec)await withKernel(async()=>{
              if(Date.now()>deadline)throw Error('This proof batch exceeded its time limit. Check a smaller target.');
              setActive(id,true);results[id]={state:'checking'};persist();
              const audit=await check(source);
              if(!audit.ok)throw Error(audit.compiler||'Kernel replay failed.');
              rec={project:s.project,run:s.run,node:id,revision:n.revision,contextRevision:n.contextRevision,dependencies:deps.map(k=>known.get(k)),term,source,at:new Date().toISOString(),...audit};
              write(fingerprint,rec);
            });
            records.set(id,ancestors);
            results[id]={state:'verified',receipt:fingerprint,term:rec.term,version:rec.version,at:rec.at,assumptions:rec.compiler};
          }catch(e){results[id]={state:'failed',message:e.message};}
          finally{setActive(id,false);persist();}
        }));
      }
      persist();await Promise.all(ready.values());
      if(JSON.stringify(planGraph(s.nodes,s.routes,s.target,results).choices)===JSON.stringify(plan.choices))break;
    }
    j.stage=results[s.target]?.state==='verified'?'verified':'attention';
  }catch(e){j.stage='error';j.error=e.message;}
  j.current=null;persist();jobs.delete(key);
}
function handle(s,start){
  validate(s);
  const bindingVersion=s.nodes.some(n=>n.bindingReceipt)?hash([auditSource,originalMatch.toString()]):'';
  const key=bindingVersion?hash([checkerVersion,bindingVersion,s]):hash([checkerVersion,s]),live=jobs.get(key),saved=read(key);
  if(live)return live;
  if(!start){
    if(saved?.stage==='running')return {...saved,stage:'interrupted',current:null};
    return saved||{stage:'idle',results:{}};
  }
  if(saved?.stage==='verified')return saved;
  const plan=planGraph(s.nodes,s.routes,s.target);
  const j={key,project:s.project,target:s.target,stage:'running',current:null,results:{},order:plan.order,deps:plan.deps,choices:plan.choices};
  jobs.set(key,j);
  void withProofLimit(deadline=>run(s,key,j,deadline)).catch(error=>{
    j.stage='error';j.error=error.message;
    try{write(key,j);}finally{jobs.delete(key);}
  }).catch(error=>console.error('Could not record proof result:',error.code||error.name));
  return j;
}
async function serve(req,res,port,workspacePort=port){
  const host=req.headers.host,origin=req.headers.origin;
  const publicOrigin=workspace()?.origin;
  const allowed=publicOrigin?origin===publicOrigin:['127.0.0.1','localhost'].some(h=>host===h+':'+port&&origin==='http://'+h+':'+workspacePort);
  const headers={'Content-Type':'application/json','Cache-Control':'no-store'};
  if(!allowed){res.writeHead(403,headers);return res.end('{}');}
  headers['Access-Control-Allow-Origin']=origin;headers.Vary='Origin';
  if(req.method==='OPTIONS'){res.writeHead(204,{...headers,'Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'});return res.end();}
  try{
    if(req.method!=='POST'||req.headers['content-type']?.split(';')[0]!=='application/json')throw Error('Use the local canvas.');
    const chunks=[];let len=0;for await(const chunk of req){len+=chunk.length;if(len>4*1024*1024)throw Error('Proof snapshot too large.');chunks.push(chunk);}
    const data=JSON.parse(Buffer.concat(chunks));
    if(['flow-start','flow-status','flow-decide'].includes(data.action)){
      const flow=require('./canvas-workflow.cjs').runFlow(data,{hash,read,write,validate,handle,targetReview});
      res.writeHead(200,headers);res.end(JSON.stringify(flow));return;
    }
    if(['review-state','review-submit','review-return','review-approve','review-record'].includes(data.action)){
      const record=targetReview(data);
      res.writeHead(200,headers);res.end(JSON.stringify(record));return;
    }
    if(data.action==='claim-review'){
      if(!/^[a-f0-9-]{36}$/.test(data.ticket))throw Error('Invalid review link.');
      const pending=path.join(dir(),'review-'+data.ticket+'.json');
      const intent=JSON.parse(fs.readFileSync(pending,'utf8'));
      if(intent.project!==data.project||intent.node!==data.node||intent.expires<Date.now())throw Error('Review link expired or belongs to another node.');
      fs.unlinkSync(pending);res.writeHead(200,headers);res.end(JSON.stringify({ok:true,supplement:intent.supplement||null}));return;
    }
    if(!['start','status','receipt','check-load-evidence'].includes(data.action))throw Error('Unsupported proof operation.');
    const result=data.action==='check-load-evidence'?await checkLoadEvidence(data.snapshot,data.node):
      data.action==='receipt'?(typeof data.key==='string'&&/^[a-f0-9]{64}$/.test(data.key)&&read(data.key)):handle(data.snapshot,data.action==='start');
    if(!result)throw Error('Receipt not found.');
    res.writeHead(200,headers);res.end(JSON.stringify(result));
  }catch(e){res.writeHead(422,headers);res.end(JSON.stringify({error:e.message}));}
}
if(require.main===module){
  if(process.argv[2]==='review-link'){
    const [port,project,node]=process.argv.slice(3);
    if(!/^\d+$/.test(port)||+port<1||+port>55535||!/^[a-f0-9-]{36}$/.test(project)||!/^[\w-]{1,150}$/.test(node))throw Error('Usage: canvas-proof.cjs review-link PORT PROJECT NODE');
    projects.requireLive(project);
    const ticket=randomUUID();fs.mkdirSync(dir(),{recursive:true});
    fs.writeFileSync(path.join(dir(),'review-'+ticket+'.json'),JSON.stringify({project,node,expires:Date.now()+240000}),{flag:'wx'});
    console.log('http://127.0.0.1:'+port+'/?'+new URLSearchParams({view:'canvas',project,obligation:node,reviewTicket:ticket}));
    return;
  }
  const workspace=Number(process.argv[2]);if(!Number.isInteger(workspace)||workspace<=0||workspace>55535)throw Error('Workspace port required.');
  http.createServer((req,res)=>{if(req.url!=='/api/canvas-proof'){res.writeHead(404);res.end();return;}void serve(req,res,workspace+10000,workspace);}).listen(workspace+10000,'127.0.0.1');
}
function targetReview(data){
  if(data.action==='review-record'){
    const record=/^[a-f0-9]{64}$/.test(data.key)&&read(data.key);
    if(record?.type!=='target-review')throw Error('Review record not found.');
    return record;
  }
  const s=data.snapshot,job=handle(s,false);
  const key=hash(['target-review',s.project,s.run,s.target]);
  const record=read(key)||{type:'target-review',key,project:s.project,run:s.run,target:s.target,versions:[],events:[]};
  if(data.action==='review-state')return record;
  if(data.sequence!==record.events.length)throw Error('The review changed. Reopen it to see the latest decision.');
  const target=s.nodes.find(n=>n.id===s.target),verified=job.results[s.target];
  const receipt=verified?.receipt&&read(verified.receipt);
  if(job.stage!=='verified'||verified?.scopePending||!receipt||receipt.kernel!==0||!receipt.ok||
     receipt.node!==s.target||receipt.project!==s.project||receipt.run!==s.run||receipt.term!==target.formal.trim().replace(/\.\s*$/,''))throw Error('Verify the current target and resolve its conditions before submitting it.');
  let version=record.versions.at(-1);
  const fields=['statement','variables','assumptions','formal','math','code','source','locators','inputContext'];
  const at=new Date().toISOString();
  const event={at,action:data.action.slice(7),receipt:verified.receipt};
  if(data.action==='review-submit'){
    if(record.versions.some(v=>v.job===job.key))throw Error('This exact target version has already been submitted.');
    if(version?.state==='returned'){
      const request=record.events.at(-1);
      const before=version.snapshot.nodes.find(n=>n.id===request.node),after=s.nodes.find(n=>n.id===request.node);
      if(after&&fields.every(k=>hash([before?.[k]])===hash([after[k]])))throw Error('Revise the returned item and recheck it before resubmission.');
    }
    version={number:record.versions.length+1,job:job.key,receipt:verified.receipt,checkedAt:receipt.at,kernel:receipt.kernel,
      checker:receipt.version,state:'pending',snapshot:s};
    record.versions.push(version);
  }else{
    if(version?.state!=='pending'||version.job!==job.key||version.receipt!==verified.receipt)throw Error('Submit this verified version before recording a decision.');
    event.reviewer=String(data.reviewer||'').trim().slice(0,160);
    event.note=String(data.note||'').trim().slice(0,4000);
    if(!event.reviewer)throw Error('Enter the reviewer name.');
    if(data.action==='review-approve'&&target.inputContext?.automaticFlow&&
       !['coverage','fidelity','semantics'].every(role=>version.agentReports?.[role]?.verdict==='clear'))
      throw Error('Resolve the outstanding expert findings and recheck before approving this version.');
    if(data.action==='review-return'){
      if(!job.order.includes(data.node)||!event.note)throw Error('Choose the affected obligation and explain the requested change.');
      event.node=data.node;version.state='returned';
    }else version.state='approved';
  }
  record.events.push({...event,version:version.number});
  write(key,record);return record;
}
module.exports={serve,handle,proofText,originalMatch,checkRocqModule:check};
