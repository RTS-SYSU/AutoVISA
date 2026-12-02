const projectId = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const pdfRoute = new RegExp(`^/api/workspace/pdfs/(${projectId})(?:/(${projectId}))?$`, 'i');
const itemKey = /^autovisa\.(?:workspace\.v4|removed\.[\w-]{1,100}|proof-canvas\.v1\.[\w.-]{1,240})$/;
const MiB = 1024 * 1024;
const catalogLimit = 12 * MiB;
const pdfLimit = 32 * MiB;
const pdfBudget = 128 * MiB;

function failure(status, message) {
  return Object.assign(Error(message), {status});
}

async function readBody(request, limit) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({destroyOnReturn:false})) {
    bytes += chunk.length;
    if (bytes > limit) {
      request.resume();
      throw failure(413, 'The upload exceeds the workspace size limit.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes);
}

function respond(response, status, body, type = 'application/json; charset=utf-8') {
  response.writeHead(status, {'Content-Type':type, 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'});
  response.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function openHostedWorkspaces(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS autovisa_workspace_items (
      account_id UUID NOT NULL REFERENCES autovisa_accounts(id) ON DELETE CASCADE,
      item_key TEXT NOT NULL,
      body TEXT,
      revision INTEGER NOT NULL,
      PRIMARY KEY (account_id, item_key)
    );
    CREATE TABLE IF NOT EXISTS autovisa_workspace_pdfs (
      account_id UUID NOT NULL REFERENCES autovisa_accounts(id) ON DELETE CASCADE,
      project_id UUID NOT NULL,
      document_id UUID NOT NULL,
      body BYTEA NOT NULL,
      PRIMARY KEY (account_id, project_id, document_id)
    );
  `);

  // Hold the account row while checking quota and writing, including across app restarts or processes.
  async function write(account, operation) {
    const client = await pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM autovisa_accounts WHERE id = $1 FOR NO KEY UPDATE', [account]);
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { discard = true; }
      throw error;
    } finally { client.release(discard); }
  }

  async function saveItem(account, key, revision, body) {
    return write(account, async client => {
      const {rows:[state]} = await client.query(`
        SELECT COALESCE(SUM(octet_length(body)) FILTER (WHERE item_key <> $2), 0) AS bytes,
               COUNT(*) FILTER (WHERE item_key <> $2) AS items,
               COALESCE(MAX(revision) FILTER (WHERE item_key = $2), 0) AS revision
        FROM autovisa_workspace_items WHERE account_id = $1`, [account, key]);
      if (state.revision !== revision) throw failure(409, 'This workspace was updated in another tab. Reload before editing.');
      if (Number(state.items) >= 512 || Number(state.bytes) + Buffer.byteLength(body || '') > catalogLimit) {
        throw failure(413, 'The workspace has reached its storage limit.');
      }
      const next = revision + 1;
      await client.query(`INSERT INTO autovisa_workspace_items (account_id, item_key, body, revision)
        VALUES ($1,$2,$3,$4) ON CONFLICT (account_id,item_key) DO UPDATE SET body = EXCLUDED.body, revision = EXCLUDED.revision`,
        [account, key, body, next]);
      return next;
    });
  }

  async function savePdf(account, project, document, body) {
    return write(account, async client => {
      const {rows:[usage]} = await client.query(`SELECT COALESCE(SUM(octet_length(body)), 0) AS bytes
        FROM autovisa_workspace_pdfs WHERE account_id = $1 AND (project_id, document_id) <> ($2, $3)`,
        [account, project, document]);
      if (Number(usage.bytes) + body.length > pdfBudget) throw failure(413, 'The account has reached its PDF storage limit.');
      await client.query(`INSERT INTO autovisa_workspace_pdfs (account_id,project_id,document_id,body)
        VALUES ($1,$2,$3,$4) ON CONFLICT (account_id,project_id,document_id) DO UPDATE SET body = EXCLUDED.body`,
        [account, project, document, body]);
    });
  }

  let inFlight = 0;
  return async function serve(request, response, route, account) {
    if (inFlight >= 4) return respond(response, 429, {error:'The workspace is busy. Try again shortly.'});
    inFlight++;
    try {
      if (route === '/api/workspace/items' && request.method === 'GET') {
        const {rows} = await pool.query('SELECT item_key AS key, body, revision FROM autovisa_workspace_items WHERE account_id = $1', [account]);
        return respond(response, 200, {items:rows});
      }
      if (route === '/api/workspace/items' && request.method === 'PUT') {
        if (request.headers['content-type'] !== 'application/json') throw failure(415, 'Send JSON workspace data.');
        let data;
        try { data = JSON.parse(await readBody(request, catalogLimit + MiB)); }
        catch (error) { if (error.status) throw error; throw failure(400, 'Invalid workspace data.'); }
        if (typeof data?.key !== 'string' || !itemKey.test(data.key) || !Number.isInteger(data.revision) || data.revision < 0 ||
            (typeof data.body !== 'string' && data.body !== null)) throw failure(400, 'Invalid workspace item.');
        return respond(response, 200, {revision:await saveItem(account, data.key, data.revision, data.body)});
      }
      const match = pdfRoute.exec(route);
      if (match) {
        const [, project, document] = match;
        if (request.method === 'GET' && document) {
          const {rows:[pdf]} = await pool.query(`SELECT body FROM autovisa_workspace_pdfs
            WHERE account_id = $1 AND project_id = $2 AND document_id = $3`, [account, project, document]);
          if (!pdf) throw failure(404, 'PDF not found.');
          return respond(response, 200, pdf.body, 'application/pdf');
        }
        if (request.method === 'PUT' && document) {
          if (request.headers['content-type'] !== 'application/pdf') throw failure(415, 'Choose a PDF file.');
          const body = await readBody(request, pdfLimit);
          if (!body.subarray(0, 1024).includes('%PDF-')) throw failure(400, 'Choose a readable PDF file.');
          await savePdf(account, project, document, body);
          return respond(response, 200, {saved:true});
        }
        if (request.method === 'DELETE' && !document) {
          await write(account, client => client.query('DELETE FROM autovisa_workspace_pdfs WHERE account_id = $1 AND project_id = $2', [account, project]));
          return respond(response, 200, {deleted:true});
        }
      }
      return respond(response, 404, {error:'Workspace resource not found.'});
    } catch (error) {
      if (!response.destroyed) respond(response, error.status || 503, {error:error.status ? error.message : 'The workspace store is temporarily unavailable.'});
    } finally { inFlight--; }
  };
}

module.exports = {openHostedWorkspaces};
