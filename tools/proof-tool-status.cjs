const {readFile} = require('node:fs/promises');
const path = require('node:path');
const {checkRocqModule} = require('./canvas-proof.cjs');
const {hostedRocqPrefix} = require('./hosted-checker.cjs');
const {withProofLimit} = require('./hosted-limits.cjs');
const {workspace} = require('./workspace-context.cjs');

const smokeProof = 'Theorem autovisa_status_probe : True. Proof. exact I. Qed.';
const prosaProbe = 'From prosa.util Require Import nat.\n' + smokeProof;
const probeTimeout = 15000;
const cacheLifetime = 5 * 60 * 1000;
let cached;
let pending;

async function prosaPackage(prefix) {
  if (!prefix) return {};
  const file = path.join(prefix, '.opam-switch', 'switch-state');
  const state = await readFile(file, 'utf8').catch(() => '');
  const installed = state.match(/^installed:\s*\[([^\]]*)\]/m)?.[1] || '';
  const version = installed.match(/"rocq-prosa\.([\w.+~-]+)"/)?.[1];
  if (!version) return {};
  const pinned = state.match(/^pinned:\s*\[([^\]]*)\]/m)?.[1] || '';
  return {version, pinned:pinned.includes('"rocq-prosa.' + version + '"')};
}

async function inspectTools() {
  const prefix = workspace() ? hostedRocqPrefix() : null;
  const prosa = {status:'not-checked', ...await prosaPackage(prefix)};
  const rocq = {status:'check-failed'};
  if (workspace() && !prefix) {
    rocq.status = 'not-configured';
    return {rocq, prosa};
  }

  const base = await checkRocqModule(smokeProof, probeTimeout).catch(() => null);
  if (base) rocq.version = base.version.match(/\bversion\s+([\w.+~-]+)/i)?.[1];
  if (!base?.ok) return {rocq, prosa};
  rocq.status = 'ready';

  const library = await checkRocqModule(prosaProbe, probeTimeout).catch(() => null);
  if (library?.ok) prosa.status = 'ready';
  else if (library?.kernel === null && /\bout of memory\b/i.test(library.compiler)) prosa.status = 'out-of-memory';
  else prosa.status = 'check-failed';
  return {rocq, prosa};
}

async function serveProofToolStatus(request, response) {
  const reply = (status, body, headers = {}) => {
    response.writeHead(status, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', ...headers});
    response.end(JSON.stringify(body));
  };
  if (request.method !== 'GET') return reply(405, {error:'Use GET.'}, {Allow:'GET'});

  if (cached && Date.now() < cached.expires) return reply(200, cached.value);
  if (!pending) {
    pending = withProofLimit(inspectTools).then(value => {
      cached = {value, expires:Date.now() + cacheLifetime};
      return value;
    }).finally(() => { pending = undefined; });
  }
  try { reply(200, await pending); }
  catch (error) { reply(error.status === 429 ? 429 : 503, {error:'Could not read proof tool status.'}); }
}

module.exports = {serveProofToolStatus};
