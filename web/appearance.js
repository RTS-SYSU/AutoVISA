(() => {
  const storageKey = 'autovisa.appearance';
  let appearance = 'light';

  function apply(value) {
    appearance = value === 'dark' || value === 'system' ? value : 'light';
    document.documentElement.style.colorScheme = appearance === 'system' ? 'light dark' : `${appearance} only`;
    window.dispatchEvent(new Event('autovisa-appearance-change'));
  }

  function restore() {
    try { apply(localStorage.getItem(storageKey)); }
    catch { apply(appearance); }
  }

  window.AutoVISAAppearance = {
    get: () => appearance,
    set(value) {
      apply(value);
      try { localStorage.setItem(storageKey, appearance); }
      catch { /* The current page can still use the selection. */ }
    }
  };

  restore();
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
  window.addEventListener('storage', event => { if (event.key === storageKey || event.key === null) restore(); });
})();
