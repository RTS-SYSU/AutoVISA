const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const root = path.resolve(__dirname, '..');
const separator = '<!-- commit history -->';
const commitMarker = /<!-- commit:([0-9a-f]{40}) -->$/;
const areas = [
  [/development.log|DEVELOPMENT_LOG/i, '开发日志'],
  [/welcome\.html$/, '项目首页'],
  [/ui-language/, '界面语言'],
  [/canvas-workflow|canvas-proof|proof-canvas|proof-graph/, '证明画布与检查'],
  [/analysis-ir|analysis-contract|prosa.ir|index_prosa/, '分析模型与 Prosa 声明'],
  [/audit|argument-review/, '评审'],
  [/read-extract|document-reader|paper-verification/, '论文导入与核对'],
  [/reasoning|\/skills\//, '推理与技能'],
  [/openai-service/, '模型连接'],
  [/autovisa-workspace/, '工作台与导航'],
  [/^docs\/|README/i, '文档'],
];

function git(args) {
  return execFileSync('git', args, {cwd:root, encoding:'utf8', maxBuffer:32 * 1024 * 1024});
}
function plain(value) {
  return value.replace(/\s+/g, ' ').trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/([\\\x60*_\[\]~|])/g, '\\$1').replace(/@/g, '&#64;');
}

function summarizeFiles(commit, parents) {
  const range = parents ? [parents.split(' ')[0], commit] : ['--root', commit];
  const tokens = git(['diff-tree', '--no-commit-id', '-r', '-M', '--name-status', '-z', ...range]).split('\0');
  const changes = [];
  const sourceFiles = [];
  for (let i=0; tokens[i];) {
    const status=tokens[i++], from=tokens[i++], moved=/^[RC]/.test(status);
    const file=moved ? tokens[i++] : from;
    const area=areas.find(([pattern])=>pattern.test(file))?.[1];
    const verb=({A:'新增',D:'删除',R:'重命名',C:'复制',T:'变更类型'})[status[0]]||'修改';
    const item=verb+' '+(moved?from+' → ':'')+file;
    changes.push((area?area+'（'+item+'）':item));
    if (/^(web|tools|src)\//.test(file) && /\.(?:html|[cm]?js|py)$/.test(file) &&
        !/vendor\/|\.min\.|\.test\./.test(file)) sourceFiles.push(file);
  }
  if(!changes.length)return ['该提交与第一父版本的文件内容一致。'];
  const visible=changes.slice(0,5).join('、');
  const summary=[visible+(changes.length>5?'，共涉及 '+changes.length+' 个文件。':'。')];
  for(const file of sourceFiles.slice(0,3)){
    // Bound the patch inspection while retaining the file summary for large or deleted sources.
    const changed=git(['diff-tree','--no-commit-id','-r','--raw','--no-abbrev',...range,'--',file]);
    const blobs=changed.match(/^:\d+ \d+ ([0-9a-f]+) ([0-9a-f]+)/m)?.slice(1)||[];
    if(blobs.some(id=>!/^0+$/.test(id)&&Number(git(['cat-file','-s',id]))>512*1024))continue;
    const diff=git(['diff-tree','--no-commit-id','-r','-p','-U0','--no-ext-diff',...range,'--',file]);
    const controls=new Set(), functions=new Set();
    for(const line of diff.split('\n')){
      if(!/^[+-](?![+-])|^@@/.test(line))continue;
      for(const m of line.matchAll(/<(?:button|summary|h[1-4])\b[^>]*>([A-Za-z\u3400-\u9fff][^<>{}$\x60'"\n]{1,55})<\/(?:button|summary|h[1-4])>/g))controls.add(m[1].trim());
      const fn=line.match(/(?:\bfunction\s+|\bdef\s+)([A-Za-z_$][\w$]*)\s*\(/);
      if(fn)functions.add(fn[1]);
    }
    const items=controls.size?controls:functions;
    if(items.size)summary.push(file+' 的'+(controls.size?'界面文字':'函数')+'变动涉及 '+[...items].slice(0,4).join('、')+'。');
  }
  return summary;
}
function details(commit, parents, body) {
  const notes=Array.from(body.matchAll(/^Feature:[ \t]*(.+)$/gmi),m=>m[1].trim()).filter(Boolean);
  const lines=notes.length?[...new Set(notes)]:summarizeFiles(commit,parents);
  const label=notes.length?'功能变更':'文件变更';
  return lines.map(note=>'  - '+label+'：'+plain(note));
}
function update() {
  const file=path.join(root,'DEVELOPMENT_LOG.md');
  const previous=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
  if(!previous.includes(separator))throw Error('Missing development log insertion marker.');
  const lines=previous.split('\n'),known=new Map(),insertions=new Map(),entries=[];
  lines.forEach((line,i)=>{const match=line.match(commitMarker);if(match)known.set(match[1],i);});
  const fields=git(['log','--date-order','-z','--format=%H%x00%P%x00%as%x00%an%x00%s%x00%b','HEAD','--remotes=origin']).split('\0');
  fields.pop();
  for(let i=0;i<fields.length;i+=6){
    const [sha,parents,date,author,subject,body]=fields.slice(i,i+6);
    if(author==='github-actions[bot]'&&subject==='docs: update development log')continue;
    const index=known.get(sha);
    if(index!==undefined&&/^  - (功能变更|文件变更)：/.test(lines[index+1]||''))continue;
    const summary=details(sha,parents,body);
    if(index!==undefined)insertions.set(index,summary);
    else entries.push(['- '+date+' · '+plain(author)+' · '+plain(subject)+' (['+sha.slice(0,7)+'](https://github.com/RTS-SYSU/AutoVISA/commit/'+sha+')) <!-- commit:'+sha+' -->',...summary].join('\n'));
  }
  if(!entries.length&&!insertions.size)return;
  const updated=lines.flatMap((line,i)=>[line,...(insertions.get(i)||[])]).join('\n');
  fs.writeFileSync(file,entries.length?updated.replace(separator,()=>separator+'\n\n'+entries.join('\n')):updated);
}
update();
