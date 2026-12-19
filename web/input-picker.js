/* Original proof-input editor. The same support table is used at selection and on save. */
(function(){
  'use strict';
  const labels={
    'global.edf@1':['Global EDF','全局 EDF'],
    'global.fp@1':['Global FP','全局固定优先级（FP）'],
    'graph.edf@1':['EDF with dependencies','考虑依赖关系的 EDF'],
    'body.job@1':['Sequential job','普通串行作业'],
    'body.dag@1':['Job graph (DAG)','作业图（DAG）'],
    'arrive.sporadic@1':['Sporadic','偶发任务'],
    'arrive.periodic@1':['Periodic, every release required','周期任务（每周期必到）'],
    'arrive.exact@1':['Exact gaps between observed releases','已到达的相邻作业等距'],
    'policy.fp@1':['Fixed priority (FP)','固定优先级（FP）'],
    'policy.edf@1':['Earliest deadline first (EDF)','最早截止期优先（EDF）'],
    'preempt.full@1':['Fully preemptive','完全抢占'],
    'preempt.segment@1':['Non-preemptive until suspension or completion','运行至挂起或完成'],
    'ready.pending@1':['All pending jobs','所有待完成作业'],
    'ready.head@1':['Earliest pending jobs only','仅队首未完成作业'],
    'ready.eligible@1':['All eligible units','全部未受阻的可执行单元'],
    'ready.eligibleHead@1':['Eligible units of earliest jobs','仅队首作业中未受阻的单元'],
    none:['None','无'],allowed:['Allowed','允许'],
    cores:['Processors','处理器核数'],template:['Model template','模型模板'],
    arrival:['Arrivals','到达方式'],body:['Job structure','作业结构'],
    policy:['Scheduling policy','调度策略'],preemption:['Preemption','抢占方式'],
    readiness:['Ready to run','就绪条件'],suspension:['Self-suspension','自挂起'],
    sharing:['Mutex use','互斥锁'],assumption:['Additional assumption','附加假设']
  };
  const main=['cores','arrival','body','policy'];
  const extra=['preemption','suspension','sharing','readiness','assumption'];
  const fields=['template',...main,...extra];
  const zh=()=>document.documentElement.lang.toLowerCase().startsWith('zh');
  const tr=(en,cn)=>zh()?cn:en;
  function label(k){return Object.hasOwn(labels,k)?tr(...labels[k]):String(k);}
  const template=(c,v)=>Object.hasOwn(c.templates,v.template)?c.templates[v.template]:{};
  const fits=(row,v)=>Object.entries(row).every(([k,x])=>!(k in v)||x===v[k]);
  function supports(c,v){
    if(!v||typeof v!=='object'||Array.isArray(v))return false;
    if(!Object.keys(v).every(k=>k==='cores'?Number.isSafeInteger(v[k])&&v[k]>0:
        Object.hasOwn(c.axes,k)&&c.axes[k].includes(v[k])))return false;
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
  if(typeof module!=='undefined'&&module.exports){module.exports={supports,valuesFor};return;}
  function publicLabel(c,k){
    return c.names?.[k]?c.names[k]+' ('+k+')':label(k);
  }
  function describe(c,v){
    const lead=[];
    const fixed=template(c,v);
    if(v.template)lead.push(publicLabel(c,v.template));
    if(v.cores)lead.push(v.cores+tr(v.cores===1?' processor':' processors',' 核'));
    for(const key of ['policy','preemption','readiness']){
      if(v[key]&&!v.template)lead.push(publicLabel(c,v[key]));
    }
    const group=[];
    if(v.arrival)group.push(publicLabel(c,v.arrival));
    if(v.body)group.push(label(v.body));
    for(const key of ['suspension','sharing']){
      if(v[key])group.push(v[key]==='none'?
        (key==='sharing'?tr('No mutexes','无互斥锁'):tr('No self-suspension','无自挂起')):
        (key==='sharing'?tr('Mutexes permitted','允许互斥锁'):tr('Self-suspension permitted','允许自挂起')));
    }
    if(v.assumption)group.push(publicLabel(c,v.assumption));
    if(group.length)lead.push(tr('All tasks (','全部任务（')+group.join(tr(', ','、'))+tr(')','）'));
    if(c.simple.includes(fixed.readiness||v.readiness)){
      const pending=[];
      if(!v.body)pending.push(tr('sequential jobs','普通串行作业'));
      if(!v.suspension)pending.push(tr('no self-suspension','无自挂起'));
      if(!v.sharing)pending.push(tr('no mutexes','无互斥锁'));
      if(pending.length)lead.push(tr('Rule requires ','规则要求')+pending.join(tr(', ','、'))+tr(' (to verify)','（待核实）'));
    }
    return lead.join(' · ');
  }
  async function request(type,selection){
    const init=selection?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(selection)}:{};
    const res=await window.WorkspaceStorage.request('/api/input/'+type,{cache:'no-store',...init});
    if(!res.ok)throw Error(res.status===409?'stale':'unavailable');
    return res.json();
  }

  function open(host,original,commit){
    if(host.querySelector('dialog.av-picker[open]'))return;
    const dialog=document.createElement('dialog');
    dialog.className='rx-dialog av-picker';
    dialog.setAttribute('data-i18n-ignore','');
    dialog.setAttribute('aria-labelledby','av-picker-title');
    host.append(dialog);
    const choose=(q)=>dialog.querySelector(q);
    const close=()=>dialog.close();
    let values={},catalog=null,busy=false,stale=false,advanced=false;
    function caption(task){
      const map={
        template:tr('Choose settings individually','逐项选择'),
        cores:tr('Not specified','暂不确定')
      };
      return map[task]||tr('Not specified','暂不确定');
    }
    function field(key){
      const el=document.createElement('label');
      if(key==='assumption'&&!catalog.axes.assumption.length)el.hidden=true;
      const title=document.createElement('span');
      title.textContent=label(key);
      const select=document.createElement('select');
      select.name=key;
      select.add(new Option(caption(key),''));
      let opts=key==='cores'?[1,2,3,4,6,8,12,16,24,32,48,64]:[...catalog.axes[key]];
      if(key==='cores'){
        if(values.cores&&!opts.includes(values.cores))opts.push(values.cores);
        opts.sort((a,b)=>a-b);
      }else{
        const order=Object.keys(labels);
        const index=x=>order.includes(x)?order.indexOf(x):order.length;
        opts.sort((a,b)=>index(a)-index(b));
      }
      for(const x of opts)select.add(new Option(publicLabel(catalog,x),x));
      el.append(title,select);
      if(key==='cores'){
        select.add(new Option(tr('Other number…','其他核数…'),'other'));
        const custom=document.createElement('input');
        custom.type='number';custom.min='1';custom.max=String(Number.MAX_SAFE_INTEGER);custom.step='1';
        custom.placeholder=tr('Positive integer','请输入正整数');
        custom.setAttribute('aria-label',tr('Number of processors','处理器数量'));
        custom.name='customCores';custom.hidden=true;
        el.append(custom);
      }
      return el;
    }
    function notice(){
      const effective={...values,...template(catalog,values)};
      const msg=[];
      if(values.template){
        msg.push(tr('The template sets the scheduling policy, preemption and readiness.','模板已指定调度、抢占和就绪规则。'));
      }
      if(catalog.simple.includes(effective.readiness)){
        msg.push(tr('This rule requires ordinary jobs without suspension or locks.','此就绪规则只适用于无自挂起、无锁的普通作业。'));
      }else if(values.body==='body.dag@1'){
        msg.push(tr('DAGs need dependency-aware readiness. This library does not yet support suspending DAGs.','DAG 需考虑前驱是否完成。当前库暂不支持 DAG 自挂起。'));
      }else if(values.suspension==='allowed'||values.sharing==='allowed'){
        msg.push(tr('Only readiness rules that account for blocking are available.','仅可选用能处理阻塞的就绪规则。'));
        if(values.suspension==='allowed')msg.push(tr('Suspending DAGs are not supported yet.','当前库暂不支持 DAG 自挂起。'));
      }else if(!values.template&&(values.policy||values.preemption||values.readiness)){
        msg.push(tr('Only matching templates can be selected.','可选模板须与已选规则一致。'));
      }
      if(stale)msg.unshift(tr('The library changed. Select again to replace the prior choice.','模型库已变更。重新选择并应用后，才会更新原条目。'));
      if(values.assumption&&Object.hasOwn(catalog.profiles,values.assumption))
        msg.push(catalog.profiles[values.assumption]>0?
          tr('These segments require suspension and ordinary jobs.','这个分段条件需要自挂起及普通作业。'):
          tr('These segments require ordinary jobs.','这个分段条件只适用于普通作业。'));
      return msg.join(tr(' ',''));
    }
    function refresh(){
      const fixed=template(catalog,values);
      for(const key of fields){
        const el=choose('select[name='+key+']');
        if(key==='cores')continue;
        const forced=Object.hasOwn(fixed,key);
        el.disabled=forced||busy;
        el.value=fixed[key]||values[key]||'';
        const allowed=valuesFor(catalog,values,key);
        for(const op of el.options)op.disabled=!!op.value&&!allowed.includes(op.value);
      }
      const count=choose('[name=cores]');
      const custom=choose('[name=customCores]');
      custom.hidden=count.value!=='other';
      const invalid=!custom.hidden&&(!custom.checkValidity()||!values.cores);
      choose('[data-pick-note]').textContent=notice();
      choose('[data-pick-apply]').disabled=busy||!Object.keys(values).length||!supports(catalog,values)||invalid;
      choose('[data-pick-error]').textContent=invalid?tr('Use a positive whole number.','请输入正整数。'):'';
    }
    function render(){
      dialog.innerHTML='<form><header><h2 id="av-picker-title"></h2><button type="button" data-dismiss><i data-lucide="x" aria-hidden="true"></i></button></header>'+
        '<div class="av-pick-body"><p role="status" data-pick-state></p><fieldset hidden>'+
        '<div class="av-pick-template"></div><div class="av-pick-grid" data-basic></div>'+
        '<details><summary></summary><div class="av-pick-grid" data-extra></div></details>'+
        '<p role="status" id="av-pick-reason" data-pick-note></p></fieldset>'+
        '<p role="alert" data-pick-error></p></div>'+
        '<footer><button type="button" data-dismiss></button><button type="submit" class="rx-save" data-pick-apply disabled></button></footer></form>';
      choose('h2').textContent=original?tr('Change model','更改模型'):tr('Select model','选择模型');
      choose('[data-dismiss]').setAttribute('aria-label',tr('Close','关闭'));
      window.lucide?.createIcons({attrs:{width:18,height:18,'stroke-width':1.65}});
      choose('footer [data-dismiss]').textContent=tr('Cancel','取消');
      choose('[data-pick-apply]').textContent=original?tr('Update draft','更新草稿'):tr('Add to draft','加入草稿');
      choose('[data-pick-state]').textContent=tr('Loading models…','正在读取模型…');
      if(!catalog)return;
      choose('fieldset').hidden=false;
      choose('[data-pick-state]').textContent=tr('Task settings apply to all tasks. Leave unknown values open.','任务设置适用于全部任务。未明确的内容可留空。');
      choose('.av-pick-template').append(field('template'));
      for(const key of main)choose('[data-basic]').append(field(key));
      for(const key of extra)choose('[data-extra]').append(field(key));
      choose('summary').textContent=catalog.axes.assumption.length?
        tr('Preemption, resources, readiness and assumptions','抢占、资源、就绪与附加假设'):
        tr('Preemption, resources and readiness','抢占、资源与就绪条件');
      choose('details').open=advanced;
      choose('details').ontoggle=()=>{advanced=choose('details').open;};
      choose('[name=cores]').value=String(values.cores||'');
      refresh();
    }
    function failed(e){
      if(!dialog.open)return;
      busy=false;
      choose('fieldset').disabled=false;
      if(catalog)refresh();else choose('[data-pick-state]').textContent='';
      choose('[data-pick-error]').textContent=e.message==='stale'?
        tr('The library changed. Reopen the picker. Your draft is unchanged.','模型库已变更，请重新打开选择器。原稿未修改。'):
        tr('Cannot load or save this model. Retry or use Add entry. Your draft is unchanged.','暂时无法读取或保存模型。请重试或手动添加条目。原稿未修改。');
      if(e.message==='stale')choose('[data-pick-apply]').disabled=true;
    }
    dialog.addEventListener('click',e=>{if(e.target.closest('[data-dismiss]'))close();});
    dialog.addEventListener('input',event=>{
      const el=event.target;
      if(!catalog||busy||!el.matches('select,[name=customCores]'))return;
      const key=el.name==='customCores'?'cores':el.name;
      if(key==='cores'){
        const custom=choose('[name=customCores]');
        const useInput=choose('[name=cores]').value==='other';
        if(el.name==='cores')custom.value='';
        const n=useInput?custom.valueAsNumber:Number(el.value);
        if(Number.isSafeInteger(n)&&n>0)values.cores=n;else delete values.cores;
        refresh();
        if(useInput&&el.name==='cores')custom.focus();
        return;
      }
      const next={...values};
      if(el.value)next[key]=el.value;else delete next[key];
      if(supports(catalog,next))values=next;
      refresh();
    });
    dialog.addEventListener('submit',async event=>{
      event.preventDefault();
      if(!catalog||busy||choose('[data-pick-apply]').disabled||!supports(catalog,values))return;
      busy=true;choose('fieldset').disabled=true;refresh();
      const selection={format:'av.selection/1',catalog:catalog.id,scope:'system_and_all_tasks',values};
      try{
        const data=await request('selection',selection);
        if(!dialog.open||!host.isConnected)return;
        if(data.authority!=='candidate_only'||data.selection.catalog!==catalog.id||
           !fits(data.selection.values,values)||!fits(values,data.selection.values))throw Error('stale');
        const body=describe(catalog,values);
        if(!commit({body,selection:data.selection,anchor:data.anchor}))throw Error('stale');
        close();
      }catch(e){failed(e);}
    });
    const language=()=>{if(!busy&&catalog)render();};
    window.addEventListener('autovisa-language-change',language);
    dialog.onclose=()=>{window.removeEventListener('autovisa-language-change',language);dialog.remove();};
    render();dialog.showModal();
    request('choices').then(c=>{
      if(!dialog.open)return;
      if(c.format!=='av.choices/1'||!c.supports.length)throw Error('no catalog');
      if(original){
        const stored=original.selection;
        stale=stored?.catalog!==c.id||!supports(c,stored.values);
        if(!stale)values={...stored.values};
      }
      catalog=c;advanced=extra.some(k=>values[k]!==undefined);
      render();
      choose('[name=template]').focus({preventScroll:true});
    }).catch(failed);
  }
  window.AutoVISAInput={open};
})();
