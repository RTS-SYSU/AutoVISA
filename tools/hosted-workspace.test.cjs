const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const {once} = require('node:events');
const {mkdtemp, rm, writeFile} = require('node:fs/promises');
const http = require('node:http');
const net = require('node:net');
const {tmpdir} = require('node:os');
const path = require('node:path');
const {test} = require('node:test');
const {setTimeout: delay} = require('node:timers/promises');

const database = process.env.AUTOVISA_TEST_DATABASE_URL;
const host = 'autovisa.example.test';
const origin = 'https://' + host;

async function openFixture(directory) {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const {port} = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const provider = path.join(directory, 'test-provider.cjs');
  await writeFile(provider, `global.fetch = async (url, options) => {
    const analysis = url === 'https://api.openai.com/v1/responses';
    const owner = analysis ? JSON.parse(options.body).model : new URL(url).pathname.split('/').pop();
    const valid = ['alice', 'bob'].includes(owner) && (analysis || url === 'https://api.openai.com/v1/models/' + owner) &&
      options.headers.Authorization === 'Bearer fixture-key-' + owner && options.headers['OpenAI-Project'] === 'project-' + owner;
    if (!valid) return new Response('{}', {status:403});
    const draft = {model:[{markdown:'Fixture scheduling model', unit:1, quote:'Fixture source'}], assumptions:[], analysis:[], goal:[]};
    return new Response(JSON.stringify(analysis ? {model:owner, status:'completed', output:[{content:[{type:'output_text', text:JSON.stringify(draft)}]}]} : {}));
  };`);
  const child = spawn(process.execPath, ['--require', provider, path.join(__dirname, 'serve-prototype.cjs'), '--port', String(port)], {
    env:{...process.env, OPENAI_API_KEY:'ignored-host-fixture-key', AUTOVISA_PUBLIC_ORIGIN:origin, AUTOVISA_ARTIFACTS_DIR:directory,
      AUTOVISA_DATABASE_URL:database, AUTOVISA_DATABASE_CA_FILE:process.env.AUTOVISA_TEST_DATABASE_CA_FILE || ''}
  });
  let output = '';
  const exit = once(child, 'exit');
  child.stdout.on('data', chunk => output += chunk);
  child.stderr.on('data', chunk => output += chunk);

  async function close() {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exit;
  }

  function request(route, {method = 'GET', user, body, pdf, authority = host, source = origin, account = user?.id} = {}) {
    return new Promise((resolve, reject) => {
      const value = pdf || (body === undefined ? null : Buffer.from(JSON.stringify(body)));
      const headers = {
        host:authority, origin:source,
        ...(user && {cookie:user.cookie}),
        ...(account && {'x-autovisa-account':account}),
        ...(value && {'content-type':pdf ? 'application/pdf' : 'application/json', 'content-length':value.length})
      };
      const req = http.request({hostname:'127.0.0.1', port, method, path:route, headers}, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          const bytes = Buffer.concat(chunks);
          resolve({status:res.statusCode, headers:res.headers, bytes, json:() => JSON.parse(bytes)});
        });
      });
      req.on('error', reject);
      req.setTimeout(10000, () => req.destroy(Error('Request timed out.')));
      req.end(value);
    });
  }

  for (let i = 0; i < 120 && !output.includes('AutoVISA workspace:'); i++) {
    if (child.exitCode !== null) break;
    await delay(50);
  }
  if (!output.includes('AutoVISA workspace:')) {
    await close();
    throw Error('Hosted fixture did not start. ' + output);
  }
  return {request, close};
}

