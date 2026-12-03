const {createServer} = require("node:http");
const {once} = require("node:events");
const {mkdtempSync, unlinkSync, rmdirSync} = require("node:fs");
const {tmpdir} = require("node:os");
const {join} = require("node:path");
const {DatabaseSync} = require("node:sqlite");
const assert = require("node:assert/strict");
const {test} = require("node:test");
const {createAccountAuth} = require("./account-auth.cjs");
const {postgresOptions} = require("./account-store.cjs");

async function fixture(options) {
  const auth = createAccountAuth(options);
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname.startsWith("/api/auth/")) return void auth.serve(request, response, url.pathname);
    if (auth.allowWorkspace(request, response, url)) response.end("workspace");
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  return {
    request:(route, {body, cookie, origin = base} = {}) => fetch(base + route, {
      redirect:"manual",
      headers:{origin, ...(cookie && {cookie}), ...(body !== undefined && {"content-type":"application/json"})},
      method:body === undefined ? "GET" : "POST",
      body:body === undefined ? undefined : JSON.stringify(body)
    }),
    async close() {
      await new Promise(resolve => server.close(resolve));
      auth.close();
    }
  };
}

const account = {username:"Owner", password:"test passphrase for AutoVISA"};
const guest = {username:"研究用户", password:account.password};

test("PostgreSQL connection URLs preserve certificate validation", () => {
  const {Client} = require("pg");
  const url = "postgresql://fixture:fixture@example.invalid/accounts";
  const config = postgresOptions(url + "?sslmode=require&ssl=false");
  assert.deepEqual(new Client(config).connectionParameters.ssl, {rejectUnauthorized:true});
  assert.throws(() => postgresOptions(url + "?sslmode=disable"), /requires verified TLS/);
});

test("registration stores salted hashes, assigns the first owner and survives a restart", async t => {
  const directory = mkdtempSync(join(tmpdir(), "autovisa-accounts-"));
  const database = join(directory, "accounts.sqlite");
  let server = await fixture({database});
  t.after(async () => {
    await server?.close();
    unlinkSync(database);
    rmdirSync(directory);
  });
  const {request} = server;
  assert.equal((await request("/?view=projects")).status, 302);
  assert.equal((await request("/api/canvas-proof", {body:{}})).status, 401);
  assert.equal((await request("/api/auth/register", {body:account, origin:"http://other.example"})).status, 403);
  assert.equal((await request("/api/auth/register", {body:{...account, password:"123"}})).status, 400);
  const ownerResponse = await request("/api/auth/register", {body:{...account, next:"//other.example/"}});
  assert.equal(ownerResponse.status, 200);
  assert.equal((await ownerResponse.json()).next, "/?view=projects");
  const ownerCookie = ownerResponse.headers.get("set-cookie");
  assert.match(ownerCookie, /HttpOnly; SameSite=Lax/);
  assert.equal((await request("/?view=projects", {cookie:ownerCookie.split(";")[0]})).status, 200);
  assert.equal((await request("/api/auth/register", {body:{...account, username:"OWNER"}})).status, 409);

  const guestResponse = await request("/api/auth/register", {body:guest});
  assert.equal(guestResponse.status, 200);
  assert.equal((await guestResponse.json()).next, "/login");
  const guestCookie = guestResponse.headers.get("set-cookie").split(";")[0];
  assert.equal((await request("/api/canvas-proof", {body:{}, cookie:guestCookie})).status, 403);

  await server.close();
  server = null;
  const saved = new DatabaseSync(database, {readOnly:true});
  try {
    const rows = saved.prepare("SELECT * FROM users ORDER BY workspace_owner DESC").all();
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map(row => row.workspace_owner), [1,0]);
    assert.ok(rows.every(row => row.password_hash.length === 64 && row.salt.length === 16));
    assert.notDeepEqual(rows[0].password_hash, rows[1].password_hash);
    assert.ok(rows.every(row => !JSON.stringify(row).includes(account.password)));
  } finally { saved.close(); }

  server = await fixture({database});
  assert.equal((await server.request("/api/auth/sign-in", {body:{...account, password:guest.password + " wrong"}})).status, 401);
  const signedIn = await server.request("/api/auth/sign-in", {body:account});
  assert.equal(signedIn.status, 200);
  const cookie = signedIn.headers.get("set-cookie").split(";")[0];
  const session = await (await server.request("/api/auth/session", {cookie})).json();
  assert.equal(session.user.username, "owner");
  assert.equal(session.workspace, true);
  assert.deepEqual(Object.keys(session.user).sort(), ["id","username"]);
  assert.match((await server.request("/api/auth/sign-out", {body:{}, cookie})).headers.get("set-cookie"), /Max-Age=0/);
  assert.equal((await server.request("/?view=projects", {cookie})).status, 302);
});

test("registration accepts eight to 32 Unicode characters", async t => {
  const server = await fixture({database:":memory:"});
  t.after(() => server.close());
  const body = {username:"short_password_user", password:"A😀c3d4e5"};
  const tooShort = await server.request("/api/auth/register", {body:{...body, password:body.password.slice(0, -1)}});
  assert.equal(tooShort.status, 400);
  assert.match((await tooShort.json()).error, /8–32 characters/);
  assert.equal((await server.request("/api/auth/register", {body})).status, 200);
  assert.equal((await server.request("/api/auth/sign-in", {body})).status, 200);
  const longest = {username:"long_password_user", password:body.password.repeat(4)};
  const tooLong = await server.request("/api/auth/register", {body:{...longest, password:longest.password + "a"}});
  assert.equal(tooLong.status, 400);
  assert.match((await tooLong.json()).error, /8–32 characters/);
  assert.equal((await server.request("/api/auth/register", {body:longest})).status, 200);
});

test("local sign-in limits login attempts and expires idle sessions", async t => {
  let time = 0;
  const server = await fixture({database:":memory:", now:() => time});
  t.after(() => server.close());
  const response = await server.request("/api/auth/register", {body:account});
  const cookie = response.headers.get("set-cookie").split(";")[0];
  for (let index = 0; index < 8; index++) {
    assert.equal((await server.request("/api/auth/sign-in", {body:{...account, password:guest.password + " wrong"}})).status, 401);
  }
  assert.equal((await server.request("/api/auth/sign-in", {body:account})).status, 429);
  time = 8 * 60 * 60 * 1000;
  assert.equal((await (await server.request("/api/auth/session", {cookie})).json()).user, null);
  assert.equal((await server.request("/api/auth/sign-in", {body:account})).status, 200);
});
