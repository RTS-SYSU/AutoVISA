const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash,randomUUID}=require('node:crypto');
const {runFlow}=require('./canvas-workflow.cjs');

function fixture(scope){
  const records=new Map(),calls=[];
  const snapshot={project:randomUUID(),run:randomUUID(),target:'T',routes:[],nodes:[
    {id:'T',kind:'Theorem',statement:'The original claim.',assumptions:'The criterion may be assumed or derived.',formal:'',code:''}
  ]};
  const api={
    hash:x=>createHash('sha256').update(JSON.stringify(x)).digest('hex'),
    read:k=>structuredClone(records.get(k)),write:(k,v)=>records.set(k,structuredClone(v)),
    validate:()=>{},infer:async(prompt,input,schema,name)=>{
      calls.push({name,input:structuredClone(input)});
      if(name==='canvas_scope')return scope;
      throw Error('No model connection.');
    }
  };
  const request=(action,extra)=>runFlow({action,snapshot,...extra},api);
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  return {request,settle,calls};
}
const question={node:'T',question:'Use the criterion as given?',proposal:'Use the criterion as given.',
  source:'The criterion may be assumed or derived.',impact:'The target will depend on the criterion.'};

for(const mode of ['given','edit','derive']){
  test(mode+' decision resumes automatically and survives an inference failure',async()=>{
    const {request,settle,calls}=fixture({questions:[question],grounded:[]});
    request('flow-start');request('flow-start');await settle();
    const pending=request('flow-status');
    assert.equal(pending.stage,'decision');
    assert.throws(()=>request('flow-decide',{questionId:'outdated'}),/changed/);
    const value=mode==='given'?question.proposal:mode==='edit'?'Adopt the criterion for this model.':'Derive the criterion.';
    request('flow-decide',{questionId:pending.questionId,mode,resolution:value});
    await settle();
    const failed=request('flow-status');
    assert.equal(failed.stage,'incomplete');assert.equal(failed.questions.length,0);
    assert.equal(failed.decisions[0].value,value);assert.equal(failed.decisions[0].mode,mode);
    request('flow-start');await settle();
    assert.deepEqual(calls.map(c=>c.name),['canvas_scope','canvas_proof','canvas_proof']);
    assert.equal(calls.at(-1).input.context.decisions[0].value,value);
  });
}
test('an ungrounded clarification is a technical failure, never a user decision',async()=>{
  const {request,settle}=fixture({questions:[{...question,source:'An invented passage.'}],grounded:[]});
  request('flow-start');await settle();
  assert.equal(request('flow-status').stage,'incomplete');
  assert.deepEqual(request('flow-status').questions,[]);
});
