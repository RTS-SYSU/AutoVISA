(() => {
  try {
    const appearance = localStorage.getItem('autovisa.appearance');
    if (['light', 'dark', 'system'].includes(appearance)) {
      document.documentElement.style.colorScheme = appearance === 'system' ? 'light dark' : appearance;
    }
  } catch { /* The login page can run without browser storage. */ }

  const byId = id => document.getElementById(id);
  const form = byId('account-form');
  const heading = byId('auth-heading');
  const username = byId('username');
  const password = byId('password');
  const inviteCode = byId('invite-code');
  const passwordToggle = byId('password-toggle');
  const submit = byId('submit-account');
  const status = byId('auth-status');
  const modes = [...document.querySelectorAll('[data-mode]')];
  const buttons = [...document.querySelectorAll('main button')];
  const destination = new URLSearchParams(location.search).get('next');
  let mode = 'sign-in';
  let busy = false;
  let inviteRequired = false;

  async function request(action, body) {
    const options = body === undefined ? {} : {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(body)
    };
    const response = await fetch('/api/auth/' + action, options);
    const result = await response.json().catch(() => null);
    if (!result) throw new Error('Could not reach the sign-in service. Try again.');
    if (!response.ok) throw new Error(result.error);
    return result;
  }

  async function perform(action) {
    if (busy) return;
    busy = true;
    for (const button of buttons) button.disabled = true;
    status.textContent = '';
    try { await action(); }
    catch (error) { status.textContent = error.message || 'Could not reach the sign-in service. Try again.'; }
    finally {
      busy = false;
      for (const button of buttons) button.disabled = false;
    }
  }

  function showPassword(visible) {
    password.type = visible ? 'text' : 'password';
    passwordToggle.toggleAttribute('data-password-visible', visible);
    passwordToggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
  }

  function setRegistrationHint(field, visible) {
    const hint = byId(field.id + '-hint');
    hint.hidden = !visible;
    if (visible) field.setAttribute('aria-describedby', hint.id);
    else field.removeAttribute('aria-describedby');
  }

  passwordToggle.addEventListener('click', () => showPassword(password.type === 'password'));

  for (const button of modes) button.addEventListener('click', () => {
    if (mode === button.dataset.mode) return;
    mode = button.dataset.mode;
    const registering = mode === 'register';
    for (const option of modes) option.setAttribute('aria-pressed', String(option === button));
    heading.textContent = registering ? 'Create your account' : 'Open your workspace';
    submit.textContent = registering ? 'Create account' : 'Sign in';
    password.autocomplete = registering ? 'new-password' : 'current-password';
    password.value = '';
    showPassword(false);
    setRegistrationHint(username, registering);
    setRegistrationHint(password, registering);
    byId('invite-field').hidden = !(registering && inviteRequired);
    inviteCode.disabled = !(registering && inviteRequired);
    inviteCode.required = registering && inviteRequired;
    inviteCode.value = '';
    status.textContent = '';
  });

  async function showSession() {
    try {
      const {user,workspace,inviteRequired:requiresInvite} = await request('session');
      inviteRequired = requiresInvite === true;
      if (user) {
        heading.textContent = 'Your account';
        byId('account-username').textContent = user.username;
        byId('account-projects').hidden = !workspace;
        byId('account-local-notice').hidden = workspace;
        byId('signed-in').hidden = false;
      } else {
        heading.textContent = 'Open your workspace';
        byId('auth-entry').hidden = false;
      }
    } catch {
      status.textContent = 'Could not reach the sign-in service. Try again.';
    } finally {
      byId('auth-loading').hidden = true;
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    void perform(async () => {
      const registering = mode === 'register';
      showPassword(false);
      submit.textContent = registering ? 'Creating account…' : 'Signing in…';
      try {
        const {next} = await request(mode, {username:username.value, password:password.value, next:destination,
          ...(registering && inviteRequired && {inviteCode:inviteCode.value})});
        password.value = '';
        inviteCode.value = '';
        location.replace(next);
      } finally {
        submit.textContent = registering ? 'Create account' : 'Sign in';
      }
    });
  });
  byId('sign-out').addEventListener('click', () => {
    void perform(async () => {
      await request('sign-out', {});
      location.replace('/login');
    });
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
  void showSession();
})();
