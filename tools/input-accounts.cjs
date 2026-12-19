'use strict';
// A projection of the *local* user table. Password material never leaves the account adapter.
const {randomUUID,randomBytes}=require('node:crypto');
const {fault}=require('./input-bridge.cjs');

function normalizeName(value){
  const user=typeof value==='string'?value.trim().normalize('NFKC').toLowerCase():'';
  if(!/^[\p{L}\p{N}_-]{3,32}$/u.test(user))throw fault('account_name');
  return user;
}
function text(value,cap,code){
  if(typeof value!=='string'||!value.trim()||value.length>cap)throw fault(code);
  return value.trim();
}
function accountManagement(db,insert){
  let enabledQuery;
  const exists=db.prepare("SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name='av_local_access'");
  function active(id){
    if(!enabledQuery){
      if(!exists.get())return true;
      enabledQuery=db.prepare('SELECT enabled FROM av_local_access WHERE member=?');
    }
    return enabledQuery.get(id)?.enabled!==0;
  }
  function initialize(){
    db.exec(`CREATE TABLE IF NOT EXISTS av_local_access(
      member TEXT PRIMARY KEY,enabled INTEGER NOT NULL CHECK(enabled IN (0,1))) STRICT;
      CREATE TABLE IF NOT EXISTS av_access_log(
      revision INTEGER PRIMARY KEY,changed TEXT NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,
      member TEXT NOT NULL,reason TEXT NOT NULL) STRICT;`);
  }
  const list=db.prepare('SELECT id,username,workspace_owner,created_at FROM users ORDER BY created_at,username');
  function snapshot(){
    const accounts=list.all().map(r=>({id:r.id,username:r.username,owner:!!r.workspace_owner,
      created:r.created_at,enabled:active(r.id)}));
    const history=exists.get()?db.prepare(`SELECT revision,changed,actor,action,member,reason
      FROM av_access_log ORDER BY revision DESC LIMIT 100`).all():[];
    return {accounts,history,revision:history[0]?.revision||0,count:accounts.length};
  }
  function apply(op,body,password){
    if(!['provision','suspend','resume','revoke'].includes(op))throw fault('account_action');
    const actor=text(body.actor,80,'actor');
    const reason=text(body.reason,600,'reason');
    db.exec('BEGIN IMMEDIATE');
    try{
      initialize();
      const {accounts,revision,count}=snapshot();
      if(body.revision!==revision||body.count!==count)throw fault('stale_accounts',409);
      const now=new Date().toISOString();
      let id=body.id;
      if(op==='provision'){
        if(!accounts.some(a=>a.owner))throw fault('first_owner_required',409);
        id=randomUUID();
        if(!password||!insert.get(id,normalizeName(body.username),password.salt,password.hash,0,now))
          throw fault('account_exists',409);
      }else{
        const current=accounts.find(a=>a.id===id);
        if(!current)throw fault('unknown_account');
        if(op!=='revoke'){
          if(current.owner)throw fault('owner_protected',409);
          if(current.enabled===(op==='resume'))throw fault('stale_accounts',409);
          db.prepare(`INSERT INTO av_local_access(member,enabled) VALUES(?,?)
            ON CONFLICT(member) DO UPDATE SET enabled=excluded.enabled`).run(id,Number(op==='resume'));
        }
      }
      db.prepare('INSERT INTO av_access_log(changed,actor,action,member,reason) VALUES(?,?,?,?,?)')
        .run(now,actor,op,id,reason);
      db.exec('COMMIT');
      return id;
    }catch(e){db.exec('ROLLBACK');enabledQuery=null;throw e;}
  }
  return {active,snapshot,apply};
}

function operatorAccess(accounts,sessions,endSession,passwordHash,now){
  const state=accounts.localAdministration;
  if(!state)return null;
  const snapshot=()=>{
    const result=state.snapshot();
    for(const item of result.accounts)item.sessions=[...sessions.values()]
      .filter(s=>s.user.id===item.id&&s.expires>now()).length;
    return result;
  };
  return async (op,body)=>{
    if(op==='accounts')return snapshot();
    const expected=['revision','count','actor','reason',...(op==='provision'?['username','password']:['id'])].sort();
    if(JSON.stringify(expected)!==JSON.stringify(Object.keys(body).sort()))throw fault('invalid_account_fields');
    let pair;
    if(op==='provision'){
      normalizeName(body.username);
      if(typeof body.password!=='string'||[...body.password].length<8||[...body.password].length>32)
        throw fault('account_password');
      const salt=randomBytes(16);
      pair={salt,hash:await passwordHash(body.password,salt)};
    }
    const id=state.apply(op,body,pair);
    if(op==='suspend'||op==='revoke'){
      for(const [key,item] of sessions)if(item.user.id===id)endSession(key);
    }
    return snapshot();
  };
}
module.exports={accountManagement,operatorAccess};
