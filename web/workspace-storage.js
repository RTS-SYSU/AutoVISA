window.WorkspaceStorage = (() => {
  let account = null;
  const items = new Map();
  const pending = new Map();

  function request(url, options = {}) {
    if (!account || typeof url !== 'string' || !url.startsWith('/api/')) return fetch(url, options);
    const headers = new Headers(options.headers);
    headers.set('X-AutoVISA-Account', account);
    return fetch(url, {...options, headers});
  }

  async function ready() {
    if (location.protocol === 'file:') return;
    const response = await fetch('/api/auth/session');
    if (!response.ok) throw Error('The workspace could not load your account.');
    const session = await response.json();
    if (!session.hosted) return;
    if (!session.user) throw Error('Sign in to continue.');
    account = session.user.id;
    const saved = await request('/api/workspace/items');
    if (!saved.ok) throw Error('The workspace could not load your projects.');
    for (const item of (await saved.json()).items) items.set(item.key, item);
  }

  function status(message) {
    let output = document.getElementById('av-storage-status');
    if (!output) {
      output = document.createElement('p');
      output.id = 'av-storage-status';
      output.setAttribute('role', 'status');
      document.body.prepend(output);
    }
    output.textContent = message;
    output.hidden = !message;
  }

  async function flush(key, item) {
    if (item.saving || item.blocked || !pending.has(key)) return;
    clearTimeout(item.timer);
    item.saving = true;
    const body = pending.get(key);
    try {
      const response = await request('/api/workspace/items', {
        method:'PUT', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({key, revision:item.revision, body})
      });
      if (!response.ok) {
        item.blocked = [401, 403, 409].includes(response.status);
        throw Error((await response.json()).error);
      }
      item.revision = (await response.json()).revision;
      if (pending.get(key) === body) pending.delete(key);
      if (!pending.size) status('');
    } catch (error) {
      status((error.message || 'Could not save the workspace.') + ' Changes have not been saved.');
      if (!item.blocked && ++item.retries <= 3) item.timer = setTimeout(() => void flush(key, item), item.retries * 1500);
      return;
    } finally { item.saving = false; }
    if (pending.has(key)) void flush(key, item);
  }

  function put(key, body) {
    if (!account) {
      if (body === null) localStorage.removeItem(key);
      else localStorage.setItem(key, body);
      return;
    }
    const item = items.get(key) || {revision:0, body:null};
    if (item.body === body && !pending.has(key)) return;
    item.body = body;
    item.retries = 0;
    items.set(key, item);
    pending.set(key, body);
    clearTimeout(item.timer);
    item.timer = setTimeout(() => void flush(key, item), 250);
  }

  window.addEventListener('beforeunload', event => {
    if (!pending.size) return;
    event.preventDefault();
    event.returnValue = '';
  });
  window.addEventListener('pageshow', event => {
    if (account && event.persisted) location.reload();
  });

  return {ready, request, status, hosted:() => Boolean(account),
    getItem:key => account ? items.get(key)?.body ?? null : localStorage.getItem(key),
    setItem:(key, value) => put(key, value), removeItem:key => put(key, null)};
})();
