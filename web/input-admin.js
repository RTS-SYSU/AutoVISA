/* The developer channel is independent of the normal AutoVISA login and project data. */
(()=>{
  'use strict';
  const $=q=>document.querySelector(q);
  const icon=x=>'<i data-lucide="'+x+'" aria-hidden="true"></i>';
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icons=()=>window.lucide?.createIcons();
  const modules={library:['模型库','library','新增定义'],inspection:['输入检查','file-search',''],skill:['Skills','book-marked','新增 Input 指导'],
    agent:['Agent 配置','bot','新增 Input 配置'],binding:['功能绑定','workflow',''],releases:['发布版本','layers',''],calls:['执行记录','activity',''],account:['账号','users','新增账号'],events:['操作记录','history','']};
  const slots={template:'模型模板',arrival:'任务到达',body:'作业结构',preemption:'抢占方式',readiness:'就绪条件',
    policy:'调度策略',machine:'执行平台',pause:'自挂起',resources:'资源规则',work:'工作守恒',order:'执行顺序',
    dispatch:'派发条件',tie:'同级选择',assumption:'附加假设',inspect:'定义解读',mapping:'映射核对',agent:'执行配置'};
  const states={builtin:'内置',active:'已启用',inactive:'已停用',draft:'草案',deleted:'已删除'};
  const verbs={delete:'删除',restore:'恢复',discard:'撤回草案',publish:'发布版本',create:'保存草案',enable:'启用版本',disable:'停用版本',provision:'新增账号',
               suspend:'暂停登录',resume:'恢复登录',revoke:'结束会话'};
  const messages={confirm_links:'关联已变化，请关闭对话框并重新查看影响范围。',invalid_phase:'请选择当前功能支持的调用范围。',pending_changes:'请先发布或撤回未完成的草案。',restore_first:'请先恢复已删除的条目。',protected_definition:'内置条目保留原始版本，可在替换引用后停用。',duplicate_key:'该标识已经使用，请更换或编辑原条目。',invalid_definition:'请核对必填内容、标识和长度。',skill_order:'同一列表中，每个 Skill 只能添加一次。',registry_size:'指令过长，请缩短后保存。',invalid_code:'口令无效或已使用。请复制启动窗口内最新的一次性口令。',expired_code:'口令已过期。请使用启动窗口中新生成的口令。',
    too_many_attempts:'尝试次数较多，请在一分钟后重试。',expired:'管理会话已失效，请重新登录。',
    stale_accounts:'账号状态已变化，请关闭窗口并刷新。',stale_registry:'库已变化。请关闭窗口，刷新后再操作。',
    stale_record:'条目已变化，请重新载入。',immutable_version:'该版本已存在，请换用新版本号。',
    invalid_json:'请检查表达式和边界样例的 JSON。键不能重复，数值须为精确整数。',required_by_active_record:'仍有启用的配置引用此项。请先解除关联或发布替代配置。',
    missing_dependency:'依赖项不可用。请先启用所需组件或 Skill。',missing_skill:'请为每个上下文选择可用的 Skill。',
    missing_version:'找不到指定版本。',missing_key:'定义字段不完整。',extra_key:'定义包含未支持的字段。',
    example_disagrees:'表达式与预期结果不一致，请检查边界样例。',non_distinguishing_examples:'至少需要两种不同的期望结果。',
    boundary_cases_required:'请提供 2 到 128 个边界样例。',invalid_expression:'不支持该表达式，请核对运算符和变量。',
    extension_sort:'表达式结果类型与槽位不符。',expression_sort:'运算符参数类型不匹配。',
    unversioned_reference:'请填写带版本号的标识，如 custom.rule@1。',custom_name:'自定义标识应以 custom. 开头。',
    account_password:'密码需为 8 至 32 个字符。',account_name:'用户名需为 3 至 32 个字母、数字、下划线或连字符。',
    account_exists:'该用户名已被占用。',first_owner_required:'请先在原工作区注册本地所有者。',
    owner_protected:'不能停用本地所有者。',input_busy:'本地服务繁忙，稍后可重试。',
    public_name:'公开名称限 60 个字。可用中英文、数字、空格和常用标点。',
    registry_capacity:'本地登记库已达到容量限制。',input_runtime_unavailable:'无法连接本地 Python 环境，请检查运行路径。',
    service_unavailable:'登记库暂时不可用，请核对本机目录和读写状态。',request_lost:'连接中断，请先刷新，核对操作是否已保存。'};
  const note=e=>messages[e.message]||('操作未完成。请核对定义和权限。'+(/^[a-z_]{1,60}$/.test(e.message)?'（'+e.message+'）':''));
  const select=(rows,current='')=>rows.map(([v,t])=>'<option value="'+esc(v)+'"'+(current===v?' selected':'')+'>'+esc(t)+'</option>').join('');
  const code=s=>'<code>'+esc(s)+'</code>';
  const facts=rows=>'<dl>'+rows.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>';
  const raw=(obj,title='查看完整定义')=>'<details><summary>'+title+'</summary><pre tabindex="0">'+esc(JSON.stringify(obj,null,2))+'</pre></details>';
  const when=value=>new Date(value).toLocaleString('zh-CN',{hour12:false});
  const stateName=row=>row.kind==='agent'&&row.state==='active'&&row.key===registry?.profile?'当前使用':states[row.state];
  const author=$('#editor');
  let managed=null,ticket='',registry=null,people=null,area='library',key='',shown=[],actor='',busy=false,cycle=0;
  let timer,inspectionTimer,expiresAt=0;
  function message(s,bad=false){$('#message').textContent=s;$('#message').className=bad?'error':'';}
  function clear(text=''){
    clearTimeout(timer);clearTimeout(inspectionTimer);expiresAt=0;
    depth=0;detailToken++;cycle++;ticket='';registry=people=managed=null;shown=[];key='';actor='';busy=false;area='library';
    $('#console').hidden=true;$('#gate').hidden=false;
    if(author.open)author.close();
    for(const id of ['#list','#detail','#filter','#message','#editor'])$(id).replaceChildren();
    $('#query').value='';$('#unlock').reset();$('#denied').textContent=text;
    $('#unlock input').focus();
  }
  async function send(url,body){
    let res;
    try{res=await fetch(url,{method:'POST',headers:{'X-AV-Console':'input','X-AV-Session':ticket,
      'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});}
    catch{throw Error('request_lost');}
    const value=await res.json();
    if(!res.ok){
      if(res.status===401&&url==='/control')clear(messages.expired);
      throw Error(value.error);
    }
    return value;
  }
  const call=(op,data={})=>send('/control',{op,data});
  const nav=Object.entries(modules);
  $('#nav').innerHTML=nav.map(([id,[name,tag]])=>'<button data-tab="'+id+'">'+icon(tag)+name+'</button>').join('');
  $('#jump').innerHTML=select(nav.map(([id,[name]])=>[id,name]));
  function theme(dark){
    document.documentElement.style.colorScheme=dark?'dark':'light';
    $('#theme').innerHTML=icon(dark?'sun':'moon');
    $('#theme').setAttribute('aria-label',dark?'使用浅色':'使用深色');icons();
  }
  theme(matchMedia('(prefers-color-scheme:dark)').matches);
  $('#theme').onclick=()=>theme(document.documentElement.style.colorScheme!=='dark');
  $('#unlock').onsubmit=async e=>{
    e.preventDefault();const btn=$('#unlock button');btn.disabled=true;
    const code=$('#unlock input').value.trim();$('#unlock input').value='';
    try{
      const result=await send('/unlock',{code});ticket=result.ticket;
      expiresAt=Date.now()+result.ttlMs;
      timer=setTimeout(()=>clear(messages.expired),result.ttlMs);
      $('#research').hidden=$('a.mobile-research[href^="/read/"]').hidden=!result.reader;
      for(const a of [$('#researcher'),$('#mobile-reader')]){
        a.hidden=!Number.isInteger(result.workspacePort);
        if(!a.hidden)a.href='http://127.0.0.1:'+result.workspacePort+'/?view=projects';
      }
      $('#gate').hidden=true;$('#console').hidden=false;
      await load();
    }catch(e){clear(note(e));}
    finally{btn.disabled=false;}
  };
  $('#lock').onclick=async()=>{
    const request=call('lock');
    clear();
    try{await request;}catch{$('#denied').textContent='当前页面已清空。连接中断，请关闭资料页并重新登录。';}
  };
  window.addEventListener('pagehide',()=>clear());
  document.addEventListener('visibilitychange',()=>{
    if(ticket&&Date.now()>=expiresAt)clear(messages.expired);
  });
  // URL contains only stable keys. Search text and scroll positions stay in tab history.
  let depth=0,detailToken=0;
  const route=()=>{
    const [section,raw='']=location.hash.slice(1).split('/');
    try{return {section:Object.hasOwn(modules,section)?section:'library',selected:decodeURIComponent(raw)};}
    catch{return {section:'library',selected:''};}
  };
  function rememberLocation(push=false){
    if(!ticket||!registry&&!people)return;
    const hash='#'+area+(key?'/'+encodeURIComponent(key):'');
    const change=push&&hash!==location.hash;
    if(change)depth++;
    const state={depth,query:$('#query').value,filter:$('#filter').value,y:$('#list').scrollTop};
    history[change?'pushState':'replaceState'](state,'',hash);
    $('#back').disabled=depth<1;
    document.title=modules[area][0]+' · AutoVISA';
  }
  function go(next,selected=''){
    rememberLocation();
    display(next,selected);
    rememberLocation(true);
    if((next==='calls'||next==='releases')&&managed){
      const token=detailToken,start=cycle;
      call('ai-inventory').then(value=>{
        if(!ticket||start!==cycle||token!==detailToken||area!==next||author.open)return;
        managed=value;display(next,selected);rememberLocation();
      }).catch(e=>{if(start===cycle)message(note(e),true);});
    }
    if(matchMedia('(max-width:730px)').matches)(selected?$('#detail'):$('#title')).scrollIntoView({block:'start'});
    else window.scrollTo(0,0);
  }
  function restoreLocation(){
    const {section,selected}=route(), state=history.state||{};
    depth=Number.isSafeInteger(state.depth)?state.depth:0;
    display(section,selected,state);rememberLocation();
  }
  window.addEventListener('popstate',()=>{
    if(!ticket)return;
    if(author.open&&!busy)author.close();
    restoreLocation();
  });
  $('#back').onclick=()=>{if(depth)history.back();};
  $('#live-release').onclick=()=>{if(managed)go('releases','R'+managed.revision);};
  function paintRelease(){
    const el=$('#live-release');
    el.hidden=!managed;
    el.textContent=managed?'发布 R'+managed.revision:'';
    // Keep the catalog transaction's own concurrency token. Only a successful
    // manager write or reload may advance it.
  }
  async function syncPublished(){
    const start=cycle;
    const next=await call('ai-inventory');
    if(!ticket||start!==cycle)return false;
    managed=next;paintRelease();return true;
  }
  function releases(){
    if(!managed)return [];
    return [...managed.publications,{revision:0,name:'内置配置',operation:'baseline'}].map(p=>{
      const title=p.operation==='baseline'?p.name:(p.operation==='publish'?managed.operations[p.name]?.name||p.name:p.name);
      return {key:'R'+p.revision,name:'R'+p.revision+' · '+title,state:p.revision===managed.revision?'active':'inactive',
        summary:p.changed?when(p.changed)+' · '+(p.operation==='publish'?'发布 v'+p.version:verbs[p.operation]):'初始版本',p};
    });
  }
  function releaseLink(revision){
    return '<button class="inline" data-kind="releases" data-id="R'+revision+'">R'+revision+icon('chevron-right')+'</button>';
  }
  function renderSnapshot(s,operation=''){
    const items=operation?s.records.filter(x=>x.id===operation):s.records;
    return '<h3>发布 R'+s.revision+' 的功能配置</h3>'+items.map(f=>{
      const names=f.agents.map(a=>esc(a.name)+' v'+a.version).join(' · ');
      const steps=f.stages.map(v=>esc(v.name)+' v'+v.version+(v.scope?' · '+esc(phaseNames[v.scope]):'')).join(' → ');
      return '<details'+(operation?' open':'')+'><summary>'+esc(f.name)+' · v'+f.version+'</summary>'+
        '<p class="sub">'+esc(f.contract)+'</p><p>'+names+'</p><p>'+steps+'</p>'+
        (f.guidance?'<pre>'+esc(f.guidance)+'</pre>':'')+
        f.stages.map(v=>'<details><summary>'+esc(v.name)+' · v'+v.version+'</summary><pre>'+esc(s.plan.skill[v.id].instructions)+'</pre></details>').join('')+
        '<button data-id="'+esc(f.id)+'" data-kind="binding">查看当前绑定</button></details>';
    }).join('')+(!operation?facts([['本机扩展',s.active.map(code).join('、')||'无'],['配置摘要',code(s.fingerprint)]]):'');
  }
  async function showSnap(revision,operation,token,expected){
    const box=$('#snapshot');if(!box)return;
    try{
      const s=await call('ai-inspect',{revision});
      if(!ticket||detailToken!==token||!box.isConnected)return;
      if(expected&&expected!==s.fingerprint){
        box.textContent='此调用使用的发布摘要与现有快照不同。请以上方记录的实际版本为准。';
        return;
      }
      box.innerHTML=renderSnapshot(s,operation);icons();
    }catch(e){if(detailToken===token)box.textContent=note(e);}
  }
  function releaseDetail(r){
    const p=r.p;
    const target=p.kind;
    return '<h2>'+esc(r.name)+'</h2><p class="sub">'+(p.revision===managed.revision?'当前发布':'历史发布')+'</p>'+
      (target?facts([['变更',esc(verbs[p.operation])+' · '+code(p.name)+(p.version?' v'+p.version:'')],
        ['时间',esc(when(p.changed))],['操作人',esc(p.actor)],['理由',esc(p.reason)]])+
        '<div class="actions"><button data-kind="'+esc(target)+'" data-id="'+esc(p.name)+'">进入条目</button></div>':'')+
      '<div id="snapshot">正在加载发布版本…</div>';
  }
  async function load(){
    const attempt=++cycle;
    $('#refresh').disabled=true;message('正在读取本机配置…');
    try{
      const [r,p,m]=await Promise.allSettled([call('inventory'),call('accounts'),call('ai-inventory')]);
      if(!ticket||attempt!==cycle)return;
      managed=m.value||null;registry=r.value||null;people=p.value||null;
      if(managed&&registry&&registry.publication!==managed.revision){
        const fresh=await call('ai-inventory');
        if(!ticket||attempt!==cycle)return;
        managed=fresh;
        if(managed.revision!==registry.publication)registry=await call('inventory');
        if(!ticket||attempt!==cycle)return;
      }
      if(!registry)display('account');else restoreLocation();
      if(!registry||!people||!managed)message(note((r.reason||p.reason||m.reason)),true);
    }finally{$('#refresh').disabled=false;}
  }
  $('#refresh').onclick=()=>{rememberLocation();load().catch(e=>message(note(e),true));};
  const all=()=>[...(registry?.rows||[]).slice().reverse(),...(registry?.builtins||[])];
  function dependencies(r){
    if(!r)return [];
    return all().filter(x=>x.state==='active'&&((x.kind==='agent'&&Object.values(x.spec.skills).includes(r.key))||
        (x.slot==='template'&&x.spec.components.includes(r.key)))).map(x=>x.key);
  }
  function entries(){
    if(area==='account')return (people?.accounts||[]).map(r=>({...r,key:r.id,name:r.username,
      state:r.enabled?'active':'inactive',summary:r.owner?'本地所有者':'普通账号',slot:'account'}));
    if(area==='releases')return releases();
    if(area==='events')return [
      ...(managed?.closed||[]).map(r=>({...r,stream:'ai',revision:'X'+r.seq,operation:'discard',item:managed.history.find(v=>v.seq===r.seq)?.name||''})),
      ...(managed?.released||[]).map(r=>({...r,stream:'ai',item:r.name+' v'+r.version})),
      ...(managed?.history||[]).filter(r=>r.seq).slice(0,100).map(r=>({...r,stream:'ai',revision:'D'+r.seq,operation:'create',item:r.name+' v'+r.version})),
      ...(registry?.events||[]).map(r=>({...r,stream:'registry',item:r.name})),
      ...(people?.history||[]).map(r=>({...r,stream:'account',operation:r.action,item:
        people.accounts.find(a=>a.id===r.member)?.username||r.member}))].sort((a,b)=>Date.parse(b.changed)-Date.parse(a.changed))
      .map(r=>({...r,key:r.stream+'-'+r.revision,name:verbs[r.operation]+' · '+r.item,
        slot:r.stream,summary:when(r.changed)+' · '+r.actor}));
    if(area==='calls'||area==='binding')return managedRows(area);
    if(managed&&['skill','agent'].includes(area))return [...all().filter(r=>r.kind===area&&r.state!=='builtin'),...managedRows(area)];
    const data=all().filter(r=>r.kind===area);
    return data.sort((a,b)=>Number(a.state==='builtin')-Number(b.state==='builtin')||
      Number(b.slot==='template')-Number(a.slot==='template'));
  }
  const heading=r=>r.name||r.key;
  function display(next,selected='',restore=null){
    paintRelease();
    area=next;key=selected;message('');
    for(const item of $('#nav').children){
      if(item.dataset.tab===area)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');
    }
    $('#jump').value=area;
    const [title,,add]=modules[area];
    $('#title').textContent=title;$('#area-name').textContent=title;
    const canCreate=!!managed&&['agent','skill'].includes(area);
    $('#ai-create').hidden=!canCreate;
    $('#ai-create').innerHTML=canCreate?icon('plus')+'新增 '+kindNames[area]:'';
    $('#ai-export').hidden=!managed||area!=='binding';
    $('#create').classList.toggle('primary',!canCreate);
    $('#create').hidden=!add;
    $('#create').disabled=!(area==='account'?people:registry);
    $('#create').innerHTML=icon('plus')+add;
    $('#query').value=restore?.query||'';
    const options=area==='library'?Object.entries(slots).filter(([k])=>!['agent','mapping','inspect'].includes(k)):
      area==='releases'?[['active','当前发布'],['inactive','历史发布']]:area==='calls'?[...new Set((managed?.calls||[]).map(r=>r.summary.status))].map(v=>[v,v]):area==='events'?[['registry','配置'],['account','账号'],['ai','AI 发布']]:Object.entries(states).filter(([k])=>area==='account'?['active','inactive'].includes(k):k==='deleted'?canCreate:k!=='builtin'||!canCreate);
    $('#filter').innerHTML=select([['','全部'],...options]);
    if(canCreate&&selected&&entries().some(r=>r.key===selected&&r.state==='deleted'))$('#filter').value='deleted';
    if(restore?.filter&&Array.from($('#filter').options).some(o=>o.value===restore.filter))$('#filter').value=restore.filter;
    list();if(restore?.y!=null)$('#list').scrollTop=restore.y;icons();
  }
  async function inspectModel(action={}){
    const token=++detailToken;
    const target=$('#detail');
    target.innerHTML='<p role="status">正在读取本机输入…</p>';
    try{
      const result=await call('inspect-model',action);
      if(token!==detailToken||area!=='inspection'||!ticket)return;
      const {packet:p,enabled}=result;
      clearTimeout(inspectionTimer);
      if(enabled)inspectionTimer=setTimeout(()=>{
        if(ticket&&area==='inspection'&&token===detailToken){
          target.replaceChildren();void inspectModel();
        }
      },Math.max(0,result.until-Date.now()+100));
      target.innerHTML='<h2>当前模型</h2><p class="sub">开启后 10 分钟内，切回本机研究者的模型准备页即可同步。仅在内存中保留最近一份输入及引文，停止接收或锁定后台会清除。</p>'+
        '<div class="actions">'+(enabled?'<button data-receive>重新读取</button><button data-stop>停止接收并清除</button>':'<button class="primary" data-start>接收本机模型</button>')+'</div>'+
        (enabled&&!p?'<p>等待输入。请切换到模型准备页，返回此页后点击重新读取。</p>':'');
      target.querySelector('[data-receive]')?.addEventListener('click',()=>inspectModel());
      target.querySelector('[data-start]')?.addEventListener('click',()=>inspectModel({start:true}));
      target.querySelector('[data-stop]')?.addEventListener('click',()=>inspectModel({stop:true}));
      if(!p)return;
      const mir=p.typedMIR;
      const download=(file,obj)=>{
        const link=document.createElement('a');
        link.href=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));
        link.download=file;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
      };
      target.insertAdjacentHTML('beforeend','<h3>'+esc(result.name)+'</h3><p class="sub">'+esc(when(result.received))+' · '+(p.revision!=null?'R'+esc(p.revision)+' · ':'')+'候选输入</p>'+
        '<div class="actions"><button data-export-input>导出模型输入</button></div>'+
        (result.stale?'<p role="alert">模型库已变化或无法重新生成数学表达式。请重新应用模型选择后再检查。</p>':'')+
        '<h3>类型化 MIR</h3>'+(mir?mir.formulas.map(f=>'<details><summary>'+esc(f.title[0])+' · '+esc(f.role)+'</summary><div data-math>'+esc(f.latex)+'</div><pre>'+esc(f.latex)+'</pre>'+
          raw(f.tree,'表达式树')+raw(f.sources,'引文位置')+'</details>').join('')+raw(mir,'完整 MIR'):'<p>当前没有可重放的数学表达式。</p>')+
        (p.analysis?'<h3>分析输入</h3>'+raw(p.analysis.objective||{},'研究者目标'+(p.confirmed?' · 已确认':' · 草稿'))+
          raw(p.analysis.sourceObjectives,'论文目标')+raw(p.analysis.referenceKnowledge,'参考知识 · 不作假设'):'')+
        '<h3>提取与映射</h3>'+raw(p.selection||{},'模型选择')+raw(p.origins||{},'字段来源')+raw(p.decisions||{},'研究者的选择')+
        p.review.map((r,i)=>'<h4>来源 '+(i+1)+'</h4>'+raw(r.claims,'原文声明 · '+r.claims.length)+raw({flags:r.flags,gaps:r.gaps},'冲突与未决项')+
          '<button data-candidate="'+i+'">导出候选</button>').join('')+raw(p.notes,'自定义输入'));
      for(const node of target.querySelectorAll('[data-math]')){
        try{window.katex.render(node.textContent,node,{displayMode:true,output:'mathml',throwOnError:true,trust:false});}
        catch{node.remove();}
      }
      target.querySelector('[data-export-input]').onclick=()=>download('autovisa-input.json',p);
      for(const b of target.querySelectorAll('[data-candidate]'))b.onclick=()=>download('project-model-candidate.json',p.review[Number(b.dataset.candidate)]);
    }catch(e){if(token===detailToken)target.textContent=note(e);}
  }
  function list(){
    const inspecting=area==='inspection';
    $('.workspace').classList.toggle('inspect-mode',inspecting);
    $('.workspace .index').hidden=inspecting;
    if(inspecting){shown=[];key='';$('#list').replaceChildren();void inspectModel();return;}

    const id=$('#filter').value;
    const q=$('#query').value.toLocaleLowerCase().trim();
    shown=entries().filter(r=>(id||r.state!=='deleted')&&(!id||(area==='library'||area==='events'||area==='calls'?r.slot:id==='draft'&&r.draft?'draft':r.state)===id)&&
       [r.name,r.key,r.summary,r.related,r.kind==='skill'&&['scheduling','scheduling-analysis'].includes(r.spec?.extraction)?'Extract from paper':'',slots[r.slot],r.actor,r.reason].join(' ').toLocaleLowerCase().includes(q));
    if(q)shown.sort((a,b)=>Number(b.key.toLocaleLowerCase()===q)-Number(a.key.toLocaleLowerCase()===q));
    const selected=shown.find(r=>r.key===key)||shown[0];
    key=selected?.key||'';
    $('#list').innerHTML=shown.map((r,i)=>'<button data-index="'+i+'"'+(r===selected?' aria-current="true"':'')+
      '><strong>'+esc(heading(r))+'</strong><em data-state="'+esc(r.state)+'">'+esc(r.state?stateName(r):'')+
      '</em><small>'+esc(r.name?r.summary:slots[r.slot]+' · '+r.summary.slice(0,47)+(r.summary.length>47?'…':''))+'</small></button>').join('')||
      '<p class="empty">没有符合条件的记录。</p>';
    $('#list [aria-current]')?.scrollIntoView({block:'nearest'});
    detail(selected);
  }
  function detail(r){
    const token=++detailToken,target=$('#detail');
    const action=(id,primary=false)=>'<button data-act="'+id+'"'+(primary?' class="primary"':'')+'>'+verbs[id]+'</button>';
    const section=(id,title='',items=[])=>'<h3>'+title+'</h3>'+facts(items);
    let html='';
    if(!r)html='<h2>'+(area==='events'?'暂无记录':'未找到条目')+'</h2><p class="sub">'+
      (area==='events'?'新增或启停版本后，操作会出现在这里。':'清空筛选条件，或创建一个新版本。')+'</p>';
    else if(area==='releases')html=releaseDetail(r);
    else if(area==='calls')html=called(r);
    else if(r.managed)html=managedDetail(r);
    else if(area==='account'){
      html='<h2>'+esc(r.username)+'</h2><p class="sub">'+esc(r.summary)+'</p>'+
        facts([['登录状态',r.enabled?'已启用':'已暂停'],['活动会话',String(r.sessions)],['创建时间',esc(when(r.created))],
          ['访问范围',r.owner?'本地工作区':'可登录，不可访问所有者工作区']])+
        '<div class="actions">'+(r.sessions?action('revoke'):'')+(r.owner?'':action(r.enabled?'suspend':'resume'))+'</div>'+
        '<p class="sub">'+(r.owner?'本地所有者受保护，不可在此停用。':'暂停登录时会同时结束已有会话。')+'</p>';
    }else if(area==='events'){
      html='<h2>'+esc(verbs[r.operation])+'</h2>'+facts([['对象',code(r.item)],['操作人',esc(r.actor)],
        ['时间',esc(when(r.changed))],['理由',esc(r.reason)],['记录序号',esc((r.stream==='account'?'账号':r.stream==='ai'?'AI':'配置')+' · '+r.revision)],
        ...(r.fingerprint?[['版本摘要',code(r.fingerprint)]]:[])])+'<p class="summary sub">本页分别显示最近的配置、发布和账号记录。操作人由本机管理者填写。</p>';
    }else{
      const deps=dependencies(r),builtin=r.state==='builtin';
      html='<h2>'+esc(r.key)+'</h2><p class="sub">'+esc([slots[r.slot],stateName(r)].join(' · '))+'</p>'+
        '<p class="summary">'+esc(r.summary)+'</p>';
      if(!builtin){
        if(r.kind==='library')html+=facts([['研究者可见名称',esc(r.spec.public_name||r.key)]]);
        html+='<div class="actions">'+(r.state==='deleted'?action('restore'):
          (r.state==='active'?(deps.length&&r.kind!=='skill'?'':action('disable')):action('enable'))+
          '<button data-copy>创建新版本</button>'+(!deps.length&&r.kind!=='library'?action('delete'):''))+'</div>';
        if(deps.length)html+='<p class="sub">'+(r.kind==='skill'?'停用时可同时解除以下关联。':'以下条目正在使用该版本，停用前需解除依赖。')+deps.map(code).join('、')+'</p>';
      }
      if(r.slot==='template'){
        const pairs=builtin?Object.entries(r.spec):r.spec.components.map(k=>[all().find(x=>x.key===k)?.slot,k]);
        html+=section('bindings','模板中的规则',pairs.map(([slot,k])=>[slots[slot]||slot,
          '<button class="inline" data-link="'+esc(k)+'">'+esc(k)+icon('chevron-right')+'</button>']));
      }else if(area==='skill'){
        const linked=all().filter(x=>x.kind==='agent'&&x.state!=='deleted'&&Object.values(x.spec.skills||{}).includes(r.key));
        if(linked.length)html+=facts([['关联 Agent',linked.map(a=>aiLink('agent',a.key)).join(' ')]]);
        html+=facts([['生效范围',slots[r.slot]],['使用方式',builtin?'基础 Skill，始终保留':'由启用的 Agent 在对应上下文追加']])+
        '<h3>领域指导</h3><pre tabindex="0">'+esc(r.spec.guidance)+'</pre>';
      }else if(area==='agent'){
        const agent=r.spec;
        const skills=agent.skills||{inspect:'prosa-inspect',mapping:'prosa-check-mapping'};
        html+=facts([['定义解读',aiLink('skill',skills.inspect)],['映射核对',aiLink('skill',skills.mapping)],
          ['每个上下文',esc(agent.max_attempts||agent.configuration?.max_attempts)+' 次尝试上限'],
          ['权限','只生成候选，无法批准、注册或冻结']])+
          '<h3>执行指导</h3><pre tabindex="0">'+esc(agent.instructions)+'</pre>'+
          '<p class="sub">本机 Harness 显式载入管理库时使用当前配置。更换配置不会改变已有输入。</p>';
      }else if(builtin){
        const o=r.spec;
        html+=facts([['作用域',esc(o.scope)],['读取字段',o.reads.map(code).join('、')||'无'],
          ['额外前提',o.requires.map(code).join('、')||'无单列前提'],
          ['参考定义',o.refs.map(code).join('<br>')||'本地语义']]);
      }else html+=facts([['来源',esc(r.spec.source)],['定义',code(JSON.stringify(r.spec.expr))],['边界样例',String(r.spec.examples.length)]]);
      if(r.recent?.length)html+=section('receipt','版本变更',r.recent.map(e=>[
        verbs[e.operation],esc(when(e.changed))+' · '+esc(e.actor)+'<br>'+esc(e.reason)]));
      if(r.state==='draft')html+='<p class="summary sub">草案未生效。启用前请核对下方完整定义、来源和所有适用条件。</p>';
      html+=raw(r.spec)+'<p class="sub">内容摘要 '+code(r.id.slice(0,14))+'</p>';
    }
    target.innerHTML=html;
    if(r&&area==='releases')void showSnap(r.p.revision,'',token);
    if(r&&area==='calls')void showSnap(r.record.revision,r.record.operation,token,r.record.summary.release);
    if(r&&area==='events'&&r.stream==='ai'&&typeof r.revision==='number')target.insertAdjacentHTML('beforeend',releaseLink(r.revision));
    icons();
  }
  $('#nav').onclick=e=>{const b=e.target.closest('[data-tab]');if(b)go(b.dataset.tab);};
  $('#jump').onchange=e=>go(e.target.value);
  $('#filter').onchange=$('#query').oninput=()=>{list();rememberLocation();};
  $('#list').onclick=e=>{
    const el=e.target.closest('button');
    if(!el)return;
    rememberLocation();key=shown[Number(el.dataset.index)].key;rememberLocation(true);
    for(const item of el.parentElement.children)item.removeAttribute('aria-current');
    el.setAttribute('aria-current','true');detail(shown[Number(el.dataset.index)]);
    if(matchMedia('(max-width:730px)').matches)$('#detail').scrollIntoView({block:'start'});
  };
  $('#detail').onclick=e=>{
    const b=e.target.closest('button'),row=shown.find(r=>r.key===key);
    if(!b||!row)return;
    if(b.dataset.kind)go(b.dataset.kind,b.dataset.id);
    else if(b.hasAttribute('data-relate')||b.hasAttribute('data-unlink'))editRelation(row,b);
    else if(b.hasAttribute('data-agent-skills'))editManaged('agent',row.draft||row.spec,true,false,'通用指导对该 Agent 负责的所有功能生效。');
    else if(b.dataset.stateOp)void stateEditor(row,b.dataset.stateOp);
    else if(b.hasAttribute('data-discard'))editManaged(row.kind,row.draft,true,'discard');
    else if(b.hasAttribute('data-ai-edit'))editManaged(row.kind,row.draft||row.spec,true);
    else if(b.hasAttribute('data-ai-copy'))editManaged(row.kind,row.spec);
    else if(b.dataset.aiVersion)void reviewVersion(row,b.dataset.aiVersion);
    else if(b.dataset.link)go('library',b.dataset.link);
    else if(b.dataset.act)edit(b.dataset.act,row);
    else if(b.hasAttribute('data-copy'))edit('create',null,row.spec);
  };
  $('#create').onclick=()=>edit(area==='account'?'provision':'create');
  const input=(name,title,value='',attrs='maxlength="240"')=>'<label>'+title+
    '<input required name="'+name+'" '+attrs+' value="'+esc(value)+'"></label>';
  const box=(name,title,value='',n=4,max=6000)=>'<label>'+title+'<textarea required name="'+name+'" rows="'+n+
    '" maxlength="'+max+'">'+esc(value)+'</textarea></label>';
  const menu=(name,title,rows,current)=>{
    const missing=current&&!rows.some(([v])=>v===current);
    return '<label>'+title+'<select required name="'+name+'">'+
      (missing?'<option selected disabled value="">原版本已停用，请重选</option>':'')+select(rows,current)+'</select></label>';
  };
  const pair=(a,b)=>'<div class="pair">'+a+b+'</div>';
  const hint=text=>'<p class="hint">'+text+'</p>';
  const pairName=k=>[k,k];
  function modelFields(host,slot,s={}){
    const available=all().filter(r=>r.kind==='library'&&['active','builtin'].includes(r.state));
    if(slot==='template'){
      const presets=available.filter(r=>r.slot==='template');
      const active=presets[0];
      const map=r=>r.state==='builtin'?r.spec:Object.fromEntries(r.spec.components.map(k=>[available.find(x=>x.key===k)?.slot,k]));
      const fields=Object.keys(map(active));
      const previous=Object.fromEntries((s.components||[]).map(k=>[all().find(x=>x.key===k)?.slot,k]));
      const options=presets.map(r=>pairName(r.key));
      if(s.components)options.unshift(['original','沿用原版本的规则']);
      host.innerHTML=menu('preset','起始模板',options,s.components?'original':active.key)+
        '<div class="pair">'+fields.map(k=>menu('slot-'+k,slots[k],available.filter(x=>x.slot===k).map(x=>pairName(x.key)),previous[k]||map(active)[k])).join('')+'</div>';
      host.querySelector('[name=preset]').onchange=e=>{
        const chosen=e.target.value==='original'?previous:map(presets.find(x=>x.key===e.target.value));
        for(const [k,id] of Object.entries(chosen))
          host.querySelector('[name=slot-'+k+']').value=available.some(x=>x.key===id)?id:'';
      };
      return;
    }
    const ops=slot==='policy'?'输出非负排序键，越小越优先。可用 C、D、T、release、deadline。':
      slot==='arrival'?'给偶发任务增加约束。可用 gap、T，结果为布尔值。':
      '任务条件可用 cost、C、release、T、D。分段条件可用 segments、执行区间和暂停区间。';
    host.innerHTML=hint(ops)+box('expr','表达式（JSON）',s.expr!==undefined?JSON.stringify(s.expr):'',2)+
      hint('二元表达式写成数组 [运算符, 左项, 右项]。可用 plus、monus、min、max、le、lt、eq、multiple、and、or。变量名须用双引号。')+
      box('examples','边界样例（JSON 数组）',s.examples?JSON.stringify(s.examples,null,2):'',5,50000)+
      hint('每项含 fields 与 expect。fields 需要包含上方全部变量，分段条件用 cost 和 suspensions。至少两项且预期结果有差异。');
  }
  const phaseNames={agent:'通用指导',extraction:'论文提取',forward:'正向推理',backward:'反向推理',alignment:'对齐',
    proof:'证明构造',fidelity:'模型忠实度',semantics:'调度语义',coverage:'目标覆盖',inspect:'定义解读',mapping:'映射核对'};
  const kindNames={binding:'功能绑定',agent:'Agent',skill:'Skill'};
  const aiLink=(kind,id)=>{
    const s=managed?.plan[kind]?.[id];
    if(!s)return all().some(r=>r.key===id&&r.kind===kind)?'<button class="inline" data-kind="'+kind+'" data-id="'+esc(id)+'">'+esc(id)+icon('chevron-right')+'</button>':code(id);
    const title=(s.name||managed.operations[id]?.name||id)+(statusOf(kind,id)==='active'?'':' · '+states[statusOf(kind,id)]);
    return '<button class="inline" data-kind="'+kind+'" data-id="'+esc(id)+'">'+esc(title)+' · v'+s.version+icon('chevron-right')+'</button>';
  };
  const statusOf=(kind,id)=>managed.plan.availability?.[kind]?.[id]||'active';
  const enabledRows=kind=>Object.values(managed.plan[kind]).filter(v=>statusOf(kind,v.id)==='active');
  const pendingFor=(kind,id)=>managed.pending.find(v=>v.kind===kind&&v.record.id===id)?.record;
  const owners=id=>enabledRows('agent').filter(a=>a.skills?.includes(id));
  function phaseOf(b,k){
    if(b.scopes)return b.scopes[k]||'';
    const stage=managed.plan.skill[k]?.stage;
    return managed.operations[b.id]?.phases?.includes(stage)?stage:'';
  }
  const agentName=id=>managed.plan.agent[id]?.name||'不指定 Agent';
  const withAgent=b=>b.includeAgentSkills===false?[]:(managed.plan.agent[b.agent]?.skills||[]).filter(k=>!b.skills.includes(k));
  function usage(kind,id){
    const direct=b=>kind==='binding'?b.id===id:kind==='agent'?b.agent===id:
      b.skills.includes(id)||withAgent(b).includes(id);
    return Object.values(managed.plan.binding).filter(b=>direct(b)||
        (b.id.startsWith('canvas-agent/')&&b.inherit!==false&&direct(managed.plan.binding['canvas-agent'])));
  }
  function statusButtons(r){
    const {key:id,kind,state,draft}=r;
    if(kind==='binding'||state==='draft')return '';
    const button=(op,t,blocked=false)=>'<button data-state-op="'+op+'"'+(op==='delete'?' class="danger"':'')+
      (blocked?' disabled title="请先发布或撤回草案"':'')+'>'+esc(t)+'</button>';
    if(state==='deleted')return button('restore','恢复');

    const canDelete=!managed.builtins[kind].includes(id);
    return (state==='active'?button('disable','停用'):button('enable','启用'))+
      (canDelete?button('delete','删除',draft):'');
  }
  async function stateEditor(row,action){
    if(busy||!ticket||author.open)return;
    if(!['disable','delete'].includes(action))return editManaged(row.kind,row.spec,true,action);
    const {revision,sequence}=managed,started=cycle,token=detailToken;
    try{
      const report=await call('ai-links',{kind:row.kind,id:row.key,version:row.spec.version,action,revision,sequence});
      if(started!==cycle||token!==detailToken||!ticket)return;
      editManaged(row.kind,row.spec,true,action,'',report);
    }catch(e){if(started===cycle)message(note(e),true);}
  }
  function affectedLinks(info,kind){
    if(!info)return '';
    if(!info.links.length)return hint('没有需要解除的关联。');
    return '<section class="detach"><strong>将自动解除以下关联</strong><ul>'+
      info.links.map(x=>'<li>'+kindNames[x.kind]+' · '+esc(x.name)+' <small>'+
        [x.live?'当前 v'+x.version:'',x.draft?'草案 v'+x.pending:''].filter(Boolean).join('、')+'</small></li>').join('')+
      '</ul>'+(info.affected.length?'<p>受影响的功能 · '+esc(info.affected.join('、'))+'</p>':'')+
      hint((kind==='agent'?'对应功能将不指定 Agent，单独配置的 Skill 保留。':'其余 Skill 保持原顺序，可以留空。')+
        '其他草案修改仍待发布。再次启用不会自动恢复关联。')+'</section>';
  }
  function relations(r,use){
    const {kind,spec:s,key:id,state}=r;
    const p=managed.plan,agents=enabledRows('agent'),bindings=Object.values(p.binding);
    const links=(kind,keys)=>[...new Set(keys)].map(k=>aiLink(kind,k)).join(' ');
    const pick=(label,rows,button)=>rows.length?'<div class="link-edit">'+menu('relation',label,rows)+
      '<button data-relate>'+button+'</button></div>':'';
    let html='';
    if(kind==='agent'){
      const keys=bindings.filter(b=>b.agent===id).flatMap(b=>b.skills);
      html+='<h3>关联 Skill</h3>'+facts([
        ['Agent 通用指导',links('skill',s.skills||[])||'未添加'],
        ['按功能加载',links('skill',keys)||'无']]);
      if(state==='active'){
        html+='<div class="actions"><button data-agent-skills>管理通用 Skill</button></div>';
        const choices=bindings;
        html+=pick('功能与执行步骤',choices.map(b=>[b.id,managed.operations[b.id].name+(b.agent===id?'':' · 当前 '+agentName(b.agent))]),'配置功能');
      }
    }else{
      const common=owners(id);
      const byFunction=bindings.filter(b=>b.skills.includes(id)).map(b=>b.agent);
      const related=[...new Set([...common.map(a=>a.id),...byFunction])];
      html+='<h3>关联 Agent · '+related.length+'</h3>'+
        (related.length?facts(related.map(k=>[common.some(a=>a.id===k)?(byFunction.includes(k)?'通用及功能':'通用指导'):'按功能加载',aiLink('agent',k)+
          (common.some(a=>a.id===k)?'<button class="inline" data-unlink="'+esc(k)+'">解除通用关联</button>':'')])):
          '<p class="sub">暂无 Agent 使用此 Skill。</p>');
      if(state==='active'){
        html+=pick('作为 Agent 通用指导',agents.map(a=>[a.id,a.name+(a.skills?.includes(id)?' · 已关联':'')]),'配置关联');
        html+=pick('仅用于指定功能',bindings.map(b=>[JSON.stringify([b.id,-1]),
          managed.operations[b.id].name+' / '+agentName(b.agent)+(b.skills.includes(id)?' · 已关联':'')]),'配置步骤');
      }
    }
    if(state==='active'&&(use.length||kind==='skill'&&owners(id).length)){
      html+='<p class="sub">点击「停用」可查看关联。确认后自动解除，历史发布保持不变。</p>';
    }
    return html;
  }
  function editRelation(r,button){
    const unlink=button.dataset.unlink;
    const value=unlink||button.parentElement.querySelector('select').value;
    const agent=r.kind==='agent',common=!agent&&value[0]!=='[';
    const id=common||agent?value:JSON.parse(value)[0];
    const kind=common?'agent':'binding';
    const record=structuredClone(pendingFor(kind,id)||managed.plan[kind][id]);
    const changes=[];
    if(unlink){
      record.skills=(record.skills||[]).filter(k=>k!==r.key);
      changes.push('从 '+record.name+' 移除通用指导 '+r.name+'。单独配置的功能绑定将保留');
    }else if(agent){
      if(record.agent!==r.key)changes.push('执行 Agent 将由 '+agentName(record.agent)+' 改为 '+r.name);
      record.agent=r.key;
    }else{
      record.skills??=[];
      if(!record.skills.includes(r.key)){
        record.skills.push(r.key);
        changes.push('添加 '+r.name+(common?' 到该 Agent 的全部功能':' 到该功能'));
      }
    }
    if(pendingFor(kind,id))changes.push('正在沿用该条目的现有草案');
    editManaged(kind,record,true,false,changes.join('。'));
  }

  function managedRows(kind){
    if(!managed)return [];
    if(kind==='calls')return managed.calls.map(r=>({key:'call-'+r.seq,name:managed.operations[r.operation]?.name||r.operation,
      slot:r.summary.status,summary:when(r.changed)+' · R'+r.revision+' · '+r.summary.status,record:r}));
    const drafts=new Map(managed.pending.filter(p=>p.kind===kind).map(p=>[p.record.id,p.record]));
    const live=managed.plan[kind];
    const added=new Map(kind==='skill'?(managed.installable||[]).map(s=>[s.id,s]):[]);
    return [...new Set([...Object.keys(live),...drafts.keys(),...added.keys()])].map(id=>{
      const draft=drafts.get(id),s=live[id]||draft||added.get(id);
      const name=s.name||managed.operations[id]?.name;
      const state=live[id]?statusOf(kind,id):draft?'draft':'builtin';
      const funcs=usage(kind,id);
      const refs=kind==='agent'?[...(s.skills||[]),...funcs.filter(b=>b.agent===id).flatMap(b=>b.skills)]:
        kind==='skill'?[...owners(id).map(a=>a.id),...funcs.filter(b=>b.skills.includes(id)).map(b=>b.agent)]:[s.agent,...s.skills];
      const related=[...new Set(refs)].flatMap(k=>[k,managed.plan.skill[k]?.name||managed.plan.agent[k]?.name]);
      return {managed:true,kind,key:id,name,spec:s,draft,state,related:related.join(' '),
        slot:s.stage||kind,summary:[id,managed.operations[id]?.label,phaseNames[s.stage],live[id]?'v'+live[id].version:'',draft?'草案 v'+draft.version:''].filter(Boolean).join(' · ')};
    });
  }
  function called(r){
    const {revision,operation,changed,summary:s}=r.record;
    return '<h2>'+esc(r.name)+'</h2><p class="sub">'+esc(when(changed))+' · R'+revision+(revision===managed.revision?' · 当前发布':' · 历史发布')+'</p>'+
      facts([['发布',releaseLink(revision)],['功能',code(operation)],['实际绑定',s.bindings.map(code).join('<br>')],['Agent',s.agents.map(code).join('<br>')||'未指定'],
        ['Skill',s.skills.map(code).join('<br>')||'无附加技能'],['触发方式',s.automatic?'自动流程':'工作区'],['模型',esc(s.model)],
        ['响应格式',code(s.contract)],['请求状态',esc(s.status)],['发布摘要',code(s.release)],['指令摘要',code(s.prompt)]])+
      '<p class="summary sub">显示最近 60 次工作区模型请求。状态仅描述请求过程。下方展示当时的默认绑定，实际使用版本以本条记录为准。</p><div id="snapshot"></div>';
  }
  function managedDetail(r){
    const {kind,key:id,spec:s,draft}=r,live=managed.plan[kind][id],f=managed.operations[id];
    const use=usage(kind,id);
    const deleted=r.state==='deleted', active=r.state==='active';
    const versionButton=(v,t)=>'<button data-ai-version="'+v+'">'+esc(t)+'</button>';
    if(!live&&!draft&&r.state==='builtin'){
      return '<h2>'+esc(s.name)+'</h2><p class="sub">'+esc(id)+' · 新增内置 Skill，发布后可绑定。</p>'+
        versionButton(s.version,'查看并发布')+'<pre>'+esc(s.instructions)+'</pre>';
    }
    let h='<h2>'+esc(r.name)+'</h2><p class="sub">'+esc(id)+' · '+(live?states[r.state]+' · v'+s.version+' · 发布 R'+managed.revision:'尚未发布')+'</p>'+
      '<div class="actions">'+(deleted?'':'<button class="primary" data-ai-edit>'+(draft?'编辑草案':'编辑')+'</button>')+
      (draft?versionButton(draft.version,'审核草案 v'+draft.version)+'<button data-discard>撤回草案</button>':'')+
      (kind!=='binding'&&!deleted?'<button data-ai-copy>复制</button>':'')+statusButtons(r)+'</div>';
    if(deleted)h+='<p class="sub">已从工作区和新绑定中移除。恢复后保持停用。</p>';
    if(kind!=='binding'&&managed.builtins[kind].includes(id))h+='<p class="sub">内置条目保留原始版本，可编辑或复制，不可删除。</p>';
    if(kind==='skill'&&s.extraction==='scheduling-analysis')h+='<p class="sub">调度模型、论文目标和参考知识分别提取并定位原文。分析目标由研究者选择，参考结论不作为假设。</p>';
    if(kind==='skill'&&s.extraction==='scheduling')h+='<p class="sub">论文提取格式 · 六维语义与项目候选，忠实性由研究者审核。</p>';
    if(draft)h+='<p class="sub">草案 v'+draft.version+' 未生效。审核并发布后，新任务才会使用它。</p>';
    if(kind==='binding'){
      h+=facts([['功能契约',esc(f.contract)],['Agent',s.agent?aiLink('agent',s.agent):'不指定 Agent'],
        ...(s.skills.length?s.skills.map((k,i)=>['步骤 '+(i+1)+(phaseOf(s,k)?' · '+phaseNames[phaseOf(s,k)]:''),aiLink('skill',k)]):[['功能 Skill','未配置']]),
        ...withAgent(s).map(k=>['Agent 通用指导',aiLink('skill',k)]),
        ...(id==='draft'?[['模型选择建议',s.modelHints?'已开启':'已关闭']]:[]),
        ...(id.startsWith('canvas-agent/')&&s.inherit!==false?[['继承',aiLink('binding','canvas-agent')]]:[])]);
      h+='<p class="sub">'+(id.startsWith('input/')?'由载入管理库或离线清单的 Input Harness 执行。':'新任务按发布版本加载，进行中的任务和项目明确固定的 Skill 保留原版本。')+'</p>';
    }else if(kind==='agent'){
      h+='<p class="summary">'+esc(s.summary)+'</p>';
      if(id==='input-researcher'){
        const system=registry?.builtins.find(x=>x.kind==='agent');
        h+=facts([['Input 尝试上限',String(s.attempts||2)],['本机附加配置',registry?.profile&&registry.profile!==id?aiLink('agent',registry.profile):'无']]);
        if(system){
          const {version,...protocol}=system.spec.configuration;
          h+=raw({...system.spec,configuration:protocol,protocolVersion:version},'查看 Harness 固定权限和基础指令');
        }
      }
    }else h+=facts([['适用阶段',esc(phaseNames[s.stage])]]);
    if(kind!=='binding'&&!deleted)h+=relations(r,use);
    if(draft&&live&&kind!=='binding'&&!managed.builtins[kind].includes(id))h+=hint('如需删除，请先发布或撤回草案。');
    if(!deleted&&(kind!=='binding'||use.length>1))h+='<h3>关联功能 · '+use.length+'</h3>'+
      (use.length?'<div class="actions">'+use.map(b=>aiLink('binding',b.id)).join('')+'</div>':'<p class="sub">尚未绑定。发布后可在功能绑定中选用。</p>');
    h+='<h3>'+(active?'生效指令':live?'保留指令':'草案指令')+'</h3>'+
      (s.instructions?'<pre tabindex="0">'+esc(s.instructions)+'</pre>':'<p class="sub">沿用功能内置契约，未追加指令。</p>');
    if(kind==='skill')h+=raw(s,'查看全部指导和示例');
    if(id==='draft'&&s.modelHints)h+='<details><summary>模型选择指导</summary><pre>'+esc(s.hintInstructions)+'</pre></details>';
    const rows=managed.history.filter(x=>x.kind===kind&&x.name===id).sort((a,b)=>b.version-a.version);
    if(kind==='binding'&&f.label)h+='<p class="sub">'+esc(f.label)+'</p>';
    return h+'<h3>版本记录</h3>'+facts(rows.map(v=>['v'+v.version+(v.live?(active?' · 生效中':' · 当前版本'):''),
      (v.actor?esc(v.actor+' · '+v.reason):'内置版本')+(v.live||deleted?'':v.closed?' · 已撤回':'<br>'+versionButton(v.version,'查看并切换'))]));
  }
  function bindingFields(s){
    const f=managed.operations[s.id];
    const agents=[['none','不指定 Agent'],...enabledRows('agent').map(v=>[v.id,v.name+' · v'+v.version])];
    const inherit=s.id.startsWith('canvas-agent/')?menu('inherit','画布公共设置',[['yes','先加载画布公共设置'],['no','仅用此功能设置']],s.inherit===false?'no':'yes'):'';
    return hint(esc(f.contract))+inherit+menu('agent','执行 Agent',agents,s.agent||'none')+
      menu('includeAgentSkills','Agent 通用 Skill',[['yes','在功能步骤之后追加'],['no','仅使用下方列表']],s.includeAgentSkills===false?'no':'yes')+
      '<div id="inherited" class="hint"></div>'+guidancePicker('功能 Skill · 按顺序加载')+
      (s.id==='draft'?menu('modelHints','提取时提供模型选择建议',[['yes','开启'],['no','关闭']],s.modelHints?'yes':'no')+
        hint('绑定六维调度模型格式时，开启后自动预填兼容项。关闭后只保留项目候选。协议有缺口时最多补查一次原文。'):'');
  }
  function guidancePicker(title){
    return '<div class="step-editor"><strong>'+title+'</strong>'+
      hint('按顺序合并到同一次请求。可以不添加，重复引用只加载一次。')+
      '<div id="extra-steps"></div><div class="add-skill"><select aria-label="选择要添加的 Skill" id="available-skills"></select>'+
      '<button type="button" data-step>添加 Skill</button></div></div>';
  }
  function specFields(kind,s,existing){
    const optional=(key,label,n=3,max=8000)=>box(key,label,s[key]||'',n,max).replace('textarea required','textarea');
    let body=existing?'<p>'+code(s.id)+'</p>':input('id','唯一标识','','placeholder="custom.my-method" maxlength="96"');
    if(kind==='binding')return body+bindingFields(s)+
      (s.id==='draft'?'<details><summary>模型选择指导</summary>'+box('hintInstructions','仅开启建议时追加',s.hintInstructions||managed.operations.draft.hintInstructions,5,8000)+'</details>':'')+
      optional('instructions','此功能的补充指令',6,16000);
    if(!existing)body+=hint('标识以 custom. 开头，例如 custom.paper-guide。保存后可通过新版本修改内容。');
    body+=input('name','名称',s.name,'maxlength="100"');
    if(kind==='agent')return body+input('summary','职责',s.summary,'maxlength="300"')+
      (s.id==='input-researcher'&&existing?menu('attempts','Input 上下文最多尝试',[['1','1 次'],['2','2 次']],String(s.attempts||2)):'')+
      guidancePicker('Agent 通用 Skill',s.skills)+optional('instructions','Agent 指令',8,20000)+hint('修改指导不会增加工具权限，也不会改变输出校验。');
    return body+(existing?hint(phaseNames[s.stage]):menu('stage','适用阶段',Object.entries(phaseNames),s.stage))+
      ((!existing||s.stage==='extraction')?menu('extraction','用于论文提取时的输出格式',[['standard','默认'],['scheduling','六维调度模型 · 项目候选'],['scheduling-analysis','调度模型 + 论文目标与参考知识']],s.extraction||'standard'):'')+
      box('instructions','完整指令',s.instructions||'',10,48000)+
      '<details><summary>使用条件、方法和示例</summary>'+optional('when','适用条件')+optional('method','方法')+
      optional('acceptance','验收条件')+optional('example','示例')+'</details>';
  }
  function initSteps(form,kind,s,output){
    const host=$('#extra-steps'),choice=$('#available-skills'),add=$('[data-step]');
    const phases=kind==='binding'?managed.operations[s.id].phases||[]:[];
    const steps=(s.skills||[]).map(id=>({id,phase:kind==='binding'?phaseOf(s,id):''}));
    const choices=enabledRows('skill');
    const title=v=>v.name+' · v'+v.version+' · '+(phaseNames[v.stage]||v.stage);
    function refresh(){
      const unused=choices.filter(v=>!steps.some(t=>t.id===v.id));
      choice.innerHTML=select(unused.length?unused.map(v=>[v.id,title(v)]):[['','没有更多可添加的 Skill']],choice.value);
      choice.disabled=add.disabled=!unused.length;
      for(const btn of host.querySelectorAll('[data-move]')){
        const to=Number(btn.closest('[data-index]').dataset.index)+Number(btn.dataset.move);
        btn.disabled=to<0||to>=steps.length;
      }
      if(kind==='binding'){
        const a=managed.plan.agent[form.elements.agent.value];
        const inherited=form.elements.includeAgentSkills.value==='yes'?(a?.skills||[]).filter(k=>!steps.some(t=>t.id===k)):[];
        $('#inherited').textContent=inherited.length?'追加顺序 · '+inherited.map(k=>managed.plan.skill[k].name).join(' → '):'';
      }
    }
    function render(focus){
      output.hidden=true;
      host.innerHTML=steps.map(({id,phase},i)=>{
        const current=managed.plan.skill[id];
        const options=choices.filter(v=>v.id===id||!steps.some(t=>t.id===v.id)).map(v=>[v.id,title(v)]);
        const missing=!options.some(([k])=>k===id);
        return '<div class="step-row" data-index="'+i+'"><span class="step-no">'+(i+1)+'</span><div>'+
          '<select required name="extra" aria-label="第 '+(i+1)+' 个 Skill">'+
          (missing?'<option selected disabled value="">'+esc(current?.name||id)+' · 已停用，请重选</option>':'')+select(options,id)+'</select>'+
          (phases.length?'<select name="phase" aria-label="执行范围">'+select([['','所有请求'],...phases.map(k=>[k,'仅'+phaseNames[k]])],phase)+'</select>':'')+
          '</div><div class="step-actions"><button type="button" data-move="-1" aria-label="上移" title="上移">'+icon('arrow-up')+
          '</button><button type="button" data-move="1" aria-label="下移" title="下移">'+icon('arrow-down')+
          '</button><button type="button" data-remove>移除</button></div></div>';
      }).join('')||'<p class="hint">当前列表为空</p>';
      refresh();icons();
      if(focus!=null)host.children[focus]?.querySelector('select')?.focus();
    }
    add.onclick=()=>{if(choice.value){steps.push({id:choice.value,phase:''});render(steps.length-1);}};
    host.onclick=e=>{
      const btn=e.target.closest('button');if(!btn||btn.disabled)return;
      const index=Number(btn.closest('[data-index]').dataset.index),to=index+Number(btn.dataset.move||0);
      const [step]=steps.splice(index,1);
      if(!btn.hasAttribute('data-remove'))steps.splice(to,0,step);
      render(Math.min(to,steps.length-1));
    };
    host.onchange=e=>{
      const index=Number(e.target.closest('[data-index]').dataset.index);
      if(e.target.name==='phase')steps[index].phase=e.target.value;
      else{steps[index].id=e.target.value;render(index);}
    };
    form.refreshSteps=refresh;
    if(kind==='binding')form.elements.agent.onchange=form.elements.includeAgentSkills.onchange=refresh;
    render();
  }
  function editManaged(kind,s={},existing=false,release=false,notice='',report=null){
    if(author.open||busy||!managed)return;
    const {revision,sequence}=managed,start=cycle;
    const current=managed.plan[kind][s.id];
    const discard=release==='discard';
    const stateAction=['enable','disable','delete','restore'].includes(release);
    const description={enable:'启用后可供新任务选用。请核对当前关联。',disable:'所有版本将从新任务的可选列表中移除。已启动的任务保留原有快照。',delete:'将从本机共享列表中移除所有版本。可在「已删除」中恢复。历史记录保留。',restore:'恢复到已停用列表。需要另行启用，才会重新供新任务选择。'};
    const verb=stateAction?(report?.links.length?'确认'+verbs[release]+'并解除关联':verbs[release]):discard?'撤回草案':release?(current?.version>s.version?'回滚至':'发布')+' v'+s.version:'保存为草案';
    const linked=release?usage(kind,s.id).map(b=>managed.operations[b.id].name).join('、'):'';
    const fields=stateAction?'<strong>'+esc(s.name)+' · v'+s.version+'</strong>'+hint(description[release])+affectedLinks(report,kind):
      discard?hint('将未发布的草案收起，保留版本记录。已生效的配置不变。'):release?'<strong>'+esc(s.name||managed.operations[s.id]?.name)+' · v'+s.version+'</strong>'+
      hint('影响范围 · '+esc(linked||'尚无默认绑定'))+hint(statusOf(kind,s.id)==='inactive'?'该条目已停用。发布新版不会自动启用。':'发布后供本机工作区的新任务使用。请勿写入密钥、账号或论文原文。已保存的结果不变。')+
      (current?'<details><summary>当前生效 v'+current.version+'</summary><pre class="compare">'+esc(JSON.stringify(current,null,2))+'</pre></details>':'')+
      '<pre tabindex="0">'+esc(JSON.stringify(s,null,2))+'</pre>':specFields(kind,s,existing);
    author.innerHTML='<form autocomplete="off"><div class="formhead"><h2 id="action-name">'+
      (stateAction?verb+' '+kindNames[kind]:release?'核对版本':(existing?'编辑':'新增')+kindNames[kind])+'</h2><button type="button" data-cancel aria-label="关闭">'+icon('x')+'</button></div>'+
      '<div class="formbody">'+(kind==='binding'?'<strong>'+esc(managed.operations[s.id].name)+'</strong>':'')+(notice?hint(esc(notice)):'')+fields+input('actor','操作人',actor,'maxlength="80"')+box('reason','操作理由','',2,320)+
      '<div id="ai-impact" hidden></div></div><footer><p role="alert"></p>'+
      '<button type="button" data-cancel>取消</button>'+(release?'':'<button type="button" data-ai-preview>预览影响</button>')+
      '<button type="submit" class="primary">'+verb+'</button></footer></form>';
    const form=author.querySelector('form'),output=$('#ai-impact');
    if(release==='delete')form.querySelector('[type=submit]').className='danger';
    if($('#extra-steps'))initSteps(form,kind,s,output);
    form.oninput=()=>{output.hidden=true;};
    author.oncancel=e=>{if(busy)e.preventDefault();};
    author.onclose=()=>{if(!author.open)author.replaceChildren();};
    for(const b of form.querySelectorAll('[data-cancel]'))b.onclick=()=>{if(!busy)author.close();};
    async function submit(preview){
      if(busy||!ticket||cycle!==start)return;
      const values=new FormData(form),{actor:by,reason,...spec}=Object.fromEntries(values);
      if(existing)spec.id=s.id;
      else if(managed.history.some(h=>h.name===spec.id?.trim()&&(h.kind!==kind||!h.closed))){
        form.querySelector('[role=alert]').textContent=messages.duplicate_key;return;
      }
      if(!release&&kind==='binding'){
        if(s.id==='draft')spec.modelHints=spec.modelHints==='yes';
        spec.agent=spec.agent==='none'?null:spec.agent;
        spec.includeAgentSkills=spec.includeAgentSkills==='yes';
        if(s.id.startsWith('canvas-agent/'))spec.inherit=spec.inherit==='yes';
        spec.skills=values.getAll('extra');
        spec.scopes=Object.fromEntries(values.getAll('phase').flatMap((v,i)=>v?[[spec.skills[i],v]]:[]));
      }else if(kind==='skill'){
        if(existing)spec.stage=s.stage;
        if(spec.stage!=='extraction')delete spec.extraction;
      }
      else if(!release&&kind==='agent')spec.skills=values.getAll('extra');
      if(spec.attempts)spec.attempts=Number(spec.attempts);
      const id=spec.id?.trim(),data={kind,id,actor:by,reason,revision,sequence,...(release?{version:s.version}:{spec})};
      if(stateAction){data.action=release;if(report)data.confirm=report.confirm;}
      const problem=form.querySelector('[role=alert]');
      try{
        busy=true;problem.textContent='';
        for(const b of form.elements)b.disabled=true;
        const result=await call(stateAction?'ai-state':preview?'ai-preview':discard?'ai-discard':release?'ai-publish':'ai-save',data);
        if(cycle!==start||!ticket)return;
        if(preview){
          output.innerHTML='<h3>受影响的功能 · '+result.uses.length+'</h3>'+
            (result.uses.map(x=>'<p>'+esc(x.name+' · '+x.agent+(x.version?' v'+x.version:''))+'</p>'+hint(esc(x.contract))+hint(esc(x.stages.map(t=>t.name).join(' → ')||'无 Skill'))+
             raw(x,'查看指令与执行顺序')).join('')||hint('发布后需绑定到功能才会自动使用。'));
          output.hidden=false;output.scrollIntoView({block:'nearest'});return;
        }
        actor=by;managed=result;if(registry)registry.publication=result.revision;author.close();
        if(area!==kind||key!==id)go(kind,id);
        else {display(kind,release==='delete'?'':id);rememberLocation();}
        message(stateAction?'已'+verb+'。发布 R'+managed.revision+(release==='delete'?' · 可从「已删除」恢复。':'。'):discard?'草案已撤回，生效配置未变。':release?'已切换到发布 R'+managed.revision+(statusOf(kind,id)==='active'?'。后续任务按此版本执行。':'。条目仍处于停用状态。'):'草案已保存，审核发布前不会改变运行配置。');
      }catch(e){if(cycle===start)problem.textContent=note(e);}
      finally{if(cycle===start){busy=false;for(const b of form.elements)b.disabled=false;form.refreshSteps?.();}}
    }
    form.onsubmit=e=>{e.preventDefault();void submit(false);};
    if($('[data-ai-preview]'))$('[data-ai-preview]').onclick=()=>submit(true);
    icons();author.showModal();
  }
  $('#ai-create').onclick=()=>editManaged(area);
  $('#ai-export').onclick=async()=>{
    const start=cycle;
    try{
      const data=await call('ai-export');
      if(!ticket||start!==cycle)return;
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
      link.download='autovisa-input-R'+JSON.parse(data.payload).revision+'.json';link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),2000);
      message('已导出发布指令。离线运行可使用 --ai-manifest 文件路径。清单不含个人资料和本机附加配置。');
    }catch(e){if(start===cycle)message(note(e),true);}
  };
  async function reviewVersion(row,version){
    const start=cycle;
    try{
      const s=await call('ai-version',{kind:row.kind,id:row.key,version:Number(version)});
      if(start===cycle&&row.key===key&&row.kind===area)editManaged(row.kind,s,true,true);
    }catch(e){if(start===cycle)message(note(e),true);}
  }
  function edit(op,row=null,s={}){
    if(author.open||busy)return;
    const accounts=area==='account';
    const verb=verbs[op],revision=accounts?people.revision:registry.revision;
    let fields='';
    if(row){
      const enable={
        library:'研究者下次打开模型选择器时，可以在条件匹配时选用此版本。已打开的选择器需重开，已有草稿文字保持不变。',
        skill:'仅向开发者开放这个版本。由启用的 Agent 选用并载入管理库后，指导才会进入指定上下文。研究者的草稿保持不变。',
        agent:'替换当前 Agent 配置。本机 Harness 下次载入管理库时生效，研究者的草稿和既有结果保持不变。'
      };
      const disable={
        library:'研究者下次打开选择器时将看不到此版本。已有草稿文字仍保留，相关选择需要重新核对。',
        skill:'后续 Agent 配置无法选用此版本。已有草稿保持不变。',
        agent:'本机 Harness 下次载入管理库时将使用内置配置。已有草稿和结果保持不变。'
      };
      const risks={enable:enable[area],disable:disable[area],delete:'从列表移除此版本，可在「已删除」中恢复。',restore:'恢复后保持停用，需要另行启用。',
        suspend:'暂停该账号的登录，并结束已有会话。',resume:'允许该账号再次登录。',revoke:'结束该账号在本进程中的所有会话。'};
      fields='<div><strong>'+esc(heading(row))+'</strong>'+hint(risks[op])+'</div>';
      if(row.kind==='skill'&&op==='disable'&&dependencies(row).length)fields+='<section class="detach"><strong>确认后将解除关联</strong><p>'+
        dependencies(row).map(code).join('、')+'</p>'+hint('保留其他上下文，自动启用不含此附加指导的新配置版本。')+'</section>';
      if(!accounts)fields+=raw(row.spec,'核对将操作的完整版本');
    }else if(accounts){
      fields=input('username','用户名','','maxlength="32" autocomplete="off"')+
        input('password','登录密码','','type="password" autocomplete="new-password" minlength="8" maxlength="32"')+
        hint('账号可独立登录，不会获得所有者的项目。密码长度为 8 到 32 个字符。');
    }else{
      let key=s.key?.replace(/@(\d+)$/,(_,n)=>'@'+(Number(n)+1))||'';
      fields=input('key','版本标识',key,'maxlength="96" placeholder="custom.name@1" spellcheck="false"')+
        input('summary','用途说明',s.summary);
      if(area==='library'){
        fields+='<label>研究者可见名称（选填）<input name="public_name" maxlength="60" placeholder="留空时使用版本标识" value="'+esc(s.public_name||'')+'"></label>'+
          pair(menu('slot','定义类型',['template','policy','arrival','assumption'].map(k=>[k,slots[k]]),s.slot),
           input('source','出处',s.source,'maxlength="1000"'))+'<div id="extension"></div>';
      }else if(area==='skill'){
        fields+=menu('context','适用上下文',[['mapping','映射核对'],['inspect','定义解读']],s.context)+
          box('guidance','追加指导',s.guidance,6)+hint('只添加文本指导。启用后可由同一上下文的 Agent 配置选用。');
      }else{
        const selectSkill=role=>menu(role,slots[role]+' Skill',
          all().filter(x=>x.kind==='skill'&&x.slot===role&&['active','builtin'].includes(x.state)).map(x=>pairName(x.key)),
          s.skills?.[role]||(role==='inspect'?'prosa-inspect':'prosa-check-mapping'));
        fields+=pair(selectSkill('inspect'),selectSkill('mapping'))+menu('attempts','每个上下文最多尝试',
          [['1','1 次'],['2','2 次']],String(s.max_attempts||2))+box('instructions','通用指导',s.instructions,4,3000)+
          hint('不会增加工具权限。一个配置对应一个 Agent，定义解读和映射核对相互隔离。');
      }
    }
    author.innerHTML='<form autocomplete="off"><div class="formhead"><h2 id="action-name">'+esc(row?verb:modules[area][2])+
      '</h2><button type="button" aria-label="关闭" data-cancel>'+icon('x')+'</button></div>'+
      '<div class="formbody">'+fields+input('actor','操作人',actor,'maxlength="80"')+box('reason','操作理由','',2,600)+'</div>'+
      '<footer><p role="alert"></p><button type="button" data-cancel>取消</button><button type="submit" class="primary">'+
      (op==='create'?'保存为草案':verb)+'</button></footer></form>';
    const form=author.querySelector('form');
    const slot=form.elements.namedItem('slot');
    if(slot){
      modelFields($('#extension'),slot.value,s);
      slot.onchange=()=>modelFields($('#extension'),slot.value);
    }
    for(const b of author.querySelectorAll('[data-cancel]'))b.onclick=()=>{if(!busy)author.close();};
    author.oncancel=e=>{if(busy)e.preventDefault();};
    author.onclose=()=>{if(!author.open)author.replaceChildren();};
    icons();
    form.onsubmit=async e=>{
      e.preventDefault();if(busy||!ticket)return;
      const fields=Object.fromEntries(new FormData(form));
      const problem=author.querySelector('[role=alert]');
      problem.textContent='';
      const data={actor:fields.actor.trim(),reason:fields.reason.trim(),revision};
      if(!accounts&&managed)data.publication=registry.publication;
      if(row?.kind==='skill'&&op==='disable')data.detach=dependencies(row);
      const start=cycle;
      const btn=form.querySelector('[type=submit]');
      try{
        if(accounts){
          data.count=people.count;
          if(row)data.id=row.id;
          else Object.assign(data,{username:fields.username,password:fields.password});
        }else if(row)Object.assign(data,{key:row.key,id:row.id});
        else{
          const spec={key:fields.key.trim(),summary:fields.summary.trim()};
          if(area==='library'){
            Object.assign(spec,{slot:fields.slot,source:fields.source.trim()});
            if(fields.public_name.trim())spec.public_name=fields.public_name.trim();
            if(fields.slot==='template')spec.components=Object.entries(fields).filter(([k])=>k.startsWith('slot-')).map(([,v])=>v);
            else {
              try{spec.expr=window.parseInputJSON(fields.expr);spec.examples=window.parseInputJSON(fields.examples);}
              catch{throw Error('invalid_json');}
            }
          }else if(area==='skill')Object.assign(spec,{context:fields.context,guidance:fields.guidance.trim()});
          else Object.assign(spec,{instructions:fields.instructions.trim(),max_attempts:Number(fields.attempts),
            skills:{inspect:fields.inspect,mapping:fields.mapping}});
          Object.assign(data,{kind:area,spec});
        }
        busy=true;
        for(const b of form.querySelectorAll('button'))b.disabled=true;
        btn.setAttribute('aria-busy','true');btn.textContent='正在保存…';
        const result=await call(op,data);
        if(start!==cycle||!ticket)return;
        actor=data.actor;
        if(accounts)people=result;
        else{
          registry=result;
          if(managed&&managed.revision!==result.publication&&!await syncPublished())return;
        }
        const selected=row?.key||(accounts?result.accounts.find(x=>x.id===result.history[0].member)?.id:data.spec.key);
        author.close();
        display(area,op==='delete'?'':selected);rememberLocation();
        message(op==='create'?'已保存草案。请核对定义后再启用。':'已完成'+verb+'。');
      }catch(e){
        if(ticket)problem.textContent=note(e);
      }finally{
        busy=false;btn.removeAttribute('aria-busy');btn.textContent=op==='create'?'保存为草案':verb;
        for(const b of form.querySelectorAll('button'))b.disabled=false;
      }
    };
    author.showModal();
  }
})();
