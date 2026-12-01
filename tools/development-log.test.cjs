const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

test('member notes, bare commits and earlier rows produce a stable development log',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'autovisa-log-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const run=(exe,args)=>execFileSync(exe,args,{cwd:dir,encoding:'utf8'});
  const git=(...args)=>run('git',args);
  const write=(name,contents)=>fs.writeFileSync(path.join(dir,name),contents);
  git('init','--quiet');git('config','user.name','Contributor');git('config','user.email','test@example.org');
  fs.mkdirSync(path.join(dir,'tools'));
  fs.copyFileSync(path.join(__dirname,'update-development-log.cjs'),path.join(dir,'tools/update-development-log.cjs'));
  write('tools/example.js','function checkTarget() {}\n');
  git('add','tools/example.js');git('commit','-qm','Implement checker');
  const old=git('rev-parse','HEAD').trim();
  write('DEVELOPMENT_LOG.md','# History\n<!-- commit history -->\n- Historical row <!-- commit:'+old+' -->\n');
  git('mv','tools/example.js','tools/verification.js');
  git('commit','-qm','Move checker');
  write('tools/verification.js','function checkTarget(){return true}\n');
  git('add','tools/verification.js');
  git('commit','-qm','Review','-m','Feature: Validate <model>.\nFeature: Preserve evidence.');
  git('-c','user.name=github-actions[bot]','commit','--allow-empty','-qm','docs: update development log');
  const generate=()=>{run(process.execPath,['tools/update-development-log.cjs']);return fs.readFileSync(path.join(dir,'DEVELOPMENT_LOG.md'),'utf8')};
  const result=generate();
  assert.match(result,/功能变更：Validate &lt;model&gt;\./);
  assert.match(result,/功能变更：Preserve evidence\./);
  assert.match(result,/重命名 tools\/example\.js → tools\/verification\.js/);
  assert.match(result,/函数变动涉及 checkTarget/);
  assert.equal(result.match(/Historical row/g).length,1);
  assert.doesNotMatch(result,/github-actions/);
  assert.equal(generate(),result);
});

