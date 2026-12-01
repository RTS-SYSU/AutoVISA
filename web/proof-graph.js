/* A route is a proposed use of premises. It carries no kernel evidence. */
(() => {
  const kinds = ['Theorem','Lemma','Definition','Assumption','Open Obligation','Group'];
  const routeKinds = ['Joint premises','Alternative route','Definition dependency'];
  const fields = ['statement','math','formal','variables','assumptions','code','source'];
  const prefix = ['THM','LEM','DEF','ASM','OBL','GRP'];
  function node(id, kind, title, statement = '', math = '', source = '') {
    return {id,kind,title,statement,math,source,formal:'',variables:'',assumptions:'',code:'',
      revision:1,contextRevision:1,statementStatus:'Draft',proofStatus:'Unchecked',alignment:'Unreviewed',history:[],attempts:[],evidence:[]};
  }
  function create(project, run) {
    const graph = {schema:1,revision:1,nodes:[],routes:[],layout:{positions:{},camera:null},proposals:[],tasks:[],history:[],strategy:'Manual collaboration'};
    if (project.id === 'example' && run.id === 3) {
      const src = 'case_11 · example run 3';
      const records = [
        ['ASM-01','Assumption','Sporadic arrivals','Successive jobs of a task arrive at least one period apart.','r_{i,k+1}-r_{i,k} \\ge T_i'],
        ['LEM-01','Lemma','Workload bound','Bound the cumulative higher-priority demand in the response window.','W_{hp}(\\Delta) \\le B_{hp}(\\Delta)'],
        ['ASM-02','Assumption','Execution budget','Each job executes for at most the budget of its task.','e_j \\le C_j'],
        ['LEM-02','Lemma','Available service','Establish sufficient available processor service before the deadline of job j.','A_j(r_j,d_j) \\ge C_j'],
        ['OBL-01','Open Obligation','Scheduling bridge','Show that sufficient available service implies completion under DM scheduling.','A_j(r_j,d_j) \\ge C_j \\implies f_j \\le d_j'],
        ['THM-01','Theorem','Deadline guarantee',run.goal,'\\forall j,\\quad f_j \\le d_j']
      ];
      graph.nodes = records.map(r=>node(...r,src));
      graph.nodes.filter(isModel).forEach(n=>{n.givenStatement=n.statement;});
      graph.nodes[3].variables='j · job\nrⱼ · release time\ndⱼ · absolute deadline\nCⱼ · execution budget';
      graph.nodes[4].alignment='Gap identified';
      graph.routes = [['LEM-01',['ASM-01','ASM-02']],['LEM-02',['LEM-01']],['OBL-01',['LEM-02','ASM-02']],['THM-01',['OBL-01']]].map(([target,premises])=>({target,premises,kind:routeKinds[0]}));
    } else if (run.goal) graph.nodes.push(node('THM-01','Theorem','Verification target',run.goal,'','Run '+run.id));
    graph.layout.positions=layeredPositions(graph.nodes,directRoutes(graph.routes));
    return graph;
  }
  function newId(graph,kind) {
    const p=prefix[kinds.indexOf(kind)];
    return p+'-'+crypto.randomUUID().slice(0,8);
  }
  function dependents(routes, ids) {
    const seen=new Set(ids);
    for(const id of seen) for(const r of routes) if(r.premises.includes(id)) seen.add(r.target);
    return seen;
  }
  function apply(graph, patch) {
    if(patch.base!==graph.revision) throw Error('The graph has changed. Create a new proposal against the current revision.');
    const before=graph.nodes.find(n=>n.id===patch.id);
    const next=structuredClone(graph);
    let n=next.nodes.find(n=>n.id===patch.id);
    if(patch.action==='create') {
      if(n || !kinds.includes(patch.kind)) throw Error('Invalid new node.');
      n=node(patch.id,patch.kind,patch.values.title);
      next.nodes.push(n);
      next.layout.positions[n.id]=patch.position || {x:0,y:0};
    } else if(!n) throw Error('The selected node no longer exists.');
    const affected=dependents(graph.routes,[patch.id]);
    let mathChanged=false;
    if(patch.action==='delete') {
      next.nodes=next.nodes.filter(item=>item.id!==n.id);
      next.routes=next.routes.filter(r=>r.target!==n.id).map(r=>({...r,premises:r.premises.filter(id=>id!==n.id)})).filter(r=>r.premises.length);
      delete next.layout.positions[n.id];
      mathChanged=true;
    } else {
      if(patch.kind&&patch.kind!==n.kind){
        if(!['Definition','Assumption','Lemma'].includes(n.kind)||!['Definition','Assumption','Lemma'].includes(patch.kind))throw Error('Unsupported role change.');
        n.kind=patch.kind;delete n.givenStatement;delete n.modelDecisions;mathChanged=true;
      }
      if(isModel(n)&&patch.routes?.some(r=>r.premises.length))throw Error('A statement derived from proof premises must be a lemma.');
      for(const [key,value] of Object.entries(patch.values)){
        if(!['title',...fields].includes(key)||typeof value!=='string') throw Error('Invalid statement field.');
        if(!['title','source'].includes(key)&&value!==n[key]) mathChanged=true;
        n[key]=value;
      }
      if(!n.title.trim()) throw Error('Enter a node title.');
      if(patch.routes){
        const others=next.routes.filter(r=>r.target!==n.id);
        for(const r of patch.routes){
          if(!routeKinds.includes(r.kind)||r.target!==n.id||!r.premises.length) throw Error('Invalid inference route.');
          for(const id of r.premises) if(!next.nodes.some(x=>x.id===id)||affected.has(id)) throw Error('A dependency would create a cycle or refer to a missing node.');
        }
        const previous=next.routes.filter(r=>r.target===n.id);
        mathChanged ||= JSON.stringify(previous)!==JSON.stringify(patch.routes);
        next.routes=[...others,...structuredClone(patch.routes)];
      }
      if(patch.action==='create'&&isModel(n)&&patch.contextTarget){
        if(!next.nodes.some(v=>v.kind==='Theorem'&&v.id===patch.contextTarget)||!n.statement.trim())throw Error('Choose a target and enter the model statement.');
        next.routes.push({target:patch.contextTarget,premises:[n.id],kind:'Definition dependency'});
      }
      if(before) n.revision++;
      n.history.push({revision:n.revision,at:new Date().toISOString(),previous:before?Object.fromEntries(['title',...fields].map(k=>[k,before[k]])):null});
    }
    if(mathChanged && before) for(const item of next.nodes.filter(v=>affected.has(v.id))){
      item.contextRevision++; item.proofStatus='Needs recheck'; item.alignment='Unreviewed';
    }
    next.revision++;
    next.history.push({revision:next.revision,id:patch.id,action:patch.action,at:new Date().toISOString(),patch:structuredClone(patch)});
    return next;
  }
  function fromPaper(run){
    const graph=create({},{}),answers=run.results.alignment||run.results.coverage||run.results.support;
    const inputs=new Map(run.inputs.map(e=>[e.id,e]));
    const targetById=new Map(answers.targets.map(t=>[t.id,t]));
    const roots=run.inputs.filter(e=>e.type==='claim').map((input,i)=>{
      const t=targetById.get(input.id),id='THM-'+String(i+1).padStart(2,'0');
      const root=node(id,'Theorem',input.title||input.body,input.body,'',input.cites.join(' · '));
      root.inputIds=[input.id];root.locators=input.sources;graph.nodes.push(root);
      graph.routes.push({target:id,premises:t.premises.map(p=>'STEP-'+p),kind:routeKinds[0],alternatives:(t.alternatives||[]).map(group=>group.map(p=>'STEP-'+p))});return id;
    });
    for(const v of answers.nodes){
      const src=v.sources.map(id=>inputs.get(id)).filter(Boolean);
      const lemma=node('STEP-'+v.id,v.status==='Gap'?'Open Obligation':'Lemma',v.title,v.statement,v.formula,[...new Set(src.flatMap(e=>e.cites))].join(' · '));
      lemma.scopeGuards=v.scopeGuards;lemma.inputIds=[...v.sources];lemma.locators=[...new Set(src.flatMap(e=>e.sources))];lemma.alignment=v.status;lemma.reason=v.reason;
      graph.nodes.push(lemma);
      if(v.premises.length)graph.routes.push({target:lemma.id,premises:v.premises.map(p=>'STEP-'+p),kind:routeKinds[0],alternatives:(v.alternatives||[]).map(group=>group.map(p=>'STEP-'+p))});
    }
    graph.layout.positions=layeredPositions(graph.nodes,directRoutes(graph.routes));
    graph.layout.target=roots[0];graph.layout.selected=roots[0];graph.strategy=run.strategy[0].toUpperCase()+run.strategy.slice(1)+' reasoning';
    classifyInputs(graph,run);
    return graph;
  }
  const isModel=n=>n?.kind==='Definition'||n?.kind==='Assumption';
  const inputKinds={model:'Definition',scheduler:'Definition',global:'Assumption',premise:'Assumption'};
  function classifyInputs(g,run){
    if(g.roleSchema===1&&run)return;
    const targets=g.nodes.filter(n=>n.kind==='Theorem');
    const inputs=run?.inputs||[],claims=inputs.filter(e=>e.type==='claim');
    const result=run?.results?.alignment||run?.results?.coverage||run?.results?.support;
    const steps=new Map((result?.nodes||[]).map(s=>['STEP-'+s.id,s]));
    const given=inputs.filter(e=>inputKinds[e.type]);
    if(!run&&targets.length===1){
      const t=targets[0];
      for(const [type,field,title] of [['model','variables','System description'],['global','assumptions','Model assumptions']]){
        if(t.source!=='Manual input')continue;
        const existing=g.nodes.find(n=>n.id==='INPUT-'+field);
        if(existing&&existing.givenStatement===existing.statement&&existing.statement!==t[field]){
          if(t[field]?.trim()){existing.statement=existing.givenStatement=t[field];existing.contextRevision++;existing.revision++;}
          else{
            g.nodes=g.nodes.filter(n=>n!==existing);delete g.layout.positions[existing.id];
            g.routes=g.routes.map(r=>({...r,premises:r.premises.filter(k=>k!==existing.id)})).filter(r=>r.premises.length);
          }
        }
        if(t[field]?.trim())given.push({id:field,type,body:t[field],title,sources:[]});
      }
    }
    const consumed=new Map(),fresh=[];
    for(const n of g.nodes){
      if(n.kind==='Open Obligation'){n.kind='Lemma';if(!/^gap/i.test(n.alignment))n.alignment='Gap';}
      const s=steps.get(n.id);
      if(!s||n.kind!=='Lemma'||n.statement!==s.statement||n.formal||g.routes.some(r=>r.target===n.id&&r.premises.length)||s.status==='Gap')continue;
      const exact=given.find(e=>s.sources.includes(e.id)&&e.body.trim()===n.statement.trim()&&e.type!=='premise');
      if(exact){n.kind=inputKinds[exact.type];n.givenStatement=n.statement;consumed.set(exact.id,n);}
      else if(s.role==='Definition'||s.role==='Assumption'){n.kind=s.role;}
      else if(s.sources.length&&s.sources.every(id=>given.some(e=>e.id===id))&&Object.values(n.modelDecisions||{}).some(d=>d.conditions?.includes(n.statement))){
        n.kind='Assumption';
      }
    }
    for(const e of given){
      const reused=consumed.get(e.id),id=reused?.id||'INPUT-'+e.id;
      if(!reused&&g.nodes.some(n=>n.id===id))continue;
      const title=e.title||e.body.split(/\r?\n|\.\s+/)[0];
      if(!reused){
        const n=node(id,inputKinds[e.type],title,e.body,'',(e.cites||[]).join(' · '));
        n.locators=e.sources||[];n.givenStatement=e.body;g.nodes.push(n);fresh.push(n);
      }
      const allowed=targets.filter((t,i)=>e.type!=='premise'||e.targets?.includes(claims[i]?.id));
      const users=g.nodes.filter(v=>steps.get(v.id)?.sources.includes(e.id)&&!isModel(v)&&e.type!=='premise');
      // Input context applies to the target even when no generated step cites it.
      for(const parent of [...new Set([...users,...allowed])]){
        if(!g.routes.some(r=>r.target===parent.id&&r.premises.includes(id)))g.routes.push({target:parent.id,premises:[id],kind:'Definition dependency'});
      }
    }
    const pos=g.layout.positions;
    const bottom=Math.max(0,...Object.values(pos).map(p=>p.y))+212;
    fresh.forEach((n,i)=>{pos[n.id]={x:322*(i-(fresh.length-1)/2),y:bottom};});
    g.roleSchema=1;
  }
  // Accepted model statements travel with the checker snapshot as context. Only
  // checked lemmas can become Rocq proof constants. Pending inputs remain gates.
  function checkerSnapshot(s){
    const model=s.nodes.filter(isModel);
    if(!model.length)return s;
    const accepted=new Set(model.filter(n=>['Given','Confirmed'].includes(n.inputState)&&!s.routes.some(r=>r.target===n.id&&r.premises.length)).map(n=>n.id));
    const context=model.map(n=>({id:n.id,role:n.kind,statement:n.statement,state:n.inputState}));
    const nodes=s.nodes.filter(n=>!accepted.has(n.id)).map(n=>n.id===s.target?{...n,modelInputs:context}:isModel(n)?{...n,formal:'',code:''}:n);
    const satisfiedOptions=new Set(s.routes.filter(r=>r.kind==='Alternative route'&&r.premises.every(id=>accepted.has(id))).map(r=>r.target));
    const routes=s.routes.flatMap(r=>{
      if(accepted.has(r.target))return [];
      const groups=r.alternatives||[],resolved=groups.filter(group=>group.some(id=>accepted.has(id))).flat();
      if(r.kind==='Alternative route'&&satisfiedOptions.has(r.target))return [];
      const premises=r.premises.filter(id=>!accepted.has(id)&&!resolved.includes(id));
      return premises.length?[{...r,premises,alternatives:groups.filter(group=>!group.some(id=>accepted.has(id)))}]:[];
    });
    return {...s,nodes,routes};
  }
  // A checked bridge has its own proposition and never certifies its parent.
  function preparePaperGraph(g){
    const cert=g.nodes.find(n=>n.statement?.includes('Either strict-witness route independently contradicts acceptance if the sequence has a miss.')&&n.reason?.includes('Only one witness route is needed.'));
    const gap=g.nodes.find(n=>n.statement?.includes('no finite length attains the limiting sum of utilizations')&&n.reason?.includes('explicit supremum convention'));
    const route=n=>g.routes.find(r=>r.target===n?.id);
    if(cert&&cert.contextRevision===1&&route(cert)){
      const alternatives=['Forward route discharges the strict interval obligation','Backward case split discharges the same strict interval obligation'].map(title=>g.nodes.find(n=>n.title===title&&route(cert).premises.includes(n.id))?.id);
      if(alternatives.every(Boolean)&&!route(cert).alternatives?.length)route(cert).alternatives=[alternatives];
    }
    function bridge(parent,suffix,title,statement,formal,code){
      if(!parent||!route(parent)||parent.contextRevision!==1)return;
      const id=parent.id+'-'+suffix;
      if(g.nodes.some(n=>n.id===id)||g.history.some(h=>h.id===id))return;
      const b=node(id,'Lemma',title,statement,'',parent.source);
      Object.assign(b,{formal,code,alignment:'Formalized',locators:[...(parent.locators||[])],reason:'Local mathematical bridge. The parent still needs its other premises and a formal proof.'});
      if(parent===gap){parent.suggestedBridge=b;return;}
      g.nodes.push(b);route(parent).premises.push(id);
      const pos=g.layout.positions[parent.id]||{x:0,y:0};
      g.layout.positions[id]={x:pos.x+300,y:pos.y+155};
    }
    if(cert&&cert.math?.includes('>')&&cert.statement.includes('finite-origin')){
      bridge(cert,'load-order','Strict demand and a load bound imply threshold violation',
        'For a positive interval length, a strict demand witness and the pointwise load bound imply that load exceeds the threshold.',
        'forall demand load threshold len : R, 0 < len -> threshold * len < demand -> demand <= load * len -> threshold < load','intros; nra.');
    }
    if(gap)bridge(gap,'nonattainment','A strictly approached upper bound rules out a maximum',
      'If every positive-time demand ratio is below L, and the ratio exceeds every smaller bound at some positive time, no positive time maximizes it.',
      'forall (f : R -> R) (limit : R), (forall t : R, 0 < t -> f t < limit) -> (forall b : R, b < limit -> exists s : R, 0 < s /\\ b < f s) -> ~ (exists m : R, 0 < m /\\ forall s : R, 0 < s -> f s <= f m)',
      'intros f limit below approaches [m [pos greatest]]. destruct (approaches (f m) (below m pos)) as [s [spos larger]]. specialize (greatest s spos). lra.');
  }
  function planGraph(nodes,routes,target,results={}){
    const byId=new Map(nodes.map(n=>[n.id,n])),deps={},choices={},memo=new Map(),visiting=new Set();
    function visit(id){
      if(memo.has(id))return memo.get(id);
      if(visiting.has(id)||!byId.has(id))throw Error('Invalid proof dependency: '+id);
      visiting.add(id);
      const rs=routes.filter(r=>r.target===id),groups=rs.flatMap(r=>r.alternatives||[]).map(ids=>ids.map(k=>[k]));
      const options=rs.filter(r=>r.kind==='Alternative route');
      if(options.length)groups.push(options.map(r=>r.premises));
      const ids=rs.filter(r=>r.kind!=='Alternative route').flatMap(r=>r.premises.filter(k=>!(r.alternatives||[]).some(group=>group.includes(k))));
      const cost=list=>{
        const cone=new Set(list.flatMap(key=>[...visit(key)]));
        let missing=0,failed=0,open=0;
        for(const key of cone){const n=byId.get(key),state=results[key]?.state;
          if(state==='verified'||(isModel(n)&&['Given','Confirmed'].includes(n.inputState)))continue;
          if(state==='failed')failed++;
          if(!n.formal?.trim())missing++;
          open++;
        }
        return [failed,missing,open,cone.size];
      };
      const compare=(a,b)=>{for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];return 0;};
      for(const group of groups){
        if(!group.length)continue;
        const ranked=group.map(list=>({list,score:cost(list)})).sort((a,b)=>compare(a.score,b.score));
        ids.push(...ranked[0].list);(choices[id]??=[]).push({chosen:ranked[0].list,options:group});
      }
      deps[id]=[...new Set(ids)];
      const cone=new Set();for(const k of deps[id])for(const child of visit(k))cone.add(child);
      cone.add(id);memo.set(id,cone);visiting.delete(id);return cone;
    }
    const order=[...visit(target)];return {order,deps,choices};
  }
  // Only joint dependencies can justify hiding a shortcut. In particular, an
  // alternative witness must never make another route look redundant.
  function directRoutes(routes){
    const required=new Map(), ancestors=new Map();
    function optional(r){return new Set((r.alternatives||[]).flat());}
    for(const r of routes){
      if(r.kind==='Alternative route')continue;
      const group=optional(r),ids=required.get(r.target)||new Set();
      for(const id of r.premises)if(!group.has(id))ids.add(id);
      required.set(r.target,ids);
    }
    function upstream(id){
      if(ancestors.has(id))return ancestors.get(id);
      const seen=new Set();
      for(const k of required.get(id)||[])seen.add(k);
      for(const k of seen)for(const child of required.get(k)||[])seen.add(child);
      ancestors.set(id,seen);return seen;
    }
    return routes.map(r=>{
      const group=optional(r);
      const peers=r.kind==='Alternative route'?r.premises:required.get(r.target);
      const indirect=new Set();
      for(const peer of peers||[])for(const dep of upstream(peer))indirect.add(dep);
      return {...r,premises:r.premises.filter(id=>group.has(id)||!indirect.has(id))};
    });
  }
  function layeredPositions(nodes,routes){
    const premises=new Map(nodes.map(n=>[n.id,new Set()]));
    const consumers=new Map(nodes.map(n=>[n.id,new Set()]));
    for(const route of routes)for(const id of route.premises){
      premises.get(route.target).add(id);
      consumers.get(id).add(route.target);
    }
    const depths=new Map(),rows=[];
    function depth(id){
      if(!depths.has(id))depths.set(id,Math.max(0,...Array.from(consumers.get(id),parent=>depth(parent)+1)));
      return depths.get(id);
    }
    for(const {id} of nodes)(rows[depth(id)]??=[]).push(id);
    const columns=new Map();
    function numberRow(row){row.forEach((id,i)=>columns.set(id,i-(row.length-1)/2));}
    rows.forEach(numberRow);
    // Alternating barycentric sweeps bring shared premises near their consumers.
    function sweep(layers,neighbors){
      for(const row of layers){
        const centers=new Map(row.map(id=>{
          const linked=neighbors.get(id);
          const sum=Array.from(linked,k=>columns.get(k)).reduce((a,b)=>a+b,0);
          return [id,linked.size?sum/linked.size:columns.get(id)];
        }));
        row.sort((a,b)=>centers.get(a)-centers.get(b));
        numberRow(row);
      }
    }
    const reversed=rows.slice().reverse();
    for(let pass=0;pass<3;pass++){sweep(rows,consumers);sweep(reversed,premises);}
    return Object.fromEntries(nodes.map(({id})=>[id,{x:columns.get(id)*322,y:depths.get(id)*194}]));
  }
  const inputRoles={model:'Model definition',scheduler:'Scheduling rule',global:'Given assumption',premise:'Target premise',condition:'Applicability condition',claim:'Proof target',statement:'Analysis step',equation:'Analysis equation',algorithm:'Analysis algorithm'};
  function sourceIR(entries){
    return {version:1,mode:'source',items:entries.map(e=>({
      id:e.id,type:e.type,role:inputRoles[e.type],source:e.body,title:e.title||'',targets:e.targets||[],
      cites:e.cites||[],locators:e.sources||[]
    }))};
  }
  const api={sourceIR,kinds,routeKinds,fields,create,fromPaper,newId,apply,preparePaperGraph,planGraph,directRoutes,layeredPositions,isModel,classifyInputs,checkerSnapshot};
  if(typeof window!=='undefined')window.ProofGraph=api;
  if(typeof module!=='undefined')module.exports=api;
})();
