const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const file = path.join(root, 'DEVELOPMENT_LOG.md');
const separator = '<!-- commit history -->';
const previous = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
if (!previous.includes(separator)) throw Error('Missing development log insertion marker.');
const known = new Set(Array.from(previous.matchAll(/<!-- commit:([0-9a-f]{40}) -->/g), m => m[1]));
const fields = execFileSync('git', ['log', '--date-order', '-z', '--format=%H%x00%as%x00%an%x00%s', 'HEAD', '--remotes=origin'],
  {cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024}).split('\0');
fields.pop();
function plain(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/([\\`*_\[\]~|])/g, '\\$1').replace(/@/g, '&#64;');
}
const entries = [];
for (let i = 0; i < fields.length; i += 4) {
  const [sha, date, author, subject] = fields.slice(i, i + 4);
  if (known.has(sha) || (author === 'github-actions[bot]' && subject === 'docs: update development log')) continue;
  entries.push(`- ${date} · ${plain(author)} · ${plain(subject)} ([${sha.slice(0, 7)}](https://github.com/RTS-SYSU/AutoVISA/commit/${sha})) <!-- commit:${sha} -->`);
}
if (entries.length) fs.writeFileSync(file, previous.replace(separator, () => separator + '\n\n' + entries.join('\n')));
