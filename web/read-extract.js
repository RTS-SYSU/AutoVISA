/* PDF reader and source-grounded editor. The project MSA draft is the single
   editable copy; only unaccepted suggestions are stored on the document. */
(() => {
  const preparation=window.AutoVISAPreparation;
  const zh=()=>document.documentElement.lang.startsWith('zh');
  const L=(cn,en)=>zh()?cn:en;
  const labels={model:'System model',goal:'Claims',assumptions:'Assumptions',analysis:'Analysis method'};
  const goalLabels=()=>({
    reproduce:L('复现论文分析','Reproduce the paper’s analysis'),
    verify:L('验证已有命题','Verify an existing claim'),
    simplify:L('简化原有证明','Simplify a proof'),
    improve:L('改进已有上界','Improve an existing bound'),
    reanalyze:L('修改模型后重新分析','Reanalyze a modified model'),
    schedulability:L('分析可调度性','Analyze schedulability'),
    response_time:L('推导紧致的最坏响应时间上界','Bound worst-case response time tightly'),
    delay:L('推导延迟上界','Bound delay'),backlog:L('推导积压上界','Bound backlog'),
    custom:L('自定义目标','Custom objective')
  });
  const refLabels=()=>({definition:L('数学定义','Definitions'),method:L('分析方法','Methods'),
    lemma:L('引理','Lemmas'),result:L('论文结论','Results'),background:L('背景说明','Background')});
  const paperIntents=['reproduce','verify','simplify','improve','reanalyze'];
  const goalText=g=>[goalLabels()[g?.kind],g?.source?.body,g?.detail?.trim()].filter(Boolean).join(' · ');
  const glyphs={rules:'git-branch',model:'boxes',goal:'crosshair',assumptions:'list-checks',analysis:'function-square'};
  const kinds=Object.keys(labels);
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>`<i data-lucide="${name}" aria-hidden="true"></i>`;
  const button=(action,label,glyph,cls='')=>`<button type="button" data-rx="${action}" class="${cls}" aria-label="${escape(label)}" title="${escape(label)}">${glyph?icon(glyph):''}${cls==='rx-icon'?'':escape(label)}</button>`;
  const graphics=()=>window.lucide?.createIcons({attrs:{width:16,height:16,'stroke-width':1.65}});
  const sections={model:'System model',rules:'Scheduling rules',assumptions:'Assumptions',analysis:'Analysis method',goal:'Claims'};
  // Only system-wide assumptions map to the global MSA assumption field.
  const formats={
    model:['System description','model','model'],scheduler:['Scheduler','rules','model'],
    global:['Model assumption','assumptions','assumptions'],statement:['Analysis statement','analysis','analysis'],
    equation:['Equation','analysis','analysis'],algorithm:['Algorithm / code','analysis','analysis'],
    condition:['Applicability condition','analysis','analysis'],claim:['Theorem / lemma','goal','goal'],
    premise:['Claim premise','goal','goal'],unscoped:['Scope to review','unscoped',null]
  };
  const defaults={model:'model',analysis:'statement',goal:'claim',assumptions:'unscoped'};
  const manualTypes={model:'model',assumptions:'global',analysis:'statement',goal:'claim'};
  const isCode=e=>e.type==='algorithm'||(e.type==='scheduler'&&e.language);
  const codeBlock=e=>{
    const ticks=Math.max(3,...Array.from(e.body.matchAll(/`+/g),m=>m[0].length+1));
    const fence='`'.repeat(ticks);
    return fence+(e.language||'text')+'\n'+e.body+'\n'+fence;
  };
  function entryMarkdown(e){
    if(e.type==='equation')return (e.checked?'':'_Transcription needs review._\n\n')+'$$\n'+e.body+'\n$$';
    return isCode(e)?codeBlock(e):e.body;
  }
  function newEntry(type,body,sources=[]){
    return {id:crypto.randomUUID(),type,body,sources,title:'',note:'',language:type==='algorithm'?'text':'',checked:false,targets:[]};
  }
  function legacyItems(key,text,ref){
    const numbered=ref.startsWith('msa:');
    const refs=new Map(numbered?ref.slice(4).split('|').map(p=>p.split('=')):[]);
    return text.trim().split(/\n(?=- )/).filter(Boolean).map(chunk=>{
      const parts=chunk.trim().match(/((?:\s*\[\d+\])+)$|$/);
      const locators=[...parts[0].matchAll(/\[(\d+)\]/g)].map(m=>refs.get(m[1])).filter(Boolean);
      const body=(numbered?chunk.trim().slice(0,parts.index):chunk.trim()).replace(/^- /,'').trim();
      const entry=newEntry(defaults[key],body,numbered?locators:(ref?[ref]:[]));
      // Retain pre-existing input until the researcher explicitly reclassifies it.
      if(key==='assumptions')entry.legacyField=key;
      return entry;
    });
  }
  function inputField(entry){return formats[entry.type][2]||(entry.legacyField??null);}
  function projection(rows,key){
    const refs=[];
    const blocks=rows.filter(e=>inputField(e)===key).map(e=>{
      const citations=e.sources.map(loc=>{if(!refs.includes(loc))refs.push(loc);return '['+(refs.indexOf(loc)+1)+']';});
      const parents=e.targets.map(id=>rows.find(p=>p.id===id)).filter(Boolean).map(p=>p.title||p.body.slice(0,72));
      const label=e.type==='unscoped'?'Scope to review':formats[e.type][0];
      return '- **'+label+(e.title?' · '+e.title:'')+'** — '+entryMarkdown(e)+(e.note?'\n'+e.note:'')+
        (parents.length?'\nApplies to: '+parents.join(', '):'')+(citations.length?' '+citations.join(' '):'');
    });
    return {text:blocks.join('\n\n'),ref:refs.length?'msa:'+refs.map((v,i)=>(i+1)+'='+v).join('|'):''};
  }
  function loadNotes(state){
    const saved=state.readingNotes||{entries:[],snapshot:{}};
    for(const key of Object.keys(defaults)){
      const text=state.inputDraft[key]||'',ref=state.draftRefs[key+'Ref']||'';
      const prior=saved.snapshot[key];if(prior?.text===text&&prior.ref===ref)continue;
      // Review analysis inputs may edit a field outside the reader. Keep the
      // rich entries in every other field and re-read the edited field.
      const old=saved.entries.filter(e=>inputField(e)===key);
      const fresh=legacyItems(key,text,ref);
      const oldRef=prior?.ref||'';
      const oldBlocks=prior?legacyItems(key,prior.text,oldRef):[];
      const replacements=fresh.map(row=>{
        const i=oldBlocks.findIndex(b=>b&&b.body===row.body&&JSON.stringify(b.sources)===JSON.stringify(row.sources));
        if(i<0||!old[i])return row;oldBlocks[i]=null;return old[i];
      });
      saved.entries=saved.entries.filter(e=>inputField(e)!==key).concat(replacements);
      saved.snapshot[key]={text,ref};
    }
    return state.readingNotes=saved;
  }

  async function sourceHash(units){
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(units)));
    return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
  }
  const rangeKey='autovisa-paper-passage';
  let current=null;

  class Reader {
    constructor(a){
      this.a=a;this.doc=a.doc;this.page=a.page;this.zoom=1;this.generation=0;
      this.offsets=[];let pos=0;
      for(const unit of this.doc?.units||[]){this.offsets.push(pos);pos+=unit.length+1;}
      this.host=document.createElement('div');this.host.id='read-extract';this.host.className='rx';
      this.controller=new AbortController();
      if(a.preview)return;
      const state=a.state;
      const notes=this.notes=loadNotes(state);
      // Merge legacy editor copies once. A conflicting copy stays editable and
      // unscoped until the owner resolves it. A selection is never overwritten.
      if(a.legacy){
        const legacy=a.legacy;
        if(!notes.preparationText)notes.preparationText=legacy.preparationText||'';
        const ids=new Map();
        const incoming=structuredClone(legacy.entries||[]);
        for(const e of incoming){
          const same=notes.entries.find(x=>x.id===e.id||x.type===e.type&&x.body===e.body&&x.note===e.note&&JSON.stringify(x.sources)===JSON.stringify(e.sources));
          if(same&&same.body===e.body&&same.type===e.type&&same.note===e.note&&
             JSON.stringify(same.sources)===JSON.stringify(e.sources)&&same.inputSelection?.anchor===e.inputSelection?.anchor){
            ids.set(e.id,same.id);continue;
          }
          if(same||e.inputSelection&&notes.entries.some(x=>x.inputSelection)){
            if(e.inputSelection)e.archivedSelection=e.inputSelection;
            delete e.inputSelection;e.type='unscoped';e.note=L('旧版手写草稿，待核对','Earlier manual draft. Check scope.');
            const old=e.id;e.id=crypto.randomUUID();ids.set(old,e.id);
          }
          notes.entries.push(e);
        }
        for(const e of incoming)e.targets=(e.targets||[]).map(id=>ids.get(id)||id);
        a.consumeLegacy();
      }
      notes.decisions??={};notes.messages??=[];notes.versions??=a.versions||[];
      this.folded=new Set(['references','advanced']);this.message='';
      this.pending=this.doc?(this.doc.extractionSuggestions??=[]):[];this.active='';
      this.persist(false);
    }
    open(slot){
      slot.replaceWith(this.host);
      const {doc,host}=this;
      const manual=!doc;
      host.classList.toggle('mp-workspace',!this.a.preview);
      const tabs=()=>`<div class="rx-sources">${button('description','Describe system','message-square')}${doc?button('show-paper',doc.unit==='Page'?'Paper':'Manuscript','book-open'):''}${button('configure-template','Model selector','sliders-horizontal','av-model-open')}</div>`;
      const draftText=`<section class="rx-description">
        <header>${tabs()}</header>
        <div class="mp-log" aria-live="polite"></div>
        <div class="mp-compose"><label for="av-description">Describe your system</label>
        <textarea id="av-description" rows="4" placeholder="Processors, tasks, scheduling rules or assumptions…">${escape(this.notes?.preparationText||'')}</textarea>
        <div class="rx-describe-controls"><select aria-label="Entry type" data-description-type>
          <option value="auto">Automatic</option>${['model','scheduler','global','unscoped','statement','claim'].map(k=>'<option value="'+k+'">'+formats[k][0]+'</option>').join('')}</select>
          ${button('insert-description','Apply','arrow-up','rx-primary')}</div></div>
        <div class="mp-tools">${button('import-paper','Add document','paperclip')}${button('analyze-text','Extract from text','sparkles')}${button('settings','Extraction AI setup','settings-2','rx-icon')}</div></section>`;
      host.innerHTML=`<div class="rx-subhead"><span data-paper-title data-i18n-ignore>${escape(manual?this.a.name:doc.title||doc.name)}</span><span role="status" data-read-status></span></div>
      <div class="rx-layout">${this.a.preview?'':draftText}${manual?'':`<section class="rx-paper" aria-label="Paper reader">
      <header>${this.a.preview?'<strong>'+icon('book-open')+' Paper</strong>':tabs()}<div class="rx-controls">${button('prev','Previous page','chevron-left','rx-icon')}<span data-page-no></span>${button('next','Next page','chevron-right','rx-icon')}<em></em><label ${doc.unit==='Page'?'':'hidden'}>${icon('zoom-in')} <select data-zoom aria-label="Page zoom"><option value="1">Fit width</option><option value="1.25">125%</option><option value="1.5">150%</option><option value="2">200%</option></select></label></div></header>
      <div class="rx-scroll" tabindex="0" aria-label="Document"><div class="rx-sheet"><div class="rx-page"></div></div></div><div class="rx-popup" hidden></div>
      ${this.a.preview?'':`<div class="mp-tools">${button('import-paper','Add document','file-plus')}${button('settings','Extraction AI setup','settings-2','rx-icon')}${button('auto',doc.unit==='Page'?'Extract from paper':'Extract from manuscript','sparkles','rx-primary')}</div>`}
      </section>`}<aside class="rx-draft" aria-label="Model preparation"><header class="mp-model-heading"><strong>${icon('boxes')} Current model</strong><span data-model-state></span></header>
      <div class="rx-side"></div><div class="mp-confirm"></div></aside></div>
      <footer class="rx-footer">${aDocumentOptions(this.a)}<span class="mp-status" role="status"></span></footer>`;
      if(this.a.preview){
        host.querySelector('.rx-draft').remove();host.querySelector('.rx-footer').remove();
      }
      const signal=this.controller.signal;
      if(!this.a.preview){
        this.sourceMode(manual||!this.a.showSource,false);
        window.addEventListener('focus',()=>this.inspect(),{signal});
        const box=host.querySelector('#av-description');
        box.addEventListener('input',()=>{
          this.notes.preparationText=box.value;
          if(!this.a.save()){
            this.warnStorage();
            const status=host.querySelector('.mp-status');
            if(status)status.textContent=this.message;
          }
        });
        window.addEventListener('autovisa-language-change',()=>this.side(),{signal});
      }
      host.addEventListener('click',e=>{const b=e.target.closest('button');if(b){e.stopPropagation();this.click(b);}});
      host.addEventListener('toggle',e=>{
        const k=e.target.dataset.section;if(!k||!e.target.isConnected)return;
        if(e.target.open)this.folded.delete(k);else this.folded.add(k);
      },true);
      host.addEventListener('input',e=>{
        if(e.target.matches('[data-goal-detail]')){
          this.notes.objective.detail=e.target.value;
          this.message='';this.persist();this.paintPreparation(this.presentation());graphics();
        }
      });
      host.addEventListener('change',e=>{
        if(e.target.matches('[data-goal-choice],[data-goal-source]'))this.changeGoal(e.target);
        if(e.target.matches('[data-reference-target]')&&e.target.value){
          const item=this.presentation().knowledge[Number(e.target.value)];
          e.target.value='';
          if(item&&['result','lemma'].includes(item.kind))this.editEntry(newEntry('claim',item.body,item.sources));
          if(item&&['method','definition'].includes(item.kind))this.editEntry(newEntry('statement',item.body,item.sources));
        }
        if(e.target.matches('[data-zoom]')){this.zoom=Number(e.target.value);this.fit();}
        if(e.target.matches('[data-doc-choice]'))this.a.changeDoc(e.target.value);
      });
      if(manual){
        this.side();return;
      }
      this.popup=host.querySelector('.rx-popup');
      this.popup.addEventListener('pointerdown',e=>e.preventDefault());
      if(!this.a.preview)document.addEventListener('selectionchange',()=>this.selection(),{signal});
      host.addEventListener('keydown',e=>{if(e.key==='Escape'){this.popup.hidden=true;getSelection()?.removeAllRanges();}});
      this.scroller=host.querySelector('.rx-scroll');this.surface=host.querySelector('.rx-page');
      this.scroller.addEventListener('scroll',()=>{if(!this.popup.hidden)this.placeMenu();});
      this.resize=new ResizeObserver(()=>this.fit());this.resize.observe(this.scroller);
      if(!this.a.preview){
        this.side();
        if(!this.notes.confirmed&&doc.semanticDraft?.lookup==='ready'&&!doc.semanticDraft.suppressed&&
           !doc.semanticDraft.modelReview&&doc.semanticDraft.fidelity!=='reviewed'&&!doc.semanticDraft.generation)
          void this.candidateAction('mir-rematch');
      }
      this.toolbar();void this.load();
    }
    async load(){
      if(this.doc.unit!=='Page'){await this.drawPage();return;}
      try{
        const original=await originalPdf(this.doc.id,undefined,this.a.owner);
        if(!original)throw Error('Original PDF unavailable. Showing saved page text.');
        this.lib=await import('/vendor/pdfjs/pdf.min.mjs');this.lib.GlobalWorkerOptions.workerSrc='/vendor/pdfjs/pdf.worker.min.mjs';
        const data=await original.arrayBuffer();if(this.closed)return;
        this.task=this.lib.getDocument({data:new Uint8Array(data),isEvalSupported:false,useSystemFonts:true});
        this.pdf=await this.task.promise;
        const info=await this.pdf.getMetadata().catch(()=>null);
        if(this.closed)return;
        this.pdfTitle=info?.info.Title?.trim();
        if(this.pdfTitle)this.host.querySelector('[data-paper-title]').textContent=info.info.Title.trim();
        await this.drawPage();
      }catch(err){if(!this.closed){this.pdf=null;this.fallback('Original PDF unavailable. Showing saved page text.');}}
    }
    toolbar(){
      this.host.querySelector('[data-page-no]').textContent=this.page+' / '+this.doc.units.length;
      this.host.querySelector('[data-rx=prev]').disabled=this.page<=1;
      this.host.querySelector('[data-rx=next]').disabled=this.page>=this.doc.units.length;
    }
    async drawPage(){
      this.toolbar();this.clearSelection();this.scroller.scrollTop=0;
      const token=++this.generation;this.readyPage=0;
      if(this.doc.unit!=='Page'){
        this.readyPage=this.page;this.dims=null;
        const text=this.doc.units.join('\n');
        this.surface.innerHTML='<div class="rx-fallback"><pre data-offset="0" data-i18n-ignore>'+escape(text)+'</pre></div>';
        if(!this.mark&&this.page>1){
          const start=this.offsets[this.page-1];this.mark=[start,start+this.doc.units[this.page-1].length];this.scrollToMark=true;
        }
        this.restoreMark();return;
      }
      if(!this.pdf){this.fallback('Saved page text');return;}
      try{
        const page=await this.pdf.getPage(this.page);
        const content=await page.getTextContent();
        if(token!==this.generation||this.closed)return;
        const vp=page.getViewport({scale:1});this.dims=vp;
        this.surface.innerHTML='<canvas aria-hidden="true"></canvas><div class="rx-text" aria-label="Selectable paper text"></div>';
        this.surface.style.width=vp.width+'px';this.surface.style.height=vp.height+'px';this.fit();
        const canvas=this.surface.querySelector('canvas');const hi=page.getViewport({scale:2});
        canvas.width=Math.ceil(hi.width);canvas.height=Math.ceil(hi.height);
        const layer=this.surface.querySelector('.rx-text');
        const text=new this.lib.TextLayer({container:layer,textContentSource:content,viewport:vp});
        await Promise.all([text.render(),page.render({canvas,viewport:hi}).promise]);
        if(token!==this.generation||this.closed)return;
        const items=content.items.filter(i=>typeof i.str==='string');
        const joined=items.map(i=>i.str+(i.hasEOL?'\n':' ')).join('');
        let offset=this.offsets[this.page-1]-(joined.length-joined.trimStart().length);
        if(joined.trim()!==this.doc.units[this.page-1]){this.fallback('Saved page text · source edition');return;}
        text.textDivs.forEach((div,i)=>{div.dataset.offset=offset;offset+=items[i].str.length+1;});
        this.readyPage=this.page;
        if(this.page===1&&!this.pdfTitle&&!this.doc.title){
          const title=this.host.querySelector('[data-paper-title]');
          const footnote=items.find((item,i)=>i>0 && /^\d{1,2}$/.test(item.str) &&
            item.height<items[i-1].height*.85 && item.transform[5]>items[i-1].transform[5]+1 &&
            title.textContent.endsWith(items[i-1].str.trimEnd()+' '+item.str));
          if(footnote)title.textContent=title.textContent.slice(0,-footnote.str.length).trimEnd();
        }
        this.restoreMark();
      }catch(err){if(token===this.generation&&!this.closed)this.fallback('PDF preview unavailable. Showing saved page text.');}
    }
    fallback(note){
      this.readyPage=this.page;this.dims=null;this.surface.removeAttribute('style');this.surface.parentElement.removeAttribute('style');
      this.surface.innerHTML='<div class="rx-fallback"><small>'+escape(note)+'</small><pre data-offset="'+this.offsets[this.page-1]+'">'+escape(this.doc.units[this.page-1])+'</pre></div>';
      this.restoreMark();
    }
    fit(){
      if(!this.dims)return;
      const width=Math.max(120,this.scroller.clientWidth-32)*this.zoom,scale=width/this.dims.width;
      this.surface.style.transform='scale('+scale+')';
      this.surface.parentElement.style.width=width+'px';this.surface.parentElement.style.height=this.dims.height*scale+'px';
    }
    clearSelection(){
      this.selected=null;this.popup.hidden=true;CSS.highlights?.delete(rangeKey);
    }
    selection(){
      if(this.closed||!this.surface||this.readyPage!==this.page)return;
      const sel=getSelection(),range=sel?.rangeCount?sel.getRangeAt(0):null;
      if(!range||range.collapsed||!this.surface.contains(range.commonAncestorContainer)){
        if(!this.popup.contains(document.activeElement)){this.selected=null;this.popup.hidden=true;}return;
      }
      const endpoint=(node,offset,end)=>{
        const el=node.nodeType===3?node.parentElement:node;
        if(!el?.hasAttribute('data-offset'))return null;
        return Number(el.dataset.offset)+(node.nodeType===3?offset:(end?el.textContent.length:0));
      };
      const start=endpoint(range.startContainer,range.startOffset,false),end=endpoint(range.endContainer,range.endOffset,true);
      if(start===null||end===null||end<=start){this.clearSelection();return;}
      const full=this.doc.unit!=='Page';
      const unit=full?this.doc.units.join('\n'):this.doc.units[this.page-1],base=full?0:this.offsets[this.page-1];
      const quote=unit.slice(start-base,end-base);if(!quote.trim()){this.clearSelection();return;}
      this.selected=[start,end];this.range=range.cloneRange();
      if(this.popup.hidden){this.popup.innerHTML=button('categories','Add to draft','plus','rx-primary');this.popup.hidden=false;graphics();}
      this.placeMenu();
    }
    placeMenu(){
      if(!this.range||this.popup.hidden)return;
      const r=this.range.getBoundingClientRect(),box=this.scroller.parentElement.getBoundingClientRect();
      const x=Math.max(6,Math.min(r.left-box.left,box.width-this.popup.offsetWidth-8));
      this.popup.style.left=x+'px';this.popup.style.top=Math.max(46,Math.min(r.bottom-box.top+6,box.height-this.popup.offsetHeight-8))+'px';
    }
    restoreMark(){
      if(!this.mark)return;
      const [start,end]=this.mark,els=Array.from(this.surface.querySelectorAll('[data-offset]')).filter(e=>e.firstChild&&e.textContent.length);
      const overlaps=els.filter(e=>Number(e.dataset.offset)<end&&Number(e.dataset.offset)+e.textContent.length>start);
      const first=overlaps[0],last=overlaps.at(-1);
      if(!first||!last)return;
      const r=document.createRange();r.setStart(first.firstChild,Math.max(0,start-Number(first.dataset.offset)));r.setEnd(last.firstChild,Math.min(last.textContent.length,end-Number(last.dataset.offset)));
      if(CSS.highlights)CSS.highlights.set(rangeKey,new Highlight(r));
      if(this.scrollToMark){const rect=r.getBoundingClientRect(),view=this.scroller.getBoundingClientRect();this.scroller.scrollTop+=rect.top-view.top-view.height*.3;this.scrollToMark=false;}
    }
    goPage(n,mark=null){
      this.page=Math.max(1,Math.min(this.doc.units.length,n));this.a.pageChanged(this.page);this.mark=mark;this.scrollToMark=!!mark;void this.drawPage();
    }
    pageOf(offset){return this.offsets.findLastIndex(p=>p<=offset)+1;}
    warnStorage(){this.message='Storage is full. Changes are available in this tab only.';}
    location(loc){
      const [id,from,to]=loc.split(':'),doc=this.a.docs.find(d=>d.id===id);
      if(!doc)return {label:'Source unavailable',title:'Source unavailable',quote:''};
      let off=0,page=1;
      for(const unit of doc.units){if(off+unit.length>=+from)break;off+=unit.length+1;page++;}
      const title=doc.id===this.doc?.id?this.host.querySelector('[data-paper-title]').textContent:(doc.title||doc.name);
      return {label:(doc.unit==='Page'?'p. ':doc.unit+' ')+page,title,quote:doc.units.join('\n').slice(+from,+to)};
    }
    cited(e){
      return e.sources.map(loc=>{
        const s=this.location(loc);return `<button type="button" class="rx-cite" data-cite="${escape(loc)}" title="${escape(s.title+' · '+s.label)}">${icon('bookmark')}${escape(s.label)}</button>`;
      }).join('');
    }
    renderEntry(e,preview){
      const fmt=formats[e.type][0],parents=this.notes.entries.filter(r=>e.targets.includes(r.id));
      const content=e.type==='equation'?`<div class="rx-equation" data-tex="${escape(e.body)}" data-display="true">${escape(e.body)}</div>`:
        isCode(e)?`<pre class="rx-code"><code>${escape(e.body)}</code></pre>`:this.a.markdown(e.body);
      return `<article class="rx-entry"><div class="rx-entry-head"><small>${escape(fmt)}</small>${this.cited(e)}${preview?'':button('entry-'+e.id,'Edit entry','pencil','rx-icon')}</div>
        ${e.title?'<h4>'+escape(e.title)+'</h4>':''}${content}${e.note?'<p>'+escape(e.note)+'</p>':''}
        ${parents.length?'<p class="rx-applies">Applies to '+parents.map(p=>escape(p.title||p.body.slice(0,72))).join(', ')+'</p>':''}
        ${e.type==='equation'?'<span class="rx-check">'+(e.checked?'Transcription checked':'Check transcription')+'</span>':''} ${e.sourceEdited?'<span class="rx-check">Edited · view source</span> ':''}</article>`;
    }

    sourceMode(describing,save=true){
      if(save)this.a.sourceMode(!describing);
      const paper=this.host.querySelector('.rx-paper');
      if(paper)paper.hidden=describing;
      this.host.querySelector('.rx-description').hidden=!describing;
      for(const b of this.host.querySelectorAll('.rx-sources button')){
        b.setAttribute('aria-pressed',String(b.dataset.rx===(describing?'description':'show-paper')));
      }
      if(!describing&&this.scroller){this.fit();if(this.mark){this.scrollToMark=true;this.restoreMark();}}
    }
    showType(type){
      const group=formats[type][1];
      if(['analysis','goal'].includes(group))this.folded.delete('advanced');
      this.folded.delete(group);
    }
    choose(group){
      const prior=this.notes.entries.find(e=>e.inputSelection);
      const evidence=()=>window.AutoVISAInput.sourceFacts(this.notes.entries,this.a.docs||[]);
      const facts=evidence(),before=JSON.stringify(facts);
      const original=JSON.stringify(this.notes.entries);
      const summary=this.presentation();
      window.AutoVISAInput.open(this.host,prior?.inputSelection,(result,additional,removed)=>{
        if(this.closed||!this.host.isConnected||original!==JSON.stringify(this.notes.entries)||before!==JSON.stringify(evidence()))return false;
        const entries=this.notes.entries;
        this.undoSelection={entries:structuredClone(entries)};
        if(result&&!result.clear){
          const entry=prior||newEntry('model','');
          entry.body=result.body;
          entry.manualField='model';
          entry.inputSelection=result.meta;
          if(!prior)entries.push(entry);
        }
        const deleted=new Set(entries.filter(e=>removed.has(e.inputPreset)&&e.type==='global').map(e=>e.id));
        if(result?.clear&&prior)deleted.add(prior.id);
        if(deleted.size){
          this.notes.entries=entries.filter(e=>!deleted.has(e.id));
          for(const e of this.notes.entries)e.targets=e.targets.filter(id=>!deleted.has(id));
        }
        for(const ext of additional)this.notes.entries.push({...newEntry(ext.type,ext.body),...ext});
        for(const key of ['model','rules','assumptions','unscoped'])this.folded.delete(key);

        this.undoSelection.after=JSON.stringify(this.notes.entries);
        this.persist();this.side();
        this.host.querySelector('section:not([hidden]) .av-model-open')?.focus({preventScroll:true});
        return true;
      },group,this.notes.entries,facts,summary);
    }
    group(k,preview){
      const items=(preview?this.effectiveEntries():this.notes.entries).filter(e=>formats[e.type][1]===k);
      const title=sections[k]||'Scope to review';
      if(k==='unscoped'&&!items.length)return '';
      if(preview)return '<section class="rx-md-section"><h3>'+escape(title)+'</h3>'+(items.map(e=>this.renderEntry(e,true)).join('')||'<p class="rx-empty">No entries yet.</p>')+'</section>';
      return `<details data-section="${k}" class="rx-section" ${this.folded.has(k)?'':'open'}><summary>${icon(glyphs[k]||'circle-help')}<strong>${title}</strong><span>${items.length||''}</span></summary>
        ${items.map(e=>this.renderEntry(e,false)).join('')}
        <div class="av-row-actions">${button('new-'+k,'Add entry','plus','rx-add')}</div></details>`;
    }
    exportText(){
      const lines=['# '+this.host.querySelector('[data-paper-title]').textContent,''];
      const model=this.presentation();
      const pending=model.issues.filter(q=>!q.choice||q.choice==='later');
      if(pending.length)lines.push('## '+L('待确定','Open questions'),'',...pending.map(q=>'- '+q.body),'');
      for(const k of [...Object.keys(sections),'unscoped']){
        if(k==='analysis'){
          lines.push('## '+L('分析目标','Analysis objective'),'',goalText(this.notes.objective)||L('未选择','Not selected'),'');
        }
        const items=this.effectiveEntries().filter(e=>formats[e.type][1]===k);
        if(!items.length&&['unscoped','goal','analysis'].includes(k))continue;
        lines.push('## '+(sections[k]||'Scope to review'),'');
        if(!items.length)lines.push('_No entries yet._','');
        for(const e of items){
          lines.push('### '+(e.title||formats[e.type][0]),'');
          if(e.title)lines.push('_'+formats[e.type][0]+'_','');
          lines.push(entryMarkdown(e),'');
          if(e.note)lines.push(e.note,'');
          if(e.type==='equation'&&e.checked)lines.push('_Transcription checked._','');
          const parents=this.notes.entries.filter(r=>e.targets.includes(r.id));
          if(parents.length)lines.push('Applies to: '+parents.map(p=>p.title||p.body).join(', '),'');
          const cites=[...new Set(e.sources.map(loc=>{const s=this.location(loc);return s.title+' · '+s.label;}))];
          if(cites.length)lines.push(...cites.map(t=>'Source: '+t),'');
        }
      }
      if(model.objectives.length||model.knowledge.length){
        lines.push('## '+L('论文参考资料（不作为模型假设）','Paper references (excluded from model assumptions)'),'');
        for(const item of [...model.objectives,...model.knowledge]){
          const refs=item.sources.map(loc=>{const s=this.location(loc);return s.title+' · '+s.label;});
          lines.push('- '+(refLabels()[item.kind]||L('论文目标','Paper objective'))+' — '+item.body+' ('+refs.join(', ')+')');
        }
      }
      return lines.join('\n');
    }
    inputPacket(){
      const meta=this.notes.entries.find(x=>x.inputSelection)?.inputSelection;
      const drafts=(this.a.docs||[]).filter(d=>d.semanticDraft?.format==='av.project-mir/1');
      const values={...meta?.selection?.values,...meta?.fixed};
      const review=drafts.map(d=>{
        const m=d.semanticDraft,view=window.AutoVISAPaperModel.summarize(m.claims,values,m.conflicts||[]);
        const excluded=m.claims.flatMap((r,i)=>this.notes.decisions[d.id+'/'+m.document+'/'+r.anchor.join('-')+'/'+(m.generation||'legacy')+'/'+i]==='exclude'?[i]:[]);
        return {format:m.format,authority:'candidate_only',name:d.name,lookup:m.lookup,matchVersion:m.matchVersion,catalog:m.catalog,excluded,
          taskParameters:window.AutoVISAPaperModel.taskParameters(m.claims),
          modelGroups:view.panels.map(g=>({topic:g.kind,subject:g.subject,facts:g.facts.map(f=>({match:f.match,claims:f.items.flatMap(i=>i.indices)}))})),
          document:m.document,publication:m.publication,matchRevision:m.matchRevision,claims:m.claims,fidelity:m.fidelity,modelReview:m.modelReview,
          suppressed:!!m.suppressed,conflicts:m.conflicts,flags:view.panels.filter(g=>g.issues.size).map(g=>({topic:g.kind,issues:[...g.issues]})),
          gaps:(m.gaps||[]).filter(g=>g.kind!=='catalog'||!Object.hasOwn(values,g.facet))};
      });
      const packet={format:'av.input-handoff/1',authority:'candidate_only',revision:meta?.revision,
        selection:meta?.selection,taskModel:meta?.taskModel,anchor:meta?.anchor,symbolic:meta?.symbolic,
        origins:meta?.origins,globalPolicy:meta?.globalPolicy,review,confirmed:this.notes.confirmed===this.signature(),
        analysis:this.analysisPacket(this.presentation()),
        unresolved:this.presentation().issues.filter(x=>!x.choice||x.choice==='later').map(x=>x.body),decisions:this.notes.decisions,versions:this.notes.versions.length,
        notes:this.notes.entries.filter(e=>!e.inputSelection).map(e=>({
          type:e.type,body:e.body,scope:e.note,targets:e.targets,id:e.id,sources:e.sources,title:e.title}))};
      // Include the actual evidence for the opt-in developer export only.
      packet.analysis.evidence=Object.fromEntries([...new Set([...packet.analysis.sourceObjectives,
        ...packet.analysis.referenceKnowledge].flatMap(x=>x.sources))].map(loc=>[loc,this.location(loc)]));
      return packet;
    }
    exportFile(){
      const link=document.createElement('a'),blob=new Blob([this.exportText()],{type:'text/markdown;charset=utf-8'});
      link.href=URL.createObjectURL(blob);link.download=(this.doc?.name||this.a.name).replace(/\.[^.]+$/,'')+'-analysis.md';
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    }
    persist(change=true){
      if(this.undoSelection&&this.undoSelection.after!==JSON.stringify(this.notes.entries))this.undoSelection=null;
      if(this.notes.entries.some(e=>e.inputSelection?.origins)){
        const live=window.AutoVISAInput.sourceFacts(this.notes.entries,this.a.docs||[]);
        for(const e of this.notes.entries)for(const o of Object.values(e.inputSelection?.origins||{})){
          o.sources=o.sources.filter(s=>live.some(f=>s.entry===f.entry&&s.field===f.field&&s.loc===f.loc&&s.quote===f.quote));
          if(!o.sources.length&&o.mode==='paper')o.mode='detached';
        }
      }
      const state=this.a.state,rows=this.effectiveEntries();
      if(rows.length)this.a.start();
      for(const key of Object.keys(defaults)){
        const next=projection(rows,key),old=this.notes.snapshot[key];
        if(change||!old||rows.some(r=>r.prepared)||this.a.legacy){
          state.inputDraft[key]=next.text;state.draftRefs[key+'Ref']=next.ref;this.notes.snapshot[key]=next;
        }
      }
      state.readingNotes=this.notes;
      if(this.notes.confirmed&&this.notes.confirmed!==this.signature())delete this.notes.confirmed;
      const ok=this.a.save();
      if(!ok)this.warnStorage();
      if(ok)this.inspect();
      return ok;
    }
    editEntry(entry,proposal=null){
      const e=structuredClone(entry),d=document.createElement('dialog');d.className='rx-dialog';
      const existing=this.notes.entries.some(x=>x.id===e.id);
      d.innerHTML=`<form><header><h2>${proposal?'Review suggestion':existing?'Edit entry':'Add to draft'}</h2><button type="button" data-close aria-label="Close">×</button></header>
        <div class="rx-form"><label>Entry type<select name="type">${Object.entries(formats).map(([v,[label]])=>`<option value="${v}" ${e.type===v?'selected':''}>${escape(label)}</option>`).join('')}</select></label>
        ${e.sources.length?`<details class="rx-original"><summary>Original passage · ${escape(this.location(e.sources[0]).label)}</summary><blockquote>${escape(this.location(e.sources[0]).quote)}</blockquote></details>`:''}
        <label>Title (optional)<input name="title" value="${escape(e.title)}"></label>
        <label><span data-body-label></span><textarea name="body" required>${escape(e.body)}</textarea></label>
        <label data-code>Code language<input name="language" value="${escape(e.language)}" placeholder="text, python, pseudocode"></label>
        <label data-description>Symbols and interpretation<textarea name="note" rows="2">${escape(e.note)}</textarea></label>
        <label data-verified class="rx-checkbox"><input name="checked" type="checkbox" ${e.checked?'checked':''}>${!this.doc?'Formula checked':'Transcription checked against the source'}</label>
        <fieldset data-targets></fieldset><p role="alert"></p></div>
        <footer><button type="button" data-close>Cancel</button>${existing?'<button type="button" data-remove>Remove entry</button>':''}<button class="rx-save" type="submit">${existing?'Save changes':proposal?'Accept suggestion':'Add to draft'}</button></footer></form>`;
      this.host.append(d);const f=d.querySelector('form');
      const refresh=()=>{
        const type=f.elements.type.value,eq=type==='equation',code=type==='algorithm'||type==='scheduler';
        d.querySelector('[data-body-label]').textContent=eq?'Formula · LaTeX':type==='algorithm'?'Code or pseudocode':'Statement';
        d.querySelector('[data-code]').hidden=!code;d.querySelector('[data-verified]').hidden=!eq;d.querySelector('[data-description]').hidden=!eq&&!e.note;
        const box=d.querySelector('[data-targets]'),scope=type==='condition'?'analysis':type==='premise'?'goal':null;
        const choices=this.notes.entries.filter(x=>scope&&formats[x.type][1]===scope&&!['premise','condition'].includes(x.type)&&x.id!==e.id);
        box.hidden=!choices.length;box.innerHTML='<legend>Applies to</legend>'+choices.map(x=>`<label class="rx-checkbox"><input name="target" type="checkbox" value="${x.id}" ${e.targets.includes(x.id)?'checked':''}>${escape(x.title||x.body.slice(0,90))}</label>`).join('');
      };
      refresh();f.elements.type.onchange=()=>{f.elements.checked.checked=false;refresh();};f.elements.body.oninput=()=>{f.elements.checked.checked=false;};
      d.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>d.close());
      const remove=d.querySelector('[data-remove]');
      if(remove)remove.onclick=async()=>{
        if(!await window.AutoVISALanguage.confirm('Remove this entry from the draft?')||!d.isConnected||this.closed)return;
        this.notes.entries=this.notes.entries.filter(item=>item.id!==e.id);
        for(const item of this.notes.entries)item.targets=item.targets.filter(id=>id!==e.id);
        this.persist();d.close();this.side();
        this.host.querySelector('[data-rx="new-'+formats[e.type][1]+'"]')?.focus();
      };
      f.onsubmit=event=>{
        event.preventDefault();const form=new FormData(f);const type=form.get('type'),body=form.get('body').trim(),language=form.get('language').trim();
        const err=d.querySelector('[role=alert]');if(!body){err.textContent='Enter the statement, formula or code.';return;}
        if(type==='equation'&&form.has('checked')){
          try{window.katex.renderToString(body,{throwOnError:true,trust:false});}catch{err.textContent='Check the LaTeX before confirming the transcription.';return;}
        }
        if(['scheduler','algorithm'].includes(type)&&!/^[\w.+#-]*$/.test(language)){err.textContent='Enter a single language name.';return;}
        Object.assign(e,{type,body,title:form.get('title').trim(),note:form.get('note').trim(),language:['scheduler','algorithm'].includes(type)?language:'',checked:type==='equation'&&form.has('checked'),targets:form.getAll('target')});
        if(e.type!==entry.type){delete e.legacyField;delete e.manualField;}
        if(e.body!==entry.body||e.type!==entry.type){
          delete e.inputSelection;delete e.inputPreset;
          if(e.sources.length&&e.body!==entry.body)e.sourceEdited=true;
        }
        if(e.title||e.note||e.targets.length){delete e.inputPreset;delete e.inputSelection;}
        if(!e.sources.length){
          const field=Object.keys(manualTypes).find(key=>manualTypes[key]===type);
          if(field)e.manualField=field;
        }
        delete e.conflict;
        if(existing)this.notes.entries[this.notes.entries.findIndex(x=>x.id===e.id)]=e;else this.notes.entries.push(e);
        if(proposal)this.pending.splice(this.pending.indexOf(proposal),1);
        this.showType(type);this.persist();d.close();this.side();
        this.host.querySelector('[data-rx="entry-'+e.id+'"]')?.scrollIntoView({block:'nearest'});
      };
      d.onclose=()=>d.remove();d.showModal();
    }

    suggestedEntry(proposal){
      const spans=[proposal.anchor,...(proposal.basis?[proposal.basis]:[])];
      const body=proposal.body.trim();
      const entry=newEntry(defaults[proposal.kind],body,spans.map(span=>this.doc.id+':'+span.join(':')));
      if(['model','assumptions'].includes(proposal.kind)&&proposal.evidence){
        const {scope,category}=proposal.evidence;
        if(scope&&scope!=='system'){
          entry.type='unscoped';
          entry.note=scope==='local'?'Local condition':'Scope to review';
        }else if(category==='rules')entry.type='scheduler';
        entry.paperEvidence={...proposal.evidence,body:entry.body,type:entry.type};
      }
      if(proposal.kind==='analysis'){
        const formula=body.match(/^\$\$([\s\S]+)\$\$$/);
        const code=body.match(/^```([\w+-]*)\n([\s\S]+)\n```$/);
        if(formula){entry.type='equation';entry.body=formula[1].trim();}
        if(code){entry.type='algorithm';entry.body=code[2];entry.language=code[1]||'text';}
      }
      return entry;
    }
    acceptAll(){
      const entries=this.pending.map(p=>this.suggestedEntry(p));
      if(!entries.length)return;
      for(const entry of entries){
        this.notes.entries.push(entry);
        this.folded.delete(formats[entry.type][1]);
      }
      this.pending.length=0;
      this.message='Added '+entries.length+' suggestion'+(entries.length===1?'':'s')+' to the draft.';
      this.canPrefill=window.AutoVISAInput?.sourceFacts(entries,this.a.docs||[]).length>0;
      this.persist();this.side();
      this.host.querySelector('.mp-status')?.focus();
    }

    async candidateAction(action){
      const m=this.doc.semanticDraft;
      if(!m||this.busy)return;
      const units=this.doc.units.slice(),digest=await sourceHash(units);
      if(this.closed||this.busy||this.doc.semanticDraft!==m)return;
      if(m.document!==digest||JSON.stringify(units)!==JSON.stringify(this.doc.units)){
        this.message='The source changed. Extract again.';this.side();return;
      }
      if(action==='mir-rematch'){
        if(m.lookup==='off')return;
        const original=this.signature();
        const unchanged=()=>this.doc.semanticDraft===m&&this.signature()===original&&
          JSON.stringify(units)===JSON.stringify(this.doc.units);
        this.busy=true;this.side();
        try{
          const candidate=await window.AutoVISAInput.rematch(this.doc,m);
          const saved=await this.applyCandidate({candidate,publication:m.publication,model:m.model},digest,unchanged,true);
          if(!saved)this.message='Changes detected. Saved draft kept.';
        }catch{
          this.message=document.documentElement.lang.startsWith('zh')?'模型库不可用或版本已变，保留原草稿。':'Catalog unavailable or changed. Saved draft kept.';
        }finally{this.busy=false;if(!this.closed)this.side();}
        return;
      }
    }
    async applyCandidate(result,version,unchanged,rematching=false,d=this.doc){
      const prior=this.notes.entries.find(x=>x.inputSelection);
      const mir={...result.candidate,generation:rematching?(d.semanticDraft?.generation||'legacy'):crypto.randomUUID(),publication:result.publication,model:result.model,document:version};
      mir.taskParameters=window.AutoVISAPaperModel.taskParameters(mir.claims);
      let fill={conflicts:[]};
      if(mir.lookup==='ready'){
        try{
          const other=window.AutoVISAInput.sourceFacts(this.notes.entries,this.a.docs).filter(f=>!f.catalog||!f.loc.startsWith(d.id+':'));
          fill=await window.AutoVISAInput.autoFill(prior?.inputSelection,d,mir,other);
        }catch(e){if(rematching)throw e;mir.lookup=e.message==='stale'?'stale':'unavailable';mir.suppressed=true;}
      }
      if(this.closed||!unchanged())return false;
      if(!this.a.docs.includes(d))this.a.docs.push(d);
      const previous=d.semanticDraft;
      this.undoSelection={entries:structuredClone(this.notes.entries),paper:true,previous,doc:d};
      mir.conflicts=fill.conflicts;d.semanticDraft=mir;
      if(fill.meta){
        const entry=prior||newEntry('model','');
        entry.inputSelection=fill.meta;entry.body=fill.body;
        if(!prior)this.notes.entries.push(entry);
      }
      for(const k of ['model','rules','assumptions'])this.folded.delete(k);
      const zh=document.documentElement.lang.startsWith('zh');
      this.message=fill.conflicts.length?(zh?'已保留现有选择，请核对冲突项。':'Current choices kept. Review conflicting options.'):
        mir.suppressed?L('暂时无法匹配，已保留原文。','Matching unavailable. Source wording preserved.'):L('已更新模型草稿。','Model draft updated.');
      this.undoSelection.after=JSON.stringify(this.notes.entries);
      this.persist();
      return true;
    }
    presentation(){
      return preparation.compose(this.notes,this.a.docs,zh()?'zh':'en',window.AutoVISAInput);
    }
    effectiveEntries(){
      return preparation.effective(this.notes,this.presentation());
    }
    signature(){
      // Locale-independent revision: a language switch does not edit a model.
      return JSON.stringify([this.notes.entries.map(e=>
        [e.id,e.inputSelection?.anchor||e.body,e.inputSelection?.globalPolicy,e.note,e.type,e.sources,e.targets,e.title,e.checked,e.language]),
        this.notes.decisions,this.notes.objective,
        this.a.docs.filter(d=>d.semanticDraft).map(d=>[d.id,d.semanticDraft.document,d.semanticDraft.publication?.revision,d.semanticDraft.generation,d.semanticDraft.excluded])]);
    }
    inspect(onContinue=false){
      clearTimeout(this.inspectionTimer);
      if(!['127.0.0.1','localhost'].includes(location.hostname))return;
      const send=async()=>{
        if(this.closed)return;
        try{
          const response=await window.WorkspaceStorage.request('/api/input/inspection',{cache:'no-store'});
          if(!response.ok||!(await response.json()).enabled||this.closed&&!onContinue)return;
          const packet=this.inputPacket();
          const evidence=packet.selection?window.AutoVISAPaperModel.mathEvidence(packet):{};
          await window.WorkspaceStorage.request('/api/input/inspection',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({id:this.a.owner,name:this.a.name,packet,evidence})});
        }catch{/* The optional local console is independent of model persistence. */}
      };
      if(onContinue)void send();else this.inspectionTimer=setTimeout(send,260);
    }
    async describe(ai){
      const box=this.host.querySelector('#av-description'),raw=box.value.trim();
      if(!raw||this.busy){box.focus();return;}
      const mode=this.host.querySelector('[data-description-type]').value;
      const before=this.signature(),original=box.value;
      const unchanged=()=>!this.closed&&before===this.signature()&&box.value===original;
      this.busy=true;this.message='';this.side();
      try{
        let doc=null;
        if(ai){
          const settings=await this.a.request('settings');
          if(!unchanged())return;
          if(!settings.keySource){this.message=L('请先配置模型连接。','Set up a model connection first.');await this.a.settings();return;}
          doc={id:crypto.randomUUID(),name:L('手写输入','Written input')+' '+(1+this.a.docs.filter(d=>d.written).length),
            units:[raw],unit:'Paragraph',written:true,importedAt:new Date().toISOString()};
          const version=await sourceHash(doc.units);
          const result=await this.a.request('draft',{project:this.a.owner,purpose:'preparation',units:doc.units});
          if(!unchanged()){this.message=L('输入已变化，保留原稿。','Input changed. Kept your draft.');return;}
          if(!result.candidate?.claims?.length&&!result.candidate?.analysis?.objectives?.length&&!result.candidate?.analysis?.references?.length)throw Error(L('没有可定位的声明，可直接应用原文。','No anchored statements. Apply the original wording instead.'));
          if(!await this.applyCandidate(result,version,unchanged,false,doc))throw Error('Input changed. Kept your draft.');
        }else{
          const pick=this.notes.entries.find(e=>e.inputSelection);
          let result;
          try{
            result=mode==='auto'?await window.AutoVISAInput.describeText(pick?.inputSelection,raw):{rows:[{type:mode,raw}]};
          }catch{
            result={rows:window.AutoVISAInput.paperText(raw)};this.message=L('模型库暂不可用，已保留原文。','Library unavailable. Kept your wording.');
          }
          if(!unchanged()){this.message=L('输入已变化，请重新应用。','Input changed. Apply again.');return;}
          const entries=this.notes.entries;
          this.undoSelection={entries:structuredClone(entries)};
          if(result.meta){
            const entry=pick||newEntry('model','');
            entry.inputSelection=result.meta;entry.body=L('模型选择','Model selection');
            if(!pick)entries.push(entry);
          }
          for(const row of result.rows){
            if(entries.some(e=>e.type===row.type&&e.body.trim()===row.raw.trim()))continue;
            const entry=newEntry(row.type,row.raw);
            const field=Object.keys(manualTypes).find(k=>manualTypes[k]===entry.type);
            if(field)entry.manualField=field;
            if(result.conflicts?.some(k=>Object.hasOwn(row.values||{},k))){
              entry.conflict=true;entry.note=L('与当前选择冲突，请核对。','Conflicts with current choices. Check before use.');
            }
            entries.push(entry);
          }
          this.undoSelection.after=JSON.stringify(entries);
          this.showType(result.rows[0]?.type||'model');
        }
        this.notes.messages.push({body:raw,ai,at:new Date().toISOString()});
        box.value='';this.notes.preparationText='';
        this.persist();
        if(doc)this.a.changeDoc(doc.id);
      }catch(err){this.message=err.message||'Extraction failed.';}
      finally{this.busy=false;if(!this.closed)this.side();}
    }
    analysisPacket(model){
      return {objective:this.notes.objective||null,sourceObjectives:model.objectives,
        referenceKnowledge:model.knowledge,referenceRole:'reference_only'};
    }
    changeGoal(select){
      const model=this.presentation(),old=this.notes.objective;
      const kind=select.hasAttribute('data-goal-choice')?select.value:old?.kind;
      const index=this.host.querySelector('[data-goal-source]')?.value||0;
      const source=paperIntents.includes(kind)?model.objectives[index]:null;
      const details=this.notes.objectiveDetails??={};
      if(old)details[old.kind]=old.detail;
      if(!kind)delete this.notes.objective;
      else this.notes.objective={kind,detail:details[kind]||'',source:source||null};
      this.editGoal=false;this.message='';this.persist();this.side();
      const focus=kind==='custom'?'[data-goal-detail]':select.hasAttribute('data-goal-source')?'[data-goal-source]':'[data-goal-choice]';
      this.host.querySelector(focus)?.focus({preventScroll:true});
      this.host.querySelector('.mp-objective')?.scrollIntoView({block:'nearest'});
    }
    goalSourceIndex(model){
      const src=this.notes.objective?.source;
      return src?model.objectives.findIndex(x=>x.body===src.body&&x.kind===src.kind&&x.sources[0]===src.sources[0]):0;
    }
    objectiveHTML(model){
      const goal=this.notes.objective,kind=goal?.kind,labels=goalLabels();
      const linked=paperIntents.includes(kind),sourceIndex=this.goalSourceIndex(model);
      const item=model.objectives[sourceIndex];
      const showPaper=model.objectives.length||goal?.source;
      const option=k=>'<option value="'+k+'" '+(kind===k?'selected':'')+'>'+escape(labels[k])+'</option>';
      const paperOptions=paperIntents.filter(k=>showPaper||!['reproduce','reanalyze'].includes(k)||k===kind);
      const general=Object.keys(labels).filter(k=>!paperIntents.includes(k));
      const menu=showPaper?'<optgroup label="'+L('基于论文','Based on the paper')+'">'+paperOptions.map(option).join('')+'</optgroup>'+
         '<optgroup label="'+L('自主分析','Independent analysis')+'">'+general.map(option).join('')+'</optgroup>':
         [...general.slice(0,-1),...paperOptions,'custom'].map(option).join('');
      const pickSource=linked&&(model.objectives.length>1||sourceIndex===-1)?
        '<select data-goal-source aria-label="'+L('关联论文目标','Linked paper objective')+'">'+(sourceIndex===-1?'<option value="">'+L('请重新选择来源','Reselect the source')+'</option>':'')+
        model.objectives.map((v,i)=>'<option value="'+i+'" '+(sourceIndex===i?'selected':'')+'>'+escape(v.body)+'</option>').join('')+'</select>':'';
      const hint=sourceIndex===-1?'<p role="alert">'+L('原目标来源已变，请重新选择。','The original objective changed. Choose the source again.')+'</p>':
        item?'<p class="mp-paper-aim"><strong>'+L('论文目标','Paper objective')+'</strong> '+escape(item.body)+' '+this.citations(item.sources)+'</p>':'';
      const edit=kind==='custom'||this.editGoal||!!goal?.detail;
      return `<section class="mp-section mp-objective" data-section="objective" data-i18n-ignore>
        <header><h3>${icon('crosshair')}${L('分析目标','Analysis objective')}</h3>
        ${kind&&!edit?button('edit-objective',L('补充目标','Refine objective'),'pencil','rx-icon'):''}</header>
        ${hint}${pickSource}
        <select data-goal-choice aria-label="${L('分析目标','Analysis objective')}">
          <option value="">${L('选择你要分析的问题','Choose what to analyze')}</option>${menu}</select>
        ${edit?`<textarea rows="2" maxlength="2400" data-goal-detail aria-label="${L('具体目标','Objective details')}" placeholder="${L('例如，推导任务 τᵢ 的最坏响应时间上界。','For example, bound the worst-case response time of task τᵢ.')}">${escape(goal?.detail)}</textarea>`:''}
        </section>`;
    }
    referencesHTML(model){
      if(!model.knowledge.length)return '';
      const labels=refLabels();
      const groups=Object.entries(labels).map(([key,label])=>{
        const items=model.knowledge.filter(x=>x.kind===key);
        return items.length?'<h4>'+label+'</h4>'+items.map(x=>'<p>'+escape(x.body)+' '+this.citations(x.sources)+'</p>').join(''):'';
      }).join('');
      return `<details class="mp-disclosure mp-refs" data-section="references" ${this.folded.has('references')?'':'open'} data-i18n-ignore>
        <summary>${L('参考知识','Reference knowledge')}<span>${model.knowledge.length}</span></summary>
        <p class="mp-empty">${L('来自原文，仅供分析参考，不作为模型假设。','Saved from sources and excluded from model assumptions.')}</p>${groups}</details>`;
    }
    legacyProposals(){
      if(!this.pending.length)return '';
      return `<section class="rx-proposals"><header class="rx-proposal-heading"><h3>Suggested additions · ${this.pending.length}</h3>${button('accept-all','Accept all','list-checks','rx-accept-all')}</header>${this.pending.map((p,i)=>`<article><small>${p.evidence?.category==='rules'?'Rules':labels[p.kind]}${p.evidence?.scope==='local'?' · Local condition':p.evidence?.scope==='unknown'?' · Scope to review':''} · <button type="button" class="rx-cite" data-cite="${escape(this.doc.id+':'+p.anchor.join(':'))}">p. ${this.pageOf(p.anchor[0])}</button></small>${this.a.markdown(p.body)}<div>${button('accept-'+i,'Review & accept','check')}${button('dismiss-'+i,'Dismiss','x')}</div></article>`).join('')}</section>`;
    }
    proofTools(model){
      const options=kinds=>model.knowledge.map((v,i)=>kinds.includes(v.kind)?
        '<option value="'+i+'">'+escape(v.body)+'</option>':'').join('');
      const targets=options(['lemma','result']),methods=options(['definition','method']);
      const hasClaims=this.notes.entries.some(e=>e.type==='claim');
      const count=this.notes.entries.filter(e=>['goal','analysis'].includes(formats[e.type][1])).length;
      return `<details class="mp-disclosure mp-advanced" data-section="advanced" ${this.folded.has('advanced')?'':'open'}>
        <summary>${L('分析方法与证明目标','Methods & proof targets')}<span>${count||L('可选','Optional')}</span></summary>
        ${targets||methods?`<select data-reference-target aria-label="${L('选用参考知识','Use a reference')}">
          <option value="">${L('选择要引用的原文条目…','Use an item from the paper…')}</option>
          ${targets?'<optgroup label="'+L('作为证明目标','As a proof target')+'">'+targets+'</optgroup>':''}
          ${methods?'<optgroup label="'+L('作为分析笔记','As an analysis note')+'">'+methods+'</optgroup>':''}</select>`:''}
        ${this.group('analysis',false)}${this.group('goal',false)}
        ${hasClaims?button('review',L('选择证明目标','Choose proof targets'),'arrow-right'):''}</details>`;
    }
    previewMarkdown(){
      const dialog=document.createElement('dialog');
      dialog.className='rx-dialog mp-history';
      dialog.innerHTML=`<header><h2>Markdown</h2><button type="button" data-close aria-label="Close">×</button></header>
        <div class="rx-form"><article class="rx-document"><h2>${escape(this.host.querySelector('[data-paper-title]').textContent)}</h2>
        <h3>${L('分析目标','Analysis objective')}</h3><p>${escape(goalText(this.notes.objective)||'—')}</p>
        ${[...Object.keys(sections),'unscoped'].map(k=>this.group(k,true)).join('')}${this.referencesHTML(this.presentation())}</article></div>
        <footer>${button('export','Export .md','download','rx-primary')}</footer>`;
      this.host.append(dialog);dialog.querySelector('[data-close]').onclick=()=>dialog.close();
      dialog.addEventListener('click',e=>{if(e.target.closest('[data-cite]'))dialog.close();});
      dialog.onclose=()=>dialog.remove();dialog.showModal();graphics();this.a.math();
    }
    confirmModel(proof=false){
      if(this.busy)return;
      const model=this.presentation();
      const open=model.issues.filter(x=>x.kind!=='guide'&&!x.choice);
      if(open.length){
        this.message=L('请处理标出的歧义或选择暂留。','Resolve or defer the highlighted questions.');
        this.side();this.host.querySelector('.mp-question:not(.mp-guide) button')?.focus();return;
      }
      const goal=this.notes.objective;
      if(!goal||goal.kind==='custom'&&!goal.detail?.trim()||this.goalSourceIndex(model)<0){
        this.message=L('请先确定分析目标。','Choose an analysis objective first.');
        this.side();
        this.host.querySelector(goal?.kind==='custom'?'[data-goal-detail]':goal?.source?'[data-goal-source]':'[data-goal-choice]')?.focus();
        return;
      }
      const sections=Object.fromEntries(Object.entries(model.parts).map(([k,items])=>[k,items.map(x=>x.body).join('\n')]));
      if(!Object.values(sections).some(Boolean)){
        this.message=L('请先补充系统模型。','Add a system model first.');this.side();return;
      }
      if(this.notes.confirmed!==this.signature()){
        const snapshot={sections,at:new Date().toISOString(),open:model.issues.filter(i=>i.choice==='later'||i.kind==='guide').map(i=>i.body),
          analysis:structuredClone(this.analysisPacket(model)),
          sources:this.a.docs.filter(d=>d.semanticDraft).map(d=>({id:d.id,name:d.name,document:d.semanticDraft.document,generation:d.semanticDraft.generation})),
          anchor:this.notes.entries.find(e=>e.inputSelection)?.inputSelection.anchor};
        this.notes.versions.push(snapshot);this.notes.confirmed=this.signature();
        this.message='';
        if(!this.persist()){delete this.notes.confirmed;this.notes.versions.pop();this.side();return;}
        this.undoSelection=null;
      }
      this.side();
      if(proof)this.a.review(this);
      else {this.inspect(true);this.a.continueAnalysis();}
    }
    history(){
      const d=document.createElement('dialog');d.className='rx-dialog mp-history';d.setAttribute('aria-label',L('版本历史','Version history'));
      const versions=this.notes.versions;
      d.innerHTML=`<header><h2>${L('版本历史','Version history')}</h2><button type="button" data-close aria-label="Close">×</button></header>
        <div class="rx-form">${versions.length?'<select aria-label="Version">'+versions.map((v,i)=>'<option value="'+i+'">v'+(i+1)+' · '+escape(new Date(v.at).toLocaleString())+'</option>').reverse().join('')+'</select>':'<p>'+L('确认模型后，版本将显示在这里。','Confirm a model to save its first version.')+'</p>'}<div data-compare></div></div>`;
      const select=d.querySelector('select');
      if(select){
        const update=()=>{
          const saved=versions[+select.value],model=this.presentation();
          d.querySelector('[data-compare]').innerHTML=Object.entries(saved.sections).map(([k,body])=>{
            const next=model.parts[k].map(x=>x.body).join('\n');
            return '<h3>'+escape(window.AutoVISAInput.text(k))+'</h3><p>'+escape(body||'—')+'</p>'+
              (body===next?'':'<p class="mp-difference"><strong>'+L('当前草稿','Current draft')+'</strong><br>'+escape(next||'—')+'</p>');
          }).join('')+'<h3>'+L('分析目标','Analysis objective')+'</h3><p>'+escape(goalText(saved.analysis?.objective)||'—')+'</p>'+
            (goalText(saved.analysis?.objective)===goalText(this.notes.objective)?'':'<p class="mp-difference">'+escape(goalText(this.notes.objective)||'—')+'</p>')+(saved.open.length?'<p>'+escape(saved.open.join(' · '))+'</p>':'');
        };select.onchange=update;update();
      }
      this.host.append(d);d.querySelector('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();d.showModal();
    }
    preparationAction(action,b){
      if(action==='versions'){this.history();return true;}
      if(action==='confirm-model'){this.confirmModel();return true;}
      if(action==='edit-objective'){
        this.editGoal=true;this.side();this.host.querySelector('[data-goal-detail]')?.focus();return true;
      }
      if(action==='review'){this.confirmModel(true);return true;}
      if(action==='show-targets'){
        this.folded.delete('advanced');this.folded.delete('goal');this.side();
        const select=this.presentation().knowledge.some(x=>['result','lemma'].includes(x.kind))&&this.host.querySelector('[data-reference-target]');
        if(select){select.scrollIntoView({block:'center'});select.focus();}
        else this.editEntry(newEntry('claim',''));
        return true;
      }
      if(action==='preview-markdown'){this.previewMarkdown();return true;}
      if(action==='analyze-text'){void this.describe(true);return true;}
      if(action==='reopen'){delete this.notes.confirmed;this.persist();this.side();return true;}
      if(action==='resolve'){
        const item=this.questions[+b.dataset.issue];
        if(!item)return true;
        const choice=b.dataset.choice;
        if(choice==='reset')delete this.notes.decisions[item.key];
        else this.notes.decisions[item.key]=choice;
        this.message='';this.persist();this.side();return true;
      }
      if(action==='amend'){
        const item=this.amendments[+b.dataset.item];
        if(item)this.amend(item);
        return true;
      }
      return false;
    }
    amend(item){
      const d=document.createElement('dialog');
      d.className='rx-dialog';d.setAttribute('aria-label',L('修改表述','Edit wording'));
      d.innerHTML=`<form><header><h2>${L('修改表述','Edit wording')}</h2></header><div class="rx-form">
        <details><summary>${L('查看原文','View source')}</summary>${[...new Set(item.locations.map(loc=>this.location(loc).quote))].map(q=>'<blockquote>'+escape(q)+'</blockquote>').join('')}</details>
        <label>${L('原文保留在来源中','Original preserved in sources')}<textarea required name="body">${escape(item.body)}</textarea></label></div>
        <footer><button type="button" data-cancel>${L('取消','Cancel')}</button><button type="button" data-omit>${L('从模型中移除','Exclude from model')}</button>
        <button type="submit" class="rx-save">${L('保存','Save changes')}</button></footer></form>`;
      this.host.append(d);d.querySelector('[data-cancel]').onclick=()=>d.close();
      const commit=body=>{
        for(const id of item.ids)this.notes.decisions[id]='exclude';
        if(body)this.notes.entries.push({...newEntry(preparation.fields[item.group],body,item.locations),sourceEdited:true});
        this.persist();d.close();this.side();
      };
      d.querySelector('[data-omit]').onclick=()=>commit('');
      d.querySelector('form').onsubmit=e=>{e.preventDefault();const value=d.querySelector('textarea').value.trim();if(value)commit(value);};
      d.onclose=()=>d.remove();d.showModal();
    }
    citations(locations){
      const pages=new Map();
      for(const loc of [...new Set(locations)].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))){
        const info=this.location(loc),id=loc.split(':')[0],key=id+':'+info.label;
        if(!pages.has(key))pages.set(key,`<button class="rx-cite" type="button" title="${escape(info.title+' · '+info.label)}" data-cite="${escape(loc)}">${escape((id===this.doc?.id?'':info.title+' · ')+info.label)}</button>`);
      }
      return pages.size?'<span class="mp-sources">'+[...pages.values()].join('')+'</span>':'';
    }
    question(item,index){
      const decide=(kind,label)=>`<button type="button" data-rx="resolve" data-issue="${index}" data-choice="${kind}">${escape(label)}</button>`;
      if(item.kind==='ordering'&&item.choice)return '<div class="mp-resolved">'+(item.choice==='later'?L('排序待定','Speed order deferred'):L('已选排序','Speed order chosen'))+this.citations([item.loc])+decide('reset',L('更改','Change'))+'</div>';
      let actions='';
      if(item.kind==='ordering')actions=decide('formula',L('按公式 ','Formula ')+item.formula)+decide('text',L('按文字 ','Text ')+item.text)+decide('later',L('暂留','Decide later'));
      if(item.kind==='scope')actions=decide(item.group,L('适用于全系统','System-wide'))+decide('exclude',L('保留在原文','Keep in source only'));
      if(item.kind==='choice'&&item.key)actions=decide('keep',L('保留当前选择','Keep selection'));
      if(item.field)actions+=button('configure-'+window.AutoVISAInput.byKey(item.field),L('选择','Choose'),'sliders-horizontal');
      if(item.entry)actions+=button('entry-'+item.entry,L('编辑','Edit'),'pencil');
      return `<div class="mp-question ${item.kind==='guide'?'mp-guide':''}">${icon(item.kind==='guide'?'circle-help':'circle-alert')}<span>${escape(item.body)} ${item.loc?this.citations([item.loc]):''}</span><div>${actions}</div></div>`;
    }
    modelHTML(model){
      this.questions=model.issues;this.amendments=[];
      const prompt={model:L('描述平台、任务和作业的执行方式。','Describe the platform, tasks and execution model.'),
        rules:L('选择调度策略，或写下自定义规则。','Choose a scheduling policy or write a custom rule.'),
        assumptions:L('尚未指定。可补充迁移、资源或开销条件。','Unspecified. Add migration, resource or overhead conditions if needed.')};
      return Object.keys(preparation.fields).map(k=>{
        const items=model.parts[k],title=window.AutoVISAInput.text(k);
        const paragraphs=items.filter(x=>!x.entry);
        const fixed=paragraphs.filter(x=>!x.ids.length),other=paragraphs.filter(x=>x.ids.length);
        const content=fixed.length?'<p>'+escape(fixed.map(x=>x.body).join(zh()?'':' '))+'</p>':'';
        const editable=other.map(x=>{
          const n=this.amendments.push({...x,group:k})-1;
          return `<button type="button" data-rx="amend" data-item="${n}" title="${L('修改表述','Edit wording')}">${escape(x.body)}</button>`;
        }).join(' ');
        const manual=items.filter(x=>x.entry).map(({entry:e})=>`<div class="mp-manual"><div>${e.title?'<strong>'+escape(e.title)+'</strong>':''}${this.a.markdown(entryMarkdown(e))}${e.note?'<small>'+escape(e.note)+'</small>':''}${this.citations(e.sources)}</div>${button('entry-'+e.id,L('编辑','Edit'),'pencil','rx-icon')}</div>`).join('');
        const questions=model.issues.map((q,i)=>q.group===k?this.question(q,i):'').join('');
        return `<section class="mp-section" data-section="${k}" data-i18n-ignore>
          <header><h3>${icon(glyphs[k])}${title}</h3><span>${button('new-'+k,L('添加','Add')+' '+title,'plus','rx-icon')}${button('configure-'+(k==='assumptions'?'assumption':k),L('编辑','Edit')+' '+title,'sliders-horizontal','rx-icon')}</span></header>
          <div class="mp-prose">${content}${editable?'<p>'+editable+'</p>':''}${this.citations(paragraphs.flatMap(x=>x.locations))}${manual}${!items.length&&!questions?'<p class="mp-empty">'+prompt[k]+'</p>':''}</div>${questions}</section>`;
      }).join('');
    }
    paintPreparation(model){
      const log=this.host.querySelector('.mp-log');
      const messages=this.notes.messages;

      const doc=this.doc;
      const source=doc?`<button type="button" data-rx="show-paper" class="mp-doc">${icon('file-text')}<span data-i18n-ignore>${escape(doc.name.replaceAll('_',' '))}</span>${icon('arrow-up-right')}</button>`:'';
      const hasContent=Object.values(model.parts).some(items=>items.length);
      const intro=hasContent?L('继续完善当前模型','Refine your model'):L('从系统描述开始','Start with a system description');
      const guidance=hasContent?L('例如，输入“改用 FP”调整调度策略，其他选项会保留。','Try “Switch to FP” to change the scheduling policy and keep the other settings.'):L('直接写下已知条件、导入文稿，或从模型库选择。','Write what you know, add a manuscript or choose from the model library.');
      log.innerHTML=source+(messages.length?messages.map(m=>'<article data-i18n-ignore><strong>'+L('你','You')+'</strong><p>'+escape(m.body)+'</p></article>').join(''):
        '<div class="mp-start" data-i18n-ignore><h3>'+intro+'</h3><p>'+guidance+'</p></div>')+
        (messages.length?'<p class="mp-reply">'+L('已更新模型草稿。','Model draft updated.')+'</p>':'');
      log.scrollTop=log.scrollHeight;
      const status=this.host.querySelector('.mp-status');
      status.textContent=this.busy?L('正在整理输入…','Preparing your model…'):this.message;
      const auto=this.host.querySelector('[data-rx=auto]');
      if(auto){auto.disabled=!!this.busy;auto.lastChild.textContent=this.busy?L('提取中…','Extracting…'):doc.unit==='Page'?L('从论文提取','Extract from paper'):L('从文稿提取','Extract from manuscript');}
      for(const b of this.host.querySelectorAll('[data-rx=analyze-text],[data-rx=insert-description]'))b.disabled=!!this.busy;
      const footer=this.host.querySelector('.mp-confirm');
      const done=this.notes.confirmed===this.signature();
      this.host.querySelector('[data-model-state]').textContent=done?L('已确认','Confirmed')+' v'+this.notes.versions.length:L('草稿','Draft');
      const tools=doc?.semanticDraft?.lookup&&doc.semanticDraft.lookup!=='off'?button('mir-rematch',L('重新匹配','Rematch'),'refresh-cw'):'';
      footer.innerHTML=tools+(this.undoSelection?button('undo-selection',L('撤销','Undo'),'undo-2'):'')+
        (done?button('reopen',L('重新编辑','Reopen'),'pencil'):'')+
        button('confirm-model',done?L('继续','Continue'):L('确认并继续','Confirm & continue'),'arrow-right','rx-primary');
      footer.querySelector('[data-rx=confirm-model]').disabled=!!this.busy||!hasContent;
    }
    side(){
      const model=this.presentation();
      this.paintPreparation(model);
      const side=this.host.querySelector('.rx-side');
      side.innerHTML=this.modelHTML(model)+this.objectiveHTML(model)+this.referencesHTML(model)+this.proofTools(model)+this.legacyProposals();
      for(const b of side.querySelectorAll('[data-cite]')){
        const [id,from]=b.dataset.cite.split(':'),doc=this.a.docs.find(d=>d.id===id);
        if(doc?.unit==='Page'){
          let page=1,offset=0;
          while(page<doc.units.length && offset+doc.units[page-1].length+1<=Number(from)){offset+=doc.units[page-1].length+1;page++;}
          const row=b.closest('.av-choice-row');
          const pageLabel='p. '+page;
          b.textContent=(doc===this.doc||row?'':doc.name+' · ')+pageLabel;
          if(row){
            const source=(doc===this.doc?'':doc.name+' · ')+pageLabel;
            b.setAttribute('aria-label',row.querySelector('.av-value span').textContent+' · '+source);
            b.title=source+' · '+b.title;
          }
        }
      }
      graphics();this.a.math();
    }
    click(b){
      if(b.dataset.cite){
        const [doc,start,end]=b.dataset.cite.split(':');
        if(this.doc&&!this.a.preview)this.sourceMode(false);
        if(doc===this.doc?.id)this.goPage(this.pageOf(+start),[+start,+end]);
        else if(this.a.docs.some(d=>d.id===doc)){this.a.changeDoc(doc);window.ReadExtract.goTo(+start,+end);}
        else this.a.otherSource(b.dataset.cite);return;
      }
      const action=b.dataset.rx||'';
      if(action==='mir-rematch'){void this.candidateAction(action);return;}
      if(this.preparationAction(action,b))return;
      if(action==='undo-selection'&&this.undoSelection){
        if(this.undoSelection.after===JSON.stringify(this.notes.entries)){
          this.notes.entries=this.undoSelection.entries;
          if(this.undoSelection.paper){
            if(this.undoSelection.previous)this.undoSelection.doc.semanticDraft=this.undoSelection.previous;
            else delete this.undoSelection.doc.semanticDraft;
            this.message='';
          }
          this.undoSelection=null;this.persist();
        }else this.undoSelection=null;
        this.side();return;
      }
      if(action.startsWith('configure-')){this.choose(action.slice(10));return;}
      if(action==='description'||action==='show-paper'){this.sourceMode(action==='description');return;}
      if(action==='import-paper'){this.host.querySelector('#av-file').click();return;}
      if(action==='insert-description'){void this.describe(false);return;}
      if(action==='prev'||action==='next')return this.goPage(this.page+(action==='next'?1:-1));
      if(action==='export'){this.exportFile();return;}
      if(action==='categories'||action.startsWith('group-')){
        const group=action.slice(6);
        this.popup.innerHTML=action==='categories'?Object.entries(sections).map(([k,v])=>button('group-'+k,v,glyphs[k])).join(''):
          Object.entries(formats).filter(([,f])=>f[1]===group||f[1]==='unscoped').map(([k,f])=>button('add-'+k,f[0])).join('');
        graphics();this.placeMenu();this.popup.querySelector('button').focus({preventScroll:true});return;
      }
      if(action.startsWith('add-')&&this.selected){
        const span=this.selected.slice(),type=action.slice(4);
        const quote=this.doc.units.join('\n').slice(...span).trim();
        const body=['equation','algorithm','scheduler'].includes(type)?quote:quote.replace(/\s+/g,' ');
        this.clearSelection();getSelection()?.removeAllRanges();this.mark=span;this.restoreMark();
        this.editEntry(newEntry(type,body,[this.doc.id+':'+span.join(':')]));return;
      }
      if(action.startsWith('new-')){const k=action.slice(4);this.editEntry(newEntry(k==='rules'?'scheduler':k==='assumptions'?'global':defaults[k]||'unscoped',''));return;}
      if(action.startsWith('entry-')){const e=this.notes.entries.find(e=>e.id===action.slice(6));if(e)this.editEntry(e);return;}
      if(action==='accept-all'){this.acceptAll();return;}
      if(action.startsWith('accept-')||action.startsWith('dismiss-')){
        const index=Number(action.split('-')[1]),p=this.pending[index];if(!p)return;
        if(action.startsWith('accept-')){
          this.editEntry(this.suggestedEntry(p),p);
        }else {this.pending.splice(index,1);if(!this.a.save())this.warnStorage();this.side();}return;
      }
      if(action==='auto')void this.extract();
      if(action==='settings')this.a.configureAI();
    }
    async extract(){
      if(this.busy||!this.doc)return;this.busy=true;this.message='';this.side();
      try{
        if(this.doc.semanticDraft&&(this.notes.confirmed||this.doc.semanticDraft?.fidelity==='reviewed'||this.doc.semanticDraft?.modelReview?.status==='reviewed')){
          const message=document.documentElement.lang.startsWith('zh')?'重新提取将替换当前项目的已核对候选，新结果需要重新核对。继续吗？':'Replace this reviewed candidate? New results will need review.';
          if(!await window.AutoVISALanguage.confirm(message)||this.closed)return;
        }
        const settings=await this.a.request('settings');
        if(this.closed)return;
        if(!settings.keySource){this.message='Configure a model connection to extract from this paper.';await this.a.settings();return;}
        let pdf;
        if(this.doc.unit==='Page'){
          const blob=await originalPdf(this.doc.id,undefined,this.a.owner);if(!blob)throw Error('Reimport the original PDF to run extraction.');
          pdf=await this.a.pdfData(blob);
        }if(this.closed)return;
        const originalDoc=this.doc.id,units=this.doc.units.slice(),before=this.signature();
        const version=await sourceHash(units);
        const unchanged=()=>!this.closed&&this.doc.id===originalDoc&&units.length===this.doc.units.length&&
          units.every((s,i)=>s===this.doc.units[i])&&before===this.signature();
        if(this.closed)return;
        const result=await this.a.request('draft',{project:this.a.owner,units,pdf,purpose:'preparation'});if(this.closed)return;
        if(this.doc.id!==originalDoc||units.length!==this.doc.units.length||units.some((s,i)=>s!==this.doc.units[i])){
          this.message='The source changed. Extract again.';return;
        }
        const changed=before!==this.signature(),text=units.join('\n');
        if(result.candidate){
          if(this.doc.semanticDraft?.claims?.length&&!result.candidate.claims?.length){
            this.message=L('本次未定位到模型条件，保留原有提取。','No model conditions located. Previous extraction kept.');return;
          }
          if(changed||!await this.applyCandidate(result,version,unchanged)){
            this.message='The draft or source changed. Extract again.';return;
          }
        }
        let added=0;
        for(const k of kinds){
          const items=k==='goal'&&result.targets?.length?result.targets:result.fields?.[k]||[];
          for(const item of items){
            if(!item.markdown?.trim()||!Array.isArray(item.anchor))continue;
            const loc=originalDoc+':'+item.anchor.join(':');
            const evidence={loc,document:version,unit:this.pageOf(item.anchor[0]),quote:text.slice(...item.anchor),
              category:item.category,scope:item.scope,choices:item.choices,
              release:result.publication?.revision??null,skills:result.publication?.skills||[],changed};
            const same=e=>e?.loc===loc&&e?.document===version&&e?.scope===item.scope&&e?.category===item.category&&JSON.stringify(e.choices)===JSON.stringify(item.choices);
            if(this.pending.some(p=>p.kind===k&&p.body===item.markdown&&same(p.evidence))||
              this.notes.entries.some(e=>e.body===item.markdown&&same(e.paperEvidence)))continue;
            this.pending.push({kind:k,body:item.markdown,anchor:item.anchor,basis:item.basis,evidence});added++;
          }
        }
        if(!result.candidate)this.message=changed?'The draft changed. Review new suggestions before merging.':added?'Review the suggested additions below.':'No new source-linked suggestions.';
        if(result.skipped)this.message+=L(' 已跳过无法核对的引文。',' Unverified excerpts were skipped.');
        if(result.quarantined)this.message+=L(' 与论文结论重合的条目已留在参考知识中。',' Overlapping conclusions kept as references only.');
        if(!this.a.save())this.warnStorage();
      }catch(err){this.message=err.message||'Extraction failed.';}
      finally{this.busy=false;if(!this.closed)this.side();}
    }
    close(){clearTimeout(this.inspectionTimer);this.host.querySelector('dialog[open]')?.close();this.closed=true;this.generation++;this.controller.abort();this.resize?.disconnect();CSS.highlights?.delete(rangeKey);this.task?.destroy().catch(()=>{});}
  }
  function aDocumentOptions(a){
    const picker=a.doc&&a.docs.length>1?`<select data-doc-choice aria-label="Source document">${a.docs.map(d=>`<option value="${escape(d.id)}" ${a.doc.id===d.id?'selected':''}>${escape(d.name)}</option>`).join('')}</select>`:'';
    return `<span>${picker}<input hidden id="av-file" type="file" accept=".pdf,.md,.markdown,.txt,.docx,.tex"></span>`;
  }
  window.ReadExtract={goalText,mount(slot,a){if(current&&current.doc===a.doc&&current.a.owner===a.owner&&current.notes===a.state.readingNotes){slot.replaceWith(current.host);current.a=a;current.sourceMode(!a.showSource,false);return;}this.leave();current=new Reader(a);current.open(slot);},
    preview(slot,{doc,page,start,end},owner){
      const reader=new Reader({doc,docs:[doc],owner,page,preview:true,pageChanged(){}});
      reader.mark=[start,end];reader.scrollToMark=true;reader.open(slot);
      return reader;
    },
    action(action){current?.click({dataset:{rx:action}});},
    choose(){return current?.choose();},
    extract(){return current?.extract();},
    goTo(start,end){if(current)current.goPage(current.pageOf(start),[start,end]);},
    leave(){current?.close();current=null;}};
})();
