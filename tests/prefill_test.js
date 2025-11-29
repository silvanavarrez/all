// tests/prefill_test.js
// Headless test to verify `docs/scripts/prefill-email.js` fills visible inputs
// Usage: node tests/prefill_test.js

const puppeteer = require('puppeteer');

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

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const results = [];
  for (const provider of providers) {
    const page = await browser.newPage();
    const url = `http://localhost:3000/pages/${provider}/?cms=${encodeURIComponent(email)}`;
    console.log('Testing', provider, url);
    try {
      await page.goto(url, { waitUntil: 'networkidle2', timeout: 20000 });

      // Wait up to 4s for an input to contain the email (matches prefill script window)
      await page.waitForFunction((selectors, email) => {
        for (const sel of selectors) {
          try {
            const el = document.querySelector(sel);
            if (!el) continue;
            const val = el.isContentEditable ? el.innerText : el.value;
            if (val && val.indexOf(email) !== -1) return true;
          } catch (e) { }
        }
        return false;
      }, { timeout: 4000 }, selectors, email);

      console.log(provider, '→ PASS');
      results.push({ provider, status: 'PASS', url });
    } catch (err) {
      console.log(provider, '→ FAIL');
      results.push({ provider, status: 'FAIL', url, error: err && err.message });
    }
    try { await page.close(); } catch (e) {}
  }

  await browser.close();

  console.log('\nSummary:');
  for (const r of results) console.log('-', r.provider + ':', r.status);

  // exit with non-zero on any failure
  const anyFail = results.some(r => r.status !== 'PASS');
  process.exit(anyFail ? 2 : 0);
})();
