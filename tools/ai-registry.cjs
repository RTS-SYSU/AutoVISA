'use strict';
// The maintenance listener is the only writer of definitions. A published plan is
// immutable. In-flight calls keep their plan, even across async continuations.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const wf=require('../skills/workflows.json');
const paper=require('./paper-contributions.cjs');
const prosa=require('../input/agents/input.json');
const root=path.resolve(__dirname,'..');
const source=p=>fs.readFileSync(path.join(root,p),'utf8').replaceAll('\r\n','\n');
const sha=s=>createHash('sha256').update(s).digest('hex');
const hash=x=>sha(JSON.stringify(x));
const check=(ok,code='invalid_definition',status=422)=>{
  if(!ok)throw Object.assign(Error(code),{code,status});
};
const file=()=>path.resolve(process.env.AUTOVISA_INPUT_DB||path.join(root,'artifacts/input-control.sqlite'));
const hosted=()=>!!(process.env.AUTOVISA_PUBLIC_ORIGIN||process.env.AUTOVISA_DATABASE_URL);
const operations=Object.fromEntries(wf.operations.filter(o=>o.label).map(o=>[o.id,o.label]));
const canvasTasks=wf.canvas;
const baseSkills=[paper.resource,paper.targetSkill,...require('../skills/builtin-reasoning.json'),
  ...Object.entries(prosa.contexts).map(([stage,c])=>({id:c.skill,stage,name:c.skill,version:1,builtin:true,
    instructions:source('skills/'+c.skill+'/SKILL.md')}))];
const fixed=Object.fromEntries(wf.operations.map(f=>[f.id,f]));
const base={skill:Object.fromEntries(baseSkills.map(v=>[v.id,v])),
  agent:Object.fromEntries(wf.agents.map(v=>[v.id,v])),
  binding:Object.fromEntries(wf.operations.map(({id,agent,skills})=>[id,{id,agent,skills,instructions:'',version:1}]))};
const kindList=Object.keys(base);
const baseHash=hash({base,wf});
const stages=new Set(['agent',...baseSkills.map(v=>v.stage)]);
const sql=`
CREATE TABLE IF NOT EXISTS ai_versions(
 seq INTEGER PRIMARY KEY,kind TEXT NOT NULL, name TEXT NOT NULL,version INTEGER NOT NULL,
 spec TEXT NOT NULL, fingerprint TEXT NOT NULL, changed TEXT NOT NULL, actor TEXT NOT NULL, reason TEXT NOT NULL,
 UNIQUE(kind,name,version)) STRICT;
CREATE TABLE IF NOT EXISTS ai_publications(
 revision INTEGER PRIMARY KEY, kind TEXT NOT NULL,name TEXT NOT NULL,version INTEGER NOT NULL,
 plan TEXT NOT NULL, fingerprint TEXT NOT NULL, changed TEXT NOT NULL,actor TEXT NOT NULL,reason TEXT NOT NULL,
 guidance TEXT NOT NULL, signature TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS ai_receipts(
 seq INTEGER PRIMARY KEY, changed TEXT NOT NULL, operation TEXT NOT NULL, revision INTEGER NOT NULL, summary TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS ai_sessions(
 id TEXT PRIMARY KEY, revision INTEGER NOT NULL, changed TEXT NOT NULL) STRICT;`;
