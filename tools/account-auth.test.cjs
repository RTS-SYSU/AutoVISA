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
const inviteCode = "Fixture-invite-only-2026";

test("invalid invitation configuration fails closed without exposing the code", () => {
  for (const value of ["short", " ".repeat(16), "a".repeat(129), "invalid-code-with-!", inviteCode + "\n", null, 123]) {
    assert.throws(() => createAccountAuth({database:":memory:", inviteCode:value}), {
      message:"AUTOVISA_INVITE_CODE must contain 8–128 letters, numbers, underscores or hyphens."
    });
  }
});

test("multiple named invitation codes coexist with the original shared code", async t => {
  const server = await fixture({database:":memory:", inviteCode, inviteCodes:"TEST2026, TEAM2026, TEST2026"});
  t.after(() => server.close());
  const info = await (await server.request("/api/auth/session")).json();
  assert.equal(info.inviteRequired, true);
  for (const code of [inviteCode, "TEST2026", "TEAM2026"]) assert.equal(JSON.stringify(info).includes(code), false);
  for (const code of [undefined, "test2026", "TEST2026,TEAM2026", "INVALID2026"]) {
    assert.equal((await server.request("/api/auth/register", {body:{...account, inviteCode:code}})).status, 403);
  }
  for (const [index, code] of [inviteCode, "TEST2026", " TEAM2026 ", "TEST2026"].entries()) {
    assert.equal((await server.request("/api/auth/register", {body:{...account, username:"invited-" + index, inviteCode:code}})).status, 200);
  }
});

test("a code list works alone and rejects malformed configuration", async t => {
  for (const value of [null, 123, ["TEST2026"], " ", "TEST2026,", ",TEST2026", "TEST2026,,TEAM2026", "short", "a".repeat(129), "BAD!2026", Array(33).fill("TEST2026").join(",")]) {
    assert.throws(() => createAccountAuth({database:":memory:", inviteCodes:value}), /AUTOVISA_INVITE_CODES must be a comma-separated list/);
  }
  const server = await fixture({database:":memory:", inviteCodes:"TEST2026"});
  t.after(() => server.close());
  assert.equal((await server.request("/api/auth/register", {body:account})).status, 403);
  assert.equal((await server.request("/api/auth/register", {body:{...account, inviteCode:"TEST2026"}})).status, 200);
});

for (const publicOrigin of [undefined, "https://autovisa.example.test"]) {
  test(`shared invitation gates registration in ${publicOrigin ? "hosted" : "local"} mode`, async t => {
    const server = await fixture({database:":memory:", publicOrigin, inviteCode});
    t.after(() => server.close());
    const request = (route, body) => server.request(route, {body, origin:publicOrigin});
    const info = await (await request("/api/auth/session")).json();
    assert.equal(info.inviteRequired, true);
    assert.equal(JSON.stringify(info).includes(inviteCode), false);
    for (const value of [undefined, "", null, [inviteCode], {}, inviteCode.toLowerCase(), inviteCode + "x"]) {
      const rejected = await request("/api/auth/register", {...account, inviteCode:value});
      assert.equal(rejected.status, 403);
      assert.equal(rejected.headers.get("set-cookie"), null);
      assert.equal((await rejected.json()).error, "A valid invitation code is required. Ask the administrator for a code.");
    }
    // Failed attempts did not create an account; one code can admit multiple people.
    const first = await request("/api/auth/register", {...account, inviteCode:" " + inviteCode + " "});
    assert.equal(first.status, 200);
    if (publicOrigin) assert.match(first.headers.get("set-cookie"), /; Secure$/);
    assert.equal((await request("/api/auth/register", {...guest, inviteCode})).status, 200);
    assert.equal((await request("/api/auth/sign-in", account)).status, 200);
  });
}

test("invitation failures count toward the hosted registration rate limit", async t => {
  let time = 0;
  const origin = "https://autovisa.example.test";
  const server = await fixture({database:":memory:", inviteCode, publicOrigin:origin, now:() => time});
  t.after(() => server.close());
  for (let i = 0; i < 10; i++) {
    assert.equal((await server.request("/api/auth/register", {origin, body:account})).status, 403);
  }
  const valid = {origin, body:{...account, inviteCode}};
  assert.equal((await server.request("/api/auth/register", valid)).status, 429);
  time = 60001;
  assert.equal((await server.request("/api/auth/register", valid)).status, 200);
});

test("enabling and rotating invitations preserves existing accounts", async t => {
  const directory = mkdtempSync(join(tmpdir(), "autovisa-invitations-"));
  const database = join(directory, "accounts.sqlite");
  let server = await fixture({database});
  t.after(async () => {
    await server?.close();
    unlinkSync(database);
    rmdirSync(directory);
  });
  assert.equal((await (await server.request("/api/auth/session")).json()).inviteRequired, false);
  assert.equal((await server.request("/api/auth/register", {body:account})).status, 200);
  for (const code of [inviteCode, "Rotated-fixture-code-2026"]) {
    await server.close();
    server = null;
    server = await fixture({database, inviteCode:code});
    assert.equal((await server.request("/api/auth/sign-in", {body:account})).status, 200);
    assert.equal((await server.request("/api/auth/register", {body:{...guest, inviteCode:code === inviteCode ? undefined : inviteCode}})).status, 403);
  }
  assert.equal((await server.request("/api/auth/register", {body:{...guest, inviteCode:"Rotated-fixture-code-2026"}})).status, 200);
  await server.close();
  server = null;
  server = await fixture({database, inviteCode:""});
  assert.equal((await (await server.request("/api/auth/session")).json()).inviteRequired, false);
  assert.equal((await server.request("/api/auth/register", {body:{...account, username:"third"}})).status, 200);
});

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
