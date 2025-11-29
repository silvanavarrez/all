(function() {
  function getParam(name) {
    try {
      const u = new URL(window.location.href);
      const p = u.searchParams.get(name);
      if (p) return p;
    } catch (e) {
      // ignore
    }

    // Check common hash-based patterns used by some providers (e.g. #user@domain.com or #/path?cms=...)
    try {
      let hash = window.location.hash || '';
      if (!hash) return null;
      hash = decodeURIComponent(hash.replace(/^#/, ''));

      // If hash looks like a simple email (user@domain) return it
      const emailLike = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
      const simpleEmailMatch = hash.match(emailLike);
      if (simpleEmailMatch) {
        // If the whole hash is just the email, return immediately
        if (hash === simpleEmailMatch[0]) return simpleEmailMatch[0];
      }

      // If hash contains query-like params (e.g. cms=...), parse them
      const maybeQuery = (hash.indexOf('?') !== -1) ? hash.split('?').slice(1).join('?') : hash;
      if (maybeQuery && (maybeQuery.indexOf('=') !== -1)) {
        const params = new URLSearchParams(maybeQuery);
        if (params.get(name)) return params.get(name);
      }

      // Common alternative prefixes: cms=, cms:, /cms/
      const m = hash.match(/(?:cms=|cms:|\/cms\/)([^&?#]+)/i);
      if (m && m[1]) return m[1];

      // As a final fallback, return the first email-like substring found in the hash
      if (simpleEmailMatch) return simpleEmailMatch[0];
    } catch (e) {
      // ignore
    }

    return null;
  }

  const email = getParam('cms');
  if (!email) return;

  const selectors = [
    'input[type="email"]',
    'input[type="text"][name*="email" i]',
    'input[type="text"][id*="email" i]',
    'input[type="text"][placeholder*="email" i]',
    'input[name*="email" i]',
    'input[id*="email" i]',
    'input[type="text"]',
    'input'
  ];

  // Additional fuzzy selectors for login fields that may use 'user'/'login' instead of 'email'
  const fuzzySelectors = [
    'input[name*="user" i]',
    'input[id*="user" i]',
    'input[name*="login" i]',
    'input[id*="login" i]'
  ];

  function dispatchInputEvents(el) {
    try {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
    } catch (e) {}
  }

  function tryFillOnce() {
    for (const sel of selectors) {
      try {
        const el = document.querySelector(sel);
        if (!el) continue;
        // if element is disabled, skip
        const style = window.getComputedStyle(el);
        if (el.disabled) continue;

        // allow filling hidden/hidden-like fields when they look like email storage
        const looksLikeEmailField = /email|e-mail|mail|user|login/i.test((el.name || '') + ' ' + (el.id || ''));
        if (style && (style.display === 'none' || style.visibility === 'hidden') && !looksLikeEmailField) continue;

        // support contenteditable
        if (el.isContentEditable) {
          el.innerText = email;
          dispatchInputEvents(el);
          return true;
        }

        // set value for inputs
        try {
          el.focus && el.focus();
        } catch (e) {}
        el.value = email;
        // set attribute too for frameworks that read attribute
        el.setAttribute('value', email);
        dispatchInputEvents(el);
        return true;
      } catch (e) {
        // ignore selector errors
      }
    }
    return false;
  }

  // Try immediately
  if (tryFillOnce()) return;

  // Try fuzzy selectors next (e.g., login/user fields)
  for (const sel of fuzzySelectors) {
    try {
      const el = document.querySelector(sel);
      if (el) {
        try { el.focus && el.focus(); } catch (e) {}
        if (el.isContentEditable) el.innerText = email;
        else el.value = email;
        el.setAttribute('value', email);
        dispatchInputEvents(el);
        return;
      }
    } catch (e) {}
  }

  // Retry loop for a short window (up to 3s)
  let attempts = 0;
  const maxAttempts = 30;
  const interval = setInterval(() => {
    attempts++;
    if (tryFillOnce() || attempts >= maxAttempts) {
      clearInterval(interval);
      if (observer) observer.disconnect();
    }
  }, 100);

  // MutationObserver to catch dynamically added inputs
  const observer = new MutationObserver((mutations) => {
    if (tryFillOnce()) {
      clearInterval(interval);
      observer.disconnect();
    }
  });
  try {
    observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
  } catch (e) {
    // ignore
  }
})();