function connect(create=false){
  if(hosted())return null;
  const location=file();
  if(!create&&!fs.existsSync(location))return null;
  if(create)fs.mkdirSync(path.dirname(location),{recursive:true});
  const {DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync(location,{readOnly:!create});
  try{
    db.exec('PRAGMA busy_timeout=2500; PRAGMA trusted_schema=OFF;');
    if(create)db.exec(sql);
    else if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ai_publications'").get()){
      db.close();return null;
    }
    return db;
  }catch(e){db.close();throw e;}
}
function stored(r,key){
  check(r&&sha(r[key])===r.fingerprint,'invalid_release',503);
  return JSON.parse(r[key]);
}
function snapshot(db,rev){
  if(!db||rev===0){
    check(!rev,'missing_release',409);
    return {plan:base,revision:0,fingerprint:baseHash};
  }
  const r=rev==null?db.prepare('SELECT * FROM ai_publications ORDER BY revision DESC LIMIT 1').get():
    db.prepare('SELECT * FROM ai_publications WHERE revision=?').get(rev);
  if(!r)return snapshot(null,rev);
  const plan=stored(r,'plan');
  validate(plan);
  return {plan,revision:r.revision,fingerprint:r.fingerprint};
}
function read(rev){
  const db=connect();
  try{return snapshot(db,rev);}finally{db?.close();}
}
function validate(p){
  for(const id of Object.keys(fixed)){
    const b=p.binding[id],agent=b&&p.agent[b.agent];
    check(Object.hasOwn(p.agent,b?.agent)&&agent&&b.id===id,'missing_dependency');
    // Input command contracts and their tool permissions are fixed by the harness.
    if(id.startsWith('input/'))check(agent.id==='input-researcher','agent_scope');
    const expected=fixed[id].skills.map(k=>base.skill[k].stage);
    check(b.skills.length>=expected.length&&new Set(b.skills).size===b.skills.length,'skill_order');
    b.skills.forEach((key,i)=>{
      const s=Object.hasOwn(p.skill,key)&&p.skill[key];
      check(s&&s.id===key&&s.stage===(expected[i]||'agent'),'skill_order');
      if(id==='draft'&&i<2)check(key===fixed[id].skills[i]||key.startsWith('custom.'),'skill_order');
    });
  }
  check(Object.keys(p.binding).length===wf.operations.length,'unknown_function');
}
function text(t,n,allowEmpty=false){
  check(typeof t==='string'&&(allowEmpty||t.trim())&&t.length<=n&&!t.includes('\0'));
  return t.trim();
}
function normalize(kind,s,existing){
  check(s&&typeof s==='object'&&!Array.isArray(s));
  const id=text(s.id,96);
  check(!Object.hasOwn(Object.prototype,id),'invalid_definition');
  if(!existing)check(/^custom\.[a-z][a-z0-9_.-]{1,80}$/.test(id),'custom_name');
  if(kind==='binding'){
    check(Object.hasOwn(fixed,id)&&typeof s.agent==='string'&&Array.isArray(s.skills)&&s.skills.length<=12&&
      s.skills.every(k=>typeof k==='string'&&k.length<100),'unknown_function');
    return {id,agent:s.agent,skills:s.skills,instructions:text(s.instructions,16000,true)};
  }
  const name=text(s.name,100);
  if(kind==='agent'){
    const item={id,name,summary:text(s.summary,300),instructions:text(s.instructions,20000,true)};
    if(id==='input-researcher'){
      check(Number.isInteger(s.attempts)&&s.attempts>0&&s.attempts<=prosa.max_attempts,'attempt_budget');
      item.attempts=s.attempts;
    }
    return item;
  }
  check(stages.has(s.stage)&&(!existing||s.stage===existing.stage),'skill_order');
  const item={id,name,stage:s.stage,builtin:true,instructions:text(s.instructions,48000)};
  for(const key of ['when','method','acceptance','example'])if(s[key])item[key]=text(s[key],8000,true);
  return item;
}
function guidance(p,revision){
  const contexts={};
  for(const [id,b] of Object.entries(p.binding)){
    if(!id.startsWith('input/'))continue;
    const [s,...extra]=b.skills.map(k=>p.skill[k]);
    const instructions=[p.agent[b.agent].instructions,b.instructions,...extra.map(content)].filter(Boolean);
    contexts[id.slice(6)]={skill:s.id,version:s.version,body:content(s),instructions:instructions.join('\n\n')};
  }
  return {format:'av.guidance/1',revision,attempts:p.agent['input-researcher'].attempts||prosa.max_attempts,contexts};
}
function content(s){return [s.instructions,s.when,s.method,s.acceptance,s.example].filter(Boolean).join('\n\n');}
function available(db,kind,id,version){
  if(kind==='skill'){
    const old=baseSkills.find(s=>s.id===id&&s.version===version);
    if(old)return old;
  }
  check(Number.isSafeInteger(version)&&version>0,'missing_version');
  const original=base[kind][id];
  if(original?.version===version)return original;
  const row=db.prepare('SELECT spec,fingerprint FROM ai_versions WHERE kind=? AND name=? AND version=?').get(kind,id,version);
  check(row,'missing_version');
  return stored(row,'spec');
}
function compatible(p,kind,record){
  const next=structuredClone(p);
  next[kind][record.id]=record;
  validate(next);
  return next;
}
function preview(p,id){
  const b=p.binding[id];
  check(Object.hasOwn(p.binding,id),'unknown_function');
  const layers=id.startsWith('canvas-agent/')?[p.binding['canvas-agent'],b]:[b];
  const agents=[...new Set(layers.map(item=>item.agent))].map(k=>p.agent[k]);
  const keys=[...new Set(layers.flatMap(item=>item.skills))];
  return {name:fixed[id].name,contract:fixed[id].contract,agent:p.agent[b.agent].name,version:p.agent[b.agent].version,
    agents:agents.map(a=>({name:a.name,version:a.version})),
    stages:keys.map(k=>({id:k,name:p.skill[k].name,stage:p.skill[k].stage,version:p.skill[k].version})),
    guidance:[...agents,...layers].map(v=>v.instructions).filter(Boolean).join('\n\n')};
}
const now=()=>new Date().toISOString();
function inventory(db){
  const current=snapshot(db);
  const versions=db.prepare('SELECT seq,kind,name,version,changed,actor,reason FROM ai_versions ORDER BY seq DESC').all();
  const released=db.prepare('SELECT revision,kind,name,version,changed,actor,reason FROM ai_publications ORDER BY revision DESC').all();
  const history=[...versions,...baseSkills.map(s=>({kind:'skill',name:s.id,version:s.version})),
    ...['agent','binding'].flatMap(kind=>Object.values(base[kind]).map(s=>({kind,name:s.id,version:1})))];
  for(const r of history)r.live=current.plan[r.kind][r.name]?.version===r.version;
  const releasedThrough=new Map();
  for(const r of released){
    const k=r.kind+':'+r.name;
    releasedThrough.set(k,Math.max(r.version,releasedThrough.get(k)||0));
  }
  const drafts=versions.filter(v=>v.version>(releasedThrough.get(v.kind+':'+v.name)||0));
  const pending=drafts.filter((r,i)=>drafts.findIndex(v=>v.kind===r.kind&&v.name===r.name)===i)
    .map(r=>({kind:r.kind,record:available(db,r.kind,r.name,r.version)}));
  const calls=db.prepare('SELECT * FROM ai_receipts ORDER BY seq DESC LIMIT 60').all()
    .map(r=>({...r,summary:JSON.parse(r.summary)}));
  return {...current,history,pending,operations:fixed,released:released.slice(0,100),
    sequence:versions[0]?.seq||0,calls};
}
function control(op,data){
  const db=connect(true);
  check(db,'local_only',403);
  try{
    db.exec(op==='ai-inventory'||op==='ai-version'||op==='ai-export'?'BEGIN':'BEGIN IMMEDIATE');
    const result=execute(db,op,data);
    db.exec('COMMIT');
    return result;
  }finally{db.close();}
}
function execute(db,op,d){
  if(op==='ai-inventory')return inventory(db);
  const {plan,revision}=snapshot(db);
  if(op==='ai-export'){
    const payload=JSON.stringify(guidance(plan,revision));
    return {payload,signature:sha(payload)};
  }
  const {kind,id}=d;
  check(kindList.includes(kind)&&typeof id==='string'&&!Object.hasOwn(Object.prototype,id)&&id.length<=96);
  if(op==='ai-version')return available(db,kind,id,d.version);
  check(typeof d.actor==='string'||op==='ai-preview');
  check(d.revision===revision&&d.sequence===db.prepare('SELECT coalesce(max(seq),0) AS seq FROM ai_versions').get().seq,'stale_registry',409);
  const baseItem=plan[kind][id];
  const prior=db.prepare('SELECT * FROM ai_versions WHERE kind=? AND name=? ORDER BY version DESC LIMIT 1').get(kind,id);
  const record=op==='ai-publish'?available(db,kind,id,d.version):normalize(kind,d.spec,baseItem||(prior&&stored(prior,'spec')));
  check(record.id===id);
  if(op!=='ai-publish'){
    record.version=Math.max(prior?.version||0,base[kind][id]?.version||0)+1;
    check(!Object.keys(plan).some(k=>k!==kind&&Object.hasOwn(plan[k],id)),'duplicate_key');
  }
  check(!db.prepare('SELECT 1 FROM ai_versions WHERE name=? AND kind<>?').get(id,kind),'duplicate_key');
  const next=compatible(plan,kind,record);
  const direct=b=>kind==='agent'?b.agent===id:kind==='skill'?b.skills.includes(id):b.id===id;
  const uses=Object.values(next.binding).filter(b=>direct(b)||(b.id.startsWith('canvas-agent/')&&direct(next.binding['canvas-agent'])));
  if(op==='ai-preview')return {uses:uses.map(b=>preview(next,b.id)),version:record.version};
  const author=text(d.actor,80),reason=text(d.reason,320);
  if(op==='ai-save'){
    const spec=JSON.stringify(record);
    check(Buffer.byteLength(spec)<=93000,'registry_size');
    check(db.prepare('SELECT COUNT(*) AS n FROM ai_versions').get().n<2000,'registry_capacity');
    db.prepare('INSERT INTO ai_versions(kind,name,version,spec,fingerprint,changed,actor,reason) VALUES(?,?,?,?,?,?,?,?)')
      .run(kind,id,record.version,spec,sha(spec),now(),author,reason);
  }else{
    check(op==='ai-publish'&&record.version!==baseItem?.version,'stale_record',409);
    const blob=JSON.stringify(next),input=JSON.stringify(guidance(next,revision+1));
    check(Buffer.byteLength(blob)<2000000,'registry_size');
    db.prepare('INSERT INTO ai_publications(kind,name,version,plan,fingerprint,changed,actor,reason,guidance,signature) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(kind,id,record.version,blob,sha(blob),now(),author,reason,input,sha(input));
  }
  return inventory(db);
}
// Keep every previously *published* skill addressable. A draft never reaches /skills.
function skills(snap){
  const rows=new Map();
  for(const s of baseSkills)rows.set(s.id+'@'+s.version,s);
  if(snap.revision){
    const db=connect();
    try{
      const old=db.prepare("SELECT DISTINCT v.spec,v.fingerprint FROM ai_versions v JOIN ai_publications p ON p.name=v.name AND p.version=v.version AND p.kind=v.kind WHERE v.kind='skill' AND p.revision<=?").all(snap.revision);
      for(const r of old){const s=stored(r,'spec');rows.set(s.id+'@'+s.version,s);}
    }finally{db.close();}
  }
  for(const s of Object.values(snap.plan.skill)){
    const key=s.id+'@'+s.version;
    rows.delete(key);rows.set(key,s);
  }
  return [...rows.values()].filter(s=>!['inspect','mapping'].includes(s.stage));
}
function receipt(snap,id,info){
  if(hosted()||(!fs.existsSync(file())&&!process.env.AUTOVISA_INPUT_DB))return;
  const db=connect(true);
  try{
    db.prepare('INSERT INTO ai_receipts(changed,operation,revision,summary) VALUES(?,?,?,?)')
      .run(now(),id,snap.revision,JSON.stringify(info));
    db.exec('DELETE FROM ai_receipts WHERE seq <= (SELECT max(seq)-500 FROM ai_receipts)');
  }finally{db.close();}
}
function forPaper(project,run){
  if(hosted()||!project||!run)return read();
  const db=connect(true);
  try{
    const key=hash([require('./workspace-context.cjs').workspace()?.accountId||'local',project,run]);
    db.prepare('INSERT OR IGNORE INTO ai_sessions(id,revision,changed) VALUES(?,(SELECT coalesce(max(revision),0) FROM ai_publications),?)').run(key,now());
    return snapshot(db,db.prepare('SELECT revision FROM ai_sessions WHERE id=?').get(key).revision);
  }finally{db.close();}
}
module.exports={read,forPaper,control,skills,content,receipt,operations,canvasTasks,fixed,base,hash,baseSkills};
