/* Deterministic views of immutable, cited claims. Used by the PDF worker
   and the reader, including drafts saved before grouped review existed. */
(function(){
'use strict';
const clean=s=>String(s||'').normalize('NFC').replace(/\u00ad/g,'')
  .replace(/([a-z])-\s+(?=[a-z])/gi,'$1').replace(/\s+/g,' ').trim();
const norm=s=>clean(s).toLowerCase();
const aliases={
  arrival:['arrival_pattern','arrival_model','release_pattern','interarrival','inter_arrival','task_arrival','min_interarrival','minimum_separation'],
  deadline:['deadline_constraint','deadline_type','deadline_model','constrained_deadline','relative_deadline_constraint'],
  policy:['scheduling_policy','priority_policy','priority_assignment','scheduler','priority_rule','edf','priority'],
  preemption:['preemptability','preemptibility','preemption_model','preemptive'],
  work:['work_conservation','work_conserving','non_idling','nonidling'],
  body:['job_structure','execution_structure','task_structure','job_body']
};
const axes=new Map(Object.entries(aliases).flatMap(([k,names])=>[k,...names].map(n=>[n,k])));
const metric=/\b(?:dbf|rbf|load|demand bound|utili[sz]ation|density|cumulative (?:computing )?capacity|total computing capacity|schedulability test|feasibility|schedulable)\b|(?:^|\s)(?:u|δ|λ|S)(?:ᵢ|ₘ|_(?:max|sum)|\()|利用率|密度|需求界函数|可调度性检验/;
function reference(r){
  if(r.category!=='model'||r.guard||r.trigger||r.effect)return false;
  const e=clean(r.expression);
  if(/\b(?:assume|must|require that|provided that|provided|we restrict|only if)\b/i.test(e))return false;
  return /^(?:analysis|derived|utilization|density|dbf|load|feasibility|schedulability)(?:_|$)/i.test(r.facet)||
    metric.test(e)||metric.test(e.toLowerCase())||/λ\s*\(|\b(?:utilization|density|lambda parameter|cumulative computing capacity)\b/i.test(clean(r.quote));
}
function axis(r){
  const facet=norm(r.facet).replace(/[- ]/g,'_'),e=norm(r.expression);
  if(reference(r))return '';
  if(axes.has(facet))return axes.get(facet);
  if(/\b(?:fully preemptive|fully preemptible|interrupted at any (?:time|instant))\b|完全抢占/.test(e))return 'preemption';
  if(/\b(?:no (?:processor|core) is (?:left )?idl|work.conserving|never idles)|工作守恒/.test(e))return 'work';
  if(/\b(?:global edf is|earliest deadline first|earlier (?:the )?(?:absolute )?deadline.{0,40}(?:greater|higher).{0,10}priority)\b|最早截止期优先/.test(e))return 'policy';
  if(/(?:constrained|implicit)[ -]?deadline|d[ᵢ_i ]*(?:≤|=|\\leq?)\s*t[ᵢ_i ]*|受限截止期/.test(e))return 'deadline';
  if(/(?:sporadic|periodic) tasks?.*(?:generate|release)|successive (?:job|release).*(?:at least|separat)/.test(e))return 'arrival';
  return r.facet;
}
// Strong positive forms, checked against an independent, source-bound
// quote. These patterns never supply a template, extra assumptions or cores.
function direct(field,r){
  const q=norm(r.quote),e=norm(r.expression);
  if(/\b(?:baseline|experiment|example|theorem|lemma|simulation|not|never|unless|alternative|variant|except|instead|unlike|either|subset|some|only for|may use|might|previous work|could use|counterexample)\b|定理|例子|实验|不采用|并非|部分任务/.test(q))return;
  if(field==='deadline'&&/\bwe (?:restrict|limit|confine) (?:our attention|ourselves|the analysis) (?:here )?to constrained(?:[ -]?deadline)? (?:sporadic )?task systems?\b/.test(q)
     &&!/\b(?:implicit|arbitrary)[ -]?deadline|\bor\b/.test(q))return 'constrained';
  if(/\b(?:if|only when|provided that|assuming|but|rather than)\b/.test(q))return;
  if(field==='policy'&&/\b(?:earliest[ -]deadline[ -]first|edf)\b/.test(q)&&
     /(?:we (?:study|use|adopt|will refer)|assigns? priorit(?:y|ies) to jobs according to|scheduling (?:policy|algorithm) (?:is|uses)|system uses)/.test(q)&&
     !/\b(?:fp|fixed.priority|rm|dm|llf|fifo|compared|other|can use|may adopt)\b/.test(q)&&
     !/\bor\b/.test(q.replace(/\bor simply edf\b/g,'')))return 'policy.edf@1';
  if(field==='preemption'&&/\bfully[ -]preempt(?:ive|ible)\b/.test(q)&&
     !/\b(?:critical section|some jobs|segments?|non.preemptive|limited|only|without preemption)\b/.test(q)&&
     !/\bor\b/.test(q.replace(/no cost or penalty/g,''))&&
     !/no cost|overhead|resum/.test(e.replace(/fully[ -]preemptive.*/,'')))return 'preempt.full@1';
  if(field==='work'&&/\bno (?:processor|core) is (?:left )?idled? while (?:there is )?an? (?:active|ready|eligible) job (?:awaiting|waiting for) execution/.test(q)&&
     /(?:no (?:processor|core)|work.conserv|idle.*wait)/.test(e))return 'work.busy@1';
}
function orderingConflict(r){
  const q=norm(r.quote).replace(/[₊]/g,'+').replace(/₁/g,'1').replace(/ᵢ/g,'i').replace(/[ _{}]/g,'');
  return /(?:non-?decreasing|ascendingorder|非递减|升序)/.test(q)&&/([a-z])i(?:≥|>=|\\geq?)\1i\+1/.test(q)||
    /(?:non-?increasing|descendingorder|非递增|降序)/.test(q)&&/([a-z])i(?:≤|<=|\\leq?)\1i\+1/.test(q);
}
function section(r){
  const e=norm(r.expression),s=norm(r.subject),a=axis(r);
  if(orderingConflict(r))return 'ordering';
  if(reference(r))return 'reference';
  if(/^(?:protocol|request|queue|waiting|acquire|release|priority_change|restoration|nesting|lock|mutex)$/.test(r.facet)||
    /\b(?:mutex|critical section|lock|spinlock|protocol)\b|自旋锁|临界区/.test(e))return 'resource';
  if(/^(?:migration|preemption|initial_placement|migration_on_resumption)$/.test(a)||/migrat|resum|preempt|interrupted|overhead|迁移|抢占/.test(e)){
    if(a!=='policy')return 'execution';
  }
  if(/speed|processors?.*(?:faster|fastest|slowest)|\b(?:faster|fastest|slowest) processors?\b|最快|最慢/.test(e)&&
     /(?:jobs?.*(?:faster|fastest|slowest)|priorit|idled|派发)/.test(e))return 'dispatch';
  if(/^(?:cores|platform|processor|speed|unit|capacity)$/.test(a)||/multiprocessor|platform|processor speed|^π|平台|处理器速度/.test(s))return 'platform';
  // A job's work is demand, not a non-idling rule. Keep its absolute
  // deadline and window separate from the task's relative deadline class.
  if(r.category==='model'&&/(?:\bjobs?\b|作业)/.test(s)&&
     (/^(?:scheduling_window|execution_requirement|job_cost|absolute_deadline)$/.test(a)||
      a==='work'&&/execution (?:requirement|cost|demand)|执行需求|执行量/.test(e)||
      a==='deadline'&&/absolute deadline|绝对截止/.test(e)))return 'job';
  if(/^(?:policy|tie|work|dispatch)$/.test(a)||r.category==='rules'&&/schedul|priorit|edf|调度|优先级/.test(s+' '+e))return 'scheduler';
  if(/\b(?:independent|independence|dependent tasks|job dependencies)\b|相互独立/.test(e)||a==='independence')return 'assumptions';
  if(/^(?:arrival|deadline|task|period|wcet|execution_bound|task_parameters)$/.test(a)||/task|τ|任务/.test(s)||
     /(?:Cᵢ|Dᵢ|Tᵢ|[CDT]_i)/.test(r.expression)&&/generated by|of task|来自任务/.test(r.appliesTo))return 'task';
  if(/^(?:body|order|readiness|suspension|job)$/.test(a)||/\bjob\b|作业/.test(s))return 'job';
  return r.category==='assumptions'?'assumptions':r.category==='rules'?'otherRules':'other';
}
const titles={
  task:['任务模型','Task model'],job:['作业与执行窗口','Jobs and execution windows'],
  platform:['处理器与速度','Processors and speeds'],scheduler:['调度策略与工作守恒','Scheduling and work conservation'],
  dispatch:['处理器分配','Processor assignment'],execution:['抢占、迁移与开销','Preemption, migration and costs'],
  resource:['资源访问','Resource access'],assumptions:['其他假设','Other assumptions'],
  reference:['分析定义与目标','Analysis definitions and goals'],ordering:['索引顺序冲突','Conflicting index order'],
  other:['其他模型定义','Other model definitions'],otherRules:['其他规则','Other rules']
};
function summarize(rows,values={},conflicts=[]){
  const groups=new Map(),sources=new Map(),axesSeen=new Map();
  for(const r of rows)if(r.match){
    const {field,value}=r.match;
    if(!axesSeen.has(field))axesSeen.set(field,new Set());
    axesSeen.get(field).add(value);
  }
  // Group by meaning for display. Retain every source position. Identical
  // citations are shared, never used as a reason to conflate distinct facts.
  rows.forEach((r,index)=>{
    const kind=section(r),subject=['resource','other','otherRules'].includes(kind)?r.subject:'';
    const id=JSON.stringify([kind,subject]);
    if(!groups.has(id))groups.set(id,{kind,subject,items:[],issues:new Set(),sources:new Set(),fields:new Set()});
    const g=groups.get(id),anchor=r.anchor.join(':'),match=r.match;
    if(!sources.has(anchor))sources.set(anchor,{index:sources.size+1,anchor:r.anchor,unit:r.unit,quote:r.quote});
    const src=sources.get(anchor);
    g.sources.add(src);
    if(kind==='ordering')g.issues.add('ordering');
    if(kind!=='reference'&&r.scope==='unknown')g.issues.add('scope');
    if(match){
      const {field,value}=match;
      g.fields.add(field);
      if(axesSeen.get(field).size>1||conflicts.includes(field)||field in values&&values[field]!==value)g.issues.add('choice');
    }
    const key=JSON.stringify([r.scope,r.category,r.subject,r.facet,r.dimension,r.expression,r.appliesTo,r.trigger,r.guard,r.effect,r.duration].map(clean));
    let item=g.items.find(x=>x.key===key);
    if(!item){item={key,row:r,index,sources:[],indices:[]};g.items.push(item);}
    item.indices.push(index);
    if(!item.sources.includes(src))item.sources.push(src);
  });
  for(const group of groups.values()){
    const byMeaning=new Map();
    for(const item of group.items){
      const {match,scope,guard,duration,trigger}=item.row;
      // Only roll up a supported selection value. Keep different constraints,
      // intervals and triggers explicit, including every underlying statement.
      const id=match?JSON.stringify([match.field,match.value,scope,guard,duration,trigger]):item.key;
      if(!byMeaning.has(id))byMeaning.set(id,{match,items:[]});
      byMeaning.get(id).items.push(item);
    }
    group.facts=[...byMeaning.values()];
  }
  const order=Object.keys(titles);
  const panels=[...groups.values()].sort((a,b)=>Number(b.issues.size>0)-Number(a.issues.size>0)||order.indexOf(a.kind)-order.indexOf(b.kind));
  return {panels,sources:[...sources.values()],attention:panels.filter(g=>g.issues.size).length};
}
// Task symbols need not bind a named job or imply any numeric cost.
// Keep positions into the original claims rather than copying evidence.
function taskParameters(rows){
  const parameters={};
  const roles={C:'execution_bound',D:'relative_deadline',T:'period_or_minimum_gap'};
  rows.forEach((row,i)=>{
    if(row.scope!=='system'||reference(row)||section(row)!=='task')return;
    const q=clean(row.quote).replace(/[{}$]/g,'');
    const symbols={C:/execution (?:requirement|cost)|wcet|执行需求|执行时间/i,
      D:/deadline|截止期/i,T:/period|inter.?arrival|separat|at least|最小间隔|周期/i};
    for(const [k,meaning] of Object.entries(symbols)){
      const token=new RegExp('(?:^|[^a-zA-Z])'+k+'(?:ᵢ|_?\\s*i\\b)');
      if(token.test(q)&&meaning.test(q)){
        const parameter=parameters[k]??={role:roles[k],claims:[]};
        parameter.claims.push(i);
      }
    }
  });
  return parameters;
}
// Return citation coordinates only. Additional source facts are review candidates,
// never silent additions to the model. A source anchor can support multiple roles.
function mathEvidence(packet){
  const out=Object.create(null);
  const extra=[
    ['job.cost',/^(work|execution_bound|job_cost)$/, /execution requirement at most C(?:ᵢ|[ _]?i\b)/i,/at most|≤/i],
    ['job.deadline',/^(deadline|absolute_deadline)$/, /deadline.*D(?:ᵢ|[ _]?i\b).*after.*arrival/i,/deadline.*after/i],
    ['job.serial',/^(parallelism|job_parallelism)$/, /each job.*at most one processor at each instant/i,/at most one processor/i],
    ['execution.initial',/^(initial_placement|migration)$/, /may begin execution on any processor/i,/any processor/i],
    ['execution.resume',/^(migration_on_resumption|migration)$/, /preempted job may resume.*same processor.*different processor/i,/resume.*different/i],
    ['execution.free',/^(resumption|resume_cost)$/, /resumed later with no cost or penalty/i,/no cost|zero cost/i],
    ['priority.dispatch',/^(dispatch|job_selection)$/, /favor for execution the jobs with the greatest priorities/i,/greatest priorit/i],
    ['work.active',/^(work|work_conservation)$/, /no processor is idled while there is an active job awaiting execution/i,/active job/i]
  ];
  const guided={rate:/^(uniformity|platform|processor|speed|machine|processor_model|platform_model)$/,
    pairing:/^(processor_assignment|core_assignment|placement)$/,coreUse:/^(underload_dispatch|underload_idling|core_selection)$/};
  for(const [di,doc] of (packet.review||[]).entries()){
    if(doc.suppressed)continue;
    for(const [ci,r] of doc.claims.entries()){
      if(doc.excluded?.includes(ci)||!Array.isArray(r.anchor)||!Number.isSafeInteger(r.unit)||r.unit<1)continue;
      const mark=[di+1,ci+1,r.unit];
      const add=k=>{(out[k]??=[]).push(mark);};
      for(const [field,entry] of Object.entries(packet.origins||{})){
        if(entry.mode!=='paper'||entry.value!==packet.selection.values[field])continue;
        const linked=entry.sources?.some(s=>s.quote===r.quote&&s.entry.includes(doc.document)&&s.loc.endsWith(':'+r.anchor.join(':')));
        if(linked&&(r.match?.field===field&&r.match.value===entry.value||
           Object.hasOwn(guided,field)&&guided[field].test(r.facet)&&(r.scope==='system'||
           field==='coreUse'&&r.scope==='local'&&/fewer active jobs than processors/i.test(clean(r.quote)))))add(field);
      }
      if(r.scope!=='system'||reference(r))continue;
      const q=clean(r.quote);
      if(/\b(?:not|except|unless|experiment|baseline|lemma|theorem|example|instead|only if|variant|assum(?:ing|ption))\b/i.test(q))continue;
      if(packet.origins?.rate?.mode==='paper'&&packet.selection.values.rate==='uniform@1'&&
         packet.origins.rate.sources?.some(s=>s.entry.includes(doc.document))){
        if(r.facet==='cores'&&/uniform multiprocessor.*m\s*≥\s*1 processors/i.test(q))add('platform.size');
        if(r.facet==='work'&&/uniform multiprocessor.*t\s*×\s*s units/i.test(q))add('platform.service');
        if(r.facet==='speed'&&/uniform multiprocessor.*speed or computing capacity/i.test(q))add('platform.rate');
      }
      for(const [key,facet,quote,expr] of extra){
        if(r.guard&&!(key==='work.active'&&/active job awaiting execution/i.test(r.guard)))continue;
        if(facet.test(r.facet)&&quote.test(q)&&expr.test(clean(r.expression)))add(key);
      }
    }
  }
  return out;
}
const api={axis,section,orderingConflict,clean,direct,reference,summarize,titles,taskParameters,mathEvidence};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else window.AutoVISAPaperModel=api;
})();