test('hosted accounts isolate projects, PDFs, proof records and AI credentials', {skip:!database}, async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'autovisa-hosted-'));
  let app;
  t.after(async () => {
    await app?.close();
    await rm(directory, {recursive:true, force:true});
  });
  app = await openFixture(directory);
  const publicHome = await app.request('/');
  assert.equal(publicHome.status, 200);
  assert.match(publicHome.bytes.toString(), /<a class="start" href="\/\?start=new">/);
  assert.equal((await app.request('/login')).status, 200);
  const projects = await app.request('/?view=projects');
  assert.equal(projects.status, 302);
  assert.equal(projects.headers.location, '/login?next=%2F%3Fview%3Dprojects');
  const start = await app.request('/?start=new');
  assert.equal(start.status, 302);
  assert.equal(start.headers.location, '/login?next=%2F%3Fstart%3Dnew');
  assert.equal((await app.request('/api/canvas-proof', {method:'POST', body:{}})).status, 401);
  const login = async (action, body) => {
    const result = await app.request('/api/auth/' + action, {method:'POST', body});
    assert.equal(result.status, 200, result.bytes.toString());
    assert.equal(result.json().next, '/?view=projects');
    const value = result.headers['set-cookie'][0];
    assert.match(value, /HttpOnly; SameSite=Lax; Max-Age=28800; Secure/);
    const user = {cookie:value.split(';')[0]};
    const session = (await app.request('/api/auth/session', {user})).json();
    assert.equal(session.hosted, true);
    assert.equal(session.workspace, true);
    return {...user, id:session.user.id};
  };
  const credentials = name => ({username:name + '-' + randomUUID().slice(0, 12), password:'Unshared fixture password 901'});
  const first = credentials('first');
  const alice = await login('register', first);
  const bob = await login('register', credentials('second'));
  assert.equal((await app.request('/', {user:bob})).status, 200);
  assert.equal((await app.request('/?view=projects', {user:bob})).status, 200);
  assert.equal((await app.request('/login', {authority:'evil.example.test'})).status, 403);

  const project = randomUUID();
  const document = randomUUID();
  const catalog = '/api/workspace/items';
  const paper = `/api/workspace/pdfs/${project}/${document}`;
  const body = JSON.stringify({projects:[{id:project, name:'Alice', documents:[{id:document}]}], current:project});
  const item = {key:'autovisa.workspace.v4', body, revision:0};
  const write = (user, data, source) => app.request(catalog, {user, method:'PUT', body:data, source});

  assert.equal((await app.request(catalog)).status, 401);
  assert.equal((await app.request(catalog, {user:bob, account:alice.id})).status, 403);
  assert.equal((await write(alice, item, 'https://evil.example.test')).status, 403);
  assert.deepEqual((await write(alice, item)).json(), {revision:1});
  assert.equal((await write(alice, item)).status, 409);
  assert.deepEqual((await app.request(catalog, {user:bob})).json(), {items:[]});
  const secondBody = JSON.stringify({projects:[{id:project, name:'Bob'}], current:project});
  assert.equal((await write(bob, {...item, body:secondBody})).status, 200);
  assert.equal((await app.request(catalog, {user:alice})).json().items[0].body, body);

  const firstPdf = Buffer.from('%PDF-1.7\nAlice fixture\n%%EOF');
  const secondPdf = Buffer.from('%PDF-1.7\nBob fixture\n%%EOF');
  assert.equal((await app.request(paper, {method:'PUT', user:alice, pdf:firstPdf})).status, 200);
  assert.equal((await app.request(paper, {user:bob})).status, 404);
  assert.equal((await app.request(paper, {method:'PUT', user:bob, pdf:secondPdf})).status, 200);
  assert.deepEqual((await app.request(paper, {user:alice})).bytes, firstPdf);

  const proof = (user, data) => app.request('/api/canvas-proof', {method:'POST', user, body:data});
  const target = 'THM-01';
  const snapshot = {project, run:'1', target, routes:[], nodes:[{id:target, kind:'Theorem', statement:'An open claim', formal:'', code:'', title:'Open claim', reason:'', alignment:'Gap'}]};
  const started = await proof(alice, {action:'start', snapshot});
  assert.equal(started.status, 200, started.bytes.toString());
  const {key} = started.json();
  assert.match(key, /^[\da-f]{64}$/);
  let result;
  for (let i = 0; i < 20; i++) {
    result = await proof(alice, {action:'status', snapshot});
    if (result.json().stage !== 'running') break;
    await delay(25);
  }
  assert.equal(result.json().stage, 'attention');
  assert.equal((await proof(alice, {action:'receipt', key})).status, 200);
  assert.equal((await proof(bob, {action:'receipt', key})).status, 422);
  assert.equal((await proof(bob, {action:'status', snapshot})).json().stage, 'idle');

  const connection = (user, body) => app.request('/api/openai/settings', body ? {method:'POST', user, body} : {user});
  const testModel = user => app.request('/api/openai/test', {method:'POST', user, body:{}});
  const preferences = name => ({model:name, effort:'default', organization:'', project:'project-' + name, key:'fixture-key-' + name});
  assert.equal((await connection(alice)).json().keySource, '');
  assert.equal((await testModel(alice)).status, 409);
  const savedKey = await connection(alice, {...preferences('alice'), remember:true});
  assert.equal(savedKey.status, 200);
  assert.equal(savedKey.json().keySource, 'session');
  assert.equal(savedKey.json().canRemember, false);
  assert.ok(!savedKey.bytes.includes('fixture-key-alice'));
  assert.equal((await connection(bob)).json().keySource, '');
  assert.equal((await testModel(bob)).status, 409);
  assert.equal((await connection(bob, preferences('bob'))).status, 200);
  const [aliceModel, bobModel] = await Promise.all([testModel(alice), testModel(bob)]);
  assert.deepEqual(aliceModel.json(), {model:'alice'});
  assert.deepEqual(bobModel.json(), {model:'bob'});
  const drafts = await Promise.all([alice, bob].map(user => app.request('/api/openai/draft', {
    user, method:'POST', body:{units:['Fixture source']}
  })));
  assert.deepEqual(drafts.map(response => response.json().model), ['alice', 'bob']);
  const otherSession = await login('sign-in', first);
  assert.equal(otherSession.id, alice.id);
  assert.equal((await testModel(otherSession)).status, 409);
  assert.equal((await app.request('/api/auth/sign-out', {method:'POST', user:alice, body:{}})).status, 200);
  assert.equal((await testModel(alice)).status, 401);
  assert.equal((await testModel(bob)).status, 200);
  assert.equal((await connection(bob, {...preferences('bob'), clear:true})).json().keySource, '');
  assert.equal((await testModel(bob)).status, 409);
  assert.equal((await app.request(`/api/workspace/pdfs/${project}`, {method:'DELETE', user:bob})).status, 200);
  assert.deepEqual((await app.request(paper, {user:otherSession})).bytes, firstPdf);

  await app.close();
  app = null;
  app = await openFixture(directory);
  const returning = await login('sign-in', first);
  assert.equal((await testModel(returning)).status, 409);
  assert.equal((await app.request(catalog, {user:returning})).json().items[0].body, body);
  assert.equal((await proof(returning, {action:'receipt', key})).status, 200);
});
