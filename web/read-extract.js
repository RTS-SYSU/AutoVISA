/* PDF reader and source-grounded editor. The project MSA draft is the single
   editable copy; only unaccepted suggestions are stored on the document. */
(() => {
  const labels={model:'System model',goal:'Claims',assumptions:'Assumptions',analysis:'Analysis method'};
  const glyphs={rules:'git-branch',model:'boxes',goal:'crosshair',assumptions:'list-checks',analysis:'function-square'};
  const kinds=Object.keys(labels);
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>`<i data-lucide="${name}" aria-hidden="true"></i>`;
  const button=(action,label,glyph,cls='')=>`<button type="button" data-rx="${action}" class="${cls}" aria-label="${escape(label)}" title="${escape(label)}">${glyph?icon(glyph):''}${cls==='rx-icon'?'':escape(label)}</button>`;
  const graphics=()=>window.lucide?.createIcons({attrs:{width:16,height:16,'stroke-width':1.65}});
  const sections={model:'System model',rules:'Rules',assumptions:'Assumptions',analysis:'Analysis method',goal:'Claims'};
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
      if(a.manual){
        this.notes=a.manual;
        if(!this.notes.entries)this.notes.entries=Object.entries(manualTypes).filter(([k])=>a.initial[k]?.trim()).map(([k,type])=>({...newEntry(type,a.initial[k]),manualField:k}));
      }else this.notes=loadNotes(a.state);
      this.before=structuredClone(this.notes.entries);this.folded=new Set();this.view='draft';
      this.message='';this.pending=a.manual?[]:(this.doc.extractionSuggestions??=[]);this.active='';
    }
    open(slot){
      slot.replaceWith(this.host);
      const {doc,host}=this;
      const manual=this.a.manual;
      if(manual)host.classList.add('rx-manual-draft');
      const name=(doc?.units[0]||'').split('\n').map(t=>t.trim()).find(t=>t.length>15 && t.length<170);

      const paper=button('show-paper','Paper','book-open');
      const source=button('description','Description','pencil');
      const tabs=()=>`<div class="rx-sources">${manual?button('import-paper','Add document','file-plus'):paper}${source}</div>`;
      const draftText=`<section class="rx-description" ${manual?'':'hidden'}>
        <header>${tabs()}</header>
        <div class="rx-description-body"><label for="av-description">Describe your system</label>
        <textarea id="av-description" rows="8" placeholder="Processors, tasks, scheduling rules or assumptions…">${escape(this.notes?.preparationText||'')}</textarea>
        <div class="rx-describe-controls"><select aria-label="Entry type" data-description-type>
          ${['model','scheduler','global','unscoped','statement','claim'].map(k=>'<option value="'+k+'">'+formats[k][0]+'</option>').join('')}</select>
          ${button('insert-description','Add to draft','plus','rx-primary')}</div>
        <p class="rx-help">You can also select a model without entering a description.</p></div></section>`;
      host.innerHTML=`<div class="rx-subhead"><span data-paper-title>${escape(manual?this.a.name:doc.title||name||doc.name)}</span><b>·</b><span>${manual?'Manual input':doc.units.length+' pages'}</span></div>
      <div class="rx-layout">${this.a.preview?'':draftText}${manual?'':`<section class="rx-paper" aria-label="Paper reader">
      <header>${this.a.preview?'<strong>'+icon('book-open')+' Paper</strong>':tabs()}<div class="rx-controls">${button('prev','Previous page','chevron-left','rx-icon')}<span data-page-no></span>${button('next','Next page','chevron-right','rx-icon')}<em></em><label>${icon('zoom-in')} <select data-zoom aria-label="Page zoom"><option value="1">Fit width</option><option value="1.25">125%</option><option value="1.5">150%</option><option value="2">200%</option></select></label></div></header>
      <div class="rx-scroll" tabindex="0" aria-label="PDF page"><div class="rx-sheet"><div class="rx-page"></div></div></div><div class="rx-popup" hidden></div>
      </section>`}<aside class="rx-draft" aria-label="Model preparation"><header><div class="rx-tabs" aria-label="Draft view">${button('draft','Model','boxes')}${button('analysis-view','Analysis & claims','notebook-tabs')}${button('markdown','Markdown','code-xml')}</div></header><div class="rx-side"></div></aside></div>
      <footer class="rx-footer">${aDocumentOptions(this.a)}${button('review','Review inputs','arrow-right')}</footer>`;
      if(this.a.preview){
        host.querySelector('.rx-draft').remove();host.querySelector('.rx-footer').remove();
      }
      const signal=this.controller.signal;
      if(!this.a.preview){
        this.sourceMode(Boolean(manual));
        const box=host.querySelector('#av-description');
        box.addEventListener('input',()=>{
          this.notes.preparationText=box.value;
          if(!this.a.save()){
            this.warnStorage();
            const status=host.querySelector('.rx-status');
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
      host.addEventListener('change',e=>{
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
      if(!this.a.preview)this.side();
      this.toolbar();void this.load();
    }
    async load(){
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
      const unit=this.doc.units[this.page-1],base=this.offsets[this.page-1];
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
      const title=doc.id===this.doc.id?this.host.querySelector('[data-paper-title]').textContent:
        (doc.title||doc.units[0]?.split('\n').find(s=>s.trim().length>15&&s.trim().length<170)||doc.name);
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

    sourceMode(describing){
      const paper=this.host.querySelector('.rx-paper');
      if(paper)paper.hidden=describing;
      this.host.querySelector('.rx-description').hidden=!describing;
      for(const b of this.host.querySelectorAll('.rx-sources button')){
        b.setAttribute('aria-pressed',String(b.dataset.rx===(describing?'description':'show-paper')));
      }
      if(!describing&&this.scroller)this.fit();
    }
    showType(type){
      const group=formats[type][1];
      this.view=['analysis','goal'].includes(group)?'analysis-view':'draft';
      this.folded.delete(group);
    }
    choose(group){
      const prior=this.notes.entries.find(e=>e.inputSelection);
      const evidence=()=>window.AutoVISAInput.sourceFacts(this.notes.entries,this.a.docs||[]);
      const facts=evidence(),before=JSON.stringify(facts);
      const original=JSON.stringify(this.notes.entries);
      window.AutoVISAInput.open(this.host,prior?.inputSelection,(result,additional,removed)=>{
        if(this.closed||!this.host.isConnected||original!==JSON.stringify(this.notes.entries)||before!==JSON.stringify(evidence()))return false;
        const entries=this.notes.entries;
        this.undoSelection={entries:structuredClone(entries)};
        if(result&&!result.clear){
          const entry=prior||newEntry('model','');
          entry.body=result.body;
          if(this.a.manual)entry.manualField='model';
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
        this.view='draft';
        for(const key of ['model','rules','assumptions','unscoped'])this.folded.delete(key);
        this.canPrefill=false;
        this.undoSelection.after=JSON.stringify(this.notes.entries);
        this.persist();this.side();
        this.host.closest('#av-module-page')?.querySelector('.av-model-open')?.focus({preventScroll:true});
        return true;
      },group,this.notes.entries,facts);
    }
    group(k,preview){
      const items=this.notes.entries.filter(e=>formats[e.type][1]===k);
      const title=sections[k]||'Scope to review';
      if(k==='unscoped'&&!items.length)return '';
      if(preview)return '<section class="rx-md-section"><h3>'+escape(title)+'</h3>'+(items.map(e=>this.renderEntry(e,true)).join('')||'<p class="rx-empty">No entries yet.</p>')+'</section>';
      const pick=this.notes.entries.find(e=>e.inputSelection?.fixed&&Array.isArray(e.inputSelection.simple)&&e.inputSelection.names&&e.inputSelection.selection?.values);
      const rows=pick&&window.AutoVISAInput&&['model','rules','assumptions'].includes(k)?window.AutoVISAInput.rows(pick.inputSelection,k):'';
      const typed=items.filter(e=>e!==pick||!window.AutoVISAInput);
      const count=typed.length+(rows.match(/class="av-value"|class="av-require"/g)||[]).length;
      const raw=pick&&window.AutoVISAInput&&k==='model'?`<div class="rx-entry av-structured"><div class="rx-entry-head"><small>Model selection</small>${button('entry-'+pick.id,'Edit entry','pencil','rx-icon')}</div>
        ${pick.title?'<h4>'+escape(pick.title)+'</h4>':''}${pick.note?'<p>'+escape(pick.note)+'</p>':''}${this.cited(pick)}</div>`:'';
      const config={model:'task',rules:'rules',assumptions:'assumption'}[k];
      const action=config&&window.AutoVISAInput?button('configure-'+config,k==='assumptions'?'Choose assumptions':k==='rules'?'Choose rules':'Model settings','sliders-horizontal','av-configure'):'';
      return `<details data-section="${k}" class="rx-section" ${this.folded.has(k)?'':'open'}><summary>${icon(glyphs[k]||'circle-help')}<strong>${title}</strong><span>${count||''}</span></summary>
        ${typed.map(e=>this.renderEntry(e,false)).join('')}${raw}
        ${rows?'<div class="av-view" data-i18n-ignore>'+rows+'</div>':''}
        <div class="av-row-actions">${button('new-'+k,'Add entry','plus','rx-add')}${action}</div></details>`;
    }
    exportText(){
      const lines=['# '+this.host.querySelector('[data-paper-title]').textContent,''];
      for(const k of [...Object.keys(sections),'unscoped']){
        const items=this.notes.entries.filter(e=>formats[e.type][1]===k);
        if(!items.length&&k==='unscoped')continue;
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
          for(const loc of e.sources){const s=this.location(loc);lines.push('Source: '+s.title+' · '+s.label,'');}
        }
      }
      return lines.join('\n');
    }
    inputActions(){
      const meta=this.notes.entries.find(x=>x.inputSelection)?.inputSelection;
      const zh=document.documentElement.lang.startsWith('zh'),L=(a,b)=>zh?a:b;
      const candidate=this.doc&&!this.a.manual&&window.AutoVISAInput?.guidedFacts(this.doc).find(x=>x.field==='rate');
      const newRate=candidate&&!meta?.selection?.values?.rate&&!meta?.reviewedSources?.some(x=>x.entry===candidate.entry);
      const pending=meta?.symbolic?.open?.length||meta?.symbolic?.deferred?.includes('activeSet');
      const prompt=newRate?L('查看原文中的异速平台','Review uniform platform from paper'):
        pending?L('补充平台规则','Review platform rules'):'';
      if(!prompt&&!meta)return '';
      return '<div class="av-row-actions" data-i18n-ignore>'+
        (prompt?button('configure-platform',prompt,'cpu'):'')+
        (meta?button('input-math',L('数学模型','Math model'),'sigma')+button('input-snapshot',L('导出模型输入','Export model input'),'download'):'')+'</div>';
    }
    inputPacket(){
      const meta=this.notes.entries.find(x=>x.inputSelection)?.inputSelection;
      if(!meta)return;
      const drafts=this.a.manual?[]:(this.a.docs||[]).filter(d=>d.semanticDraft?.format==='av.project-mir/1');
      const values={...meta.selection.values,...meta.fixed};
      const review=drafts.map(d=>{
        const m=d.semanticDraft,view=window.AutoVISAPaperModel.summarize(m.claims,values,m.conflicts||[]);
        return {document:m.document,publication:m.publication,claims:m.claims,fidelity:m.fidelity,modelReview:m.modelReview,
          suppressed:!!m.suppressed,conflicts:m.conflicts,flags:view.panels.filter(g=>g.issues.size).map(g=>({topic:g.kind,issues:[...g.issues]})),
          gaps:(m.gaps||[]).filter(g=>g.kind!=='catalog'||!Object.hasOwn(values,g.facet))};
      });
      const packet={format:'av.input-handoff/1',authority:'candidate_only',revision:meta.revision,
        selection:meta.selection,taskModel:meta.taskModel,anchor:meta.anchor,symbolic:meta.symbolic,
        origins:meta.origins,review,notes:this.notes.entries.filter(e=>!e.inputSelection).map(e=>({
          type:e.type,body:e.body,scope:e.note,targets:e.targets,id:e.id,sources:e.sources,title:e.title}))};
      return packet;
    }
    async exportInput(preview=false){
      if(this.mathBusy)return;
      const packet=this.inputPacket();
      if(!packet)return;
      const zh=document.documentElement.lang.startsWith('zh'),L=(cn,en)=>zh?cn:en;
      const snapshot=JSON.stringify(packet);
      const status=this.host.querySelector('.rx-status');
      this.mathBusy=true;
      try{
        const evidence=window.AutoVISAPaperModel.mathEvidence(packet);
        const result=await window.AutoVISAInput.mathRequest(packet.selection,evidence,packet.revision);
        if(this.closed||!this.host.isConnected)return;
        if(snapshot!==JSON.stringify(this.inputPacket())||result.anchor!==packet.anchor||
           result.typedMIR?.format!=='av.typed-mir/1'||result.typedMIR.authority!=='candidate_only')throw Error('stale');
        packet.typedMIR=result.typedMIR;
        if(preview){this.showMath(packet,L,zh);return;}
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([JSON.stringify(packet,null,2)],{type:'application/json'}));
        a.download='autovisa-input.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
      }catch(e){
        if(status)status.textContent=e.message==='stale'?L('模型或版本已变化，请重新打开选择器核对。','Model or version changed. Reopen model settings to review.'):
          L('无法生成数学模型，请检查本地服务和选项。','Cannot build the math model. Check the local service and selection.');
      }finally{this.mathBusy=false;}
    }
    showMath(packet,L,zh){
      const {typedMIR:m,review}=packet;
      const dlg=document.createElement('dialog');
      dlg.className='rx-dialog av-math-dialog';dlg.setAttribute('data-i18n-ignore','');
      dlg.setAttribute('aria-labelledby','av-math-title');
      const role={selected:L('来自选择','From selection'),conditional:L('依赖待核实','Conditional'),paper_candidate:L('原文候选','Paper candidate')};
      const problem=review.some(d=>!d.suppressed&&d.flags.some(x=>x.issues.includes('ordering')));
      const hints={activeSet:['活跃作业范围','Active jobs'],check_active_vs_ready_for_work:['活跃与就绪是否一致','Active vs. ready'],
        boundary:['改派时机','Redispatch'],waiting_scope:['等待集合','Waiting jobs'],tie:['同级裁决','Tie-breaking'],
        readiness:['就绪条件','Readiness'],body:['作业结构','Job structure'],arrival:['释放','Arrival'],
        preemption:['抢占','Preemption'],work:['工作守恒','Work conservation'],deadline:['截止期','Deadline'],
        coreUse:['核选择','Core selection'],pairing:['作业分配','Job placement'],policy:['优先级','Priority']};
      const waiting=m.open.map(k=>Object.hasOwn(hints,k)?L(...hints[k]):k);
      if(problem)waiting.unshift(L('速度排序冲突','Conflicting speed order'));
      const list=m.formulas.map(f=>{
        const sources=f.sources.map(([d,i,p])=>'p. '+p+' · '+L('记录 ','claim ')+i+(review.length>1?' / '+d:''));
        const quotes=[...new Set(f.sources.map(([d,i])=>review[d-1]?.claims[i-1]?.quote).filter(Boolean))];
        return '<article><div class="av-formula-heading"><b>'+escape(f.title[zh?0:1])+'</b><small>'+role[f.role]+'</small></div>'+
          '<div class="av-equation" data-display="true" data-tex="'+escape(f.latex)+'">'+escape(f.latex)+'</div>'+
          '<details><summary>'+L('表达式树','Expression tree')+(sources.length?' · '+escape(sources.join(', ')):'')+'</summary>'+
          quotes.map(q=>'<blockquote>'+escape(q)+'</blockquote>').join('')+'<pre>'+escape(JSON.stringify(f.tree,null,2))+'</pre></details></article>';
      }).join('');
      dlg.innerHTML='<header><h2 id="av-math-title">'+L('数学模型','Math model')+' · '+m.formulas.length+'</h2>'+
        '<button type="button" data-close-math>'+L('关闭','Close')+'</button></header><section>'+
        '<p>'+L('仅显示已转换的候选公式。原文候选和条件式仍需核对。','Translated candidate formulas only. Check source and conditional statements before use.')+'</p>'+
        (waiting.length?'<p>'+L('待确定 · ','Open · ')+escape(waiting.join(' · '))+'</p>':'')+
        (m.untranslated.length?'<p>'+L('未转换 · ','Untranslated · ')+escape(m.untranslated.join(' · '))+'</p>':'')+
        list+'</section>';
      this.host.append(dlg);
      dlg.querySelector('[data-close-math]').onclick=()=>dlg.close();
      dlg.onclose=()=>dlg.remove();
      dlg.showModal();this.a.math();
    }
    exportFile(){
      const link=document.createElement('a'),blob=new Blob([this.exportText()],{type:'text/markdown;charset=utf-8'});
      link.href=URL.createObjectURL(blob);link.download=(this.doc?.name||this.a.name).replace(/\.[^.]+$/,'')+'-analysis.md';
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    }
    persist(){
      if(this.undoSelection&&this.undoSelection.after!==JSON.stringify(this.notes.entries))this.undoSelection=null;
      if(this.notes.entries.some(e=>e.inputSelection?.origins)){
        const live=window.AutoVISAInput.sourceFacts(this.notes.entries,this.a.docs||[]);
        for(const e of this.notes.entries)for(const o of Object.values(e.inputSelection?.origins||{})){
          o.sources=o.sources.filter(s=>live.some(f=>s.entry===f.entry&&s.field===f.field&&s.loc===f.loc&&s.quote===f.quote));
          if(!o.sources.length&&o.mode==='paper')o.mode='detached';
        }
      }
      if(this.a.manual){
        if(!this.a.save())this.warnStorage();return;
      }
      const state=this.a.state;this.a.start();
      for(const key of Object.keys(defaults)){
        // Preserve untouched legacy fields and source numbering exactly.
        const before=this.before||[];const old=projection(before,key),next=projection(this.notes.entries,key);
        if(old.text!==next.text||old.ref!==next.ref){
          state.inputDraft[key]=next.text;state.draftRefs[key+'Ref']=next.ref;
          this.notes.snapshot[key]=next;
        }
      }
      state.readingNotes=this.notes;this.before=structuredClone(this.notes.entries);
      if(!this.a.save())this.warnStorage();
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
        <label data-verified class="rx-checkbox"><input name="checked" type="checkbox" ${e.checked?'checked':''}>${this.a.manual?'Formula checked':'Transcription checked against the PDF'}</label>
        <fieldset data-targets></fieldset><p role="alert"></p></div>
        <footer><button type="button" data-close>Cancel</button>${existing&&this.a.manual?'<button type="button" data-remove>Remove entry</button>':''}<button class="rx-save" type="submit">${existing?'Save changes':proposal?'Accept suggestion':'Add to draft'}</button></footer></form>`;
      this.host.append(d);const f=d.querySelector('form');
      const refresh=()=>{
        const type=f.elements.type.value,eq=type==='equation',code=type==='algorithm'||type==='scheduler';
        d.querySelector('[data-body-label]').textContent=eq?'Formula · LaTeX':code?'Code or pseudocode':'Statement';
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
        if(this.a.manual){
          const field=Object.keys(manualTypes).find(key=>manualTypes[key]===type);
          if(field)e.manualField=field;
        }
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
      this.host.querySelector('.rx-status').focus();
    }

    candidatePanel(){
      const m=this.doc?.semanticDraft;
      if(this.a.manual||this.view!=='draft'||m?.format!=='av.project-mir/1')return '';
      const zh=document.documentElement.lang.startsWith('zh'),L=(a,b)=>zh?a:b;
      const api=window.AutoVISAPaperModel;
      const meta=this.notes.entries.find(x=>x.inputSelection)?.inputSelection;
      const current={...meta?.selection?.values,...meta?.fixed};
      const view=api.summarize(m.claims,current,m.conflicts);
      const status=m.fidelity==='reviewed'||m.modelReview?.status==='reviewed';
      const cite=s=>'<button type="button" class="rx-cite" data-cite="'+escape(this.doc.id+':'+s.anchor.join(':'))+'">p. '+s.unit+'</button>';
      const names={trigger:'触发',guard:'条件',effect:'效果',duration:'持续区间',appliesTo:'适用范围',request:'请求',waiting:'等待',
        queue:'排队顺序',acquire:'获取',release:'释放',priority_change:'优先级变化',restoration:'优先级恢复',arrival:'到达方式',
        deadline:'截止期',preemption:'抢占方式',tie:'同级裁决',readiness:'就绪条件'};
      const label=k=>escape(zh&&Object.hasOwn(names,k)?names[k]:k==='tie'?'Tie-breaking':k);
      const panel=g=>{
        const title=escape(L(...api.titles[g.kind]))+(g.subject?' · '+escape(g.subject):'');
        const sources=[...g.sources];
        const statement=({row:r,index,sources:refs})=>{
          const selected=r.match&&current[r.match.field]===r.match.value;
          const scope=r.scope==='local'?L('局部','Local'):r.scope==='unknown'?L('范围待定','Unclear scope'):'';
          const detail=['appliesTo','trigger','guard','effect','duration'].filter(k=>r[k])
            .map(k=>'<div><b>'+label(k)+'</b> · '+escape(r[k])+'</div>').join('');
          return '<div class="av-statement"><p>'+(scope?'<small>'+scope+' · </small>':'')+escape(r.expression)+
            ' <small>['+refs.map(s=>s.index).join(', ')+']</small></p>'+
            (detail?'<details><summary>'+L('适用条件','Scope and conditions')+'</summary>'+detail+'</details>':'')+
            (selected?'':button('mir-copy-'+index,g.kind==='reference'?L('添加到分析','Add to analysis'):L('编辑并添加','Edit and add'),'plus'))+'</div>';
        };
        const value=match=>escape(window.AutoVISAInput.display(match.value,meta?.names));
        const items=g.facts.map(f=>{
          if(!f.match||f.items.length===1)return statement(f.items[0]);
          return '<details class="av-aliases"><summary>'+value(f.match)+' · '+
            L('合并表述','Combined statements')+'</summary>'+f.items.map(statement).join('')+'</details>';
        }).join('');
        const preview=[...new Set(g.facts.filter(f=>f.match).map(f=>value(f.match)))];
        if(g.kind==='task'){
          const params=m.taskParameters||api.taskParameters(m.claims);
          const symbols=['C','D','T'].filter(k=>params[k]).map(k=>k+'ᵢ');
          if(symbols.length)preview.unshift('τᵢ · '+symbols.join(', '));
        }
        const short=preview.length?'<span class="av-fact-preview">'+preview.join(' · ')+'</span>':'';
        return '<details class="av-fact-group" data-topic="'+g.kind+'"><summary>'+title+
          ' <small>· '+sources.map(s=>s.unit).filter((x,i,a)=>a.indexOf(x)===i).sort((a,b)=>a-b).map(n=>'p. '+n).join(', ')+'</small>'+short+'</summary>'+items+'</details>';
      };
      const references=view.panels.filter(g=>g.kind==='reference');
      const main=view.panels.filter(g=>g.kind!=='reference');
      const alerts=[];
      if(view.panels.some(g=>g.issues.has('ordering')))alerts.push(L('速度排序的文字与不等式方向相反，暂不采用排序。','The stated order and the inequality disagree. The order stays open.'));
      if(view.panels.some(g=>g.issues.has('choice')))alerts.push(L('选项存在冲突，已保留当前选择。','Conflicting options. Current selections kept.'));
      if(view.panels.some(g=>g.issues.has('scope')))alerts.push(L('有条件的适用范围尚未确定。','Some conditions have unclear scope.'));
      if(m.reread==='failed')alerts.push(L('补查未完成，已保留首轮结果。','Reread unavailable. First pass kept.'));
      if(m.lookup==='stale'||m.lookup==='unavailable')alerts.push(L('模型库暂不可用或版本已变化，未自动应用。','Library unavailable or changed. No automatic changes.'));
      const gaps=m.gaps.filter(g=>!Object.hasOwn(current,g.facet)).map(g=>
        (g.kind==='catalog'?'':escape(g.subject)+' · ')+label(g.facet)).join(' / ');
      const sources=view.sources.map(s=>'<blockquote><small>['+s.index+']</small> '+cite(s)+' '+escape(s.quote)+'</blockquote>').join('');
      const summary=status?L('人工已核对','Reviewed'):view.attention?
        L(view.attention+' 组疑点',view.attention+(view.attention===1?' flagged group':' flagged groups')+' to check'):L('待核对摘要','Pending');
      const rematch=m.lookup!=='off'&&(!m.matchVersion||m.lookup==='unavailable'||m.suppressed);
      return '<section class="av-candidate" data-i18n-ignore>'+
        (rematch?'<div class="av-rematch">'+button('mir-rematch',L('用已有结果重新匹配','Rematch saved extraction'),'refresh-cw')+
        '<small>'+L('无需重新调用模型','No AI call')+'</small></div>':'')+
        alerts.map(t=>'<p class="av-caution">'+t+'</p>').join('')+
        '<details class="av-review"><summary>'+L('模型核对','Model review')+' · '+summary+'</summary>'+
        (gaps?'<p><small>'+L('未指定','Unspecified')+' · '+gaps+'</small></p>':'')+
        main.map(panel).join('')+
        '<div class="av-candidate-actions">'+(main.length?button('mir-review',status?L('重新核对','Reopen review'):L('确认模型表述','Confirm model fidelity'),'check'):'')+
        button('mir-export',L('导出候选','Export candidate'),'download')+'</div>'+
        '<small>'+L('只核对模型表述，未决条件保持为空。','Review covers model statements only. Open conditions remain unset.')+'</small>'+
        references.map(panel).join('')+'<details class="av-citations"><summary>'+L('原文依据','Source passages')+
        ' · '+view.sources.length+'</summary>'+sources+'</details></details></section>';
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
        const original=JSON.stringify(this.notes.entries);
        const unchanged=()=>this.doc.semanticDraft===m&&JSON.stringify(this.notes.entries)===original&&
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
      if(action==='mir-review'){
        const reviewed=m.fidelity==='reviewed'||m.modelReview?.status==='reviewed';
        const modelOnly=m.claims.some(window.AutoVISAPaperModel.reference);
        if(reviewed){m.fidelity='pending';delete m.reviewedAt;delete m.modelReview;}
        else if(modelOnly){
          m.modelReview={status:'reviewed',reviewedAt:new Date().toISOString(),
            indices:m.claims.flatMap((r,i)=>window.AutoVISAPaperModel.reference(r)?[]:[i])};
        }else{m.fidelity='reviewed';m.reviewedAt=new Date().toISOString();}
        this.message='';
        if(!this.a.save())this.warnStorage();
        this.side();return;
      }
      if(action==='mir-export'){
        const link=document.createElement('a');
        const api=window.AutoVISAPaperModel;
        const grouped=api.summarize(m.claims);
        const modelGroups=grouped.panels.map(g=>({topic:g.kind,subject:g.subject,
          facts:g.facts.map(f=>({match:f.match,claims:f.items.flatMap(i=>i.indices)}))}));
        const result={...m,taskParameters:api.taskParameters(m.claims),modelGroups};
        link.href=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
        link.download='project-model-candidate.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
        return;
      }
      if(!action.startsWith('mir-copy-'))return;
      const row=m.claims[Number(action.slice(9))];
      if(!row)return;
      const body=[row.expression,...['appliesTo','trigger','guard','effect','duration'].filter(k=>row[k]).map(k=>k+' · '+row[k])].join('\n');
      if(window.AutoVISAPaperModel.reference(row)){
        this.editEntry(this.suggestedEntry({kind:'analysis',body,anchor:row.anchor}));
        return;
      }
      const evidence={loc:this.doc.id+':'+row.anchor.join(':'),document:digest,unit:row.unit,quote:row.quote,
        category:row.category,scope:row.scope,choices:[],release:m.publication.revision,skills:m.publication.skills};
      this.editEntry(this.suggestedEntry({body,kind:row.category==='assumptions'?'assumptions':'model',anchor:row.anchor,evidence}));
    }
    async applyCandidate(result,version,unchanged,rematching=false){
      const d=this.doc,prior=this.notes.entries.find(x=>x.inputSelection);
      const mir={...result.candidate,publication:result.publication,model:result.model,document:version};
      mir.taskParameters=window.AutoVISAPaperModel.taskParameters(mir.claims);
      let fill={conflicts:[]};
      if(mir.lookup==='ready'){
        try{
          const other=window.AutoVISAInput.sourceFacts(this.notes.entries,this.a.docs).filter(f=>!f.catalog||!f.loc.startsWith(d.id+':'));
          fill=await window.AutoVISAInput.autoFill(prior?.inputSelection,d,mir,other);
        }catch(e){if(rematching)throw e;mir.lookup=e.message==='stale'?'stale':'unavailable';mir.suppressed=true;}
      }
      if(this.closed||!unchanged())return false;
      const previous=d.semanticDraft;
      this.undoSelection={entries:structuredClone(this.notes.entries),paper:true,previous};
      mir.conflicts=fill.conflicts;d.semanticDraft=mir;
      if(fill.meta){
        const entry=prior||newEntry('model','');
        entry.inputSelection=fill.meta;entry.body=fill.body;
        if(!prior)this.notes.entries.push(entry);
      }
      this.view='draft';this.canPrefill=fill.conflicts.length>0;
      for(const k of ['model','rules','assumptions'])this.folded.delete(k);
      const zh=document.documentElement.lang.startsWith('zh');
      this.message=fill.conflicts.length?(zh?'已保留现有选择，请核对冲突项。':'Current choices kept. Review conflicting options.'):
        fill.meta?(zh?'已按原文预填，请核对。':'Prefilled from the paper. Review the source.'):
        (zh?'候选已保存在当前项目，请核对原文。':'Candidate saved in this project. Review the source.');
      this.undoSelection.after=JSON.stringify(this.notes.entries);
      this.persist();
      return true;
    }
    side(){
      const side=this.host.querySelector('.rx-side');
      for(const b of this.host.querySelectorAll('.rx-tabs button'))b.setAttribute('aria-pressed',String(b.dataset.rx===this.view));
      if(this.view==='markdown'){
        side.innerHTML=`<div class="rx-md-tools">${button('export','Export .md','download')}</div><article class="rx-document"><h2>${escape(this.host.querySelector('[data-paper-title]').textContent)}</h2>${[...Object.keys(sections),'unscoped'].map(k=>this.group(k,true)).join('')}</article>`;
        graphics();this.a.math();return;
      }
      side.innerHTML=`${this.a.manual?'':'<div class="rx-actions">'+button('auto',this.busy?'Extracting…':'Extract from paper','sparkles','rx-primary')+button('settings','Extraction AI setup','settings-2','rx-icon')+'</div>'}
      <p class="rx-status" role="status" tabindex="-1">${escape(this.message)}</p>
      ${this.canPrefill&&this.view==='draft'?button('configure-task','Review model choices','sliders-horizontal'):''}
      ${this.undoSelection?button('undo-selection','Undo model change','undo-2'):''}
      ${!this.a.manual&&!this.notes.entries.length?'<p class="rx-help">Select a passage in the paper to add it to the draft.</p>':''}
      ${(this.view==='analysis-view'?['analysis','goal']:['model','rules','assumptions','unscoped']).map(k=>this.group(k,false)).join('')}
      ${this.view==='draft'?this.inputActions():''}
      ${this.candidatePanel()}
      ${this.pending.length?`<section class="rx-proposals"><header class="rx-proposal-heading"><h3>Suggested additions · ${this.pending.length}</h3>${button('accept-all','Accept all','list-checks','rx-accept-all')}</header>${this.pending.map((p,i)=>`<article><small>${p.evidence?.category==='rules'?'Rules':labels[p.kind]}${p.evidence?.scope==='local'?' · Local condition':p.evidence?.scope==='unknown'?' · Scope to review':''} · <button type="button" class="rx-cite" data-cite="${escape(this.doc.id+':'+p.anchor.join(':'))}">p. ${this.pageOf(p.anchor[0])}</button></small>${this.a.markdown(p.body)}<div>${button('accept-'+i,'Review & accept','check')}${button('dismiss-'+i,'Dismiss','x')}</div></article>`).join('')}</section>`:''}`;
      if(!this.a.manual)side.querySelector('[data-rx=auto]').disabled=!!this.busy;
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
        else if(this.a.docs.some(d=>d.id===doc&&d.unit==='Page')){this.a.changeDoc(doc);window.ReadExtract.goTo(+start,+end);}
        else this.a.otherSource(b.dataset.cite);return;
      }
      const action=b.dataset.rx||'';
      if(action.startsWith('mir-')){void this.candidateAction(action);return;}
      if(action==='input-snapshot'||action==='input-math'){void this.exportInput(action==='input-math');return;}
      if(action==='undo-selection'&&this.undoSelection){
        if(this.undoSelection.after===JSON.stringify(this.notes.entries)){
          this.notes.entries=this.undoSelection.entries;
          if(this.undoSelection.paper){
            if(this.undoSelection.previous)this.doc.semanticDraft=this.undoSelection.previous;
            else this.doc.semanticDraft.suppressed=true;
            this.canPrefill=false;this.message='';
          }
          this.undoSelection=null;this.persist();
        }else this.undoSelection=null;
        this.side();return;
      }
      if(action.startsWith('configure-')){this.choose(action.slice(10));return;}
      if(action==='description'||action==='show-paper'){this.sourceMode(action==='description');return;}
      if(action==='import-paper'){this.host.querySelector('#av-file').click();return;}
      if(action==='insert-description'){
        const box=this.host.querySelector('#av-description');
        const body=box.value.trim();
        if(!body){box.focus();return;}
        const type=this.host.querySelector('[data-description-type]').value;
        const entry=newEntry(type,body);
        if(this.a.manual){
          const field=Object.keys(manualTypes).find(k=>manualTypes[k]===type);
          if(field)entry.manualField=field;
        }
        this.notes.entries.push(entry);
        box.value='';this.notes.preparationText='';
        this.showType(type);this.persist();this.side();
        this.host.querySelector('[data-rx="entry-'+entry.id+'"]')?.scrollIntoView({block:'nearest'});
        return;
      }
      if(action==='mode'){this.a.changeMode();return;}
      if(action==='prev'||action==='next')return this.goPage(this.page+(action==='next'?1:-1));
      if(['draft','analysis-view','markdown'].includes(action)){this.view=action;this.side();return;}
      if(action==='export'){this.exportFile();return;}
      if(action==='categories'||action.startsWith('group-')){
        const group=action.slice(6);
        this.popup.innerHTML=action==='categories'?Object.entries(sections).map(([k,v])=>button('group-'+k,v,glyphs[k])).join(''):
          Object.entries(formats).filter(([,f])=>f[1]===group||f[1]==='unscoped').map(([k,f])=>button('add-'+k,f[0])).join('');
        graphics();this.placeMenu();this.popup.querySelector('button').focus({preventScroll:true});return;
      }
      if(action.startsWith('add-')&&this.selected){
        const span=this.selected.slice(),base=this.offsets[this.page-1],type=action.slice(4);
        const quote=this.doc.units[this.page-1].slice(span[0]-base,span[1]-base).trim();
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
      if(action==='review')this.a.review(this);
      if(action==='settings')this.a.configureAI();
    }
    async extract(){
      if(this.busy)return;this.busy=true;this.message='';this.side();
      try{
        if(this.doc.semanticDraft?.fidelity==='reviewed'||this.doc.semanticDraft?.modelReview?.status==='reviewed'){
          const message=document.documentElement.lang.startsWith('zh')?'重新提取将替换当前项目的已核对候选，新结果需要重新核对。继续吗？':'Replace this reviewed candidate? New results will need review.';
          if(!await window.AutoVISALanguage.confirm(message)||this.closed)return;
        }
        const settings=await this.a.request('settings');
        if(this.closed)return;
        if(!settings.keySource){this.message='Configure a model connection to extract from this paper.';await this.a.settings();return;}
        const blob=await originalPdf(this.doc.id,undefined,this.a.owner);if(!blob)throw Error('Reimport the original PDF to run extraction.');
        const pdf=await this.a.pdfData(blob);if(this.closed)return;
        const originalDoc=this.doc.id,units=this.doc.units.slice(),before=JSON.stringify(this.notes.entries);
        const version=await sourceHash(units);
        const unchanged=()=>this.doc.id===originalDoc&&units.length===this.doc.units.length&&
          units.every((s,i)=>s===this.doc.units[i])&&before===JSON.stringify(this.notes.entries);
        if(this.closed)return;
        const result=await this.a.request('draft',{project:this.a.owner,units,pdf});if(this.closed)return;
        if(this.doc.id!==originalDoc||units.length!==this.doc.units.length||units.some((s,i)=>s!==this.doc.units[i])){
          this.message='The source changed. Extract again.';return;
        }
        const changed=before!==JSON.stringify(this.notes.entries),text=units.join('\n');
        if(result.candidate){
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
        if(result.skipped)this.message+=' Some quotes could not be located.';
        if(!this.a.save())this.warnStorage();
      }catch(err){this.message=err.message||'Extraction failed.';}
      finally{this.busy=false;if(!this.closed)this.side();}
    }
    close(){this.host.querySelector('dialog[open]')?.close();this.closed=true;this.generation++;this.controller.abort();this.resize?.disconnect();CSS.highlights?.delete(rangeKey);this.task?.destroy().catch(()=>{});}
  }
  function aDocumentOptions(a){
    const picker=!a.manual&&a.docs.length>1?`<select data-doc-choice aria-label="Source document">${a.docs.map(d=>`<option value="${escape(d.id)}" ${a.doc.id===d.id?'selected':''}>${escape(d.name)}</option>`).join('')}</select>`:'';
    return `<span>${picker}<label class="rx-import" ${a.manual?'hidden':''}>${icon('file-plus')} Add document<input id="av-file" type="file" accept=".pdf,.md,.markdown,.txt,.docx"></label>${!a.preview&&(!a.manual||a.docs.some(d=>d.unit==='Page'))?button('mode',a.manual?'Open PDF':'Open manual input',''):''}</span>`;
  }
  window.ReadExtract={mount(slot,a){if(current&&current.doc===a.doc&&current.a.owner===a.owner&&current.a.manual===a.manual){slot.replaceWith(current.host);return;}this.leave();current=new Reader(a);current.open(slot);},
    preview(slot,{doc,page,start,end},owner){
      const reader=new Reader({doc,docs:[doc],owner,page,preview:true,pageChanged(){}});
      reader.mark=[start,end];reader.scrollToMark=true;reader.open(slot);
      return reader;
    },
    seedPaper(state,manual){
      // Copy the initial hand-written entries once. Never merge over a pre-existing paper draft.
      const entries=structuredClone(manual.entries),snapshot={};
      for(const key of Object.keys(defaults)){
        const row=snapshot[key]=projection(entries,key);
        state.inputDraft[key]=row.text;state.draftRefs[key+'Ref']=row.ref;
      }
      state.readingNotes={entries,snapshot,preparationText:manual.preparationText||''};
    },
    choose(){return current?.choose();},
    extract(){return current?.extract();},
    goTo(start,end){if(current)current.goPage(current.pageOf(start),[start,end]);},
    leave(){current?.close();current=null;}};
})();
