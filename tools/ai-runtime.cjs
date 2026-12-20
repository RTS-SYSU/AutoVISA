'use strict';
// One execution scope per request. No project prompt, provider credential, file
// contents or user identifier is written to the developer channel.
const {AsyncLocalStorage}=require('node:async_hooks');
const registry=require('./ai-registry.cjs');
const scope=new AsyncLocalStorage();
const context=()=>scope.getStore();
const current=()=>context()?.snap||registry.read();
const pin=()=>context()?.snap.revision||0;
const idOf=s=>s.id+'@'+s.version;
const list=()=>{
  const c=context();
  if(!c)return registry.skills(current());
  return c.catalog??=registry.skills(c.snap);
};
function resolve(action,data){
  if(action==='draft'&&!data.pdf)return 'draft-text';
  if(action==='canvas-agent'&&registry.canvasTasks.includes(data.action))return 'canvas-agent/'+data.action;
  return action;
}
function run(id,data,callback,locked=null,automatic=false){
  if(!Object.hasOwn(registry.fixed,id)&&!['skills','save-skill','delete-skill','adopt-skill-trial'].includes(id))return callback();
  const snap=locked||(id==='paper-reasoning-step'?registry.forPaper(data.project,data.run):registry.read());
  const {plan}=snap;
  const layers=id.startsWith('canvas-agent/')?[plan.binding['canvas-agent'],plan.binding[id]]:[plan.binding[id]].filter(Boolean);
  return scope.run({snap,id,layers,automatic,used:new Map(),extra:[],phase:data.phase,assigned:data.setup||data.skills||{},overrides:new Map()},callback);
}
function forStage(stage){
  const c=context();
  if(!c)return null;
  const b=c.snap.plan.binding[c.id];
  return b?.skills.map(id=>c.snap.plan.skill[id]).find(s=>s.stage===stage);
}
function bound(){
  const c=context();
  if(!c)return [];
  const ids=new Set(c.layers.flatMap(b=>registry.effectiveSkills(c.snap.plan,b)));
  return [...ids].map(id=>c.overrides.get(id)||c.snap.plan.skill[id]);
}
function note(s){
  if(!s)return s;
  const c=context();
  if(c)c.used.set(s.stage,s);
  return s;
}
function paperSkill(data){
  if(data.skill)return data.skill;
  const stage=['support','coverage'].includes(data.phase)?'alignment':data.phase;
  const s=forStage(stage);
  return s&&{id:s.id,version:s.version};
}
// Project choices are additions. A fixed stage revision or a private trial
// remains authoritative for its own stage, including on an old saved run.
function methodSkill(s,stage=false){
  const c=context();
  if(!c)return true;
  const key=idOf(s);
  if(stage){
    note(s);
    if(c.extra.includes(key)||bound().some(q=>q.stage==='agent'&&idOf(q)===key))return false;
  }else{
    if(c.extra.includes(key)||bound().some(q=>idOf(q)===key&&
         (q.stage==='extraction'||q.stage==='agent')))return false;
    if(c.id==='draft'&&bound().some(q=>q.id===s.id)){
      c.overrides.set(s.id,s);
      return false;
    }
    const assigned=c.assigned[s.stage]||forStage(s.stage);
    if(assigned&&idOf(assigned)===key&&!['agent','extraction'].includes(s.stage)&&c.id!=='paper-reasoning-step')return false;
    c.extra.push(key);
  }
  return true;
}
const boundIds=()=>bound().map(idOf);
function pdfPrompt(){
  const required=bound().filter(s=>s.stage==='extraction');
  if(required.length!==2)throw Error('Missing paper extraction binding');
  return required.map(registry.content).join('\n\n');
}
function activeStage(c,name){
  if(c.id==='paper-reasoning-step')return ['support','coverage'].includes(c.phase)?'alignment':c.phase;
  if(c.id==='start-audit')return ['fidelity','semantics','coverage'].find(x=>name.endsWith('audit_'+x));
  if(c.id==='argument-review'&&name==='formal_lemmas')return 'proof';
  return {forward_steps:'forward',backward_steps:'backward',skill_alignment:'alignment'}[name];
}
function compose(payload){
  const c=context();
  if(!c||!c.layers.length)return {payload};
  const name=payload.text?.format?.name||'';
  const plan=c.snap.plan;
  const agents=[...new Set(c.layers.map(b=>b.agent))].map(k=>plan.agent[k]);
  const lines=[...agents.map(a=>a.instructions),...c.layers.flatMap(b=>[b.instructions,b.modelHints&&b.hintInstructions])].filter(Boolean);
  const selected=new Map();
  for(const s of bound()){
    if(s.stage==='agent'&&!selected.has(s.id))lines.push(registry.content(s));
    if(['agent','extraction'].includes(s.stage))selected.set(s.id,s);
  }
  const stage=activeStage(c,name);
  if(stage){
    const s=(c.id==='paper-reasoning-step'&&c.used.get('agent'))||c.used.get(stage)||forStage(stage);
    if(s){
      selected.set(s.id,s);
      if(c.automatic&&!c.extra.includes(idOf(s)))lines.push(registry.content(s));
    }
  }
  const instructions=[payload.instructions,...new Set(lines)].join('\n\n');
  const meta={agents:agents.map(idOf),skills:[...new Set([...selected.values()].map(idOf).concat(c.extra))],
    bindings:c.layers.map(idOf),automatic:c.automatic,model:payload.model,
    contract:name,release:c.snap.fingerprint,prompt:registry.hash(instructions)};
  return {payload:{...payload,instructions},record(status){
    try{registry.receipt(c.snap,c.id,{...meta,status});}
    catch{process.emitWarning('Could not record AutoVISA AI execution metadata.');}
  }};
}
function publicPlan(){
  const snap=current(),p=snap.plan;
  return {revision:snap.revision,fingerprint:snap.fingerprint,
    bindings:Object.fromEntries(Object.entries(p.binding).filter(([k])=>!k.startsWith('input/')).map(([k,b])=>[k,{
      name:registry.fixed[k].name,agent:p.agent[b.agent].name,agentVersion:p.agent[b.agent].version,
      version:b.version,...(k==='draft'?{modelHints:Boolean(b.modelHints)}:{}),skills:registry.effectiveSkills(p,b).map(id=>({id,version:p.skill[id].version,name:p.skill[id].name,stage:p.skill[id].stage}))}]))};
}
module.exports={registry,run,resolve,current,pin,list,note,forStage,methodSkill,pdfPrompt,boundIds,paperSkill,compose,publicPlan};
