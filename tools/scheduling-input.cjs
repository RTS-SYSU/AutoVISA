'use strict';
// The first pass has no catalogue vocabulary. Only cited statements enter
// the project candidate. The optional reread can fill a named gap once.
const paper=require('./paper-contributions.cjs');
const checks=require('../skills/extract-scheduling-model/checkpoints.json');
const {matchRows}=require('../web/input-picker.js');
const {axis,reference}=require('../web/paper-model.js');
const str={type:'string'};
const choice=(...values)=>({type:'string',enum:values});
function record(properties){
  return {type:'object',properties,required:Object.keys(properties),additionalProperties:false};
}
const fields={unit:{type:'integer'},quote:str,category:choice('model','rules','assumptions'),
  dimension:choice('object','state','event','behavior','constraint','scope'),
  subject:{...str,description:'Use one task type for task set, C, D, T and recurrent releases. Distinguish a job instance, its scheduling, and processor parameters.'},
  facet:{...str,description:'One input fact per distinct meaning. Prefer arrival, deadline, policy, preemption, work, body, migration, processor_speed, execution_bound, task_parameters. Omit derived metrics, tests, proof definitions and duplicates.'},
  expression:str,scope:choice('system','local','unknown'),
  appliesTo:str,trigger:str,guard:str,effect:str,duration:str};
const modelInputs={type:'array',items:record(fields)};
const schema=record({...paper.schema.properties,modelInputs});
const gapSchema=record({modelInputs});
const invalid=()=>Object.assign(Error('No usable, uniquely cited model statements. Check the paper or select passages manually.'),{status:422});
const key=(subject,facet)=>JSON.stringify([subject,facet]);

function collect(units){
  let offset=0,skipped=0;
  const offsets=units.map(s=>{const start=offset;offset+=s.length+1;return start;});
  const seen=new Map();
  function add(rows,query){
    if(!Array.isArray(rows))throw invalid();
    const allowed=query&&new Set(query.missing.map(g=>key(g.subject,g.facet)));
    const pages=query&&new Set(query.excerpts.map(x=>x.unit));
    for(const row of rows){
      if(seen.size>=200||!Number.isInteger(row?.unit)||row.unit<1||row.unit>units.length||
         !Object.entries(fields).every(([k,f])=>k==='unit'||typeof row[k]==='string'&&row[k].length<=2400&&(!f.enum||f.enum.includes(row[k])))||
         !['subject','facet','expression','quote'].every(k=>row[k].trim())||row.subject.length>160||row.facet.length>80||
         allowed&&(!allowed.has(key(row.subject,row.facet))||!pages.has(row.unit))){skipped++;continue;}
      const text=units[row.unit-1],start=text.indexOf(row.quote);
      if(start<0||text.indexOf(row.quote,start+1)!==-1){skipped++;continue;}
      const a=offsets[row.unit-1]+start;
      const claim=Object.fromEntries(Object.keys(fields).map(k=>[k,row[k]]));
      const fingerprint=JSON.stringify(claim);
      if(!seen.has(fingerprint))seen.set(fingerprint,{...claim,anchor:[a,a+row.quote.length],pass:query?2:1});
    }
  }
  return {add,get skipped(){return skipped;},claims:()=>[...seen.entries()].sort(([a,x],[b,y])=>
    x.anchor[0]-y.anchor[0]||(a<b?-1:a>b?1:0)).map(([,x])=>x)};
}

// Questions are coverage prompts. They are never premises, defaults or
// conclusions about the completeness of a paper.
function gaps(claims,catalog){
  const list=new Map(),subjects=new Map(),system=new Set();
  for(const row of claims){
    if(reference(row))continue;
    const {subject,scope}=row,facet=axis(row);
    if(!subjects.has(subject))subjects.set(subject,new Set());
    subjects.get(subject).add(facet);
    if(scope==='system')system.add(facet);
  }
  for(const [subject,present] of subjects){
    for(const {when,check} of checks.groups)if(when.some(f=>present.has(f))){
      for(const facet of check)if(!present.has(facet))list.set(key(subject,facet),{subject,facet,kind:'component'});
    }
  }
  for(const [trigger,axes] of Object.entries(checks.axes))if(system.has(trigger)){
    for(const facet of axes)if(catalog?.axes[facet]?.length&&!system.has(facet)){
      list.set(key('system',facet),{subject:'system',facet,kind:'catalog'});
    }
  }
  return [...list.values()];
}
function rereadQuery(claims,missing,units){
  const needed=missing.filter(g=>g.kind==='component').slice(0,24);
  const pages=new Set(claims.filter(x=>needed.some(g=>g.subject===x.subject)).map(x=>x.unit));
  const nearby=[...pages];
  // A library axis can guide a second look only if the paper itself
  // mentions it outside an already cited statement about that facet.
  for(const g of missing.filter(x=>x.kind==='catalog')){
    if(needed.length===24)break;
    const terms=checks.terms[g.facet]||[];
    const index=units.findIndex((text,i)=>{
      const rest=claims.filter(x=>x.unit===i+1&&x.facet===g.facet)
        .reduce((s,x)=>s.replace(x.quote,''),text).toLowerCase();
      return terms.some(t=>rest.includes(t));
    });
    if(index!==-1){needed.push(g);pages.add(index+1);}
  }
  if(!needed.length)return null;
  for(const p of nearby){pages.add(p-1);pages.add(p+1);}
  const excerpts=[];
  let remaining=24000;
  for(const unit of pages){
    const text=units[unit-1];
    if(!text||text.length>remaining)continue;
    excerpts.push({unit,text});remaining-=text.length;
    if(excerpts.length===6)break;
  }
  return excerpts.length?{missing:needed,excerpts}:null;
}

async function review(output,units,{revision,modelHints,load,reread}){
  const rows=collect(units);
  rows.add(output?.modelInputs);
  const empty={fields:{model:[],assumptions:[],analysis:[],goal:[]},targets:[],notes:[]};
  let legacy=empty;
  if(output.contributions?.length){
    try{legacy=paper.review(output,units);}
    catch(err){if(err.status!==422||!rows.claims().length)throw err;legacy={...empty,skipped:1};}
  }
  if(!rows.claims().length){if(legacy!==empty)return legacy;throw invalid();}
  let c=null,lookup=modelHints?'unavailable':'off',rereadStatus='unneeded';
  if(modelHints){
    try{
      const data=await load();
      if((data.revision??0)!==revision)lookup='stale';
      else if(data.extended?.format==='av.choices/2'){
        c=data.extended;lookup='ready';
      }
    }catch{/* Keep the independent extraction even if the editor is offline. */}
  }
  const first=rows.claims();
  const query=rereadQuery(first,gaps(first,c),units);
  if(query){
    try{
      const more=await reread(query,gapSchema);
      rows.add(more.modelInputs,query);
      rereadStatus='completed';
    }catch{rereadStatus='failed';}
  }
  const text=units.join('\n');
  const claims=matchRows(c,rows.claims(),text);
  return {...legacy,skipped:(legacy.skipped||0)+rows.skipped,candidate:{
    format:'av.project-mir/1',matchVersion:2,authority:'candidate_only',fidelity:'pending',catalog:c?.id??null,
    lookup,reread:rereadStatus,checkpoints:checks.format,claims,gaps:gaps(claims,c)}};
}
module.exports={schema,review};
