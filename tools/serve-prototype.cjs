/**
 * Serve the local AutoVISA workspace and its same-origin model connection.
 * @example node tools/serve-prototype.cjs --port 8769
 */
const http = require("node:http");
const {serveOpenAI} = require("./openai-service.cjs");
const {servePaperVerification} = require("./paper-verification.cjs");
const {serve: serveCanvasProof} = require("./canvas-proof.cjs");
const {serveProofToolStatus} = require("./proof-tool-status.cjs");
const {createAccountAuth} = require("./account-auth.cjs");
const {openPostgresAccounts} = require("./account-store.cjs");
const {runInWorkspace} = require("./workspace-context.cjs");
/** @type {typeof import('node:fs')} Stream the workspace document to the local browser. */
const fs = require("node:fs");
/** @type {typeof import('node:path')} Paths are resolved relative to this launcher. */
const path = require("node:path");
/** @type {string} Web directory shared by the standalone prototype files. */
const root = path.resolve(__dirname, "../web");
/** @type {number} Optional local port, independent from the existing backend. */
const port = Number(process.argv[process.argv.indexOf("--port") + 1]) || 8769;
let hostedRequests = 0;
// A local console can request a transient copy of the active input. No file,
// model credentials, prompts or project database access are exposed.
const inspection={until:0,latest:null};
/**
 * Map a request to a prototype resource, keeping the rest of the repository private.
 * @param {import('node:http').IncomingMessage} request Local browser request.
 * @param {import('node:http').ServerResponse} response Streaming HTTP response.
 * @param {ReturnType<typeof createAccountAuth>} auth Account and workspace access.
 */
