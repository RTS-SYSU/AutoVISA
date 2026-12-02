const {resolve} = require("node:path");
const {DatabaseSync} = require("node:sqlite");
const {openPostgresAccounts} = require("./account-store.cjs");

async function migrate() {
  const connectionString = process.env.AUTOVISA_DATABASE_URL;
  if (!connectionString) throw new Error("Set AUTOVISA_DATABASE_URL before migrating accounts.");

  let users;
  try {
    const database = process.env.AUTOVISA_AUTH_DB || resolve(__dirname, "../artifacts/accounts.sqlite");
    const source = new DatabaseSync(database, {readOnly:true});
    try {
      users = source.prepare("SELECT id, username, salt, password_hash, workspace_owner, created_at FROM users").all();
    } finally { source.close(); }
  } catch {
    throw new Error("Could not read the local SQLite account database.");
  }
  if (users.length === 0) {
    console.log("No local accounts to migrate.");
    return;
  }

  const target = await openPostgresAccounts({connectionString, caFile:process.env.AUTOVISA_DATABASE_CA_FILE});
  try {
    let imported;
    try { imported = await target.importUsers(users); } catch {
      throw new Error("Could not confirm account migration. Check the cloud account table before retrying.");
    }
    if (!imported) throw new Error("The cloud account database already contains accounts. No accounts were copied.");
    console.log(`Copied ${users.length} accounts to PostgreSQL. The SQLite database was left intact.`);
  } finally { await target.close(); }
}

migrate().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
