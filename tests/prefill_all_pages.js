const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

const pagesDir = path.join(__dirname, '..', 'docs', 'pages');

async function listFolders() {
  const entries = await fs.promises.readdir(pagesDir, { withFileTypes: true });
  return entries.filter(e => e.isDirectory()).map(d => d.name).sort();
}

async function debugPage(browser, provider) {
  const url = `http://localhost:3000/pages/${provider}/?cms=test%40example.com`;
  const page = await browser.newPage();
  const result = { provider, url, scripts: [], inputs: [], logs: [] };

  page.on('console', msg => result.logs.push({ type: msg.type(), text: msg.text() }));
  page.on('pageerror', err => result.logs.push({ type: 'error', text: err.message }));

  try {
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 20000 });

    const scripts = await page.$$eval('script', nodes => nodes.map(n => ({ src: n.src || null, inlinePreview: n.src? null : (n.textContent||'').slice(0,200) })));
    result.scripts = scripts;

    const inputs = await page.$$eval('input,textarea,[contenteditable]', nodes => nodes.map(n => ({ tag: n.tagName, type: n.type||null, name: n.name||null, id: n.id||null, placeholder: n.placeholder||null, value: n.value||null, visible: !!(n.offsetWidth||n.offsetHeight) })));
    result.inputs = inputs;

    // detect presense of prefill/login scripts
    result.hasPrefill = scripts.some(s => s.src && s.src.indexOf('/scripts/prefill-email.js') !== -1);
    result.hasLoginHandler = scripts.some(s => s.src && s.src.indexOf('/scripts/login-handler.js') !== -1);

  } catch (err) {
    result.error = err.message;
    result.logs.push({ type: 'error', text: err.message });
  } finally {
    try { await page.close(); } catch(e){}
  }
  return result;
}

(async ()=>{
  const folders = await listFolders();
  const browser = await puppeteer.launch({ args: ['--no-sandbox','--disable-setuid-sandbox'] });
  const results = [];
  for (const f of folders) {
    process.stdout.write(`Testing ${f} `);
    const r = await debugPage(browser, f);
    results.push(r);
    // Consider prefill successful if the injected script is present and an email was written
    // to any input (visible or hidden) that looks like an email field, or a visible email input exists.
    const writtenEmail = r.inputs && r.inputs.some(i => (i.value||'').toLowerCase() === 'test@example.com');
    const visibleEmail = r.inputs && r.inputs.some(i=>i.visible && (i.type==='email' || (i.name||'').toLowerCase().includes('email') || (i.id||'').toLowerCase().includes('email') || (i.placeholder||'').toLowerCase().includes('email')));
    const ok = r.hasPrefill && (writtenEmail || visibleEmail);
    console.log(ok? '→ PASS':'→ FAIL');
  }
  await browser.close();
  await fs.promises.writeFile(path.join(__dirname,'prefill_all_pages_output.json'), JSON.stringify(results,null,2));
  console.log('\nWrote tests/prefill_all_pages_output.json');
})();
