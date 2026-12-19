/* The developer channel is independent of the normal AutoVISA login and project data. */
(()=>{
  'use strict';
  const $=q=>document.querySelector(q);
  const icon=x=>'<i data-lucide="'+x+'" aria-hidden="true"></i>';
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icons=()=>window.lucide?.createIcons();
  const modules={library:['模型库','library','新增定义'],skill:['Skills','book-marked','新增 Skill'],
    agent:['Agent 配置','bot','新增配置'],account:['账号','users','新增账号'],events:['操作记录','history','']};
  const slots={template:'模型模板',arrival:'任务到达',body:'作业结构',preemption:'抢占方式',readiness:'就绪条件',
    policy:'调度策略',machine:'执行平台',pause:'自挂起',resources:'资源规则',work:'工作守恒',order:'执行顺序',
    dispatch:'派发条件',tie:'同级选择',assumption:'附加假设',inspect:'定义解读',mapping:'映射核对',agent:'执行配置'};
  const states={builtin:'内置',active:'已启用',inactive:'已停用',draft:'草案'};
  const verbs={create:'保存草案',enable:'启用版本',disable:'停用版本',provision:'新增账号',
               suspend:'暂停登录',resume:'恢复登录',revoke:'结束会话'};
  const messages={invalid_code:'口令无效或已使用。请复制启动窗口内最新的一次性口令。',expired_code:'口令已过期。请使用启动窗口中新生成的口令。',
    too_many_attempts:'尝试次数较多，请在一分钟后重试。',expired:'管理会话已失效，请重新登录。',
    stale_accounts:'账号状态已变化，请关闭窗口并刷新。',stale_registry:'库已变化。请关闭窗口，刷新后再操作。',
    stale_record:'条目已变化，请重新载入。',immutable_version:'该版本已存在，请换用新版本号。',
    invalid_json:'请检查表达式和边界样例的 JSON。键不能重复，数值须为精确整数。',required_by_active_record:'仍有已启用的模板或配置引用此项。请先处理依赖。',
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
  const stateName=row=>row.kind==='agent'&&row.key===registry.profile?'当前使用':states[row.state];
  const author=$('#editor');
  let ticket='',registry=null,people=null,area='library',key='',shown=[],actor='',busy=false,cycle=0;
  let timer,expiresAt=0;
  function message(s,bad=false){$('#message').textContent=s;$('#message').className=bad?'error':'';}
  function clear(text=''){
    clearTimeout(timer);expiresAt=0;
    cycle++;ticket='';registry=people=null;shown=[];key='';actor='';busy=false;area='library';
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
      $('#research').hidden=$('.mobile-research').hidden=!result.reader;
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
  async function load(){
    const attempt=++cycle;
    $('#refresh').disabled=true;message('正在读取本机配置…');
    try{
      const [r,p]=await Promise.allSettled([call('inventory'),call('accounts')]);
      if(!ticket||attempt!==cycle)return;
      registry=r.value||null;people=p.value||null;
      if(!registry)area='account';
      display(area,key);
      if(!registry||!people)message(note((r.reason||p.reason)),true);
    }finally{$('#refresh').disabled=false;}
  }
  $('#refresh').onclick=load;
  const all=()=>[...(registry?.rows||[]).slice().reverse(),...(registry?.builtins||[])];
  function dependencies(r){
    if(!r)return [];
    return all().filter(x=>x.state==='active'&&((x.kind==='agent'&&Object.values(x.spec.skills).includes(r.key))||
        (x.slot==='template'&&x.spec.components.includes(r.key)))).map(x=>x.key);
  }
  function entries(){
    if(area==='account')return (people?.accounts||[]).map(r=>({...r,key:r.id,name:r.username,
      state:r.enabled?'active':'inactive',summary:r.owner?'本地所有者':'普通账号',slot:'account'}));
    if(area==='events')return [...(registry?.events||[]).map(r=>({...r,stream:'registry',item:r.name})),
      ...(people?.history||[]).map(r=>({...r,stream:'account',operation:r.action,item:
        people.accounts.find(a=>a.id===r.member)?.username||r.member}))].sort((a,b)=>Date.parse(b.changed)-Date.parse(a.changed))
      .map(r=>({...r,key:r.stream+'-'+r.revision,name:verbs[r.operation]+' · '+r.item,
        slot:r.stream,summary:when(r.changed)+' · '+r.actor}));
    const data=all().filter(r=>r.kind===area);
    return data.sort((a,b)=>Number(a.state==='builtin')-Number(b.state==='builtin')||
      Number(b.slot==='template')-Number(a.slot==='template'));
  }
  const heading=r=>r.name||r.key;
  function display(next,selected=''){
    area=next;key=selected;message('');
    for(const item of $('#nav').children){
      if(item.dataset.tab===area)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');
    }
    $('#jump').value=area;
    const [title,,add]=modules[area];
    $('#title').textContent=title;
    $('#create').hidden=!add;
    $('#create').disabled=!(area==='account'?people:registry);
    $('#create').innerHTML=icon('plus')+add;
    $('#query').value='';
    const options=area==='library'?Object.entries(slots).filter(([k])=>!['agent','mapping','inspect'].includes(k)):
      area==='events'?[['registry','配置'],['account','账号']]:Object.entries(states).filter(([k])=>area!=='account'||['active','inactive'].includes(k));
    $('#filter').innerHTML=select([['','全部'],...options]);
    list();icons();
  }
  function list(){
    const id=$('#filter').value;
    const q=$('#query').value.toLocaleLowerCase().trim();
    shown=entries().filter(r=>(!id||(area==='library'||area==='events'?r.slot:r.state)===id)&&
       [r.name,r.key,r.summary,slots[r.slot],r.actor,r.reason].join(' ').toLocaleLowerCase().includes(q));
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
    const target=$('#detail');
    const action=(id,primary=false)=>'<button data-act="'+id+'"'+(primary?' class="primary"':'')+'>'+verbs[id]+'</button>';
    const section=(id,title='',items=[])=>'<h3>'+title+'</h3>'+facts(items);
    let html='';
    if(!r)html='<h2>'+(area==='events'?'暂无记录':'未找到条目')+'</h2><p class="sub">'+
      (area==='events'?'新增或启停版本后，操作会出现在这里。':'清空筛选条件，或创建一个新版本。')+'</p>';
    else if(area==='account'){
      html='<h2>'+esc(r.username)+'</h2><p class="sub">'+esc(r.summary)+'</p>'+
        facts([['登录状态',r.enabled?'已启用':'已暂停'],['活动会话',String(r.sessions)],['创建时间',esc(when(r.created))],
          ['访问范围',r.owner?'本地工作区':'可登录，不可访问所有者工作区']])+
        '<div class="actions">'+(r.sessions?action('revoke'):'')+(r.owner?'':action(r.enabled?'suspend':'resume'))+'</div>'+
        '<p class="sub">'+(r.owner?'本地所有者受保护，不可在此停用。':'暂停登录时会同时结束已有会话。')+'</p>';
    }else if(area==='events'){
      html='<h2>'+esc(verbs[r.operation])+'</h2>'+facts([['对象',code(r.item)],['操作人',esc(r.actor)],
        ['时间',esc(when(r.changed))],['理由',esc(r.reason)],['记录序号',esc((r.stream==='account'?'账号':'配置')+' · '+r.revision)],
        ...(r.fingerprint?[['版本摘要',code(r.fingerprint)]]:[])])+'<p class="summary sub">本页分别显示最近 100 条配置记录和账号记录。操作人由本机管理者填写。</p>';
    }else{
      const deps=dependencies(r),builtin=r.state==='builtin';
      html='<h2>'+esc(r.key)+'</h2><p class="sub">'+esc([slots[r.slot],stateName(r)].join(' · '))+'</p>'+
        '<p class="summary">'+esc(r.summary)+'</p>';
      if(!builtin){
        if(r.kind==='library')html+=facts([['研究者可见名称',esc(r.spec.public_name||r.key)]]);
        html+='<div class="actions">'+(r.state==='active'?(deps.length?'':action('disable')):action('enable'))+
          '<button data-copy>创建新版本</button></div>';
        if(deps.length)html+='<p class="sub">以下条目正在使用该版本，停用前需解除依赖。 '+deps.map(code).join('、')+'</p>';
      }
      if(r.slot==='template'){
        const pairs=builtin?Object.entries(r.spec):r.spec.components.map(k=>[all().find(x=>x.key===k)?.slot,k]);
        html+=section('bindings','模板中的规则',pairs.map(([slot,k])=>[slots[slot]||slot,
          '<button class="inline" data-link="'+esc(k)+'">'+esc(k)+icon('chevron-right')+'</button>']));
      }else if(area==='skill'){
        html+=facts([['生效范围',slots[r.slot]],['使用方式',builtin?'基础 Skill，始终保留':'由启用的 Agent 在对应上下文追加']])+
        '<h3>领域指导</h3><pre tabindex="0">'+esc(r.spec.guidance)+'</pre>';
      }else if(area==='agent'){
        const agent=r.spec;
        const skills=agent.skills||{inspect:'prosa-inspect',mapping:'prosa-check-mapping'};
        html+=facts([['定义解读',code(skills.inspect)],['映射核对',code(skills.mapping)],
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
    icons();
  }
  $('#nav').onclick=e=>{const b=e.target.closest('[data-tab]');if(b)display(b.dataset.tab);};
  $('#jump').onchange=e=>display(e.target.value);
  $('#filter').onchange=$('#query').oninput=list;
  $('#list').onclick=e=>{
    const el=e.target.closest('button');
    if(!el)return;
    key=shown[Number(el.dataset.index)].key;
    for(const item of el.parentElement.children)item.removeAttribute('aria-current');
    el.setAttribute('aria-current','true');detail(shown[Number(el.dataset.index)]);
    if(matchMedia('(max-width:730px)').matches)$('#detail').scrollIntoView({block:'start'});
  };
  $('#detail').onclick=e=>{
    const b=e.target.closest('button'),row=shown.find(r=>r.key===key);
    if(!b||!row)return;
    if(b.dataset.link)display('library',b.dataset.link);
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
      const risks={enable:enable[area],disable:disable[area],
        suspend:'暂停该账号的登录，并结束已有会话。',resume:'允许该账号再次登录。',revoke:'结束该账号在本进程中的所有会话。'};
      fields='<div><strong>'+esc(heading(row))+'</strong>'+hint(risks[op])+'</div>';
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
        if(accounts)people=result;else registry=result;
        const selected=row?.key||(accounts?result.accounts.find(x=>x.id===result.history[0].member)?.id:data.spec.key);
        author.close();
        display(area,selected);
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
