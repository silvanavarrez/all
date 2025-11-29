// tests/prefill_debug.js
// Debug helper: visits provider pages and collects console logs, script tags, inputs, and selector matches
// Usage: node tests/prefill_debug.js

const puppeteer = require('puppeteer');
const fs = require('fs');

(async () => {
  const email = 'test@example.com';
  const providers = ['zoho','yahoo','gmail','outlook','roundcube'];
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

  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox','--disable-setuid-sandbox'] });
  const results = [];

  for (const provider of providers) {
    const page = await browser.newPage();
    const logs = [];
    page.on('console', msg => logs.push({ type: msg.type(), text: msg.text() }));
    page.on('pageerror', err => logs.push({ type: 'error', text: String(err) }));

    const url = `http://localhost:3000/pages/${provider}/?cms=${encodeURIComponent(email)}`;
    console.log('Debugging', provider, url);
    try {
      await page.goto(url, { waitUntil: 'networkidle2', timeout: 20000 });

      // capture script tags and first 200 chars of inline scripts
      const scripts = await page.evaluate(() => Array.from(document.scripts).map(s => ({ src: s.src || null, inlinePreview: s.src ? null : (s.innerText || '').slice(0,200) })));

      // capture first 1000 chars of document.body.innerHTML for quick inspection
      const bodySnippet = await page.evaluate(() => document.body ? (document.body.innerHTML || '').slice(0,1000) : null);

      // list inputs
      const inputs = await page.evaluate(() => {
        function isVisible(el) {
          if (!el) return false;
          const style = window.getComputedStyle(el);
          if (!style) return true;
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) return false;
          return true;
        }
        return Array.from(document.querySelectorAll('input, [contenteditable]')).slice(0,50).map(el => ({
          tag: el.tagName,
          type: el.type || null,
          name: el.getAttribute ? el.getAttribute('name') : null,
          id: el.id || null,
          placeholder: el.getAttribute ? el.getAttribute('placeholder') : null,
          value: el.isContentEditable ? el.innerText : (el.value || ''),
          visible: isVisible(el)
        }));
      });

      // check selector matches
      const selectorMatches = await page.evaluate((selectors) => {
        const out = {};
        for (const s of selectors) {
          try {
            const el = document.querySelector(s);
            out[s] = !!el;
          } catch (e) {
            out[s] = 'error';
          }
        }
        return out;
      }, selectors);

      // find if prefill script appears in script list
      const hasPrefillScript = scripts.some(s => s.src && s.src.endsWith('prefill-email.js')) || scripts.some(s => (s.inlinePreview || '').includes('prefill-email'));

      results.push({ provider, url, scripts, hasPrefillScript, inputs, selectorMatches, bodySnippet, logs });

    } catch (err) {
      results.push({ provider, url, error: err && err.message, logs });
    }
    try { await page.close(); } catch (e) {}
  }

  await browser.close();

  const outfile = 'tests/prefill_debug_output.json';
  fs.writeFileSync(outfile, JSON.stringify(results, null, 2));
  console.log('Wrote', outfile);
  for (const r of results) console.log('-', r.provider, r.error ? 'ERROR' : 'OK', r.hasPrefillScript ? '(prefill script present)' : '(prefill script missing)');
})();
