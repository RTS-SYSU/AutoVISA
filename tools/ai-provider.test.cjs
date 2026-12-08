const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
process.env.AUTOVISA_PUBLIC_ORIGIN='https://autovisa.test';
const {runInWorkspace}=require('./workspace-context.cjs');
const {serveOpenAI,canvasInference}=require('./openai-service.cjs');
const {connection,chatRequest,chatResponse}=require('./ai-provider.cjs');
const origin=process.env.AUTOVISA_PUBLIC_ORIGIN;
const session=()=>({user:{id:require('node:crypto').randomUUID()}});
function request(user,route,data){return runInWorkspace(user,origin,()=>new Promise(resolve=>{
  const req=Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]);
  req.method=data?'POST':'GET';req.headers={host:'autovisa.test',origin,'content-type':'application/json'};
  const res={writeHead(status){this.status=status;},end(body){resolve({status:this.status,...JSON.parse(body)});}};
  serveOpenAI(req,res,'/api/openai/'+route,8874);
}));}
const settings=(provider,key)=>({provider,key,model:provider==='deepseek'?'deepseek-flash':'fixture-model',effort:'default',organization:'',project:''});
test('hosted endpoints reject unapproved URLs and credentials in URLs',()=>{
  for(const baseUrl of ['http://127.0.0.1','https://169.254.169.254','https://api.deepseek.com/other','https://user:pass@api.deepseek.com','https://api.deepseek.com?url=internal'])assert.throws(()=>connection({provider:'custom',baseUrl},true));
  assert.equal(connection({provider:'deepseek'},true).baseUrl,'https://api.deepseek.com');
});
test('provider switching clears keys; accounts remain isolated',async()=>{
  const a=session(),b=session();
  assert.equal((await request(a,'settings',settings('openai','openai-fixture'))).keySource,'session');
  assert.equal((await request(b,'settings')).keySource,'');
  assert.equal((await request(a,'settings',settings('deepseek',''))).keySource,'');
  assert.equal((await request(a,'settings',settings('deepseek','deepseek-fixture'))).keySource,'session');
  assert.equal((await request(a,'settings',settings('openai',''))).keySource,'');
});
test('DeepSeek model list, text analysis and provider errors through service',async t=>{
  const a=session();await request(a,'settings',settings('deepseek','fixture-secret'));
  const old=global.fetch;t.after(()=>global.fetch=old);
  global.fetch=async(url,options)=>{
    assert.equal(options.headers.Authorization,'Bearer fixture-secret');
    assert.equal(options.headers['OpenAI-Project'],undefined);
    if(url.endsWith('/models'))return Response.json({data:[{id:'deepseek-flash'}]});
    assert.equal(url,'https://api.deepseek.com/chat/completions');
    const body=JSON.parse(options.body);assert.equal(body.model,'deepseek-flash');assert.equal(body.stream,false);
    assert.equal(body.response_format.type,'json_object');assert.match(body.messages[0].content,/JSON/);
    return Response.json({model:body.model,choices:[{finish_reason:'stop',message:{content:'{"answer":"ok"}'}}]});
  };
  assert.equal((await request(a,'test',{})).status,200);
  assert.deepEqual((await request(a,'models',{})).models,['deepseek-flash']);
  const result=await runInWorkspace(a,origin,()=>canvasInference('Return an answer',{}, {type:'object',properties:{answer:{type:'string'}},required:['answer']},'fixture',''));
  assert.deepEqual(result,{answer:'ok'});
  global.fetch=async()=>Response.json({error:{code:'unsupported_country_region_territory'}},{status:403});
  assert.match((await request(a,'test',{})).error,/request origin region/);
});
test('OpenAI remains on Responses with its original headers',async t=>{
  const a=session();await request(a,'settings',{...settings('openai','fixture'),project:'fixture-project'});
  const old=global.fetch;t.after(()=>global.fetch=old);
  global.fetch=async(url,options)=>{assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(options.headers['OpenAI-Project'],'fixture-project');return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{}'}]}]});};
  await runInWorkspace(a,origin,()=>canvasInference('test',{}, {type:'object'},'fixture',''));
});
test('multimodal conversion and malformed / truncated output are explicit',()=>{
  const content=[{type:'input_text',text:'source'},{type:'input_image',image_url:'data:image/png;base64,AA=='},{type:'input_file',filename:'source.pdf',file_data:'data:application/pdf;base64,AA=='}];
  const converted=chatRequest({model:'fixture',input:[{role:'user',content}]},'deepseek');
  assert.equal(converted.messages[1].content[1].image_url.url,content[1].image_url);
  assert.equal(converted.messages[1].content[2].file_data,content[2].file_data);
  for(const [finish_reason,content] of [['length','{}'],['stop',''],['stop','not JSON'],['stop','{"answer":2}']])assert.throws(()=>chatResponse({choices:[{finish_reason,message:{content}}]},{type:'object',properties:{answer:{type:'string'}},required:['answer']}));
});
