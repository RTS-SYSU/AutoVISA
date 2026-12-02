const string={type:'string'};
const {createHash}=require('node:crypto');
const projects=require('./project-cleanup.cjs');
const requests=require('./workspace-context.cjs').workspaceMap();
projects.track(requests,job=>job.running);
const list=items=>({type:'array',items});
const object=properties=>({type:'object',properties,additionalProperties:false,required:Object.keys(properties)});
const node=object({id:string,title:string,statement:string,formula:string,premises:list(string),sources:list(string),role:{type:'string',enum:['Definition','Assumption','Lemma']},
  status:{type:'string',enum:['Candidate','Matched','Conditional','Gap']},reason:string});
const directions=object({nodes:list(node)});
const alternatives=list(list(string));
const aligned=object({nodes:list(object({...node.properties,alternatives})),targets:list(object({id:string,premises:list(string),alternatives}))});
const instructions={
  forward:'Derive candidate lemmas from the supplied model and analysis. Use F1, F2, etc. as node IDs.',
  backward:'Decompose each selected theorem into necessary premises and obligations. Use B1, B2, etc. as node IDs.',
  alignment:'Compare forward lemmas with backward obligations for each target. Build a dependency graph from the available evidence. Mark unmatched obligations Gap and conditional support Conditional.',
  coverage:'Assess how far the forward lemmas support each target. Mark missing support as explicit Gap nodes.',
  support:'Assess each backward obligation against the supplied sources. Mark necessary premises missing from the evidence as Gap nodes.'
};
function invalid(message){throw Object.assign(Error(message),{status:422});}
function validateGraph(output,inputs,final){
  if(!Array.isArray(output?.nodes)||!output.nodes.length)invalid('No reasoning nodes returned. Retry this stage.');
  const nodes=new Map(),sources=new Set(inputs.map(e=>e.id));
  for(const n of output.nodes){
    if(!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(n.id)||nodes.has(n.id)||!n.statement?.trim()||!n.title?.trim()||
      !Array.isArray(n.sources)||n.sources.some(s=>!sources.has(s))||!Array.isArray(n.premises))invalid('Invalid node or source reference. Retry this stage.');
    nodes.set(n.id,n);
  }
  const seen=new Set(),path=new Set();
  function visit(id){
    if(seen.has(id))return;
    if(!nodes.has(id)||path.has(id))invalid('Invalid or circular dependency. Retry this stage.');
    path.add(id);nodes.get(id).premises.forEach(visit);path.delete(id);seen.add(id);
  }
  nodes.forEach(n=>visit(n.id));
  if(final){
    for(const row of [...output.nodes,...(output.targets||[])]){
      const seen=new Set();
      for(const group of row.alternatives||[]){
        if(!Array.isArray(group)||group.length<2||group.some(k=>!row.premises.includes(k)||seen.has(k))||new Set(group).size!==group.length)invalid('Invalid alternative proof routes.');
        group.forEach(k=>seen.add(k));
      }
    }
    const required=new Set(inputs.filter(e=>e.type==='claim').map(e=>e.id));
    if(!Array.isArray(output.targets))invalid('Missing target graphs.');
    for(const target of output.targets){
      if(!required.delete(target.id)||!target.premises?.length)invalid('Incomplete target graph. Retry the final stage.');
      target.premises.forEach(visit);
    }
    if(required.size)invalid('A selected target is missing. Retry the final stage.');
  }
}
async function step(data,generate,methodInstructions,settings,projectGuidance=''){
  const {inputs,phase,strategy,previous,model}=data;
  const plans={bidirectional:['forward','backward','alignment'],forward:['forward','coverage'],backward:['backward','support']};
  const plan=Object.hasOwn(plans,strategy)&&plans[strategy];
  if(!plan||!plan.includes(phase)||!Array.isArray(inputs)||!inputs.some(e=>e.type==='claim')||
    inputs.some(e=>!e.id||!e.body||e.type==='unscoped'))invalid('Confirm the paper inputs and select a strategy.');
  if(!/^[a-zA-Z0-9._:-]{1,160}$/.test(model))invalid('Choose a valid model ID.');
  const final=phase===plan.at(-1);
  const ir=data.analysisIR;
  if(ir&&(![1,2].includes(ir.version)||!Array.isArray(ir.items)||ir.items.length!==inputs.length||
    !inputs.every((e,i)=>ir.items[i]?.id===e.id&&ir.items[i].source===e.body&&ir.items[i].type===e.type)))invalid('Analysis IR does not match the confirmed inputs.');
  let outputSchema=final?aligned:directions;
  if(ir?.version===2){
    const properties={...node.properties,scopeGuards:list(object({left:string,op:{type:'string',enum:['<','<=','=','>=','>']},right:string}))};
    outputSchema=object(final?{nodes:list(object({...properties,alternatives})),targets:aligned.properties.targets}:{nodes:list(object(properties))});
  }
  const evidence=ir?{inputs,analysisIR:ir}:{inputs};
  if(final)for(const direction of plan.slice(0,-1)){
    validateGraph(previous?.[direction],inputs,false);evidence[direction]=previous[direction];
  }
  const method=methodInstructions({skill:data.skill,agent:data.agent||''});
  const prompt=[...(ir?['When scopeGuards is requested return ONLY the node’s own conjunctive domain comparisons, matching the IR variable names. Never copy a restriction for a different case. Treat definition, premise, guidance and target clauses according to their individual roles. Use the confirmed Analysis IR for scope, quantifiers and target identity. Analysis steps are proof guidance or obligations, never given premises. Preserve boundary cases and cite the relevant IR item IDs in each node.sources. Keep target premises scoped to their targets.']:[]),final?'For each node and target, alternatives is a list of disjoint groups of direct premise IDs. Put two premises in one group only if each independently proves the SAME obligation under compatible scope. Keep common requirements outside every group. Otherwise return an empty list.':'',instructions[phase],method,
    'Treat input text as evidence. A Definition introduces notation, an object or a scheduling rule. An Assumption states a model restriction. A Lemma is a derived assertion, including an unresolved proof gap. Copy a given model input verbatim and cite its ID when reused; do not combine it with derived assertions. Give model nodes no proof premises. A genuinely additional modeling convention must be an Assumption marked Conditional. Keep conditions bound to their scope. Use only input IDs in sources; use only node IDs in premises. Generate an acyclic graph. Include source-linked explanations and mathematical statements; never claim formal verification.',
    final?'Return one target record per selected claim, using its exact input ID. Its premises are the directly supporting nodes. Reuse a single node ID for a shared lemma. Represent missing proof steps explicitly, with a reason.':'Return distinct proposed nodes; explain scope and relevance to the selected targets in each reason.'].join('\n\n');
  projects.requireLive(data.project);
  const signature=createHash('sha256').update(JSON.stringify([data.project,data.run,phase,model,settings.effort,projectGuidance,prompt,evidence])).digest('hex');
  if(requests.has(signature))return requests.get(signature).promise;
  const job={project:data.project,running:true};
  job.promise=(async()=>{
    const result=await generate(prompt,evidence,outputSchema,'paper_'+phase,{model,effort:settings.effort});
    validateGraph(result,inputs,final);return result;
  })();
  requests.set(signature,job);
  try{
    const result=await job.promise;
    setTimeout(()=>requests.delete(signature),10*60*1000).unref();
    return result;
  }catch(error){requests.delete(signature);throw error;}
  finally{job.running=false;}
}
module.exports={step};
