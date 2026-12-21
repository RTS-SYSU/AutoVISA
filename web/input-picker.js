/* One editor transaction. The server replays all selections against the current catalogue. */
(function(){
'use strict';
  const paper=typeof module!=='undefined'&&module.exports?require('./paper-model.js'):window.AutoVISAPaperModel;
  const template=(c,v)=>Object.hasOwn(c.templates,v.template)?c.templates[v.template]:{};
  const fits=(row,v)=>Object.entries(row).every(([k,x])=>!(k in v)||x===v[k]);
  // Optional overlay keeps the existing catalogue and old paper anchors replayable.
  function catalogue(data){
    const c=data.extended,g=data.guidance;
    const base={...c,revision:data.revision??0};
    if(g?.format!=='av.guidance/1')return base;
    return {...base,guidance:g,axes:{...c.axes,...g.axes}};
  }
  function guidedFacts(d,mir=d.semanticDraft){
    if(mir?.suppressed||mir?.lookup!=='ready'||mir.format!=='av.project-mir/1'||!Array.isArray(mir.claims)||!Array.isArray(d.units))return [];
    const text=d.units.join('\n'),facts=[],seen=new Set();
    for(const r of mir.claims){
      if(r.scope!=='system'||!Array.isArray(r.anchor)||!wholeSentence(text,...r.anchor,r.quote))continue;
      const q=paper.clean(r.quote).toLowerCase(),loc=d.id+':'+r.anchor.join(':');
      if(/\b(?:not|no longer|instead|experiment|example|baseline|comparison|theorem|lemma|except|unless|some|may|might|unrelated|dynamic|variable|assuming|if|alternative|different policy|variant)\b|试验|基线|并非|不采用|例如/.test(q))continue;
      const add=(field,value)=>{
        if(seen.has(field+loc))return;
        seen.add(field+loc);
        facts.push({field,value,loc,quote:r.quote,scope:'system_and_all_tasks',
          entry:'guided:'+mir.document+':'+loc+':'+field,rule:'guided-paper/1',
          release:mir.matchRevision??mir.publication.revision,catalog:mir.catalog});
      };
      if(/^(uniformity|platform|processor|speed|machine|processor_model|platform_model)$/.test(r.facet)&&
         /\buniform multiprocessors?\b/.test(q)&&
         /only difference.*rate at which they can execute work|(?:we (?:consider|use|assume)|system (?:runs on|uses)) (?:an? )?uniform multiprocessor\b/.test(q)&&
         !/\b(?:or|compared|other|time.varying)\b/.test(q.replace('speed or computing capacity','speed')))add('rate','uniform@1');
      // A system-wide rule may include an explicit underload guard. Never lift
      // a local extraction alone. The guard is part of fastest@1 itself.
      if(r.category!=='rules'||!['processor_assignment','work_conservation','core_assignment','underload_dispatch','dispatch','placement'].includes(r.facet))continue;
      if(/\b(?:greater|higher)[- ]priority jobs (?:execute|run) on (?:the )?faster (?:processors|cores)\b/.test(q)
        &&!r.guard&&!/\b(?:only|provided|outside|during|except|or)\b/.test(q))add('pairing','faster@1');
      if(/\bwhen there are fewer active jobs than processors,? (?:the )?jobs (?:execute|run) on (?:the )?fastest processors\b/.test(q)
        &&!r.guard&&!/\b(?:only|provided|outside|during|or)\b/.test(q))add('coreUse','fastest@1');
    }
    return facts.some(f=>f.field==='rate')?facts:[];
  }
  function currentPacket(s,c){
    return !!s&&s.catalog===c.id&&s.scope==='system_and_all_tasks'&&
      (s.format==='av.selection/2'&&!s.values?.rate||
       s.format==='av.selection/3'&&s.capabilities===c.guidance?.id&&!!s.values?.rate)&&supports(c,s.values);
  }
  function supports(c,v){
    if(!v||typeof v!=='object'||Array.isArray(v))return false;
    if(!Object.keys(v).every(k=>k==='cores'?Number.isSafeInteger(v[k])&&v[k]>0:
        Object.hasOwn(c.axes,k)&&c.axes[k].includes(v[k])))return false;
    const spec=c.guidance;
    if(spec?.exclusive.some(pair=>pair.every(k=>k in v))||
       Object.entries(spec?.requires||{}).some(([k,req])=>k in v&&Object.entries(req).some(([dep,x])=>v[dep]!==x)))return false;
    const fixed=template(c,v);
    if(!fits(fixed,v))return false;
    const effective={...v,...fixed};
    if(v.assumption&&Object.hasOwn(c.profiles,v.assumption)){
      if(v.body&&v.body!=='body.job@1')return false;
      effective.body='body.job@1';
      if(c.profiles[v.assumption]>0){
        if(v.suspension==='none')return false;
        effective.suspension='allowed';
      }
    }
    return c.supports.some(row=>fits(row,effective));
  }
  function valuesFor(c,v,k){
    return c.axes[k].filter(x=>supports(c,{...v,[k]:x}));
  }
  // A literal, deliberately small language. Only complete, source-anchored
  // sentences can suggest values. The extracted Markdown is never executable.
  const sentences=[
    [/^(?:all tasks in the system are sporadic|系统中所有任务均为偶发任务)$/i,{arrival:'arrive.sporadic@1'}],
    [/^(?:all tasks in the system are periodic|系统中所有任务均为周期任务)$/i,{arrival:'arrive.periodic@1'}],
    [/^(?:all tasks in the system are dag tasks|系统中所有任务均为 DAG 任务)$/i,{body:'body.dag@1'}],
    [/^(?:all tasks in the system have implicit deadlines|系统中所有任务均采用隐式截止期)$/i,{deadline:'implicit'}],
    [/^(?:all tasks in the system have constrained deadlines|系统中所有任务均采用受限截止期)$/i,{deadline:'constrained'}],
    [/^(?:the system uses (?:global )?edf(?: scheduling)?|系统采用(?:全局)?\s*EDF\s*调度)$/i,{policy:'policy.edf@1'}],
    [/^(?:the system uses (?:global )?fixed[- ]priority scheduling|系统采用(?:全局)?固定优先级调度)$/i,{policy:'policy.fp@1'}],
    [/^(?:the system uses fully preemptive (?:global )?edf(?: scheduling)?|系统采用完全抢占式(?:全局)?\s*EDF\s*调度)$/i,
      {policy:'policy.edf@1',preemption:'preempt.full@1'}],
    [/^(?:no task in the system self-suspends|系统中所有任务均无自挂起)$/i,{suspension:'none'}],
    [/^(?:no task in the system uses mutexes|系统中所有任务均不使用互斥锁)$/i,{sharing:'none'}],
    [/^(?:the system has a single processor|系统仅有一个处理器)$/i,{cores:1}]
  ];
  function literal(quote){
    const s=quote.trim().replace(/\s+/g,' ').replace(/[.。]$/,'');
    const m=s.match(/^(?:the system has ([1-9]\d{0,5}) processors|系统有\s*([1-9]\d{0,5})\s*个处理器)$/i);
    return m?{cores:Number(m[1]||m[2])}:sentences.find(([re])=>re.test(s))?.[1]||{};
  }
  function paperText(body,requested='auto'){
    const rows=[];
    for(const line of body.trim().split(/\r?\n/)){
      if(!line.trim())continue;
      const parts=line.split(/(?<=[.。])(?:\s+|(?=[\u3400-\u9fff]))/);
      for(const part of parts){
        const raw=part.trim();if(!raw)continue;
        const s=raw.replace(/[.。]$/,'').trim();
        const change=s.match(/^(?:switch(?: the policy)? to|change (?:the )?(?:scheduler|policy) to|改用|改为|将调度策略改为)\s*(EDF|FP|fixed[- ]priority|固定优先级)(?: scheduling|调度)?$/i);
        let values=literal(s);
        if(change)values={policy:/^edf$/i.test(change[1])?'policy.edf@1':'policy.fp@1'};
        else if(/^(?:(?:global )?EDF(?: scheduling)?|最早截止期优先|(?:全局)?\s*EDF(?:\s*调度)?)$/i.test(s))values={policy:'policy.edf@1'};
        else if(/^(?:FP|fixed[- ]priority(?: scheduling)?|固定优先级调度)$/i.test(s))values={policy:'policy.fp@1'};
        else if(/^(?:sporadic tasks|偶发任务)$/i.test(s))values={arrival:'arrive.sporadic@1'};
        else if(/^(?:periodic tasks|周期任务)$/i.test(s))values={arrival:'arrive.periodic@1'};
        else if(/^(?:uniform multiprocessor|异速多处理器)$/i.test(s))values={rate:'uniform@1'};
        else if(/^(?:fully preemptive|完全抢占)$/i.test(s))values={preemption:'preempt.full@1'};
        // "Global" is stronger than priority alone. Retain its placement semantics.
        const global=/\bglobal\b|全局/.test(s.toLowerCase())&&values.policy;
        const named=s.match(/^(?:we (?:use|consider)|the system (?:has|uses)) (?:a )?([1-9]\d{0,4})[- ](?:core|processor)(?: system| platform|s)?$/i)||
          s.match(/^([1-9]\d{0,4})\s*(?:核|个处理器)(?:系统|平台)?$/);
        if(named)values={cores:Number(named[1])};
        const type=requested!=='auto'?requested:values.policy||values.preemption||/^(?:scheduling|rules?|调度规则|调度策略)\b/i.test(s)?'scheduler':
          values.sharing||values.suspension||/^(?:we assume|assume|assumptions?\b|假设|不考虑|忽略|每个作业最多)/i.test(s)?'global':'model';
        rows.push({raw,values,replace:!!change,type,global:!!global});
      }
    }
    return rows;
  }
  // A suggestion needs both a registered choice and a literal cue in the source.
  // Cue checks are deliberately conservative. Free-form ambiguity stays editable.
  const cues=[
    ['arrive.sporadic@1','arrival',/\bsporadic\b|偶发/i],
    ['arrive.periodic@1','arrival',/\bperiodic\b|周期任务/i],
    ['body.dag@1','body',/\bDAGs?\b|directed acyclic graph|有向无环图/i],
    ['body.job@1','body',/\bsequential (?:jobs?|tasks?)\b|串行作业/i],
    ['policy.edf@1','policy',/\bEDF\b|earliest[ -]deadline[ -]first|最早截止期优先/i],
    ['policy.fp@1','policy',/\bfixed[ -]priority\b|\bFP\b|固定优先级/i],
    ['preempt.full@1','preemption',/\bfully[ -]preempti(?:ve|ble)\b|完全抢占/i],
    ['deadline.implicit','deadline',/\bimplicit[ -]deadlines?\b|隐式截止期|D(?:_i)?\s*=\s*T(?:_i)?\b/i,'implicit'],
    ['deadline.constrained','deadline',/\bconstrained[ -]deadlines?\b|受限截止期|D(?:_i)?\s*(?:≤|\\leq?)\s*T(?:_i)?\b/i,'constrained'],
    ['suspension.none','suspension',/\b(?:no|without) self[ -]suspensions?\b|无自挂起/i,'none'],
    ['suspension.allowed','suspension',/\b(?:may|can) self[ -]suspend\b|允许自挂起/i,'allowed'],
    ['sharing.none','sharing',/\b(?:no|without) (?:mutexes|locks)\b|无互斥锁/i,'none'],
    ['sharing.allowed','sharing',/\b(?:may|can) (?:use|acquire) (?:mutexes|locks)\b|允许使用互斥锁/i,'allowed']
  ];
  function mapping(quote,ev){
    if(ev?.scope&&ev.scope!=='system')return {};
    const exact={...literal(quote)};
    if(!Array.isArray(ev?.choices)||ev.scope!=='system')return exact;
    if(/\b(?:not|never|unless|if|only when|baseline|theorem|lemma|example|experiment|simulation|alternative|either|instead|subset|some|or|except)\b|定理|引理|实验|基线|仿真|不采用|而非|部分|若|例如|或者/i.test(quote))return {};
    const normalized=quote.replace(/[\${}]/g,'').replace(/\s+/g,' ');
    const matches=cues.filter(([,k,re])=>re.test(normalized));
    for(const [id,key,,value=id] of matches){
      if(ev.choices.includes(id)&&matches.filter(row=>row[1]===key).length===1)exact[key]=value;
    }
    return exact;
  }
  function wholeSentence(text,a,b,quote){
    if(a<0||b>text.length||text.slice(a,b)!==quote)return false;
    const before=text.slice(0,a).trimEnd(),after=text.slice(b).trimStart();
    if(before&&!/[.。!?！？][)"”’]?$/.test(before)||after&&!/[.。][)"”’]?$/.test(quote.trim())&&!/^[.。]/.test(after))return false;
    return !/theorem|lemma|baseline|example|experiment|simulation|case study|定理|引理|实验|示例|对比|基线|仿真/i.test(before.slice(-250));
  }
  // Match one axis only. A literal occurrence of an unfamiliar lock
  // discipline cannot select a CPU scheduler or a whole model template.
  function matchClaim(c,row,text){
    const {scope,anchor}=row,field=paper.axis(row),quote=paper.clean(row.quote);
    if(scope!=='system'||!Array.isArray(anchor)||!wholeSentence(text,...anchor,row.quote)||field==='template'||
       field!=='cores'&&!Object.hasOwn(c.axes,field))return null;
    const direct=paper.direct(field,row);
    if(direct&&supports(c,{[field]:direct}))return {field,value:direct};
    if(/\b(?:not|never|unless|if|only when|baseline|theorem|lemma|example|experiment|simulation|alternative|either|instead|subset|some|or|except|previous work|compared|rather than|unlike|variant)\b|定理|引理|实验|基线|仿真|不采用|而非|部分|若|例如|或者|相比/i.test(quote))return null;
    if(/\b(?:cannot|neither|nor|non[- ](?:periodic|preemptive)|doesn['’]t|no longer)\b|非周期|不允许|禁止/i.test(quote))return null;
    if(!['sharing','suspension'].includes(field)&&/\b(?:no|without)\b/i.test(quote))return null;
    if(field==='policy'&&/\b(?:feasible|schedulable|schedulability|response time|analysis|bound)\b/i.test(quote))return null;
    const values=new Set();
    const simple=mapping(quote,{scope,choices:cues.filter(x=>x[1]===field).map(x=>x[0])});
    if(Object.hasOwn(simple,field))values.add(simple[field]);
    if(field==='sharing'&&/\b(?:tasks|jobs) (?:share|access|use|acquire) (?:a |the )?(?:global |shared )?(?:mutex(?:es)?|locks?)\b|任务(?:共享|使用)全局互斥锁/i.test(quote))values.add('allowed');
    if(field==='deadline'&&/\barbitrary (?:relative )?deadlines?\b|任意相对截止期/i.test(quote))values.add('arbitrary');
    if(field==='unit'){
      if(/(?:one (?:tick|slot) (?:is|lasts) (?:1 |one )(?:ms|millisecond)\b|每时隙为1毫秒)/i.test(quote))values.add('ms');
      if(/(?:one (?:tick|slot) (?:is|lasts) (?:1 |one )(?:us|microsecond)\b|每时隙为1微秒)/i.test(quote))values.add('us');
    }
    // For managed extensions require the exact, versioned identifier in
    // the source. Similar display names never authorize an automatic match.
    for(const id of c.axes[field]||[])if(id.includes('@')&&quote.split(/[^a-zA-Z0-9_@.-]+/).some(t=>t.replace(/\.$/,'')===id))values.add(id);
    if(values.size!==1)return null;
    const [value]=values;
    return supports(c,{[field]:value})?{field,value}:null;
  }
  function matchRows(c,rows,text){
    const next=rows.map(r=>({...r,match:c?matchClaim(c,r,text):null}));
    // A generic explanation of priority assignment is not a competing
    // policy. Block alternatives with positive evidence of a different value.
    for(const r of next){
      if(!r.match)continue;
      const {field,value}=r.match;
      const different=next.some(x=>{
        if(x.match||x.scope!=='system'||paper.axis(x)!==field||paper.reference(x))return false;
        const expr=paper.clean(x.expression);
        return cues.some(([id,key,re,v=id])=>field===key&&re.test(expr)&&v!==value)||
          /\b(?:instead|alternative|non.preemptive|nonpreemptive|other policy|arbitrary deadlines?)\b/i.test(expr);
      });
      if(different)r.match=null;
    }
    return next;
  }
  function candidateFacts(d,mir=d.semanticDraft){
    if(mir?.suppressed||mir?.format!=='av.project-mir/1'||!Array.isArray(mir.claims)||!Array.isArray(d.units))return [];
    const text=d.units.join('\n');
    return mir.claims.flatMap(row=>{
      if(!row.match||row.scope!=='system'||paper.axis(row)!==row.match.field&&row.facet!==row.match.field||!Array.isArray(row.anchor)||
         !wholeSentence(text,...row.anchor,row.quote))return [];
      const loc=d.id+':'+row.anchor.join(':');
      return [{field:row.match.field,value:row.match.value,entry:'mir:'+mir.document+':'+loc+':'+row.facet,
        loc,quote:row.quote,scope:'system_and_all_tasks',rule:'paper-model/1',release:mir.matchRevision??mir.publication.revision,catalog:mir.catalog}];
    });
  }
  function sourceFacts(entries,docs){
    const facts=[],texts=new Map();
    for(const e of entries){
      if(e.prepared||!['model','scheduler','global','unscoped'].includes(e.type)||e.inputSelection||e.sourceEdited||e.targets?.length||e.note)continue;
      const ev=e.paperEvidence;
      if(ev&&(ev.changed||ev.body!==e.body||ev.type!==e.type))continue;
      // A contribution-level citation can refer to a different passage.
      // Only the primary statement citation is eligible for a proposal.
      const loc=e.sources?.[0];
      if(!loc||(!ev&&e.sources.length!==1))continue;
      const [id,start,end]=loc.split(':'),d=docs.find(x=>x.id===id);
      if(!d||!Array.isArray(d.units))continue;
      const a=Number(start),b=Number(end);
      if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||a>=b||b-a>2400)continue;
      if(!texts.has(id))texts.set(id,d.units.join('\n'));
      const text=texts.get(id),quote=text.slice(a,b);
      if(b>text.length||!(ev?ev.quote===quote&&ev.loc===loc:quote.trim()===e.body.trim()))continue;
      if(!wholeSentence(text,a,b,quote))continue;
      for(const [field,value] of Object.entries(mapping(quote,ev))){
        facts.push({field,value,entry:e.id,loc,quote,scope:'system_and_all_tasks',rule:ev?.scope?'verified-cue/1':'literal/1',release:ev?.release??null});
      }
    }
    return facts.concat(docs.flatMap(d=>candidateFacts(d).concat(guidedFacts(d))));
  }
  function proposals(c,current,facts){
    const groups=new Map(),known={...current,...template(c,current)};
    for(const f of facts){
      if(!groups.has(f.field))groups.set(f.field,new Map());
      const values=groups.get(f.field);
      if(!values.has(f.value))values.set(f.value,[]);
      values.get(f.value).push(f);
    }
    const added={},conflicts=[];
    // Providers and source order can vary. Always resolve prerequisites first.
    const rank=k=>Object.keys(c.guidance?.requires[k]||{}).length;
    for(const [k,values] of [...groups].sort(([a],[b])=>rank(a)-rank(b))){
      if(c.guidance?.requires[k]&&!Object.entries(c.guidance.requires[k]).every(([dep,x])=>(current[dep]||added[dep])===x))continue;
      const [value]=values.keys();
      if(values.size!==1||k in known&&known[k]!==value||!supports(c,{...current,...(c.guidance?.requires[k]?added:{}),[k]:value})){
        conflicts.push(k);continue;
      }
      if(!(k in known))added[k]=value;
    }
    if(!supports(c,{...current,...added})){
      // All cross-field restrictions are carried by the support relation,
      // profiles and templates. Keep independent axes (e.g. EDF) even if
      // two proposed axes (e.g. DAG and self-suspension) clash.
      const linked=new Set(['assumption','template',...c.supports.flatMap(row=>Object.keys(row))]);
      const keys=Object.keys(added).filter(k=>linked.has(k));
      const minimal=[];
      const find=(from,subset)=>{
        if(minimal.some(set=>set.every(k=>Object.hasOwn(subset,k))))return;
        if(!supports(c,{...current,...subset})){minimal.push(Object.keys(subset));return;}
        for(let i=from;i<keys.length;i++)find(i+1,{...subset,[keys[i]]:added[keys[i]]});
      };
      find(0,{});
      const clashes=minimal.filter(a=>!minimal.some(b=>b.length<a.length&&b.every(k=>a.includes(k))));
      for(const k of new Set(clashes.flat())){delete added[k];conflicts.push(k);}
      if(!supports(c,{...current,...added}))return {added:{},conflicts:[...conflicts,...Object.keys(added)]};
    }
    return {added,conflicts};
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={paperText,guidedFacts,catalogue,supports,valuesFor,literal,mapping,sourceFacts,proposals,matchClaim,matchRows,candidateFacts};return;}

  async function request(type,selection){
    const init=selection?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(selection)}:{};
    const res=await window.WorkspaceStorage.request('/api/input/'+type,{cache:'no-store',...init});
    if(!res.ok)throw Error(res.status===409?'stale':'unavailable');
    return res.json();
  }


const zh=()=>document.documentElement.lang.toLowerCase().startsWith("zh");
const L=(cn,en)=>zh()?cn:en;
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const ico=name=>'<i aria-hidden="true" data-lucide="'+name+'"></i>';
const graphics=()=>window.lucide?.createIcons({attrs:{width:16,height:16,'stroke-width':1.7}});
const labs={
  model:['系统模型','System model'],rules:['调度规则','Scheduling rules'],assumptions:['假设','Assumptions'],
  activeSet:['活跃作业','Active jobs'],
  'activeReady@1':['只计就绪作业','Ready jobs only'],
  'activePending@1':['计入所有已到达但未完成的作业','All arrived, unfinished jobs'],
  rate:['平台类型','Platform'],coreUse:['核选择','Core selection'],pairing:['作业分配','Job placement'],boundary:['改派时机','Redispatch'],
  'uniform@1':['Uniform · 每核固定速度','Uniform · fixed speed per core'],
  'fastest@1':['负载不足时使用最快的核','Use fastest cores under light load'],
  'anyCore@1':['不按速度限制核选择','No speed preference'],
  'faster@1':['高优先级作业使用更快的核','Faster cores for higher priority'],
  'anyPair@1':['优先级不限制核速配对','No priority-to-speed constraint'],
  'onTick@1':['只在时隙边界改派','At tick boundaries only'],
  'immediate@1':['允许时隙中途完成即改派','Allow immediate redispatch'],
  template:['模型模板','Model template'], cores:['处理器核数','Processors'],unit:['每时隙时长','Duration of one tick'],
  body:['每次释放的执行结构','Execution per release'],arrival:['任务类型','Task type'],deadline:['相对截止期','Relative deadlines'],
  policy:['优先级规则','Priority policy'],preemption:['抢占方式','Preemption'],tie:['同级裁决','Tie-breaking'],
  dispatch:['派发规则','Dispatch'],order:['同任务作业顺序','Job order within a task'],work:['工作守恒','Work conservation'],
  suspension:['自挂起','Self-suspension'],sharing:['互斥锁','Mutexes'],readiness:['就绪条件','Readiness'],
  'global.edf@1':['全局 EDF · 串行作业','Global EDF · sequential jobs'],'global.fp@1':['全局 FP · 串行作业','Global FP · sequential jobs'],'graph.edf@1':['考虑依赖关系的 EDF','EDF with dependencies'],
  'body.job@1':['普通串行作业','Sequential job'],'body.dag@1':['作业图（DAG）','Job graph (DAG)'],
  'arrive.sporadic@1':['偶发任务','Sporadic task'],'arrive.periodic@1':['周期任务','Periodic task'],'arrive.exact@1':['相邻释放等间隔','Exact gaps between observed releases'],
  'policy.fp@1':['固定优先级（FP）','Fixed priority (FP)'],'policy.edf@1':['最早截止期优先（EDF）','Earliest deadline first (EDF)'],
  'preempt.full@1':['完全抢占','Fully preemptive'],'preempt.segment@1':['运行至挂起或完成','Until suspension or completion'],
  'ready.pending@1':['所有待完成作业','All pending jobs'],'ready.head@1':['仅队首未完成作业','Earliest pending jobs'],
  'ready.eligible@1':['全部满足运行条件的单元','All eligible units'],'ready.eligibleHead@1':['队首作业中可运行的单元','Eligible units of the earliest jobs'],
  'tie.any@1':['保留全部同级选择','Any tied job'],'tie.id@1':['按可见作业编号裁决','By visible job and vertex ID'],
  'work.busy@1':['有就绪作业等待时所有核忙','No idle core while ready work waits'],
  'work.maximal@1':['不能再加入可运行单元','Maximal feasible allocation'],'work.optional@1':['允许空闲','Idling permitted'],
  'dispatch.strict@1':['在全部就绪单元中比较','Compare all ready units'],'dispatch.feasible@1':['仅与可替换的单元比较','Compare feasible replacements'],
  'order.serial@1':['早到作业须先完成','Earlier jobs must finish first'],'order.free@1':['不限制先后','No additional order'],
  none:['无','None'],allowed:['允许','Permitted'],ms:['1 毫秒','1 ms'],us:['1 微秒','1 μs'],ticks:['离散时隙','Discrete ticks'],
  implicit:['隐式 · D = T','Implicit · D = T'],constrained:['受限 · D ≤ T','Constrained · D ≤ T'],arbitrary:['任意 · D > 0','Arbitrary · D > 0']
};
const text=k=>labs[k]?L(...labs[k]):String(k);
const groups={
 template:['模板','Template','panels-top-left',['template']],
 model:['系统模型','System model','boxes',['rate','cores','unit','arrival','deadline','body']],
 rules:['调度规则','Scheduling rules','git-branch',['policy','preemption','tie','dispatch','work','order','readiness']],
 assumption:['假设','Assumptions','list-checks',['sharing','suspension','assumption']]
};
const gname=g=>L(...groups[g]);
const byKey=k=>['coreUse','pairing','boundary'].includes(k)?'rules':Object.keys(groups).find(g=>groups[g][3].includes(k))||'assumption';

const explain={
 'uniform@1':['sₚ 只随处理器而定，可同速。留空核数时保留 m ≥ 1。','Speed depends only on the core. Equal speeds are allowed. Leave the count blank for m ≥ 1.'],
 'global.edf@1':['普通串行作业，完全抢占，按截止期排序。','Fully preemptive EDF for sequential jobs.'],
 'global.fp@1':['普通串行作业，按任务固定优先级排序。','Sequential jobs with fixed task priorities.'],
 'graph.edf@1':['按截止期排序，派发时考虑前驱、锁和作业顺序。','EDF with precedence, locks and job order at dispatch.'],
 'arrive.sporadic@1':['相邻释放间隔至少为 Tᵢ。','Successive releases are at least Tᵢ apart.'],
 'arrive.periodic@1':['从给定相位开始，每个周期都释放作业。','One release every period, starting at the given phase.'],
 'arrive.exact@1':['相邻释放间隔为 T，不保证后续一定到达。','Observed releases are T apart. A next release is not required.'],
 'body.job@1':['一次释放对应一个串行执行单元。','One sequential unit per release.'],
 'body.dag@1':['一个作业包含多个有前驱关系的节点。','Vertices of a job obey precedence constraints.'],
 'ready.pending@1':['待完成即可就绪。','Pending implies ready.'],
 'ready.head@1':['同一任务中，严格早到的作业必须已完成。','All earlier jobs of the same task must be complete.'],
 'ready.eligible@1':['前驱已完成、未挂起且能获得所需的锁。','Predecessors completed, not suspended, locks available.'],
 'ready.eligibleHead@1':['还要求同任务先前到达的作业已完成。','In addition, all earlier jobs of that task must be complete.']
};

labs.assumption=['库中假设','Library assumption'];
const buckets={model:['template','rate','cores','unit','arrival','deadline','body'],rules:['policy','coreUse','pairing','preemption','readiness','tie','dispatch','order','work','boundary'],assumptions:['activeSet','sharing','suspension','assumption']};
const presetsFor=(entries,presets)=>new Set(entries.filter(e=>Object.hasOwn(presets,e.inputPreset)&&presets[e.inputPreset].includes(e.body)&&e.type==='global').map(e=>e.inputPreset));
function display(v,names={}){
  if(typeof v==='number')return v+L(' 核',v===1?' core':' cores');
  return names&&Object.hasOwn(names,v)?String(names[v]):text(v);
}
function conditions(v,simple){
  const list=[];
  if(v.rate){
    if(v.cores!==1&&(!v.coreUse||!v.pairing))list.push(L('处理器分配规则尚未指定','Open processor assignment rules'));
    if(v.coreUse==='fastest@1'&&!v.activeSet)list.push(L('哪些作业计入活跃作业？','Which jobs count as active?'));
    if(v.activeSet==='activePending@1'&&v.work==='work.busy@1'&&v.readiness!=='ready.pending@1')list.push(L('核实工作守恒使用的等待集合','Check which jobs count as waiting for work conservation'));
  }
  if(v.template)list.push(L('模板预设同速单位核、空初态、零开销和全局迁移','Template assumes unit-speed cores, an empty initial state, zero overhead and global migration'));
  if(simple.includes(v.readiness)){
    const missing=[!v.body&&L('串行作业','sequential jobs'),!v.suspension&&L('无自挂起','no self-suspension'),!v.sharing&&L('无互斥锁','no mutexes')].filter(Boolean);
    if(missing.length)list.push(L('就绪规则要求','Readiness requires ')+missing.join(L('、',', ')));
  }
  return list;
}
function snapshot(c,v){
  const fixed=template(c,v),full={...v,...fixed};
  return {fixed,names:Object.fromEntries(Object.values(full).filter(x=>Object.hasOwn(c.names,x)).map(x=>[x,c.names[x]])),simple:c.simple};
}
function describe(c,v){
  const full={...v,...template(c,v)};
  const parts=[];
  for(const group in buckets){
    const rows=buckets[group].filter(k=>full[k]).map(k=>text(k)+' · '+display(full[k],c.names));
    if(rows.length)parts.push((group==='rules'?text('rules'):group==='model'?text('model'):text('assumptions'))+' — '+rows.join(L('，',', ')));
  }
  for(const reason of conditions(full,c.simple))parts.push(L('待核实 · ','To verify · ')+reason);
  return L('系统及全部任务','System and all tasks')+'\n'+parts.join('\n');
}
function rows(meta,bucket,inDialog=false){
  const v={...meta.selection.values,...meta.fixed};
  const cells=buckets[bucket].filter(k=>v[k]).map(k=>{
    const key=byKey(k);
    const attr=inDialog?'data-group="'+key+'"':'data-rx="configure-'+key+'"';
    const origin=meta.origins?.[k];
    const what=origin?.mode==='paper'?L('原文','Source'):origin?.mode==='detached'?L('依据已变','Review source'):meta.fixed?.[k]?L('来自模板','Template'):L('已选','Selected');
    const citation=!inDialog&&origin?.sources?.length?[...new Map(origin.sources.map(s=>[s.loc,s])).values()].map(s=>`<button type="button" data-cite="${esc(s.loc)}" class="rx-cite" title="${esc(s.quote)}">${ico('bookmark')}${L('原文','Source')}</button>`).join(''):'';
    const showOrigin=!inDialog&&(!citation||origin.mode!=='paper');
    const value=`<button type="button" class="av-value" ${attr}><span>${esc(text(k))}</span><b>${esc(display(v[k],meta.names))}</b>${showOrigin?'<small>'+what+'</small>':''}</button>`;
    if(!citation)return value;
    return `<div class="av-choice-row">${value}<span class="av-page-links">${citation}</span></div>`;
  });
  if(bucket==='assumptions'){
    for(const item of conditions(v,meta.simple||['ready.head@1','ready.pending@1'])){
      cells.push(`<p class="av-require">${L('待核实','to verify')} · ${esc(item)}</p>`);
    }
  }
  return cells.join('');
}
function reason(c,v,k,x){
  if(k==='template'&&v.rate||k==='rate'&&v.template)return L('当前模板会附带单位核等条件。请先解除模板或清除平台。','Unit-core templates add assumptions. Detach the template or clear the platform first.');
  if(supports(c,{...v,[k]:x}))return '';
  const fixed=template(c,v);
  if(fixed[k])return L('由模板指定。解除绑定后可编辑。','Defined by the template. Detach it to edit.');
  const next={...v,[k]:x}, w={...next,...template(c,next)};
  if(w.body==='body.dag@1'&&c.simple.includes(w.readiness))return L('这条就绪规则不处理 DAG 前驱关系。','This readiness rule does not account for DAG predecessors.');
  if(w.body==='body.dag@1'&&w.suspension==='allowed')return L('当前库尚未覆盖自挂起的 DAG。','This library does not cover suspending DAGs.');
  if(c.simple.includes(w.readiness)){
    if(w.sharing==='allowed')return L('此规则要求无互斥锁。','This rule requires no mutexes.');
    if(w.suspension==='allowed')return L('此规则要求无自挂起。','This rule requires no self-suspension.');
  }
  if(k==='template'){
    const conflict=Object.keys(c.templates[x]).find(a=>v[a]&&v[a]!==c.templates[x][a]);
    if(conflict)return L('请先调整已选的','Change the selected ')+text(conflict);
  }
  return L('与当前任务或附加假设不兼容。','Incompatible with this task or assumption.');
}
const btn=(attr,body,cls='',extra='')=>`<button type="button" ${attr} class="${cls}" ${extra}>${body}</button>`;
function open(host,original,commit,group='template',entries=[],source=[],summaryModel=null){
  if(host.querySelector('dialog.av-picker[open]'))return;
  const d=document.createElement('dialog');
  d.className='rx-dialog av-picker';d.setAttribute('data-i18n-ignore','');d.setAttribute('aria-labelledby','av-picker-title');
  host.append(d);
  const q=s=>d.querySelector(s);
  let suggested={},conflicts=[];
  const adopted=new Set();
  const considered=new Set();
  const applicable=k=>source.filter(f=>f.field===k&&f.value===(template(c,v)[k]||v[k]));
  function evidence(){
    const links=Object.keys(suggested).filter(k=>!considered.has(k)&&v[k]===suggested[k]);
    const problems=conflicts.filter(k=>!considered.has(k));
    const keys=[...links,...problems];
    if(!keys.length)return '';
    const list=keys.map(k=>'<p>'+esc(text(k))+' · '+source.filter(f=>f.field===k).map(f=>
      esc(display(f.value,c.names))+' — '+esc(f.quote)).join('<br>')+'</p>').join('');
    const questions=problems.map(k=>{
      const current=template(c,v)[k]||v[k];
      const opts=[...new Set(source.filter(f=>f.field===k).map(f=>f.value))].filter(x=>x!==current&&supports(c,{...v,[k]:x}));
      return '<div class="av-ask"><strong>'+esc(text(k))+'</strong>'+
        (current?' · '+esc(display(current,c.names)):'')+
        opts.map(x=>btn('data-use-source="'+esc(k)+'" data-next="'+esc(x)+'"',L('用原文的 ','Use ')+esc(display(x,c.names)),'av-text')).join('')+
        btn('data-keep="'+esc(k)+'"',current?L('保留已选','Keep selection'):L('暂不确定','Leave open'),'av-text')+'</div>';
    }).join('');
    return '<div class="av-evidence">'+(links.length?'<p>'+L('按原文预填，应用前请核对范围。','From source passages. Check the scope before applying.')+' '+
      btn('data-skip-source',L('撤销预填','Undo prefill'),'av-text')+'</p>':'')+
      (problems.length?'<p>'+L('保留现有选择，请核对','Current choices kept. Review')+' · '+esc(problems.map(text).join('、'))+'</p>':'')+
      questions+'<details><summary>'+L('查看依据','View evidence')+'</summary>'+list+'</details></div>';
  }
  function origins(){
    return Object.fromEntries(Object.entries({...v,...template(c,v)}).map(([k,value])=>{
      const old=!stale&&original?.origins?.[k],sources=applicable(k);
      let mode=Object.hasOwn(template(c,v),k)?'template':'manual';
      if(adopted.has(k)&&sources.length)mode='paper';
      if(!considered.has(k)&&sources.length&&(suggested[k]===value||old?.value===value&&old.mode==='paper'))mode='paper';
      return [k,{mode,value,sources}];
    }));
  }
  let presets={},given=new Set(),chosen=new Set();
  let c,v={},busy=false,stale=false,refreshRequired=false,loading=true,numeric='',tab=Object.hasOwn(groups,group)?group:'model',summary=false;
  let error='',custom='',scope='',kind='global',adding=false,invalid=false;
  function choice(k,x){
    const fixed=template(c,v),on=(fixed[k]||v[k])===x;
    const why=reason(c,v,k,x);
    const note=why||(Object.hasOwn(explain,x)?L(...explain[x]):'');
    const disabled=!!fixed[k]||!!why;
    const content=`<span class="av-dot"></span><span class="av-label"><strong>${esc(display(x,c.names))}</strong>${note?'<small>'+esc(note)+'</small>':''}</span>${disabled?ico('lock-keyhole'):''}`;
    return btn(`data-field="${k}" data-choice="${esc(x)}"`,content,'av-option',`aria-pressed="${on}" ${disabled?'disabled':''}`);
  }
  function field(k){
    const fixed=template(c,v);
    if(k!=='cores'&&!c.axes[k]?.length)return '';
    const clear=fixed[k]?btn('data-detach',L('解除模板绑定','Detach template'),'av-text'):
      (v[k]||k==='cores'&&numeric)?btn('data-clear="'+k+'"',L('清除','Clear'),'av-text'):'';
    const labels=Object.keys(labs);
    const index=x=>labels.includes(x)?labels.indexOf(x):labels.length;
    const items=k==='cores'?`<div class="av-count">${btn('data-delta="-1"',ico('minus'),'','aria-label="'+L('减少','Fewer')+'"')}<input name="customCores" type="number" min="1" step="1" max="9007199254740991" placeholder="—" value="${esc(numeric)}" aria-label="${text(k)}">${btn('data-delta="1"',ico('plus'),'','aria-label="'+L('增加','More')+'"')}</div>`:
      `<div class="av-options ${['template','readiness','body','arrival','assumption'].includes(k)?'av-list':''}">${[...c.axes[k]].sort((a,b)=>index(a)-index(b)).map(x=>choice(k,x)).join('')}</div>`;
    return `<section class="av-field"><div class="av-key"><h3>${text(k)}</h3>${clear}</div>${items}</section>`;
  }
  function guide(tab){
    if(!v.rate||!c.guidance)return '';
    const question=(key,body)=>{
      const answer=field(key);
      const example='<p class="av-case">'+body+'</p>';
      if(!v[key])return '<div class="av-guide">'+example+answer+'</div>';
      const cited=applicable(key).length>0;
      return '<details class="av-guide"><summary>'+text(key)+' · '+esc(display(v[key]))+
        (cited?' <small>'+L('有原文依据','Source available')+'</small>':'')+'</summary>'+example+answer+'</details>';
    };
    const use=question('coreUse',L('两颗核速度为 3 和 1。只有一个活跃作业时，允许快核空闲吗？','Core speeds are 3 and 1. With one active job, may the fast core stay idle?'));
    const pair=question('pairing',L('两个作业都能执行。高优先级作业一定要分到更快的核吗？','Both jobs can run. Must the higher-priority job get the faster core?'));
    const active=v.coreUse==='fastest@1'?question('activeSet',L('一个作业已释放但正在等锁。判断活跃作业数时，它算在内吗？','A released job is waiting for a lock. Does it count as active when choosing cores?')):'';
    const deferred=question('boundary',L('快核速度为 3，剩余工作为 1。可以在 1/3 个时隙后立刻改派吗？','At speed 3 with 1 unit left, can the next job start after ⅓ of a tick?'));
    if(tab==='assumption')return active&&v.cores!==1?'<div class="av-guidance">'+active+'</div>':'';
    return '<div class="av-guidance">'+(v.cores===1&&!v.coreUse&&!v.pairing?'':use+pair)+
      '<details class="av-later" '+(v.boundary?'open':'')+'><summary>'+L('改派时机','Redispatch timing')+'</summary>'+deferred+'</details></div>';
  }
  function customEntry(){
    const question=L('自定义条目','Custom entry');
    if(!adding)return btn('data-add',ico('plus')+question,'av-text');
    const opts={model:text('model'),scheduler:text('rules'),global:L('全系统假设','System-wide assumption'),unscoped:L('局部假设 · 待核实','Local assumption · review scope')};
    return `<div class="av-extra"><label>${question}<select name="kind">${Object.entries(opts).map(([val,t])=>`<option value="${val}" ${val===kind?'selected':''}>${t}</option>`).join('')}</select></label>
      <label data-scope-row ${kind==='unscoped'?'':'hidden'}>${L('适用范围','Applies to')}<input name="scope" maxlength="128" value="${esc(scope)}" placeholder="${L('例如，仅任务 τ₂','For example, task τ₂ only')}"></label>
      <textarea name="custom" aria-label="${question}" rows="3" maxlength="4000" placeholder="${L('记录原文、条件或数学表达式','Original wording, condition or formula')}">${esc(custom)}</textarea>${btn('data-drop',L('取消添加','Discard entry'),'av-text')}</div>`;
  }
  function options(){
    const help={
      template:L('模板会预填一组规则。也可跳过模板，逐项选择。','Templates supply a set of rules. You can choose individual settings instead.'),
      model:L('仅选择适用于整个系统的条件。可暂时留空。','Choose shared constraints only. Leave unknowns open.'),
      rules:L('从优先级和抢占方式开始，按需补充其他规则。','Start with priority and preemption. Add other rules as needed.'),
      assumption:L('勾选项会加入全系统假设草稿。未选中表示暂不确定。','Selections become draft assumptions for the system. Unchecked conditions remain unspecified.')
    };
    const list=Object.entries(presets).map(([j,pair])=>btn('data-preset="'+esc(j)+'"','<span class="av-box">'+(chosen.has(j)?ico('check'):'')+'</span>'+L(...pair),'av-option','aria-pressed="'+chosen.has(j)+'"')).join('');
    const section=(cn,en,keys)=>'<div class="av-field-set"><h4>'+L(cn,en)+'</h4>'+keys.map(field).join('')+'</div>';
    const body=tab==='model'?section('平台与时间','Platform & time',['rate','cores','unit'])+
      section('任务模型','Task model',['arrival','deadline'])+section('作业与执行','Jobs & execution',['body']):
      tab==='rules'?section('优先级与抢占','Priority & preemption',['policy','preemption','tie'])+
      guide(tab)+section('就绪与派发','Readiness & dispatch',['readiness','order','dispatch','work']):
      (tab==='assumption'?guide(tab):'')+groups[tab][3].map(field).join('');
    return '<h2>'+gname(tab)+'</h2><p>'+help[tab]+'</p>'+body+`
      ${tab==='assumption'?'<section class="av-field"><h3>'+L('常用条件草稿 · 可多选','Draft conditions · select any')+'</h3><div class="av-options av-list">'+list+'</div></section>':''}${customEntry()}`;
  }

  function live(){
    const meta={...snapshot(c,v),selection:{values:v}};
    const parts=Object.keys(buckets).map(k=>{
      let content=rows(meta,k,true);
      for(const x of summaryModel?.parts?.[k]||[]){
        if((x.ids.length||x.entry)&&!x.entry?.inputPreset)content+='<p>'+esc(x.body)+'</p>';
      }
      if(k==='assumptions')for(const j of chosen)content+=`<p>${esc(L(...presets[j]))}</p>`;
      if((k==='model'&&kind==='model'||k==='rules'&&kind==='scheduler'||k==='assumptions'&&['global','unscoped'].includes(kind))&&custom.trim())
        content+=`<p>${esc(custom.slice(0,140))}${custom.length>140?'…':''}</p>`;
      return `<section><h3>${text(k)}</h3>${content||'<p>'+L('暂未填写','Not specified')+'</p>'}</section>`
    });
    q('.av-live').innerHTML=`<h2>${L('当前选择','Current selection')}</h2>${parts.join('')}`;
  }
  function status(){
    const selected=Object.keys(v).length>0;
    const changed=Object.keys(presets).some(j=>given.has(j)!==chosen.has(j));
    const customMissing=adding&&(!custom.trim()||kind==='unscoped'&&!scope.trim());
    const clear=original&&!stale&&c&&!selected;
    if(!loading&&!stale)q('[data-pick-note]').textContent=clear?L('应用后将移除原模型选择，保留手写条目和原文引用。','Applying will remove the previous model selection. Handwritten entries and citations are kept.'):'';
    q('[data-pick-error]').textContent=invalid?L('请输入正整数。','Enter a positive whole number.'):error;
    q('[data-pick-apply]').disabled=busy||!c||refreshRequired||invalid||customMissing||
      (!selected&&!changed&&!custom.trim()&&(!original||stale))||!supports(c,v);
  }
  function render(retain=false){
    const expanded=retain&&q('.av-later')?.open;
    const y=retain?q('.av-middle')?.scrollTop||0:0;
    const right=retain?q('.av-live')?.scrollTop||0:0;
    const title=original?L('模型选择器','Model selector'):L('模型选择器','Model selector');
    const tabs=Object.keys(groups).map(k=>btn('data-group="'+k+'"',ico(groups[k][2])+gname(k),'','aria-pressed="'+(tab===k&&!summary)+'"')).join('');
    const mobile=Object.keys(groups).map(k=>`<option ${tab===k?'selected':''} value="${k}">${gname(k)}</option>`).join('');
    const close=L('关闭','Close');
    d.innerHTML=`<form><header><h2 id="av-picker-title">${ico('sliders-horizontal')}${title}</h2>${btn('data-dismiss',ico('x'),'','aria-label="'+close+'"')}</header>
      <p role="status" data-pick-note>${loading?L('正在读取模型…','Loading models…'):stale?L('库版本已更新。原选择保留在草稿中，重新选择后才会替换。','Library changed. The old selection stays in the draft until replaced.'):''}</p>
      ${c?`<fieldset class="av-pick-body ${summary?'av-peek':''}"><nav aria-label="${title}">${tabs}</nav>
        <div class="av-small-nav"><select name="group" aria-label="${title}">${mobile}</select>${btn('data-summary',summary?L('返回','Back'):L('查看已选','Summary'),'av-text')}</div>
        <div class="av-middle">${evidence()}${options()}</div><aside class="av-live"></aside></fieldset>`:''}
      <p role="alert" data-pick-error></p>
      <footer>${btn('data-reset',L('清空选择','Clear selections'),'av-text',c?'':'hidden')}${btn('data-dismiss',L('取消','Cancel'))}
      <button type="submit" data-pick-apply class="rx-save" disabled>${ico('check')}${L('应用到模型','Apply to model')}</button></footer></form>`;
    if(c){
      if(expanded&&q('.av-later'))q('.av-later').open=true;
      live();q('.av-middle').scrollTop=y;q('.av-live').scrollTop=right;
      q('fieldset').disabled=busy;
    }
    status();graphics();
  }
  function switchTab(next){
    tab=next;summary=false;render();
    const active=q('nav [aria-pressed=true]');
    (active.offsetWidth?active:q('[name=group]')).focus({preventScroll:true});
  }
  d.addEventListener('click',event=>{
    const b=event.target.closest('button');
    if(!b||b.disabled)return;
    if(b.hasAttribute('data-dismiss')){d.close();return;}
    if(!c||busy||b.type==='submit')return;
    const a=b.dataset;
    if(a.field||a.clear)adopted.delete(a.field||a.clear);
    if(a.group){
      if(!invalid)switchTab(a.group);
      else q('[name=customCores]')?.focus();
      return;
    }
    if('summary' in a){summary=!summary;render(true);q('[data-summary]').focus();return;}
    if(a.useSource){
      const field=a.useSource;
      const candidate=source.find(f=>f.field===field&&String(f.value)===a.next);
      if(!candidate||!supports(c,{...v,[field]:candidate.value}))return;
      considered.add(field);adopted.add(field);v[field]=candidate.value;
      if(field==='cores'){numeric=String(v.cores);invalid=false;}
    }else if(a.keep){considered.add(a.keep);}
    else if('skipSource' in a){
      for(const [k,value] of Object.entries(suggested))if(!considered.has(k)&&v[k]===value){delete v[k];considered.add(k);}
      numeric=v.cores?String(v.cores):'';invalid=false;
    }else if('reset' in a){for(const f of source)considered.add(f.field);v={};numeric='';invalid=false;chosen=new Set(given);summary=false;}
    else if('detach' in a){
      for(const [k,x] of Object.entries(template(c,v)))if(Object.hasOwn(c.axes,k))v[k]=x;
      delete v.template;
    }else if('clear' in a){
      considered.add(a.clear);delete v[a.clear];if(a.clear==='cores'){numeric='';invalid=false;}
    }else if(a.field){
      const next={...v,[a.field]:a.choice};
      if(!supports(c,next))return;
      considered.add(a.field);v=next;
    }else if(a.delta){
      considered.add('cores');v.cores=Math.max(1,Math.min(Number.MAX_SAFE_INTEGER,(v.cores||0)+Number(a.delta)));
      numeric=String(v.cores);invalid=false;
    }else if('preset' in a){
      const index=a.preset;if(chosen.has(index))chosen.delete(index);else chosen.add(index);
    }else if('add' in a){
      adding=true;kind=['rules','ready'].includes(tab)?'scheduler':tab==='assumption'?'global':'model';
    }else if('drop' in a){adding=false;custom='';scope='';}
    else return;
    for(const [key,requires] of Object.entries(c.guidance?.requires||{})){
      if(key in v&&Object.entries(requires).some(([dep,x])=>v[dep]!==x)){delete v[key];considered.add(key);}
    }
    error='';render(true);
    if(a.field)q('[data-choice="'+CSS.escape(a.choice)+'"][data-field="'+a.field+'"]')?.focus({preventScroll:true});
    if('preset' in a)q('[data-preset="'+a.preset+'"]').focus({preventScroll:true});
    if('add' in a)q('[name=custom]').focus();
    if(a.delta)q('[data-delta="'+a.delta+'"]').focus({preventScroll:true});
  });
  d.addEventListener('change',event=>{
    if(event.target.name==='group'){
      if(!invalid)switchTab(event.target.value);
      else {event.target.value=tab; q('[name=customCores]')?.focus();}
    }
  });
  d.addEventListener('input',event=>{
    if(!c||busy)return;
    const el=event.target;
    if(el.name==='customCores'){
      considered.add('cores');numeric=el.value;invalid=!el.validity.valid||Boolean(numeric)&&!Number.isSafeInteger(el.valueAsNumber);
      if(numeric&&!invalid)v.cores=el.valueAsNumber;else delete v.cores;
      const panel=q('.av-guidance');if(panel)panel.outerHTML=guide();
    }else if(el.name==='custom')custom=el.value;
    else if(el.name==='kind'){kind=el.value;q('[data-scope-row]').hidden=kind!=='unscoped';}
    else if(el.name==='scope')scope=el.value;
    else return;
    error='';live();status();
  });
  function failed(e){
    if(!d.open)return;
    busy=false;loading=false;refreshRequired=e.message==='stale';
    error=refreshRequired?L('模型库或草稿已变更。请重新打开选择器。','The library or draft changed. Reopen the selector.'):
      L('暂时无法读取或保存模型。请重试或添加条目。','Cannot load or save this model. Try again or add an entry.');
    render(true);
  }
  d.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!c||busy||q('[data-pick-apply]').disabled||!supports(c,v))return;
    busy=true;q('fieldset').disabled=true;q('[data-reset]').disabled=true;status();
    try{
      let result=original&&!stale?{clear:true}:null;
      if(Object.keys(v).length){
        const meta=await checkedSelection(c,v);
        result={body:describe(c,v),meta:{...meta,globalPolicy:original?.globalPolicy===(v.policy||meta.fixed.policy)?original?.globalPolicy:null,origins:origins(),reviewedSources:source.filter(f=>!conflicts.includes(f.field)||considered.has(f.field))}};
      }
      if(!d.open||!host.isConnected)return;
      const notes=Array.from(chosen).filter(j=>!given.has(j)).map(j=>({type:'global',body:L(...presets[j]),inputPreset:j}));
      if(custom.trim())notes.push({type:kind,body:custom.trim(),note:kind==='unscoped'?scope.trim():''});
      if(!commit(result,notes,new Set([...given].filter(j=>!chosen.has(j)))))throw Error('stale');
      d.close();
    }catch(e){failed(e);}
  });
  const language=()=>{if(!busy)render(true);};
  window.addEventListener('autovisa-language-change',language);
  d.onclose=()=>{window.removeEventListener('autovisa-language-change',language);d.remove();};
  render();d.showModal();
  request('choices').then(data=>{
    if(!d.open)return;
    if(!data.extended||data.extended.format!=='av.choices/2'||!data.extended.supports.length)throw Error('catalog');
    c=catalogue(data);presets=c.draft_conditions||{};
    given=presetsFor(entries,presets);chosen=new Set(given);
    if(original){
      const stored=original.selection;
      const old=stored?.format==='av.selection/1'&&stored.catalog===data.id&&supports(data,stored.values);
      const current=currentPacket(stored,c);
      stale=!(old||current)||stored.scope!=='system_and_all_tasks';
      if(!stale)v={...stored.values};
    }
    if(!stale&&source.length){
      source=source.filter(f=>!f.catalog||f.catalog===c.id&&f.release===c.revision);
      const prior=original?.reviewedSources||[];
      const fresh=new Set(source.filter(f=>!prior.some(s=>s.entry===f.entry&&s.loc===f.loc&&s.quote===f.quote)).map(f=>f.field));
      const proposal=proposals(c,v,source.filter(f=>fresh.has(f.field)));
      suggested=proposal.added;conflicts=proposal.conflicts;Object.assign(v,suggested);
    }
    numeric=v.cores?String(v.cores):'';
    loading=false;switchTab(tab);
  }).catch(failed);
}
async function checkedSelection(c,v){
  const selection={format:'av.selection/2',catalog:c.id,scope:'system_and_all_tasks',values:v};
  if(v.rate)Object.assign(selection,{format:'av.selection/3',capabilities:c.guidance.id});
  const data=await request('selection',selection);
  if((data.revision??0)!==c.revision||data.authority!=='candidate_only'||data.selection.catalog!==c.id||
    data.selection.format!==selection.format||data.selection.scope!==selection.scope||
    !fits(v,data.selection.values)||!fits(data.selection.values,v))throw Error('stale');
  if(v.rate&&(data.symbolic?.anchor!==data.anchor||data.selection.capabilities!==c.guidance.id||!data.symbolic))throw Error('stale');
  return {revision:c.revision,selection:data.selection,taskModel:data.taskModel,anchor:data.anchor,
    ...(data.symbolic?{symbolic:data.symbolic}:{}),...snapshot(c,v)};
}
async function autoFill(original,d,mir,other){
  const source=candidateFacts(d,mir).concat(guidedFacts(d,mir));
  if(!source.length)return {conflicts:[]};
  const data=await request('choices');
  const c=catalogue(data);
  if(mir.catalog!==c.id||(mir.matchRevision??mir.publication.revision)!==c.revision)throw Error('stale');
  const saved=original?.selection,current=saved?.values||{};
  if(original&&!currentPacket(saved,c))throw Error('stale');
  const fields=new Set(source.map(f=>f.field));
  const prior=original?.reviewedSources||[];
  const held=new Set(source.filter(f=>!(f.field in current)&&prior.some(p=>p.entry===f.entry&&p.quote===f.quote)).map(f=>f.field));
  const relevant=source.concat(other).filter(f=>fields.has(f.field)&&!held.has(f.field)&&(!f.catalog||f.catalog===c.id&&f.release===c.revision));
  const {added,conflicts}=proposals(c,current,relevant);
  if(!Object.keys(added).length){
    if(!original||original.revision===c.revision)return {conflicts};
    const refreshed=await checkedSelection(c,current);
    if(refreshed.anchor!==original.anchor)throw Error('stale');
    return {conflicts,body:describe(c,current),meta:{...original,...refreshed}};
  }
  const v={...current,...added},meta=await checkedSelection(c,v);
  meta.origins={...original?.origins};
  if(original?.globalPolicy===v.policy)meta.globalPolicy=v.policy;
  for(const [field,value] of Object.entries(added)){
    meta.origins[field]={mode:'paper',value,sources:source.filter(f=>f.field===field&&f.value===value)};
  }
  meta.reviewedSources=prior;
  return {conflicts,body:describe(c,v),meta};
}
async function rematch(d,mir){
  const data=await request('choices'),c=data.extended;
  if(!c||c.format!=='av.choices/2'||mir.catalog!==c.id)throw Error('stale');
  const claims=matchRows(c,mir.claims,d.units.join('\n'));
  // A skill-only release need not invalidate an identical catalog. Preserve
  // the original extraction receipt, and record the new matching revision.
  return {...mir,claims,lookup:'ready',matchVersion:2,matchRevision:data.revision??0,suppressed:false};
}
// Resolve complete statements only. Unrecognized clauses are never discarded.
async function describeText(original,body,requested='auto'){
  const parsed=paperText(body,requested);
  if(!parsed.some(x=>Object.keys(x.values).length))return {rows:parsed};
  const c=catalogue(await request('choices'));
  if(original&&!currentPacket(original.selection,c))throw Error('stale');
  const current=original?.selection.values||{};
  const base={...current};
  for(const row of parsed)if(row.replace)for(const k in row.values){delete base[k];}
  const facts=parsed.flatMap(row=>Object.entries(row.values).map(([field,value])=>({field,value})));
  const {added,conflicts}=proposals(c,base,facts);
  const v={...current,...added},known={...v,...template(c,v)};
  const rows=parsed.filter(row=>!Object.keys(row.values).length||Object.entries(row.values).some(([k,x])=>known[k]!==x));
  if(!supports(c,v))return {rows:parsed,conflicts:facts.map(f=>f.field)};
  const globalPolicy=parsed.find(row=>row.global&&row.values.policy===known.policy)?.values.policy;
  if(!Object.keys(added).length&&!globalPolicy)return {rows,conflicts};
  const meta=await checkedSelection(c,v);
  meta.globalPolicy=globalPolicy||(original?.globalPolicy===known.policy?known.policy:null);
  meta.origins={...original?.origins};
  for(const [field,value] of Object.entries(added))meta.origins[field]={mode:'manual',value,sources:[]};
  meta.reviewedSources=original?.reviewedSources||[];
  return {meta,rows,conflicts};
}
const mathRequest=(selection,evidence,revision)=>request('selection',{format:'av.math-request/1',selection,evidence,revision:revision??0});
window.AutoVISAInput={open,describeText,paperText,conditions,text,byKey,rows,guidedFacts,sourceFacts,autoFill,rematch,display,mathRequest};
})();
