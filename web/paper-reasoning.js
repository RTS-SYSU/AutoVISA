/* The reader owns the editable draft. Each reasoning run owns its input snapshot and stage results. */
function createPaperReasoning({esc,request,refresh,save,go,current,connection}){
  const active=new Set();
  const names={bidirectional:'Bidirectional',forward:'Forward',backward:'Backward',alignment:'Alignment',coverage:'Target coverage',support:'Premise support'};
  const plans={bidirectional:['forward','backward','alignment'],forward:['forward','coverage'],backward:['backward','support']};
  const descriptions={bidirectional:'Derive lemmas and decompose targets, then align the two results.',forward:'Derive lemmas from the model and check which parts of each target they cover.',backward:'Decompose the targets and check which premises the sources support.'};
  const label={model:'System description',scheduler:'Scheduler',global:'Model assumption',statement:'Analysis statement',equation:'Equation',algorithm:'Algorithm',condition:'Applicability condition',claim:'Theorem / lemma',premise:'Claim premise'};
  const groups=[['System model',['model','scheduler','global']],['Analysis',['statement','equation','algorithm','condition']],['Target premises',['premise']]];
  const button=(key,text,primary=false)=>'<button type="button" class="control '+(primary?'primary':'')+'" data-pr="'+key+'">'+esc(text)+'</button>';
  const runOf=p=>p.paperRuns?.find(r=>r.id===p.paperRunId)||p.paperRuns?.at(-1);
  const nameOf=r=>'Run '+r.number;
  const title=e=>e.title||e.body;
  const catalogState={};
  async function loadLibrary(){
    if(catalogState.loading)return;
    catalogState.loading=true;catalogState.error='';
    try{[catalogState.library,catalogState.settings]=await Promise.all([request('skills',{}),request('settings')]);}
    catch(e){catalogState.error=e.message;}finally{catalogState.loading=false;refresh();}
  }
  function modal(title,html){
    const d=document.createElement('dialog');d.className='skill-dialog ai-method-dialog pr-dialog';
    d.setAttribute('aria-label',title);d.innerHTML='<header><h2>'+esc(title)+'</h2><button type="button" data-close aria-label="Close">×</button></header>'+html;
    d.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>d.close());d.onclose=()=>d.remove();document.body.append(d);d.showModal();return d;
  }
  function inputsHtml(entries){
    return groups.map(([name,types])=>{
      const rows=entries.filter(e=>types.includes(e.type));
      return '<details class="pr-inputs"><summary>'+name+' <span>'+rows.length+'</span></summary>'+rows.map(e=>
        '<article><small>'+label[e.type]+'</small><p>'+esc(e.body)+'</p><small>'+esc(e.cites.join(' · '))+'</small></article>').join('')+'</details>';
    }).join('');
  }
  function irHtml(ir,editable=false){
    if(!ir)return '';
    const contract=window.AnalysisContract;
    const warnings=contract.contextWarnings(ir.items).map(msg=>'<p class="pr-warning">'+esc(msg)+'</p>').join('');
    return '<details class="pr-inputs" data-analysis-ir><summary>Analysis IR</summary>'+warnings+ir.items.map(row=>
      '<article>'+contract.render(row,esc)+'<details><summary>Source wording</summary><p>'+esc(row.source)+'</p><small>'+esc(row.cites.join(' · '))+'</small></details>'+
      (editable?'<button type="button" class="control" data-ir-edit="'+esc(row.id)+'">Edit draft entry</button>':'')+'</article>'
    ).join('')+'</details>';
  }
  function confirm(reader,owner){
    const entries=reader.effectiveEntries().map(e=>{
      const passages=e.sources.map(loc=>reader.location(loc));
      return {...structuredClone(e),cites:!passages.length?['Manual input']:passages.map(s=>s.title+' · '+s.label),quotes:passages.map(s=>s.quote)};
    });
    const claims=entries.filter(e=>e.type==='claim'),unscoped=entries.filter(e=>e.type==='unscoped');
    const previousGoal=owner.manualGoal||owner.workspace?.inputDraft?.goal;
    const previousFormal=claims.length===1&&claims[0].body===previousGoal?owner.manualFormal:'';
    const paper=reader.host.querySelector('[data-paper-title]').textContent;
    const d=modal('Confirm reasoning inputs','<p class="pr-paper">'+esc(paper)+'</p><fieldset><legend>Proof targets</legend>'+
      (claims.map((e,i)=>'<label class="pr-target"><input type="checkbox" value="'+esc(e.id)+'" '+(claims.length===1?'checked':'')+'><span><b>T'+(i+1)+'</b> '+esc(title(e))+'</span></label>').join('')||'<p>Add a theorem or lemma to Claims to start reasoning.</p>')+'</fieldset><div data-summary></div>'+
      (unscoped.length?'<p class="pr-warning">'+unscoped.length+' unscoped assumption'+(unscoped.length===1?'':'s')+' will be excluded. <button type="button" data-scope>Review scope</button></p>':'')+
      (reader.a.direct?'<details class="pr-inputs"><summary>Go directly to the proof canvas</summary><label>Formal statement (Rocq, optional)<textarea id="av-manual-formal" rows="3">'+esc(previousFormal||'')+'</textarea></label><button class="control" data-direct>Open proof canvas</button></details>':'')+
      '<footer><button type="button" data-close>Back to draft</button><button class="ai-save" data-next>Choose strategy →</button></footer>');
    const selected=()=>Array.from(d.querySelectorAll('input:checked'),e=>e.value);
    function snapshot(){
      const ids=selected();return entries.filter(e=>{
        if(e.type==='claim')return ids.includes(e.id);
        if(e.type==='premise')return e.targets.some(id=>ids.includes(id));
        return e.type!=='unscoped';
      });
    }
    let revision=0,confirmedIR=null;
    function showIR(ir){
      confirmedIR=ir;
      d.querySelector('[data-ir-slot]').innerHTML=irHtml(ir,true);
      d.querySelector('[data-next]').disabled=!selected().length;
      if(reader.a.direct)d.querySelector('[data-direct]').disabled=selected().length!==1||!snapshot().some(e=>e.type==='model');
    }
    async function update(){
      const rows=snapshot(),unlinked=entries.filter(e=>e.type==='premise'&&!e.targets.length).length;
      d.querySelector('[data-summary]').innerHTML=inputsHtml(rows)+'<div data-ir-slot role="status"></div>'+(unlinked?'<p class="pr-warning">'+unlinked+' unlinked target premise'+(unlinked===1?'':'s')+' will be excluded.</p>':'');
      const ticket=++revision;
      confirmedIR=null;d.querySelector('[data-next]').disabled=true;
      if(reader.a.direct)d.querySelector('[data-direct]').disabled=true;
      if(!selected().length)return;
      const slot=d.querySelector('[data-ir-slot]');slot.textContent='Preparing Analysis IR…';
      try{
        const ir=await request('build-ir',{project:owner.id,entries:rows});
        if(ticket!==revision||!d.open)return;
        if(ir?.mode!=='interpreted'||ir.items?.length!==rows.length)throw Error('Incomplete interpretation.');
        showIR(ir);
      }catch(err){
        if(ticket!==revision||!d.open)return;
        slot.innerHTML='<p>Analysis IR interpretation unavailable. '+esc(err.message)+'</p><button class="control" data-ir-retry>Retry</button> <button class="control" data-ir-source>Use exact source wording</button>';
        slot.querySelector('[data-ir-retry]').onclick=update;
        slot.querySelector('[data-ir-source]').onclick=()=>showIR(window.ProofGraph.sourceIR(rows));
      }
    }
    d.onchange=update;
    d.addEventListener('click',event=>{
      const id=event.target.closest('[data-ir-edit]')?.dataset.irEdit;
      if(id){d.close();const entry=reader.notes.entries.find(e=>e.id===id);if(entry)reader.editEntry(entry);else reader.choose(id.endsWith('assumptions')?'assumption':id.endsWith('rules')?'rules':'model');}
    });
    update();
    if(reader.a.direct){
      d.querySelector('[data-direct]').onclick=()=>{
        reader.a.direct(snapshot(),d.querySelector('#av-manual-formal').value.trim(),confirmedIR);d.close();
      };
    }
    if(unscoped.length)d.querySelector('[data-scope]').onclick=()=>{d.close();reader.folded.delete('unscoped');reader.side();reader.host.querySelector('[data-section=assumptions]')?.scrollIntoView({block:'center'});};
    d.querySelector('[data-next]').onclick=()=>{
      const runs=owner.paperRuns??=[];
      const run={id:crypto.randomUUID(),number:runs.length+1,paper,doc:reader.doc?.id||null,sourceMode:!reader.doc?'manual':reader.doc.unit==='Page'?'pdf':'manuscript',inputs:snapshot(),analysisIR:confirmedIR,created:new Date().toISOString(),strategy:'bidirectional',screen:'strategy',skills:{},agent:'',model:'',results:{}};
      run.analysisObjective=structuredClone(reader.notes.objective||null);owner.showPreparation=false;owner.paperRunId=run.id;runs.push(run);go('reasoning');d.close();
    };
  }
  function history(owner){
    return (owner.paperRuns||[]).slice().reverse().map(r=>'<button type="button" class="pr-history" data-pr-run="'+esc(r.id)+'"><strong>'+nameOf(r)+'</strong><span>'+esc(r.paper)+'</span><small>'+esc(r.screen==='done'?'Completed':r.screen==='progress'?'In progress':'Setup')+'</small></button>').join('');
  }
  function modelConfig(r){
    const {library,settings,error}=catalogState;
    if(!library||!settings)return error?'<p role="alert">'+esc(error)+'</p>'+button('load','Retry connection'):'<p role="status">Loading model and Resources…</p>';
    const revisions=[...library.skills,...(library.retiredSkills||[])];
    return '<div class="pr-config"><label>AI model<input list="pr-models" data-pr-field="model" value="'+esc(r.model||settings.model)+'" autocomplete="off"></label><datalist id="pr-models">'+[...new Set([settings.model,...(catalogState.models||[])])].map(m=>'<option value="'+esc(m)+'"></option>').join('')+'</datalist><div class="pr-links">'+button('models','List available models')+button('connection','Model connection')+'</div>'+
      plans[r.strategy].map(phase=>{
        const stage=['coverage','support'].includes(phase)?'alignment':phase;
        const chosen=r.skills[phase];
        const opts=[...new Map(library.skills.filter(s=>[stage,'agent'].includes(s.stage)).map(s=>[s.id,s])).values()];
        const pinned=chosen&&revisions.find(s=>s.id===chosen.id&&s.version===chosen.version);
        if(pinned&&!opts.some(s=>s.id===pinned.id&&s.version===pinned.version))opts.push(pinned);
        return '<div><label>'+names[phase]+' skill<select data-pr-skill="'+phase+'"><option value="">Use function default</option>'+opts.map(s=>'<option value="'+esc(s.id+'@'+s.version)+'" '+(s.id===chosen?.id&&s.version===chosen.version?'selected':'')+'>'+esc(s.name)+' · v'+s.version+'</option>').join('')+'</select></label><details class="pr-instructions"><summary>Skill instructions</summary><pre>'+esc(pinned?.instructions||'')+'</pre></details></div>';
      }).join('')+'<details><summary>Agent instructions for this run</summary><textarea data-pr-field="agent" maxlength="8000" rows="3" aria-label="Agent instructions">'+esc(r.agent)+'</textarea></details></div>';
  }
  function preparedPage(owner){
    const notes=owner.workspace?.readingNotes;
    const v=notes?.versions?.at(-1);
    if(!owner.showPreparation||!notes?.confirmed||!v?.analysis?.objective)return '';
    const L=(cn,en)=>document.documentElement.lang.startsWith('zh')?cn:en;
    const count=v.analysis.referenceKnowledge.length;
    const claims=notes.entries.some(e=>e.type==='claim');
    const action=(key,text,primary=false)=>'<button class="control '+(primary?'primary':'')+'" type="button" data-after-input="'+key+'">'+text+'</button>';
    return `<section class="pr-page mp-prepared" data-i18n-ignore>
      <div class="pr-meta">${L('模型准备','Model preparation')} · v${notes.versions.length}<span>${count?L('参考知识','References')+' · '+count:''}</span></div>
      <h2>${L('分析目标','Analysis objective')}</h2><p>${esc(window.ReadExtract.goalText(v.analysis.objective))}</p>
      ${v.open.length?'<p class="pr-warning">'+L('尚未确定的条件','Open conditions')+' · '+v.open.map(esc).join(' · ')+'</p>':''}
      <p>${L('已保存分析输入，尚未计算时间界。若要进行证明推理，请指定具体命题。','Inputs saved. No timing bound has been computed. Proof reasoning requires a specific claim.')}</p>
      <footer>${action('edit',L('编辑输入','Edit inputs'))}${claims?action('review',L('选择证明目标','Choose proof targets'),true):action('show-targets',L('添加证明目标','Add proof target'),true)}</footer>
      ${owner.paperRuns?.length?'<details class="pr-previous"><summary>'+L('历史推理','Previous runs')+'</summary>'+history(owner)+'</details>':''}
    </section>`;
  }
  function page(owner){
    const prepared=preparedPage(owner);
    if(prepared)return prepared;
    const r=runOf(owner);
    if(!r)return '<div class="pr-page"><h2>Model preparation</h2><p>Choose an analysis objective in the current model.</p>'+button('documents','Model preparation',true)+'</div>';
    const plan=plans[r.strategy],claims=r.inputs.filter(e=>e.type==='claim');
    let body='';
    if(r.screen==='strategy')body='<h2>Choose a reasoning strategy</h2><fieldset class="pr-strategies"><legend class="pr-sr">Reasoning strategy</legend>'+Object.keys(plans).map(s=>
      '<label><input type="radio" name="pr-strategy" value="'+s+'" '+(s===r.strategy?'checked':'')+'><span><strong>'+names[s]+'</strong><small>'+descriptions[s]+'</small></span></label>').join('')+'</fieldset><footer>'+button('configure','Configure AI & skills →',true)+'</footer>';
    else if(r.screen==='config')body='<h2>AI &amp; skills</h2>'+modelConfig(r)+'<footer>'+button('strategy','← Strategy')+(catalogState.library?button('start','Start reasoning',true):'')+'</footer>';
    else {
      body='<h2>'+(r.screen==='done'?'Reasoning complete':r.error?'Reasoning needs attention':'Reasoning progress')+'</h2><ol class="pr-progress"><li class="complete"><b>Inputs prepared</b><span>Snapshot saved</span></li>'+plan.map((phase,i)=>{
        const result=r.results[phase],currentPhase=phase===plan.find(s=>!r.results[s]);
        const state=result?'complete':currentPhase?'current':'';
        const status=result?(result.targets?result.targets.length+' target graph'+(result.targets.length===1?'':'s'):result.nodes.length+' candidate node'+(result.nodes.length===1?'':'s')):currentPhase?(r.error?'Interrupted':active.has(r.id)?'Running':'Ready to resume'):'Waiting';
        return '<li class="'+state+'"><b>'+names[phase]+'</b><span>'+status+'</span></li>';
      }).join('')+'</ol>';
      for(const phase of plan.filter(p=>r.results[p])){
        body+='<details class="pr-results"><summary>'+names[phase]+' results</summary>'+r.results[phase].nodes.map(n=>'<article><strong>'+esc(n.title)+'</strong><p>'+esc(n.statement)+'</p><small>'+esc(n.status)+'</small></article>').join('')+'</details>';
      }
      if(r.error)body+='<p role="alert" class="pr-warning">'+esc(r.error)+'</p>';
      if(r.screen==='done')body+='<footer>'+button('canvas','Open proof canvas →',true)+'</footer>';
      else if(!active.has(r.id))body+='<footer>'+button('connection','Model connection')+button('resume','Resume from this stage',true)+'</footer>';
    }
    const steps=[['strategy','Strategy'],['config','AI & skills'],['progress','Run']];
    const stepsHtml='<ol class="pr-steps" aria-label="Reasoning stages">'+steps.map(([step,text])=>'<li '+((r.screen==='done'?'progress':r.screen)===step?'aria-current="step"':'')+'>'+text+'</li>').join('')+'</ol>';
    return '<section class="pr-page"><div class="pr-meta">'+esc(nameOf(r)+' · '+r.paper)+'<div>'+claims.length+' target'+(claims.length===1?'':'s')+' · '+names[r.strategy]+' '+button('inputs','View inputs')+'</div></div>'+stepsHtml+body+
      (r.message?'<p role="status">'+esc(r.message)+'</p>':'')+(owner.paperRuns.length>1?'<details class="pr-previous"><summary>Other runs</summary>'+history(owner)+'</details>':'')+'</section>';
  }
  async function execute(owner,r){
    if(active.has(r.id))return;
    active.add(r.id);r.screen='progress';r.error='';r.message='';refresh();
    try{
      if(!save())throw Error('The run could not be saved in this browser.');
      for(const phase of plans[r.strategy]){
        if(r.results[phase])continue;
        const result=await request('paper-reasoning-step',{project:owner.id,run:r.id,inputs:r.inputs,analysisIR:r.analysisIR,strategy:r.strategy,phase,previous:r.results,model:r.model,agent:r.agent,skill:r.skills[phase]});
        r.results[phase]=result;
        if(!save())throw Error('Browser storage is full. Free space and resume.');
        refresh();
      }
      r.screen='done';
      if(current(owner,r)){owner.paperCanvasId=r.id;go('canvas');}else save();
    }catch(e){r.error=e.message;save();}
    finally{active.delete(r.id);refresh();}
  }
  function start(owner,r){
    if(!navigator.locks)return execute(owner,r);
    return navigator.locks.request('autovisa-paper-run-'+r.id,{ifAvailable:true},lock=>{
      if(!lock){r.message='This run is active in another tab.';refresh();return;}
      return execute(owner,r);
    });
  }
  function change(el,owner){
    const r=runOf(owner);if(!r)return;
    if(el.name==='pr-strategy'){r.strategy=el.value;save();refresh();}
    if(el.dataset.prField){r[el.dataset.prField]=el.value;save();}
    if(el.dataset.prSkill){const [id,v]=el.value.split('@');if(id)r.skills[el.dataset.prSkill]={id,version:Number(v)};else delete r.skills[el.dataset.prSkill];save();refresh();}
  }
  async function action(b,owner){
    if(b.dataset.prRun){owner.showPreparation=false;owner.paperRunId=b.dataset.prRun;go('reasoning');if(runOf(owner)?.screen==='config')await loadLibrary();return;}
    const r=runOf(owner),key=b.dataset.pr;
    if(key==='documents'){go('documents');return;}
    if(key==='inputs'){modal('Run inputs','<p class="pr-paper">'+esc(r.paper)+'</p><h3>Proof targets</h3>'+r.inputs.filter(e=>e.type==='claim').map(e=>'<p>'+esc(title(e))+'</p>').join('')+inputsHtml(r.inputs)+irHtml(r.analysisIR));return;}
    if(key==='connection'){await connection();return;}
    if(key==='models'){try{catalogState.models=(await request('models',{})).models;r.message='Choose a model from the AI model field.';}catch(e){r.message=e.message;}refresh();return;}
    if(key==='configure'||key==='load'){r.screen='config';r.message='';save();refresh();await loadLibrary();return;}
    if(key==='strategy'){r.screen='strategy';save();refresh();return;}
    if(key==='canvas'){owner.paperCanvasId=r.id;go('canvas');return;}
    if(key==='start'){
      const panel=b.closest('.pr-page');r.model=panel.querySelector('[data-pr-field=model]').value.trim();
      if(!r.model){r.message='Choose an AI model.';refresh();return;}
      r.agent=panel.querySelector('[data-pr-field=agent]').value;
      // Explicit selections are stored by onchange. Leave untouched defaults
      // to the server so a new run uses the release in force at its start.
    }
    if(key==='start'||key==='resume')await start(owner,r);
  }
  function restore(owner){if(!preparedPage(owner)&&runOf(owner)?.screen==='config'&&!catalogState.library&&!catalogState.loading&&!catalogState.error)void loadLibrary();}
  return {page,confirm,action,change,restore,history};
}
