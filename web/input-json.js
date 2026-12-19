/* Strict JSON for the Input bridge and the operator's expression fields.
 * Validate numeric lexemes before a rounded JS number can enter a model.
 * Each object member contributes one colon outside strings. A duplicate
 * (including aliases written with Unicode escapes) reduces the decoded count.
 */
(function(){
  'use strict';
  function parseInputJSON(raw){
    const value=JSON.parse(raw);
    const fail=()=>{throw new SyntaxError('invalid_input_json');};
    let keys=0,depth=0;
    for(let i=0;i<raw.length;i++){
      const ch=raw[i];
      if(ch==='"'){
        while(++i<raw.length&&raw[i]!=='"')if(raw[i]==='\\')i++;
      }else if(ch===':')keys++;
      else if(ch==='['||ch==='{'){
        if(++depth>64)fail();
      }else if(ch===']'||ch==='}')depth--;
      else if(ch==='-'||/[0-9]/.test(ch)){
        const start=i;
        while(i+1<raw.length&&/[0-9eE.+-]/.test(raw[i+1]))i++;
        const token=raw.slice(start,i+1);
        if(!/^-?[0-9]+$/.test(token)||!Number.isSafeInteger(Number(token)))fail();
      }
    }
    function count(v){
      if(typeof v==='string'&&/[\uD800-\uDFFF]/u.test(v))fail();
      if(!v||typeof v!=='object')return;
      if(Array.isArray(v)){for(const item of v)count(item);return;}
      for(const key of Object.keys(v)){keys--;count(key);count(v[key]);}
    }
    count(value);
    if(keys!==0)fail();
    return value;
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=parseInputJSON;
  else window.parseInputJSON=parseInputJSON;
})();