function serve(request, response, auth, site, workspaces) {
  if (!(site ? request.headers.host === site.host : [`localhost:${port}`, `127.0.0.1:${port}`].includes(request.headers.host))) {
    response.writeHead(403);
    return response.end();
  }
  /** @type {string} URL path without query parameters. */
  const url = new URL(request.url, "http://localhost");
  const {pathname: route, searchParams} = url;
  const welcome = route === "/" && !["view","start","project","run"].some(key => searchParams.has(key));
  if (route.startsWith("/api/auth/")) {
    void auth.serve(request, response, route);
    return;
  }
  const workspace = (route === "/" && !welcome) || ["/prototype.html", "/autovisa-workspace.html"].includes(route);
  const protectedRoute = workspace || route.startsWith('/api/');
  const session = protectedRoute && auth.allowWorkspace(request, response, url);
  if (protectedRoute && !session) return;
  if (route.startsWith('/api/')) {
    const dispatch = () => {
      if (route.startsWith('/api/workspace/') && workspaces) return workspaces(request, response, route, session.user.id);
      if (route==='/api/input/inspection'&&!site) {
        const {respond,readJson}=require('./input-bridge.cjs');
        const enabled=Date.now()<inspection.until;
        if(request.method==='GET')return respond(response,200,{enabled});
        if(!enabled||request.method!=='POST'||request.headers.origin!=='http://'+request.headers.host)
          return respond(response,403,{error:'disabled'});
        return readJson(request,1500000).then(data=>{
          if(inspection.until<=Date.now()||data.packet?.format!=='av.input-handoff/1'||data.packet.authority!=='candidate_only'||
             typeof data.name!=='string'||!Array.isArray(data.packet.review)||!Array.isArray(data.packet.notes))
            return respond(response,400,{error:'invalid_snapshot'});
          inspection.latest={...data,received:new Date().toISOString()};
          respond(response,200,{ok:true});
        },e=>respond(response,e.status||400,{error:'invalid_snapshot'}));
      }
      if (route.startsWith('/api/input/')) return require('./input-bridge.cjs').serveSelection(request, response, route, site?.origin || 'http://' + request.headers.host);
      if (route === '/api/canvas-proof') return serveCanvasProof(request, response, port);
      if (route === '/api/proof-tools/status') return serveProofToolStatus(request, response);
      if (route === '/api/paper-verification') return servePaperVerification(request, response, port);
      if (route.startsWith('/api/openai/')) return serveOpenAI(request, response, route, port);
      response.writeHead(404, {'Content-Type':'application/json'});
      response.end(JSON.stringify({error:'Not found.'}));
    };
    if (site) {
      const {id} = session.user;
      if (id !== request.headers['x-autovisa-account'] || (request.method !== 'GET' && request.headers.origin !== site.origin)) {
        response.writeHead(403, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
        response.end(JSON.stringify({error:'Open the current AutoVISA workspace again to continue.'}));
        return;
      }
      if (hostedRequests >= 12) {
        response.writeHead(429, {'Content-Type':'application/json', 'Cache-Control':'no-store', 'Retry-After':'2'});
        response.end(JSON.stringify({error:'The workspace is busy. Try again shortly.'}));
        return;
      }
      hostedRequests++;
      void runInWorkspace(session, site.origin, async () => {
        try { await dispatch(); }
        finally { hostedRequests--; }
      });
    } else void dispatch();
    return;
  }
  /** @type {Object<string,string>} Only the workspace and its local document readers are served. */
  const assets = {
    "/model-preparation.js":"model-preparation.js", "/paper-model.js":"paper-model.js", "/input-picker.js":"input-picker.js", "/input-picker.css":"input-picker.css",
    "/login":"login.html", "/login.js":"login.js", "/workspace-storage.js":"workspace-storage.js",
    "/appearance.js":"appearance.js", "/ui-language.js":"ui-language.js", "/ui-language.css":"ui-language.css",
    "/analysis-contract.js":"analysis-contract.js",
    "/paper-reasoning.js":"paper-reasoning.js", "/paper-reasoning.css":"paper-reasoning.css",
    "/read-extract.js":"read-extract.js", "/read-extract.css":"read-extract.css",
    "/proof-graph.js":"proof-graph.js", "/proof-canvas.js":"proof-canvas.js", "/proof-canvas.css":"proof-canvas.css",
    "/": welcome ? "welcome.html" : "autovisa-workspace.html", "/prototype.html": "autovisa-workspace.html",
    "/autovisa-workspace.html": "autovisa-workspace.html", "/document-reader.js": "document-reader.js", "/derivation-view.js":"derivation-view.js", "/reasoning-skills.js":"reasoning-skills.js", "/evidence-ledger.js":"evidence-ledger.js", "/argument-audit.js":"argument-audit.js",
    "/vendor/pdfjs/pdf.min.mjs": "vendor/pdfjs/pdf.min.mjs",
    "/vendor/pdfjs/pdf.worker.min.mjs": "vendor/pdfjs/pdf.worker.min.mjs",
    "/vendor/ui/lucide.js":"vendor/ui/lucide.js", "/vendor/ui/katex.min.js":"vendor/ui/katex.min.js",
    "/vendor/jszip/jszip.min.js": "vendor/jszip/jszip.min.js"
  };
  if (!Object.hasOwn(assets, route)) { response.writeHead(404); response.end(); return; }
  const file = path.join(root, assets[route]);
  if (!fs.existsSync(file)) { response.writeHead(404); response.end("Not found"); return; }
  const headers = { "Content-Type": file.endsWith(".html") ? "text/html; charset=utf-8" : file.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8", "Cache-Control": "no-store" };
  if (route === "/login") headers["Content-Security-Policy"] = "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
  response.writeHead(200, headers);
  fs.createReadStream(file).pipe(response);
}
async function start() {
  const connectionString = process.env.AUTOVISA_DATABASE_URL;
  const opt=process.argv.indexOf('--input-admin-port');
  const adminPort=opt===-1?null:Number(process.argv[opt+1]);
  if(opt!==-1&&(connectionString||process.env.AUTOVISA_PUBLIC_ORIGIN||adminPort===port||
      !Number.isInteger(adminPort)||adminPort<1||adminPort>65535)){
    throw Error('The Input developer console requires a distinct port and a local SQLite workspace.');
  }
  const configuredOrigin = process.env.AUTOVISA_PUBLIC_ORIGIN;
  const site = configuredOrigin ? new URL(configuredOrigin) : null;
  if (site && (site.protocol !== 'https:' || ![site.origin, site.origin + '/'].includes(configuredOrigin) || !connectionString)) {
    throw Error('Hosted AutoVISA requires an HTTPS AUTOVISA_PUBLIC_ORIGIN and AUTOVISA_DATABASE_URL.');
  }
  const accounts = connectionString && await openPostgresAccounts({connectionString, caFile:process.env.AUTOVISA_DATABASE_CA_FILE});
  let workspaces, auth;
  try {
    if (site) workspaces = await accounts.openWorkspaces();
    auth = createAccountAuth({accounts:accounts || undefined, publicOrigin:site?.origin, inviteCode:process.env.AUTOVISA_INVITE_CODE,
      inviteCodes:process.env.AUTOVISA_INVITE_CODES,
      database:process.env.AUTOVISA_AUTH_DB || path.resolve(__dirname, '../artifacts/accounts.sqlite')});
  } catch (error) { if (accounts) await accounts.close(); throw error; }
  const server = http.createServer({requestTimeout:60000}, (request, response) => serve(request, response, auth, site, workspaces));
  let admin;
  server.once("close", () => {admin?.close();auth.close();});
  server.once("error", async error => {
    console.error(error.message);
    process.exitCode = 1;
    await auth.close();
  });
  server.listen(port, "127.0.0.1", async () => {
    console.log(`AutoVISA workspace: ${site?.origin || `http://127.0.0.1:${port}`}/ (accounts: ${connectionString?"PostgreSQL":"SQLite"})`);
    if(adminPort){
      try {admin=await require('./input-admin.cjs').listen(adminPort,auth.localOperator,{workspacePort:port,inspection});}
      catch {console.error('Input developer console could not start. Check the admin port.');process.exitCode=1;server.close();}
    }
  });
}
start().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
