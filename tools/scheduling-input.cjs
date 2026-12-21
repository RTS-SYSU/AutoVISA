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
const modelSchema=record({...paper.schema.properties,modelInputs});
const cited=(...kinds)=>({type:'array',items:record({unit:{type:'integer'},quote:str,kind:choice(...kinds),expression:str})});
const schema=record({...modelSchema.properties,
  analysisObjectives:cited('schedulability','response_time','delay','backlog','other'),
  referenceKnowledge:cited('definition','method','lemma','result','background')});
const gapSchema=record({modelInputs});
const invalid=()=>Object.assign(Error('No usable, uniquely cited model statements. Check the paper or select passages manually.'),{status:422});
const key=(subject,facet)=>JSON.stringify([subject,facet]);

// Numbered units are the only authority for an anchor. Compute offsets from
// their exact text and never accept a provider-supplied location or role.
function citations(units){
  let offset=0;
  const starts=units.map(t=>{const start=offset;offset+=t.length+1;return start;});
  return ({unit,quote})=>{
    if(!Number.isInteger(unit)||unit<1||unit>units.length||typeof quote!=='string'||!quote.trim())return null;
    const text=units[unit-1],at=text.indexOf(quote);
    if(at<0||text.indexOf(quote,at+1)!==-1)return null;
    const start=starts[unit-1]+at;
    return [start,start+quote.length];
  };
}
function analysisFrom(output,locate){
  let skipped=0;
  function extract(name,limit){
    const seen=new Map(),rows=output[name]??[];
    if(!Array.isArray(rows)){skipped++;return [];}
    const kinds=schema.properties[name].items.properties.kind.enum;
    for(const row of rows){
      const anchor=row&&locate(row);
      if(!anchor||!kinds.includes(row.kind)||typeof row.expression!=='string'||!row.expression.trim()||
         row.quote.length>4000||row.expression.length>3200||seen.size>=limit){skipped++;continue;}
      const {kind,quote,unit}=row,expression=row.expression.trim();
      const key=JSON.stringify([kind,expression,anchor]);
      seen.set(key,{kind,expression,quote,unit,anchor});
    }
    return [...seen.values()];
  }
  const objectives=extract('analysisObjectives',12),references=extract('referenceKnowledge',100);
  return {objectives,references,skipped};
}
function collect(units,locate){
  let skipped=0;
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
      const anchor=locate(row);
      if(!anchor){skipped++;continue;}
      const claim=Object.fromEntries(Object.keys(fields).map(k=>[k,row[k]]));
      const fingerprint=JSON.stringify(claim);
      if(!seen.has(fingerprint))seen.set(fingerprint,{...claim,anchor,pass:query?2:1});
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
  const locate=citations(units),rows=collect(units,locate);
  const {objectives,references,skipped}=analysisFrom(output,locate);
  const hasAnalysis=!!(objectives.length||references.length);
  rows.add(output?.modelInputs);
  const empty={fields:{model:[],assumptions:[],analysis:[],goal:[]},targets:[],notes:[]};
  let legacy=empty;
  if(output.contributions?.length){
    try{legacy=paper.review(output,units);}
    catch(err){if(err.status!==422||(!rows.claims().length&&!hasAnalysis))throw err;legacy={...empty,skipped:1};}
  }
  if(!rows.claims().length&&!hasAnalysis){if(legacy!==empty)return legacy;throw invalid();}
  // If the same evidence is offered as a theorem and a model premise,
  // quarantine the ambiguous row instead of assuming the conclusion.
  const outcomes=references.filter(r=>['result','lemma'].includes(r.kind));
  const inputOnly=r=>!outcomes.some(x=>x.unit===r.unit&&
    (x.quote.includes(r.quote)||r.quote.includes(x.quote)||x.expression===r.expression));
  const first=rows.claims().filter(inputOnly);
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
  const query=rereadQuery(first,gaps(first,c),units);
  if(query){
    try{
      const more=await reread(query,gapSchema);
      rows.add(more.modelInputs,query);
      rereadStatus='completed';
    }catch{rereadStatus='failed';}
  }
  const text=units.join('\n');
  const claims=matchRows(c,rows.claims().filter(inputOnly),text);
  const quarantined=rows.claims().length-claims.length;
  return {...legacy,skipped:(legacy.skipped||0)+rows.skipped+skipped,quarantined,candidate:{
    ...('analysisObjectives' in output||'referenceKnowledge' in output?{analysis:{objectives,references}}:{}),
    format:'av.project-mir/1',matchVersion:2,authority:'candidate_only',fidelity:'pending',catalog:c?.id??null,
    lookup,reread:rereadStatus,checkpoints:checks.format,claims,gaps:gaps(claims,c)}};
}
module.exports={schema,modelSchema,review};
