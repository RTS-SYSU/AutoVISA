const {createHash, randomBytes, randomUUID, scrypt, timingSafeEqual} = require("node:crypto");
const {promisify} = require("node:util");
const {isIP} = require("node:net");
const {openSqliteAccounts} = require("./account-store.cjs");

const cookieName = "autovisa_session";
const sessionSeconds = 8 * 60 * 60;
const projectHome = "/?view=projects";
const deriveKey = promisify(scrypt);
const hashOptions = {N:32768, r:8, p:3, maxmem:64 * 1024 * 1024};
const unknownUserSalt = randomBytes(16);
const unknownUserHash = Buffer.alloc(64);

function passwordHash(password, salt) {
  return deriveKey(password, salt, 64, hashOptions);
}

function reply(response, status, body, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers
  });
  response.end(JSON.stringify(body));
}

function sessionCookie(id, age, secure) {
  return `${cookieName}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;
}

function projectDestination(value) {
  if (typeof value !== "string" || value.length > 1600 || !/^\/(?:\?|$)/.test(value)) return projectHome;
  const url = new URL(value, "http://localhost");
  if (!["view", "start", "project", "run"].some(key => url.searchParams.has(key))) return projectHome;
  return "/" + url.search;
}

function authError(status, message) {
  return Object.assign(new Error(message), {status});
}

async function readForm(request) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
    throw authError(415, "Use the AutoVISA login form.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({destroyOnReturn:false})) {
    size += chunk.length;
    if (size > 4096) {
      request.resume();
      throw authError(413, "Use the AutoVISA login form.");
    }
    chunks.push(chunk);
  }
  try {
    const form = JSON.parse(Buffer.concat(chunks));
    if (form && typeof form === "object" && !Array.isArray(form)) return form;
  } catch {}
  throw authError(400, "Use the AutoVISA login form.");
}

function createAccountAuth({database, accounts, now = Date.now, publicOrigin, inviteCode, inviteCodes}) {
  const validCode = code => typeof code === "string" && code.length >= 8 && code.length <= 128 && !/[^A-Za-z0-9_-]/.test(code);
  if (inviteCode !== undefined && inviteCode !== "" &&
      !validCode(inviteCode)) {
    throw Error("AUTOVISA_INVITE_CODE must contain 8–128 letters, numbers, underscores or hyphens.");
  }
  let codes = [];
  if (inviteCodes !== undefined && inviteCodes !== "") {
    codes = typeof inviteCodes === "string" ? inviteCodes.split(",").map(code => code.trim()) : [null];
    if (codes.length > 32 || !codes.every(validCode)) {
      throw Error("AUTOVISA_INVITE_CODES must be a comma-separated list of 1–32 codes, each containing 8–128 letters, numbers, underscores or hyphens.");
    }
  }
  if (inviteCode) codes.push(inviteCode);
  const inviteHashes = [...new Set(codes)].map(code => createHash("sha256").update(code).digest());
  accounts ||= openSqliteAccounts(database);
  const sessions = new Map();
  const attempts = new Map();
  let activeHashes = 0;

  function sessionId(request) {
    return request.headers.cookie?.match(/(?:^|;\s*)autovisa_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  }

  function endSession(id) {
    const current = sessions.get(id);
    if (!current) return;
    current.revoked = true;
    delete current.openAI;
    clearTimeout(current.expiryTimer);
    sessions.delete(id);
  }

  function session(request) {
    const id = sessionId(request);
    const current = sessions.get(id);
    if (current && current.expires > now() && accounts.localAdministration?.active(current.user.id)!==false) return current;
    if (current) endSession(id);
    return null;
  }

  function countAttempt(key, maximum) {
    const time = now();
    for (const [entry, attempt] of attempts) if (attempt.expires <= time) attempts.delete(entry);
    const attempt = attempts.get(key) || {count:0, expires:time + 60000};
    if (!attempts.has(key) && attempts.size >= 4096) throw authError(429, "Too many requests. Wait before trying again.");
    if (attempt.count >= maximum) throw authError(429, "Too many requests. Wait before trying again.");
    attempt.count++;
    attempts.set(key, attempt);
  }

  async function authenticate(request, form, register) {
    const username = typeof form.username === "string" ? form.username.trim().normalize("NFKC").toLowerCase() : "";
    if (!/^[\p{L}\p{N}_-]{3,32}$/u.test(username)) {
      throw authError(400, "Use 3–32 letters, numbers, underscores or hyphens for the username.");
    }
    const password = form.password;
    const passwordLength = typeof password === "string" ? [...password].length : 0;
    // Existing accounts may have a password longer than the registration limit.
    const maximumPasswordLength = register ? 32 : 128;
    if (passwordLength < 8 || passwordLength > maximumPasswordLength) {
      throw authError(400, `Use a password with 8–${maximumPasswordLength} characters.`);
    }
    const forwarded = request.headers['x-autovisa-client-ip'];
    const peer = publicOrigin && typeof forwarded === 'string' && isIP(forwarded) ? forwarded : request.socket.remoteAddress;
    countAttempt("peer:" + peer, register && publicOrigin ? 10 : 30);
    if (!register) countAttempt("user:" + username, 8);
    if (register && inviteHashes.length) {
      const candidate = typeof form.inviteCode === "string" ? form.inviteCode.trim() : "";
      const candidateHash = createHash("sha256").update(candidate).digest();
      let valid = false;
      for (const hash of inviteHashes) valid = timingSafeEqual(candidateHash, hash) || valid;
      if (!valid) {
        throw authError(403, "A valid invitation code is required. Ask the administrator for a code.");
      }
    }
    if (activeHashes >= 4) throw authError(429, "Too many requests. Wait before trying again.");
    activeHashes++;
    try {
      if (register) {
        const salt = randomBytes(16);
        const hash = await passwordHash(password, salt);
        const user = await accounts.insert({id:randomUUID(), username, salt, hash, createdAt:new Date(now()).toISOString(), claimLocalWorkspace:!publicOrigin});
        if (!user) throw authError(409, "This username is already taken.");
        return user;
      }
      const user = await accounts.find(username);
      const hash = await passwordHash(password, user?.salt || unknownUserSalt);
      if (!timingSafeEqual(hash, user?.password_hash || unknownUserHash) || !user ||
          accounts.localAdministration?.active(user.id)===false) {
        throw authError(401, "The username or password is incorrect.");
      }
      attempts.delete("user:" + username);
      return user;
    } finally {
      activeHashes--;
    }
  }

  async function serve(request, response, route) {
    if (route === "/api/auth/session" && request.method === "GET") {
      const current = session(request);
      return reply(response, 200, {user: current?.user || null, workspace: Boolean(current?.workspace), hosted: Boolean(publicOrigin), inviteRequired: inviteHashes.length > 0});
    }
    if (!["/api/auth/register", "/api/auth/sign-in", "/api/auth/sign-out"].includes(route)) {
      return reply(response, 404, {error: "Not found"});
    }
    if (request.method !== "POST") return reply(response, 405, {error: "Use the AutoVISA login form."}, {Allow: "POST"});
    if (request.headers.origin !== (publicOrigin || "http://" + request.headers.host)) {
      return reply(response, 403, {error: "Use the AutoVISA login form."});
    }
    try {
      const form = await readForm(request);
      if (route === "/api/auth/sign-out") {
        endSession(sessionId(request));
        return reply(response, 200, {}, {"Set-Cookie": sessionCookie("", 0, publicOrigin)});
      }
      const user = await authenticate(request, form, route === "/api/auth/register");
      const time = now();
      for (const [id, current] of sessions) if (current.expires <= time) endSession(id);
      endSession(sessionId(request));
      if (sessions.size >= 1024) endSession(sessions.keys().next().value);
      const id = randomBytes(32).toString("base64url");
      const workspace = Boolean(publicOrigin || user.workspace_owner);
      const entry = {user:{id:user.id, username:user.username}, workspace, expires:time + sessionSeconds * 1000};
      if (publicOrigin) entry.expiryTimer = setTimeout(() => endSession(id), sessionSeconds * 1000).unref();
      sessions.set(id, entry);
      return reply(response, 200, {next:workspace ? projectDestination(form.next) : "/login"},
        {"Set-Cookie": sessionCookie(id, sessionSeconds, publicOrigin)});
    } catch (error) {
      return reply(response, error.status || 503, {error: error.status ? error.message : "The sign-in service is unavailable. Try again later."});
    }
  }

  function allowWorkspace(request, response, url) {
    const current = session(request);
    if (current?.workspace) return current;
    if (url.pathname.startsWith("/api/")) {
      reply(response, current ? 403 : 401, {error: current ? "This local workspace is reserved for its owner." : "Sign in to continue."});
    } else {
      const target = projectDestination(url.pathname + url.search);
      const location = "/login" + (current ? "" : "?" + new URLSearchParams({next:target}));
      response.writeHead(302, {Location:location, "Cache-Control":"no-store"});
      response.end();
    }
    return false;
  }

  const localOperator = publicOrigin ? null :
    require('./input-accounts.cjs').operatorAccess(accounts,sessions,endSession,passwordHash,now);
  return {serve, allowWorkspace, localOperator, close() {
    for (const id of sessions.keys()) endSession(id);
    return accounts.close();
  }};
}

module.exports = {createAccountAuth};
