const {AsyncLocalStorage} = require('node:async_hooks');
const path = require('node:path');

const context = new AsyncLocalStorage();
const artifacts = path.resolve(process.env.AUTOVISA_ARTIFACTS_DIR || path.join(__dirname, '../artifacts'));

function runInWorkspace(session, origin, run) {
  const accountId = session.user.id;
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(accountId)) throw Error('Invalid workspace account.');
  return context.run({accountId, origin, session}, run);
}

function workspacePath(...parts) {
  const scope = context.getStore();
  const root = scope ? path.join(artifacts, 'accounts', scope.accountId) : artifacts;
  return path.join(root, ...parts);
}

function workspaceMap() {
  const entries = new Map();
  const prefix = () => (context.getStore()?.accountId || 'local') + '/';
  function* current() {
    const owner = prefix();
    for (const [key, value] of entries) if (key.startsWith(owner)) yield [key.slice(owner.length), value];
  }
  return {
    get: key => entries.get(prefix() + key),
    has: key => entries.has(prefix() + key),
    set: (key, value) => entries.set(prefix() + key, value),
    delete: key => entries.delete(prefix() + key),
    *values() { for (const [, value] of current()) yield value; },
    [Symbol.iterator]: current
  };
}

module.exports = {runInWorkspace, workspacePath, workspaceMap, workspace: () => context.getStore()};
