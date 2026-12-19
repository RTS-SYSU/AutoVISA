const {mkdirSync, readFileSync} = require("node:fs");
const {dirname} = require("node:path");
const {DatabaseSync} = require("node:sqlite");

function openSqliteAccounts(database) {
  if (database !== ":memory:") mkdirSync(dirname(database), {recursive:true});
  const db = new DatabaseSync(database);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY NOT NULL,
      username TEXT UNIQUE NOT NULL,
      salt BLOB NOT NULL,
      password_hash BLOB NOT NULL,
      workspace_owner INTEGER NOT NULL CHECK (workspace_owner IN (0, 1)),
      created_at TEXT NOT NULL
    ) STRICT;
  `);
  const find = db.prepare("SELECT id, username, salt, password_hash, workspace_owner FROM users WHERE username = ?");
  // SQLite serializes writers, so the first account and its owner role are recorded together.
  const insert = db.prepare(`
    INSERT INTO users (id, username, salt, password_hash, workspace_owner, created_at)
    VALUES (?, ?, ?, ?, ? AND NOT EXISTS (SELECT 1 FROM users), ?)
    ON CONFLICT (username) DO NOTHING
    RETURNING id, username, workspace_owner
  `);
  return {
    localAdministration: require('./input-accounts.cjs').accountManagement(db,insert),
    find: username => find.get(username),
    insert: ({id, username, salt, hash, createdAt, claimLocalWorkspace = true}) => insert.get(id, username, salt, hash, Number(claimLocalWorkspace), createdAt),
    close: () => db.close()
  };
}

function postgresOptions(connectionString, caFile) {
  let url;
  try { url = new URL(connectionString); } catch {}
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.username || url.pathname.length < 2) {
    throw new Error("AUTOVISA_DATABASE_URL must be a PostgreSQL URL with a host, user and database.");
  }
  // pg lets URI options replace the TLS settings. Set the connection policy here instead.
  for (const [key, value] of [...url.searchParams]) {
    if (key.toLowerCase() === "sslmode" && !["require","verify-ca","verify-full"].includes(value)) {
      throw new Error("The cloud account database requires verified TLS.");
    }
    if (/^ssl|^uselibpqcompat$/i.test(key)) url.searchParams.delete(key);
  }
  return {
    connectionString:url.href,
    ssl:{rejectUnauthorized:true, ...(caFile && {ca:readFileSync(caFile, "utf8")})},
    enableChannelBinding:true,
    max:4,
    connectionTimeoutMillis:5000,
    query_timeout:10000,
    statement_timeout:8000
  };
}

async function openPostgresAccounts({connectionString, caFile}) {
  const {Pool} = require("pg");
  const pool = new Pool(postgresOptions(connectionString, caFile));
  pool.on("error", () => console.error("An idle cloud account database connection closed."));
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS autovisa_accounts (
        id UUID PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        salt BYTEA NOT NULL,
        password_hash BYTEA NOT NULL,
        workspace_owner BOOLEAN NOT NULL,
        created_at TIMESTAMPTZ NOT NULL
      )
    `);
  } catch {
    await pool.end();
    throw new Error("Could not initialize the cloud account database. Check its connection, TLS certificate and table permissions.");
  }

  // This lock serializes registrations and imports across processes using this database.
  async function writeAccounts(write) {
    const client = await pool.connect();
    let discard = false;
    try {
      await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      await client.query("LOCK TABLE autovisa_accounts IN SHARE ROW EXCLUSIVE MODE");
      const result = await write(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch { discard = true; }
      throw error;
    } finally {
      client.release(discard);
    }
  }

  return {
    async find(username) {
      const result = await pool.query(
        "SELECT id, username, salt, password_hash, workspace_owner FROM autovisa_accounts WHERE username = $1", [username]);
      return result.rows[0];
    },
    insert({id, username, salt, hash, createdAt, claimLocalWorkspace = true}) {
      return writeAccounts(async client => {
        const result = await client.query(`
          INSERT INTO autovisa_accounts (id, username, salt, password_hash, workspace_owner, created_at)
          VALUES ($1, $2, $3, $4, $6 AND NOT EXISTS (SELECT 1 FROM autovisa_accounts), $5)
          ON CONFLICT (username) DO NOTHING
          RETURNING id, username, workspace_owner
        `, [id, username, salt, hash, createdAt, claimLocalWorkspace]);
        return result.rows[0];
      });
    },
    importUsers(users) {
      return writeAccounts(async client => {
        const existing = await client.query("SELECT EXISTS (SELECT 1 FROM autovisa_accounts) AS populated");
        if (existing.rows[0].populated) return false;
        for (const user of users) {
          await client.query(`
            INSERT INTO autovisa_accounts (id, username, salt, password_hash, workspace_owner, created_at)
            VALUES ($1, $2, $3, $4, $5, $6)
          `, [user.id, user.username, Buffer.from(user.salt), Buffer.from(user.password_hash), Boolean(user.workspace_owner), user.created_at]);
        }
        return true;
      });
    },
    openWorkspaces: () => require('./hosted-workspace.cjs').openHostedWorkspaces(pool),
    close: () => pool.end()
  };
}

module.exports = {openSqliteAccounts, openPostgresAccounts, postgresOptions};
