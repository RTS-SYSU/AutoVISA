/** Provider protocols; credentials remain owned by the existing workspace session. */
const presets = {
  openai: {baseUrl:'https://api.openai.com/v1', protocol:'responses'},
  deepseek: {baseUrl:'https://api.deepseek.com', protocol:'chat'}
};
function connection(options, hosted=false) {
  const provider=options.provider || 'openai';
  if(provider!=='custom'&&!Object.hasOwn(presets,provider))throw Error('Choose an AI provider.');
  const preset=presets[provider];
  const baseUrl=String(preset?.baseUrl || options.baseUrl || '').trim().replace(/\/+$/,'');
  let url;
  try { url=new URL(baseUrl); } catch { throw Error('Enter a valid HTTPS API base URL.'); }
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.port&&url.port!=='443')throw Error('Enter a valid HTTPS API base URL.');
  const allowed=[...Object.values(presets).map(p=>p.baseUrl),...(process.env.AUTOVISA_AI_BASE_URLS||'').split(',').map(s=>s.trim().replace(/\/+$/,''))];
  if(hosted&&!allowed.includes(baseUrl))throw Error('This API base URL must be enabled by the site administrator.');
  const protocol=preset?.protocol || options.protocol || 'chat';
  if(!['chat','responses'].includes(protocol))throw Error('Choose an API protocol.');
  return {provider,baseUrl,protocol};
}
function chatRequest(payload, provider) {
  const messages=[{role:'system',content:(payload.instructions||'')+'\nReturn only JSON matching this schema: '+JSON.stringify(payload.text?.format?.schema||{})}];
  const input=typeof payload.input==='string'?[{role:'user',content:payload.input}]:payload.input;
  for(const message of input||[])messages.push({role:message.role,content:typeof message.content==='string'?message.content:message.content.map(part=>{
    if(part.type==='input_text')return {type:'text',text:part.text};
    if(part.type==='input_image')return {type:'image_url',image_url:{url:part.image_url,detail:part.detail||'auto'}};
    if(part.type==='input_file')return provider==='deepseek'?{type:'file',filename:part.filename,file_data:part.file_data}:{type:'file',file:{filename:part.filename,file_data:part.file_data}};
    throw Error('This input type is not supported by the selected API protocol.');
  })});
  return {model:payload.model,messages,stream:false,response_format:{type:'json_object'},...(payload.reasoning?.effort?{reasoning_effort:payload.reasoning.effort}:{}),...(payload.max_output_tokens?{max_tokens:payload.max_output_tokens}:{})};
}
function validate(value, schema) {
  if(!schema)return true;
  if(schema.anyOf)return schema.anyOf.some(branch=>validate(value,branch));
  if(schema.enum&&!schema.enum.includes(value))return false;
  const type=Array.isArray(value)?'array':value===null?'null':typeof value;
  if(schema.type&&!(Array.isArray(schema.type)?schema.type:[schema.type]).some(t=>t===type||t==='integer'&&Number.isInteger(value)))return false;
  if(type==='object')return (schema.required||[]).every(k=>Object.hasOwn(value,k))&&Object.entries(value).every(([k,v])=>schema.properties?.[k]?validate(v,schema.properties[k]):schema.additionalProperties!==false);
  if(type==='array')return value.every(item=>validate(item,schema.items));
  return true;
}
function chatResponse(result, schema) {
  const choice=result.choices?.[0];
  if(choice?.finish_reason!=='stop'||typeof choice.message?.content!=='string'||!choice.message.content.trim())throw Error('The AI provider did not return a complete result. Check model support or use a smaller input.');
  let parsed;try{parsed=JSON.parse(choice.message.content);}catch{throw Error('The AI provider returned invalid JSON. Retry the request.');}
  if(!validate(parsed,schema))throw Error('The AI result does not match the required structure. Retry or select another model.');
  return {model:result.model,status:'completed',output:[{content:[{type:'output_text',text:choice.message.content}]}]};
}
module.exports={connection,chatRequest,chatResponse};
