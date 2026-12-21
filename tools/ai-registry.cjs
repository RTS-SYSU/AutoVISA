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
const modelSkill={id:'extract-scheduling-model',name:'Extract scheduling model',stage:'extraction',version:2,builtin:true,
  extraction:'scheduling-analysis',instructions:source('skills/extract-scheduling-model/SKILL.md').replace(/^---\n[\s\S]*?\n---\n/,'').trim()};
const priorModelSkill={...modelSkill,version:1,extraction:'scheduling',
  instructions:source('skills/extract-scheduling-model/references/v1.md').trim()};
const baseSkills=[modelSkill,paper.resource,paper.targetSkill,...require('../skills/builtin-reasoning.json'),
  ...Object.entries(prosa.contexts).map(([stage,c])=>({id:c.skill,stage,name:c.skill,version:1,builtin:true,
    instructions:source('skills/'+c.skill+'/SKILL.md')}))];
const fixed=Object.fromEntries(wf.operations.map(f=>[f.id,f]));
const base={skill:Object.fromEntries(baseSkills.map(v=>[v.id,v])),
  agent:Object.fromEntries(wf.agents.map(v=>[v.id,v])),
  binding:Object.fromEntries(wf.operations.map(({id,agent,skills,instructions='',modelHints,hintInstructions})=>[id,{id,agent,skills,instructions,version:1,...(id==='draft'?{modelHints,hintInstructions}:{})}]))};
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
CREATE TABLE IF NOT EXISTS ai_detached(
 revision INTEGER NOT NULL,kind TEXT NOT NULL,name TEXT NOT NULL,version INTEGER NOT NULL,
 PRIMARY KEY(revision,kind,name)) STRICT;
CREATE TABLE IF NOT EXISTS ai_lifecycle(
 revision INTEGER PRIMARY KEY REFERENCES ai_publications(revision),operation TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS ai_receipts(
 seq INTEGER PRIMARY KEY, changed TEXT NOT NULL, operation TEXT NOT NULL, revision INTEGER NOT NULL, summary TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS ai_closed(
 seq INTEGER PRIMARY KEY, changed TEXT NOT NULL,actor TEXT NOT NULL,reason TEXT NOT NULL) STRICT;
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
    else if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name IN ('ai_publications','av_catalog_changes')").get()){
      db.close();return null;
    }
    return db;
  }catch(e){db.close();throw e;}
}
function stored(r,key){
  check(r&&sha(r[key])===r.fingerprint,'invalid_release',503);
  return JSON.parse(r[key]);
}
function hasTable(db,name){
  return !!db?.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}
