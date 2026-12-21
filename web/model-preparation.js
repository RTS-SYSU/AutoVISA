/* One document-independent reading model. Only the claims and selector
   are authoritative inputs. Prose, citations and prompts are projections. */
(function(){
'use strict';
const browser=typeof module==='undefined';
const paper=browser?window.AutoVISAPaperModel:require('./paper-model.js');
const fields={model:'model',rules:'scheduler',assumptions:'global'};
const groupOf=k=>['policy','preemption','order','readiness','tie','dispatch','coreUse','pairing','work','boundary'].includes(k)?'rules':
  ['assumption','sharing','suspension','activeSet'].includes(k)?'assumptions':'model';
// Old extractions have no analysis section. Only surface an explicit aim in
// the abstract, verbatim. Never turn a paper title or metric into a goal.
function abstractAim(doc){
  const page=doc.units?.[0]||'',head=page.slice(0,4000);
  const marker=/\babstract\b|摘要/i.exec(head);
  if(!marker)return;
  const start=marker.index+marker[0].length;
  const paragraph=head.slice(start).split(/\b(?:1\.?\s+)?Introduction\b|引言|关键词|Keywords/i)[0].slice(0,1050);
  const lines=Array.from(paragraph.matchAll(/[^.!?。！？]+[.!?。！？]/g));
  for(const [i,m] of lines.entries()){
    const body=paper.clean(m[0]).normalize('NFKC');
    if(!/(?:\b(?:we (?:derive|present|propose|develop|study)|(?:test|bound|condition|analysis) (?:is|are) (?:presented|derived|proposed|developed))\b|本文(?:提出|推导|研究))/i.test(body)||
       /previous|prior work|earlier work|existing work|future work|以往|已有/i.test(body))continue;
    const kind=/schedulability|可调度性/i.test(body)?'schedulability':
      /response[ -]time|响应时间/i.test(body)?'response_time':/backlog|积压/i.test(body)?'backlog':/delay bound|延迟界/i.test(body)?'delay':'';
    if(!kind)continue;
    const prev=i&&/is studied|we study/i.test(lines[i-1][0])?lines[i-1]:m;
    const quote=paragraph.slice(prev.index,m.index+m[0].length).trim();
    const at=page.indexOf(quote);
    if(!quote||at<0||page.indexOf(quote,at+1)!==-1)continue;
    return {kind,unit:1,expression:paper.clean(quote),quote,anchor:[at,at+quote.length],origin:'abstract'};
  }
}

// Reference material never enters effective(), sourceFacts() or the premise list.
function analysisSources(drafts,legacy){
  const goals=new Map(),refs=new Map(),sources=new Map();
  function add(map,d,r){
    const [a,b]=r.anchor||[];
    if(!sources.has(d))sources.set(d,d.units.join('\n'));
    if(!r.expression||!r.quote||!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||
       sources.get(d).slice(a,b)!==r.quote)return;
    const text=r.kind==='background'?paper.clean(r.quote):r.expression.trim();
    const key=JSON.stringify([d.id,r.kind,text.replace(/\s+/g,' ')]);
    let x=map.get(key);
    if(!x){
      x={kind:r.kind,body:text,origin:r.origin||'extraction',sources:[]};
      map.set(key,x);
    }
    const loc=d.id+':'+a+':'+b;
    if(!x.sources.includes(loc))x.sources.push(loc);
  }
  for(const d of drafts){
    const a=d.semanticDraft.analysis;
    if(!a){
      const aim=abstractAim(d);
      if(aim)add(goals,d,aim);
    }
    for(const item of a?.objectives||[])add(goals,d,item);
    for(const item of a?.references||[])add(refs,d,item);
  }
  for(const {d,r,kind} of legacy)add(refs,d,{...r,kind:kind||'definition',origin:'legacy'});
  return {objectives:[...goals.values()],knowledge:[...refs.values()]};
}
function compose(notes,docs,lang,ui){
  const zh=lang==='zh',L=(a,b)=>zh?a:b;
  const meta=notes.entries.find(e=>e.inputSelection)?.inputSelection;
  const v={...meta?.selection?.values,...meta?.fixed};
  const parts={model:[],rules:[],assumptions:[]},issues=[],refs=[],seen=new Map(),sourceKeys=new Set();
  const add=(key,body,locations=[],id='',scope='')=>{
    if(!body)return;
    const token=JSON.stringify([key,scope,body.trim().replace(/\s+/g,' ')]);
    let item=seen.get(token);
    if(!item){item={body,locations:[],ids:[]};seen.set(token,item);parts[key].push(item);}
    for(const loc of locations)if(!item.locations.includes(loc))item.locations.push(loc);
    if(id)item.ids.push(id);
  };
  const drafts=docs.filter(d=>d.semanticDraft?.format==='av.project-mir/1'&&!d.semanticDraft.excluded);
  const all=drafts.flatMap(d=>d.semanticDraft.claims.map((r,i)=>({d,r,i})));
  const sameSource=(d,r)=>d.units?.[r.unit-1]?.includes(r.quote);
  const has=(facet,re)=>all.some(({d,r})=>r.scope==='system'&&r.facet===facet&&re.test(paper.clean(r.quote))&&sameSource(d,r));
  const globalEDF=v.policy==='policy.edf@1'&&(has('policy',/\bglobal EDF\b/i)||v.template==='global.edf@1'||meta?.globalPolicy===v.policy);
  const known={};
  const say=(key,cn,en)=>{known[key]=L(cn,en);};
  if(v.rate==='uniform@1'){
    const m=v.cores||'m';
    say('rate','平台包含 '+m+' 个处理器，各核速度固定。速度为 s 的处理器执行 t 个时间单位可完成 t × s 的工作量。',
      'The uniform platform has '+m+' processor'+(m===1?'':'s')+'. A processor of fixed speed s completes t × s units of work in t time units.');
  }else if(v.cores)say('cores','系统有 '+v.cores+' 个处理器。','The system has '+v.cores+' processor'+(v.cores===1?'':'s')+'.');
  const task=all.some(({d,r})=>r.scope==='system'&&r.facet==='parameters'&&sameSource(d,r)&&
    /C\s*[iᵢ].*D\s*[iᵢ].*T\s*[iᵢ]/i.test(paper.clean(r.quote))&&/execution (?:requirement|cost).*deadline.*(?:inter-arrival|separation|period)/i.test(paper.clean(r.quote)));
  const finite=has('composition',/finite (?:collection|set|number) of (?:such )?sporadic tasks/i);
  const windowBound=has('completion',/between its arrival time and its deadline/i);
  if(task&&v.arrival==='arrive.sporadic@1')say('arrival',
    (finite?'有限个偶发任务':'偶发任务')+' τᵢ = (Cᵢ, Dᵢ, Tᵢ) 的相邻作业至少间隔 Tᵢ，单次工作量不超过 Cᵢ。'+
    (windowBound?'每个作业须在到达后 Dᵢ 内完成。':'相对截止期为 Dᵢ。'),
    (finite?'The system comprises a finite set of sporadic tasks':'The system has sporadic tasks')+' τᵢ = (Cᵢ, Dᵢ, Tᵢ). Jobs arrive at least Tᵢ apart, require at most Cᵢ units of work and '+
    (windowBound?'must finish within Dᵢ of arrival.':'have relative deadline Dᵢ.'));

  if(!task&&v.arrival==='arrive.sporadic@1')say('arrival','偶发任务的相邻作业释放间隔至少为 Tᵢ。','Successive jobs of each sporadic task are released at least Tᵢ time units apart.');
  if(v.arrival==='arrive.periodic@1')say('arrival','周期任务每隔 Tᵢ 释放一个作业。','Each periodic task releases one job every Tᵢ time units.');
  if(v.deadline==='constrained')say('deadline','相对截止期满足 Dᵢ ≤ Tᵢ。','Relative deadlines satisfy Dᵢ ≤ Tᵢ.');
  if(v.deadline==='implicit')say('deadline','相对截止期满足 Dᵢ = Tᵢ。','Relative deadlines satisfy Dᵢ = Tᵢ.');
  if(v.policy==='policy.edf@1')say('policy','采用'+(globalEDF?'全局 ':' ')+'EDF，绝对截止期越早，优先级越高。',
    'Under '+(globalEDF?'global ':'')+'EDF, earlier absolute deadlines have higher priority.');
  if(v.policy==='policy.fp@1'){
    const global=meta?.globalPolicy===v.policy||v.template==='global.fp@1';
    say('policy',global?'采用全局固定优先级调度。':'调度器采用固定优先级。',global?'The scheduler uses global fixed priorities.':'The scheduler uses fixed priorities.');
  }
  if(['global.edf@1','global.fp@1'].includes(v.template))say('template','作业按串行方式执行。','Jobs execute sequentially.');
  if(v.template==='graph.edf@1')say('template','采用考虑依赖关系的 EDF 模板。','The EDF template accounts for job dependencies.');
  if(v.preemption==='preempt.full@1')say('preemption','作业可随时被抢占。','Jobs can be preempted at any time.');
  if(v.coreUse==='fastest@1')say('coreUse','活跃作业少于核数时，使用最快的一组核。','When active jobs are fewer than processors, they run on the fastest processors.');
  if(v.pairing==='faster@1')say('pairing','高优先级作业分配到更快的核。','Higher-priority jobs run on faster processors.');
  if(v.work==='work.busy@1'&&has('work_conservation',/active job awaiting execution/i)&&meta.origins?.work?.mode==='paper')
    say('work','有活跃作业等待执行时，处理器不得空闲。','No processor idles while an active job awaits execution.');
  if(v.body==='body.job@1')say('body','每次释放产生一个串行作业。','Each release produces one sequential job.');
  if(v.body==='body.dag@1')say('body','作业的执行结构用有向无环图表示。','A directed acyclic graph describes the work in each job.');
  if(v.suspension==='none')say('suspension','任务不会自挂起。','Tasks do not self-suspend.');
  if(v.sharing==='none')say('sharing','任务不使用互斥锁。','Tasks do not use mutexes.');
  const locations=k=>(meta?.origins?.[k]?.sources||[]).map(s=>s.loc);
  if(task&&v.arrival!=='arrive.sporadic@1')add('model',L('任务 τᵢ = (Cᵢ, Dᵢ, Tᵢ) 的每个作业最多需要 Cᵢ 的工作量，相对截止期为 Dᵢ。','Each task τᵢ = (Cᵢ, Dᵢ, Tᵢ) has a per-job work bound Cᵢ and relative deadline Dᵢ.'));
  const order=['rate','cores','unit','arrival','deadline','body','policy','preemption','pairing','coreUse','work'];
  for(const k of new Set([...order,...Object.keys(v).sort()])){
    if(!v[k]||['machine','resources','pause'].includes(k)&&meta.fixed?.[k]||k==='cores'&&v.rate==='uniform@1')continue;
    const label=ui.display(v[k],meta.names);
    const phrase=known[k]||L(ui.text(k)+'为「'+label+'」。',ui.text(k)+' is '+label+'.');
    add(groupOf(k),phrase,locations(k));
    const detached='detached/'+k+'/'+v[k];
    if(meta.origins?.[k]?.mode==='detached'&&notes.decisions?.[detached]!=='keep')issues.push({group:groupOf(k),kind:'choice',key:detached,field:k,body:L('原文依据已变，请核对','Source changed. Check')+' '+ui.text(k)});
  }
  if(v.template&&meta.fixed?.machine==='machine.unit@1')add('assumptions',L('模板采用同速单位核、空初态、零开销和全局迁移。','The template assumes unit-speed processors, an empty initial state, zero overheads and global migration.'));
  const resolution=notes.decisions||{};
  const needed=new Set();
  const extra=(d,r,i)=>{
    const m=d.semanticDraft,loc=d.id+':'+r.anchor.join(':'),base=d.id+'/'+m.document+'/'+r.anchor.join('-');
    const key=base+'/'+(m.generation||'legacy')+'/'+i,topic=paper.section(r),a=paper.axis(r),q=paper.clean(r.quote),e=r.expression?.trim()||r.quote;
    const related=(field)=>v[field]&&locations(field).includes(loc);
    const scope=r.scope||'unknown';
    if(paper.reference(r)){refs.push({d,r,i});return;}
    if(topic==='ordering'){
      if(needed.has(base))return;
      needed.add(base);
      const increasing=/non[- ]?decreasing|ascending order|非递减|升序/i.test(q);
      const formula=increasing?'sᵢ ≥ sᵢ₊₁':'sᵢ ≤ sᵢ₊₁',text=increasing?'sᵢ ≤ sᵢ₊₁':'sᵢ ≥ sᵢ₊₁';
      const choice=resolution[base];
      if(choice==='formula'||choice==='text')add('model',L('速度编号满足 ','Processor speeds satisfy ')+(choice==='formula'?formula:text)+L('。','.'),[loc]);
      issues.push({kind:'ordering',group:'model',key:base,choice,formula,text,loc,
        body:L('速度排序的文字与公式相反。','The speed order differs between text and formula.')});return;
    }
    if(/often (?:modeled|modelled)|commonly (?:modeled|modelled)|通常建模/i.test(q)&&a==='independence'){
      refs.push({d,r,i,kind:'background'});return;
    }
    if(resolution[key]==='exclude')return;
    const match=r.match,field=match?.field;
    const group=field?groupOf(field):r.category==='assumptions'||a==='parallelism'||topic==='assumptions'?'assumptions':
      r.category==='rules'||['scheduler','dispatch','otherRules'].includes(topic)?'rules':'model';
    const fullyPreemptive=field==='preemption'&&match.value==='preempt.full@1'&&
      /^the job is executing\.?$/i.test(r.guard)&&!r.trigger&&!r.duration&&
      /^the job may be interrupted\.?$/i.test(r.effect)&&/any executing job may be interrupted at any instant/i.test(q);
    if(field&&scope==='system'&&v[field]===match.value&&(!r.guard||field==='work'||fullyPreemptive)){
      const line=parts[group].find(x=>x.body===known[field]);
      if(line&&!line.locations.includes(loc))line.locations.push(loc);
      return;
    }
    if(field&&scope==='system'&&(v[field]&&v[field]!==match.value||!v[field]&&m.conflicts?.includes(field))){
      const choiceKey=d.id+'/'+m.document+'/choice/'+field+'/'+(v[field]||'open')+'/'+match.value;
      if(resolution[choiceKey]!=='keep'&&!issues.some(x=>x.key===choiceKey))issues.push({kind:'choice',field,group,loc,key:choiceKey,body:L('原文与当前选择不一致。','The source differs from the current selection. ')+e});
      return;
    }
    if(scope==='unknown'){
      if(!['model','rules','assumptions'].includes(resolution[key])){
        issues.push({kind:'scope',group,key,loc,body:e});return;
      }
      add(resolution[key],e,[loc],key);return;
    }
    // Fold only recognized equivalents. Local protocol conditions keep their scope.
    if(related('rate')&&['uniformity','platform','speed'].includes(r.facet)||
       related('pairing')&&topic==='dispatch'||related('coreUse')&&topic==='dispatch')return;
    if(v.rate==='uniform@1'&&scope==='system'&&['work','speed','cores'].includes(r.facet)&&
      /uniform multiprocessor/i.test(q)&&/t\s*×\s*s|m\s*≥\s*1/i.test(q)){
      const rate=parts.model.find(x=>x.body===known.rate);if(rate&&!rate.locations.includes(loc))rate.locations.push(loc);
      return;
    }
    if(task&&scope==='system'&&(
       windowBound&&['completion','parameters'].includes(r.facet)&&/arrival time.*deadline/i.test(q)||
       finite&&v.arrival==='arrive.sporadic@1'&&r.facet==='composition'&&/finite collection of sporadic tasks/i.test(e)||
       r.facet==='parameters'&&/C\s*[ᵢi]/.test(q)||
       r.facet==='work'&&/at most C/i.test(e)||
       r.facet==='deadline'&&/absolute deadline.*after/i.test(e)||
       r.facet==='scheduling_window'&&/interval of length D/i.test(e))){
      const row=parts.model.find(x=>x.body.includes('τᵢ ='))||parts.model[0];
      if(!row.locations.includes(loc))row.locations.push(loc);return;
    }
    if(v.arrival==='arrive.sporadic@1'&&r.facet==='composition'&&/finite collection of sporadic tasks/i.test(e)){
      add('model',L('任务集有限。','The task set is finite.'),[loc],key);return;
    }
    if(v.coreUse==='fastest@1'&&/^underload_(dispatch|idling)$/.test(r.facet)&&/fewer active jobs than processors/i.test(q)&&/fastest|slowest/i.test(e))return;
    if(v.policy==='policy.edf@1'&&['priority_assignment','dispatch'].includes(r.facet)&&/assign a priority to each job awaiting execution|favor for execution the jobs with the greatest priorities/i.test(e))return;
    if(/^(initial_placement|migration_on_resumption|migration)$/.test(r.facet)&&scope==='system'&&/begin execution on any processor.*resume execution on the same processor.*different processor/i.test(q)){
      add('assumptions',L('作业可以在任意核上开始执行，抢占后可在原核或其他核上恢复。','Jobs can start on any processor and resume on the same or a different processor after preemption.'),[loc],key);return;
    }
    if(r.facet==='resumption'&&/no cost or penalty/i.test(q)&&/no cost|zero cost/i.test(e)&&scope==='system'){
      add('assumptions',L('恢复执行无额外开销。','Resuming a preempted job has no extra cost.'),[loc],key);return;
    }
    if(r.facet==='parallelism'&&/at most one processor/i.test(q)&&scope==='system'){
      add('assumptions',L('同一作业在任一时刻最多占用一个处理器。','A job runs on at most one processor at a time.'),[loc],key);return;
    }
    if(scope==='local'||r.guard||r.trigger||r.duration||r.effect){
      const qualifier=[scope==='local'&&(r.appliesTo||L('局部条件','Local condition')),r.trigger,r.guard,r.duration,r.effect].filter(x=>x&&!e.includes(x));
      add(group,[...new Set(qualifier),e].join(' · '),[loc],key,JSON.stringify([scope,r.subject,r.appliesTo,r.guard,r.trigger,r.duration,r.effect]));
    }else add(group,e,[loc],key,scope);
  };
  for(const {d,r,i} of all)if(Array.isArray(r.anchor))extra(d,r,i);
  for(const e of notes.entries){
    if(e.inputSelection||!['model','scheduler','global','unscoped'].includes(e.type))continue;
    const group=e.type==='model'?'model':e.type==='scheduler'?'rules':'assumptions';
    if(e.type==='unscoped'||e.conflict){
      issues.push({kind:'entry',group,entry:e.id,body:e.body+(e.note?' · '+e.note:'')});continue;
    }
    const id=JSON.stringify([group,e.body.trim(),e.note||'']);
    if(sourceKeys.has(id))continue;
    sourceKeys.add(id);
    parts[group].push({body:e.body,entry:e,locations:e.sources||[],ids:[]});
  }
  if(meta)for(const body of ui.conditions(v,meta.simple||[])){
    if(v.template&&/模板|template/i.test(body))continue;
    const rules=/处理器分配|assignment/.test(body);
    issues.push({group:rules?'rules':'assumptions',kind:'guide',field:rules?'coreUse':'activeSet',body});
  }
  return {parts,issues,refs,...analysisSources(drafts,refs)};
}
function effective(notes,model){
  const rows=notes.entries.filter(e=>!e.inputSelection&&!e.conflict);
  for(const [key,type] of Object.entries(fields)){
    const content=model.parts[key].filter(x=>!x.entry&&x.body);
    if(!content.length)continue;
    rows.push({id:'generated-'+key,type,body:content.map(x=>x.body).join(' '),sources:[...new Set(content.flatMap(x=>x.locations))],
      targets:[],title:'',language:'',note:'',checked:false,prepared:key});
  }
  return rows;
}
const api={compose,effective,fields,groupOf,analysisSources};
if(browser)window.AutoVISAPreparation=api;else module.exports=api;
})();
