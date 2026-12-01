const {test}=require('node:test');
const assert=require('node:assert/strict');
global.window={};
require('../web/proof-graph.js');
const {create,apply}=window.ProofGraph;
const init=()=>create({id:'example'},{id:3,goal:'Deadline guarantee'});
test('manual and PDF reasoning use typed inputs, while derived claims and gaps remain lemmas',()=>{
  const G=window.ProofGraph;
  const inputs=[['axiom','global','Jobs never suspend'],['rule','scheduler','Earliest deadline first'],['goal','claim','All deadlines met']]
    .map(([id,type,body])=>({id,type,body,sources:[],cites:[]}));
  const nodes=[['A','Jobs never suspend','Matched'],['B','Bound the demand','Matched'],['C','Prove strict overload','Gap']]
    .map(([id,statement,status])=>({id,title:statement,statement,status,premises:id==='C'?['B']:[],sources:['axiom'],formula:'',reason:''}));
  for(const sourceMode of ['manual','pdf']){
    const run={sourceMode,inputs,strategy:'forward',results:{coverage:{nodes,targets:[{id:'goal',premises:['A','C']}]}}};
    const g=G.fromPaper(run),role=id=>g.nodes.find(n=>n.id===id);
    assert.equal(role('STEP-A').kind,'Assumption');assert.equal(role('STEP-A').givenStatement,'Jobs never suspend');
    assert.equal(role('STEP-B').kind,'Lemma');assert.equal(role('STEP-C').alignment,'Gap');assert.equal(role('STEP-C').kind,'Lemma');
    assert.equal(role('INPUT-rule').kind,'Definition');assert.equal(g.nodes.filter(G.isModel).length,2);
    const saved=structuredClone(g);G.classifyInputs(g,run);assert.deepEqual(saved,g);
  }
});
test('model confirmation removes only an input gate and never supplies kernel code',()=>{
  const G=window.ProofGraph;
  const assumption={id:'A',kind:'Assumption',statement:'A',inputState:'Needs confirmation',formal:'True',code:'constructor.'};
  const s={target:'T',nodes:[{id:'T',kind:'Theorem',formal:'False'},assumption,{id:'L',kind:'Lemma'}],
    routes:[{target:'T',kind:'Alternative route',premises:['A','L']}]};
  assert.equal(G.checkerSnapshot(s).nodes[1].formal,'');
  assumption.inputState='Confirmed';
  const check=G.checkerSnapshot(s);
  assert.deepEqual(check.routes[0].premises,['L']);assert.equal(check.nodes[0].formal,'False');
  assert.equal(check.nodes[0].modelInputs[0].state,'Confirmed');assert.equal(check.nodes.some(n=>n.id==='A'),false);
});
test('layout orders crossed pairs and keeps a shared premise below both consumers',()=>{
  const nodes=['T','L','R','B','S','A'].map(id=>({id}));
  const routes=[{target:'T',premises:['L','R']},{target:'L',premises:['A','S']},{target:'R',premises:['B','S']}];
  const positions=window.ProofGraph.layeredPositions(nodes,routes);
  for(const r of routes)for(const id of r.premises)assert.ok(positions[id].y>positions[r.target].y);
  assert.ok((positions.A.x-positions.B.x)*(positions.L.x-positions.R.x)>0);
  assert.ok((positions.S.x-positions.A.x)*(positions.S.x-positions.B.x)<0);
  assert.deepEqual(Object.keys(positions),nodes.map(n=>n.id));
});
test('display reduction removes a shared ancestor shortcut without changing proof inputs',()=>{
  const routes=[{target:'B',premises:['A']},{target:'D',premises:['A']},{target:'C',premises:['A','B','D']}];
  const displayed=window.ProofGraph.directRoutes(routes);
  assert.deepEqual(displayed.map(r=>r.premises),[['A'],['A'],['B','D']]);
  assert.deepEqual(routes[2].premises,['A','B','D']);
});
test('optional routes cannot eliminate a mandatory dependency or another witness',()=>{
  const routes=[{target:'B',premises:['A','X'],alternatives:[['A','X']]},{target:'C',premises:['A','B']},
    {target:'T',premises:['A'],kind:'Alternative route'},{target:'T',premises:['B'],kind:'Alternative route'}];
  assert.deepEqual(window.ProofGraph.directRoutes(routes),routes);
});
const edit=(g,id,values,routes)=>apply(g,{action:'edit',id,values,routes,base:g.revision});
test('mathematical changes invalidate their context and transitive consumers only',()=>{
 const g=init(),next=edit(g,'LEM-02',{assumptions:'Explicit scheduler assumption'});
 for(const id of ['LEM-02','OBL-01','THM-01'])assert.equal(next.nodes.find(n=>n.id===id).proofStatus,'Needs recheck');
 assert.equal(next.nodes.find(n=>n.id==='ASM-02').proofStatus,'Unchecked');
 assert.equal(g.nodes.find(n=>n.id==='LEM-02').revision,1);
});
test('a display edit preserves proof and context status',()=>{
 const next=edit(init(),'LEM-02',{title:'Service lemma'});
 assert(next.nodes.every(n=>n.contextRevision===1&&n.proofStatus==='Unchecked'));
});
test('rejects cyclic, unknown and stale dependencies without mutating the base',()=>{
 const g=init(),before=JSON.stringify(g);
 for(const id of ['THM-01','missing'])assert.throws(()=>edit(g,'LEM-02',{},[{target:'LEM-02',kind:'Joint premises',premises:[id]}]));
 assert.throws(()=>apply(g,{id:'LEM-02',base:0,action:'edit',values:{}}));
 assert.equal(JSON.stringify(g),before);
});
test('removal invalidates dependents and removes dangling links and positions',()=>{
 const next=apply(init(),{base:1,id:'LEM-01',action:'delete',values:{}});
 assert(!next.routes.some(r=>r.target==='LEM-01'||r.premises.includes('LEM-01')));
 assert.equal(next.nodes.find(n=>n.id==='THM-01').proofStatus,'Needs recheck');
 assert(!next.layout.positions['LEM-01']);
});
test('other projects start with their own target, with no case-study graph or evidence',()=>{
 const g=create({id:'another'},{id:1,goal:'My project target'});
 assert.equal(g.nodes.length,1);assert.equal(g.nodes[0].statement,'My project target');assert.deepEqual(g.routes,[]);
});
test('one route is chosen per group, and shared mandatory premises survive',()=>{
 const {planGraph}=window.ProofGraph;
 const nodes=['goal','a','b','required','parent'].map(id=>({id,formal:id==='b'?'P':''}));
 const routes=[{target:'goal',kind:'Joint premises',premises:['a','b','required'],alternatives:[['a','b']]},
  {target:'b',kind:'Joint premises',premises:['parent']},{target:'required',kind:'Joint premises',premises:['parent']}];
 const checked=planGraph(nodes,routes,'goal',{b:{state:'verified'},parent:{state:'verified'}});
 assert.deepEqual(new Set(checked.deps.goal),new Set(['required','b']));
 assert.equal(checked.order.filter(id=>id==='parent').length,1);
 const fallback=planGraph(nodes,routes,'goal',{b:{state:'failed'}});
 assert.deepEqual(new Set(fallback.deps.goal),new Set(['required','a']));
});
test('paper alternatives retain their STEP namespace in the rendered and executed graph',()=>{
 const item=id=>({id,title:id,statement:id,sources:[],premises:[],status:'Matched',reason:'',formula:''});
 const run={strategy:'bidirectional',inputs:[{id:'c',type:'claim',title:'Claim',body:'text',sources:[],cites:[]}],
  results:{alignment:{targets:[{id:'c',premises:['a','b'],alternatives:[['a','b']]}],nodes:[item('a'),item('b')]}}};
 const g=window.ProofGraph.fromPaper(run);
 const plan=window.ProofGraph.planGraph(g.nodes,g.routes,'THM-01');
 assert.equal(plan.deps['THM-01'].length,1);assert.equal(plan.order.length,2);
});
test('reasoning consumes the reviewed IR in both forward and coverage stages',async()=>{
  const {interpretDraft}=require('./analysis-ir.cjs');
  const {step}=require('./paper-reasoning.cjs');
  const inputs=[
    {id:'model',type:'global',body:'Use the demand bound for L > 0.',sources:['paper:2'],cites:['p. 2']},
    {id:'analysis',type:'statement',body:'Handle a=b separately; derive the interval bound.',sources:[],cites:[]},
    {id:'target',type:'claim',body:'For a <= b, demand does not exceed b-a.',sources:[],cites:[]}
  ];
  const ir=await interpretDraft(inputs,async(_prompt,rows)=>({items:rows.map(row=>({
    id:row.id,clauses:[{role:row.id==='model'?'premise':row.id==='target'?'target':'guidance',expression:row.source,
      title:row.id,guards:[],binders:[],missing:[]}]
  }))}));
  assert.equal(ir.items[1].role,'Analysis step');
  assert.deepEqual(ir.items[0].locators,['paper:2']);
  const base={project:'ir-test',run:'ir-test',model:'test',strategy:'forward',analysisIR:ir,inputs};
  const generate=async(_prompt,evidence,_schema,name)=>{
    assert.deepEqual(evidence.analysisIR,ir);
    const nodes=[{id:'F1',title:'Bound',statement:inputs[2].body,premises:[],sources:['analysis','model']}];
    return name==='paper_forward'?{nodes}:{nodes,targets:[{id:'target',premises:['F1']}]};
  };
  const forward=await step({...base,phase:'forward'},generate,()=>'',{});
  const coverage=await step({...base,phase:'coverage',previous:{forward}},generate,()=>'',{});
  for(const sourceMode of ['manual','pdf']){
    const graph=window.ProofGraph.fromPaper({inputs,strategy:'forward',sourceMode,results:{coverage}});
    assert.deepEqual(graph.nodes.find(n=>n.id==='STEP-F1').inputIds,['analysis','model']);
    assert.deepEqual(graph.nodes.find(n=>n.id==='THM-01').inputIds,['target']);
  }
  await assert.rejects(step({...base,phase:'forward',inputs:inputs.map(e=>({...e,body:'different'}))},generate,()=>'',{}),/does not match/);
  const emptyAnalysis=window.ProofGraph.sourceIR(inputs.filter(e=>e.id!=='analysis'));
  assert.equal(emptyAnalysis.items.some(e=>e.role==='Analysis step'),false);
});

test('inclusive domains warn on narrowed Rocq premises and retain zero-length cases',()=>{
  const C=require('../web/analysis-contract.js');
  const expected=[{left:'a',op:'<=',right:'b'}];
  for(const [term,count] of [
    ['forall a b : R, a < b -> True',1],['forall a b : R, b > a -> True',1],
    ['forall a b : R, a <= b -> a < b',0],['forall a b : R, (a < b \\/ a = b) -> True',0]
  ])assert.equal(C.narrowed(expected,C.antecedents(term)).length,count);
  const items=[{clauses:[{role:'definition',expression:'L := b - a',guards:[]},{role:'premise',guards:[{left:'L',op:'>',right:'0'}]},
    {role:'target',title:'Interval demand',guards:expected}]}];
  assert.match(C.contextWarnings(items)[0],/a = b/);
});