function latest(db,table,rev){
  if(!hasTable(db,table))return null;
  return db.prepare('SELECT * FROM '+table+' WHERE revision<=? ORDER BY revision DESC LIMIT 1').get(rev);
}
function snapshot(db,rev){
  check(rev==null||Number.isSafeInteger(rev)&&rev>=0,'missing_release',409);
  const upper=rev??Number.MAX_SAFE_INTEGER;
  const r=latest(db,'ai_publications',upper),lib=latest(db,'av_catalog_changes',upper);
  check(!r||!lib||r.revision!==lib.revision,'publication_collision',503);
  const revision=Math.max(r?.revision||0,lib?.revision||0);
  check(rev==null||revision===rev,'missing_release',409);
  const plan=r?stored(r,'plan'):base;
  validate(plan);
  const active=lib?JSON.parse(lib.active):[];
  const fingerprint=lib?hash([r?.fingerprint||baseHash,lib.revision,active]):r?.fingerprint||baseHash;
  return {plan,revision,fingerprint,active};
}
function read(rev){
  const db=connect();
  try{
    db?.exec('BEGIN');
    const value=snapshot(db,rev);
    db?.exec('COMMIT');
    return value;
  }finally{db?.close();}
}
function inspect(db,d){
  check(Number.isSafeInteger(d.revision)&&d.revision>=0,'missing_release');
  const s=snapshot(db,d.revision);
  const records=Object.values(s.plan.binding).map(b=>({id:b.id,...preview(s.plan,b.id),version:b.version}));
  return {...s,records};
}
// Status is part of each immutable release, not a mutable flag on shared definitions.
function enabled(p,kind,id){
  return Object.hasOwn(p[kind],id)&&!p.availability?.[kind]?.[id];
}
function effectiveSkills(p,b){
  return [...new Set([...b.skills,...(b.includeAgentSkills===false?[]:p.agent[b.agent]?.skills||[])])];
}
function layersFor(p,id){
  const b=p.binding[id];
  return id.startsWith('canvas-agent/')&&b.inherit!==false?[p.binding['canvas-agent'],b]:[b];
}
// Old published plans had implicit per-phase defaults. New edits store the
// scope of each step explicitly. Unscoped steps are sent in every request.
function scopeFor(p,b,k){
  if(!b.skills.includes(k))return '';
  if(b.scopes)return b.scopes[k]||'';
  const stage=p.skill[k]?.stage;
  return fixed[b.id].phases?.includes(stage)?stage:'';
}
function validate(p){
  for(const a of Object.values(p.agent)){
    const ids=a.skills??[];
    check(Array.isArray(ids)&&new Set(ids).size===ids.length,'skill_order');
    for(const id of ids){
      check(typeof id==='string'&&Object.hasOwn(p.skill,id),'skill_order');
      if(enabled(p,'agent',a.id))check(enabled(p,'skill',id),'missing_dependency');
    }
  }
  for(const id of Object.keys(fixed)){
    const b=p.binding[id];
    check(b&&b.id===id&&(b.agent===null||enabled(p,'agent',b.agent)),'missing_dependency');
    check(Array.isArray(b.skills)&&new Set(b.skills).size===b.skills.length,'skill_order');
    for(const key of b.skills)check(typeof key==='string'&&enabled(p,'skill',key),'missing_dependency');
    for(const [key,phase] of Object.entries(b.scopes||{})){
      check(b.skills.includes(key)&&fixed[id].phases?.includes(phase),'invalid_phase');
    }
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
    check(Object.hasOwn(fixed,id)&&(s.agent===null||typeof s.agent==='string')&&Array.isArray(s.skills)&&
      s.skills.every(k=>typeof k==='string'&&k.length<100),'unknown_function');
    if(s.modelHints!=null)check(typeof s.modelHints==='boolean');
    if(s.scopes!==undefined)check(s.scopes&&typeof s.scopes==='object'&&!Array.isArray(s.scopes),'invalid_phase');
    if(s.includeAgentSkills!==undefined)check(typeof s.includeAgentSkills==='boolean');
    if(s.inherit!==undefined)check(typeof s.inherit==='boolean');
    return {id,agent:s.agent,skills:s.skills,instructions:text(s.instructions,16000,true),
      ...(s.scopes!==undefined?{scopes:s.scopes}:{}),
      includeAgentSkills:s.includeAgentSkills??existing?.includeAgentSkills??true,
      ...(id.startsWith('canvas-agent/')?{inherit:s.inherit??existing?.inherit??true}:{}),
      ...(id==='draft'?{modelHints:s.modelHints??existing?.modelHints??false,
        hintInstructions:text(s.hintInstructions??existing?.hintInstructions??fixed.draft.hintInstructions,8000)}:{})};
  }
  const name=text(s.name,100);
  if(kind==='agent'){
    const item={id,name,summary:text(s.summary,300),instructions:text(s.instructions,20000,true)};
    if(s.skills!==undefined){
      check(Array.isArray(s.skills)&&s.skills.every(k=>typeof k==='string'&&k.length<=96),'skill_order');
      item.skills=s.skills;
    }else if(existing?.skills)item.skills=existing.skills;
    if(id==='input-researcher'){
      check(Number.isInteger(s.attempts)&&s.attempts>0&&s.attempts<=prosa.max_attempts,'attempt_budget');
      item.attempts=s.attempts;
    }
    return item;
  }
  check(stages.has(s.stage)&&(!existing||s.stage===existing.stage),'skill_order');
  const item={id,name,stage:s.stage,builtin:true,instructions:text(s.instructions,48000)};
  const format=s.extraction??existing?.extraction??'standard';
  check(format==='standard'||(['scheduling','scheduling-analysis'].includes(format)&&s.stage==='extraction'),'invalid_definition');
  if(format!=='standard')item.extraction=format;
  for(const key of ['when','method','acceptance','example'])if(s[key])item[key]=text(s[key],8000,true);
  return item;
}
function guidance(p,revision){
  const contexts={};
  for(const [id,b] of Object.entries(p.binding)){
    if(!id.startsWith('input/'))continue;
    const skills=effectiveSkills(p,b).map(k=>p.skill[k]);
    const a=p.agent[b.agent];
    const combined=[a?.instructions,b.instructions].filter(Boolean).join('\n\n');
    const body=skills.map(content).join('\n\n');
    check(body.length+combined.length<=900000,'registry_size');
    contexts[id.slice(6)]={skill:skills[0]?.id??null,version:skills[0]?.version??null,body,instructions:combined,
      agent:a?a.id+'@'+a.version:null,skills:skills.map(s=>s.id+'@'+s.version),attempts:a?.attempts||prosa.max_attempts};
  }
  return {format:'av.guidance/2',revision,attempts:Math.max(...Object.values(contexts).map(x=>x.attempts)),contexts};
}
function content(s){return [s.instructions,s.when,s.method,s.acceptance,s.example].filter(Boolean).join('\n\n');}
function available(db,kind,id,version){
  check(Number.isSafeInteger(version)&&version>0,'missing_version');
  // A locally authored version may predate a bundled upgrade with the same number.
  const row=db.prepare('SELECT spec,fingerprint FROM ai_versions WHERE kind=? AND name=? AND version=?').get(kind,id,version);
  if(row)return stored(row,'spec');
  if(kind==='skill'&&id===priorModelSkill.id&&version===1)return priorModelSkill;
  const original=kind==='skill'?baseSkills.find(s=>s.id===id&&s.version===version):base[kind][id];
  check(original?.version===version,'missing_version');
  return original;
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
  const layers=layersFor(p,id);
  const agents=[...new Set(layers.map(item=>item.agent))].filter(Boolean).map(k=>p.agent[k]);
  const keys=[...new Set(layers.flatMap(item=>effectiveSkills(p,item)))];
  return {name:fixed[id].name,contract:fixed[id].contract,agent:p.agent[b.agent]?.name||'未指定 Agent',version:p.agent[b.agent]?.version??null,
    agents:agents.map(a=>({name:a.name,version:a.version})),
    stages:keys.map(k=>({id:k,name:p.skill[k].name,stage:p.skill[k].stage,scope:scopeFor(p,b,k),version:p.skill[k].version})),
    guidance:[...agents,...layers].flatMap(v=>[v.instructions,v.modelHints&&v.hintInstructions]).filter(Boolean).join('\n\n')};
}
const now=()=>new Date().toISOString();
function inventory(db){
  const current=snapshot(db);
  const versions=db.prepare('SELECT seq,kind,name,version,changed,actor,reason FROM ai_versions ORDER BY seq DESC').all();
  const released=db.prepare(`SELECT revision,kind,name,version,changed,actor,reason,
    coalesce(operation,'publish') AS operation FROM ai_publications LEFT JOIN ai_lifecycle USING(revision)
    ORDER BY revision DESC`).all();
  const closed=db.prepare('SELECT * FROM ai_closed').all();
  const archived=new Set(closed.map(r=>r.seq));
  const catalog=hasTable(db,'av_catalog_changes')?db.prepare('SELECT revision,changed,actor,reason,kind,name,operation FROM av_catalog_changes ORDER BY revision DESC').all():[];
  const publications=[...released,...catalog].sort((a,b)=>b.revision-a.revision);
  for(const r of versions)r.closed=archived.has(r.seq);
  const originals=[priorModelSkill,...baseSkills].filter(s=>
    !versions.some(v=>v.kind==='skill'&&v.name===s.id&&v.version===s.version));
  const history=[...versions,...originals.map(s=>({kind:'skill',name:s.id,version:s.version})),
    ...['agent','binding'].flatMap(kind=>Object.values(base[kind]).map(s=>({kind,name:s.id,version:1})))];
  for(const r of history)r.live=current.plan[r.kind][r.name]?.version===r.version;
  const releasedThrough=new Map();
  for(const r of [...released,...db.prepare('SELECT kind,name,version FROM ai_detached').all()]){
    const k=r.kind+':'+r.name;
    releasedThrough.set(k,Math.max(r.version,releasedThrough.get(k)||0));
  }
  const drafts=versions.filter(v=>!v.closed&&v.version>(releasedThrough.get(v.kind+':'+v.name)||0));
  const pending=drafts.filter((r,i)=>drafts.findIndex(v=>v.kind===r.kind&&v.name===r.name)===i)
    .map(r=>({kind:r.kind,record:available(db,r.kind,r.name,r.version)}));
  const calls=db.prepare('SELECT * FROM ai_receipts ORDER BY seq DESC LIMIT 60').all()
    .map(r=>({...r,summary:JSON.parse(r.summary)}));
  // Older publications are immutable. Offer newly shipped definitions
  // for explicit activation without rebinding any of their operations.
  const installable=baseSkills.filter(s=>!Object.hasOwn(current.plan.skill,s.id));
  return {...current,history,pending,installable,builtins:{skill:Object.keys(base.skill),agent:Object.keys(base.agent)},operations:fixed,released:released.slice(0,100),publications,closed,
    sequence:versions[0]?.seq||0,calls};
}
function control(op,data){
  const db=connect(true);
  check(db,'local_only',403);
  try{
    db.exec(op==='ai-inventory'||op==='ai-version'||op==='ai-export'||op==='ai-inspect'||op==='ai-links'?'BEGIN':'BEGIN IMMEDIATE');
    const result=execute(db,op,data);
    db.exec('COMMIT');
    return result;
  }finally{db.close();}
}
function commitPlan(db,next,revision,kind,id,version,author,reason,operation='publish'){
  const blob=JSON.stringify(next),input=JSON.stringify(guidance(next,revision+1));
  check(Buffer.byteLength(blob)<2000000,'registry_size');
  db.prepare('INSERT INTO ai_publications(revision,kind,name,version,plan,fingerprint,changed,actor,reason,guidance,signature) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(revision+1,kind,id,version,blob,sha(blob),now(),author,reason,input,sha(input));
  if(operation!=='publish')db.prepare('INSERT INTO ai_lifecycle VALUES(?,?)').run(revision+1,operation);
}
// The dialog and the write transaction compute exactly the same dependency set.
// Links in historical releases and explicitly pinned project runs stay intact.
function impact(db,p,d){
  const {kind,id,action,revision,sequence}=d;
  check(['skill','agent'].includes(kind)&&Object.hasOwn(p[kind],id)&&['delete','disable'].includes(action));
  const {pending}=inventory(db);
  const links=[];
  const hits=(type,r)=>r&&(kind==='skill'?r.skills?.includes(id):type==='binding'&&r.agent===id);
  for(const type of ['binding','agent']){
    if(kind==='agent'&&type==='agent')continue;
    const drafts=new Map(pending.filter(x=>x.kind===type).map(x=>[x.record.id,x.record]));
    for(const key of new Set([...Object.keys(p[type]),...drafts.keys()])){
      const item=p[type][key],draft=drafts.get(key);
      const live=!!hits(type,item),edit=!!hits(type,draft);
      if(!live&&!edit)continue;
      links.push({kind:type,id:key,name:fixed[key]?.name||item?.name||draft.name,
        live,draft:edit,version:item?.version||0,pending:draft?.version||0});
    }
  }
  const affected=Object.keys(p.binding).filter(k=>layersFor(p,k).some(b=>
    kind==='agent'?b.agent===id:effectiveSkills(p,b).includes(id))).map(k=>fixed[k].name);
  return {links,affected,confirm:hash({kind,id,action,revision,sequence,links,affected})};
}
function detach(db,p,next,d){
  const {links,confirm}=impact(db,p,d);
  check(!links.length||d.confirm===confirm,'confirm_links',409);
  if(!links.length)return;
  const {pending}=inventory(db);
  const insert=db.prepare('INSERT INTO ai_versions(kind,name,version,spec,fingerprint,changed,actor,reason) VALUES(?,?,?,?,?,?,?,?)');
  const last=db.prepare('SELECT coalesce(max(version),0) AS v FROM ai_versions WHERE kind=? AND name=?');
  for(const link of links){
    const {kind,id}=link;
    let v=Math.max(last.get(kind,id).v,base[kind][id]?.version||0);
    const save=record=>{
      const item=structuredClone(record);
      if(d.kind==='agent'){if(item.agent===d.id)item.agent=null;}
      else{
        item.skills=(item.skills||[]).filter(k=>k!==d.id);
        if(item.scopes)delete item.scopes[d.id];
      }
      item.version=++v;
      const spec=JSON.stringify(item);
      insert.run(kind,id,v,spec,sha(spec),now(),text(d.actor,80),text(d.reason,320));
      return item;
    };
    if(link.live){
      next[kind][id]=save(p[kind][id]);
      db.prepare('INSERT INTO ai_detached VALUES(?,?,?,?)').run(d.revision+1,kind,id,v);
    }
    // Always carry a pending edit forward separately, never publish its other fields.
    const draft=pending.find(x=>x.kind===kind&&x.record.id===id)?.record;
    if(draft)save(draft);
  }
}
function changeState(db,plan,revision,d){
  const {kind,id,version,action}=d;
  check(['skill','agent'].includes(kind)&&plan[kind][id]?.version===version&&Number.isSafeInteger(version),'stale_record',409);
  const old=plan.availability?.[kind]?.[id]||'active';
  const active=old==='active';
  const transition={disable:'inactive',enable:'active',delete:'deleted',restore:'inactive'};
  check(Object.hasOwn(transition,action)&&(
    action==='disable'?active:action==='enable'?old==='inactive':action==='restore'?old==='deleted':old!=='deleted'
  ),'stale_record',409);
  if(action==='delete'){
    check(!Object.hasOwn(base[kind],id),'protected_definition');
    check(!inventory(db).pending.some(v=>v.kind===kind&&v.record.id===id),'pending_changes',409);
  }
  const next=structuredClone(plan);
  if(action==='disable'||action==='delete')detach(db,plan,next,d);
  const states=(next.availability??={});
  const flags=(states[kind]??={});
  if(action==='enable')delete flags[id];
  else flags[id]=transition[action];
  validate(next);
  commitPlan(db,next,revision,kind,id,version,text(d.actor,80),text(d.reason,320),action);
  return inventory(db);
}
function execute(db,op,d){
  if(op==='ai-inventory')return inventory(db);
  if(op==='ai-inspect')return inspect(db,d);
  const {plan,revision}=snapshot(db);
  if(op==='ai-export'){
    const payload=JSON.stringify(guidance(plan,revision));
    return {payload,signature:sha(payload)};
  }
  const {kind,id}=d;
  check(kindList.includes(kind)&&typeof id==='string'&&!Object.hasOwn(Object.prototype,id)&&id.length<=96);
  if(op==='ai-version')return available(db,kind,id,d.version);
  check(typeof d.actor==='string'||op==='ai-preview'||op==='ai-links');
  check(d.revision===revision&&d.sequence===db.prepare('SELECT coalesce(max(seq),0) AS seq FROM ai_versions').get().seq,'stale_registry',409);
  if(op==='ai-links')return impact(db,plan,d);
  if(op==='ai-state')return changeState(db,plan,revision,d);
  const state=plan.availability?.[kind]?.[id];
  check(state!=='deleted','restore_first',409);
  const baseItem=plan[kind][id];
  const prior=db.prepare('SELECT * FROM ai_versions WHERE kind=? AND name=? ORDER BY version DESC LIMIT 1').get(kind,id);
  const closed=db.prepare('SELECT 1 FROM ai_closed c JOIN ai_versions v ON v.seq=c.seq WHERE v.kind=? AND v.name=? AND v.version=?');
  if(op==='ai-discard'){
    const draft=inventory(db).pending.find(x=>x.kind===kind&&x.record.id===id)?.record;
    check(draft&&draft.version===d.version&&prior,'stale_record',409);
    const rows=db.prepare('SELECT seq,version FROM ai_versions WHERE kind=? AND name=? AND version<=?').all(kind,id,d.version);
    const released=db.prepare('SELECT coalesce(max(version),0) AS ver FROM (SELECT kind,name,version FROM ai_publications UNION ALL SELECT kind,name,version FROM ai_detached) WHERE kind=? AND name=?').get(kind,id);
    for(const row of rows)if(row.version>released.ver)db.prepare('INSERT OR IGNORE INTO ai_closed VALUES(?,?,?,?)')
      .run(row.seq,now(),text(d.actor,80),text(d.reason,320));
    return inventory(db);
  }
  if(op==='ai-publish')check(!closed.get(kind,id,d.version),'stale_record',409);
  const record=op==='ai-publish'?available(db,kind,id,d.version):normalize(kind,d.spec,baseItem||(prior&&stored(prior,'spec')));
  check(record.id===id);
  if(op!=='ai-publish'){
    record.version=Math.max(prior?.version||0,base[kind][id]?.version||0)+1;
    check(!Object.keys(plan).some(k=>k!==kind&&Object.hasOwn(plan[k],id)),'duplicate_key');
  }
  check(!db.prepare('SELECT 1 FROM ai_versions WHERE name=? AND kind<>?').get(id,kind),'duplicate_key');
  const next=compatible(plan,kind,record);
  const direct=b=>kind==='agent'?b.agent===id:kind==='skill'?effectiveSkills(next,b).includes(id):b.id===id;
  const uses=Object.values(next.binding).filter(b=>layersFor(next,b.id).some(direct));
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
    commitPlan(db,next,revision,kind,id,record.version,author,reason);
  }
  return inventory(db);
}
// Old releases retain their own visibility. In a new release, disabling a
// definition must also exclude every earlier revision of the same ID.
function skills(snap){
  const rows=new Map();
  for(const s of baseSkills)if(s.id!==modelSkill.id||snap.plan.skill[s.id]?.version===s.version)rows.set(s.id+'@'+s.version,s);
  if(snap.revision){
    const db=connect();
    try{
      const old=!hasTable(db,'ai_versions')?[]:db.prepare("SELECT DISTINCT v.spec,v.fingerprint FROM ai_versions v JOIN ai_publications p ON p.name=v.name AND p.version=v.version AND p.kind=v.kind WHERE v.kind='skill' AND p.revision<=?").all(snap.revision);
      for(const r of old){const s=stored(r,'spec');rows.set(s.id+'@'+s.version,s);}
    }finally{db.close();}
  }
  for(const s of Object.values(snap.plan.skill)){
    const key=s.id+'@'+s.version;
    rows.delete(key);rows.set(key,s);
  }
  return [...rows.values()].filter(s=>enabled(snap.plan,'skill',s.id)&&!['inspect','mapping'].includes(s.stage));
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
    db.exec('BEGIN IMMEDIATE');
    db.prepare('INSERT OR IGNORE INTO ai_sessions(id,revision,changed) VALUES(?,?,?)').run(key,snapshot(db).revision,now());
    const result=snapshot(db,db.prepare('SELECT revision FROM ai_sessions WHERE id=?').get(key).revision);
    db.exec('COMMIT');
    return result;
  }finally{db.close();}
}
module.exports={layersFor,scopeFor,enabled,effectiveSkills,read,forPaper,control,skills,content,receipt,operations,canvasTasks,fixed,base,hash,baseSkills};
