// backend/index.js
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const morgan = require('morgan');
const helmet = require('helmet');
const fs = require('fs');
const ADMIN_KEY = process.env.ADMIN_KEY || null;

function requireAdmin(req, res, next) {
  if (!ADMIN_KEY) return res.status(503).send('Admin key not configured');
  const key = req.headers['x-admin-key'] || req.query.key || '';
  if (key !== ADMIN_KEY) return res.status(403).send('Forbidden');
  next();
}
const { execFileSync } = require('child_process');
const { detectPlatform, scorePlatforms } = require('./utils/dnsHelpers');

const app = express();
const PORT = process.env.PORT || 3000;

const DEFAULT_CORS_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'https://saleudon1.github.io',
  'https://future.tskg.dpdns.org',
  'https://ftu.fly.dev',
  'https://backend-old-field-2401.fly.dev',
  'https://static.zohocdn.com',
];

const envOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

const allowedOrigins = Array.from(new Set([...DEFAULT_CORS_ORIGINS, ...envOrigins]));

// Ensure frontend assets are available inside backend/docs by running the prep script synchronously.
try {
  execFileSync('node', [path.join(__dirname, 'scripts', 'prepare_frontend.js')], {
    stdio: 'inherit',
  });
} catch (err) {
  console.warn('prepare_frontend script failed or was unnecessary:', err && err.message ? err.message : err);
}

// Middleware
app.use(helmet());

app.use((req, res, next) => {
  // Allow a relaxed CSP for local debugging when DEBUG_RELAX_CSP=true in .env
  if (process.env.DEBUG_RELAX_CSP === 'true') {
    // very permissive for debugging only — do NOT enable in production
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self' data: blob: https: http: 'unsafe-inline' 'unsafe-eval'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: http:; img-src * data:; style-src 'self' 'unsafe-inline' https: http:; font-src * data:;"
    );
  } else {
    res.setHeader(
      'Content-Security-Policy',
      "script-src 'self' https://code.jquery.com; img-src 'self' data: https://static.zohocdn.com"
    );
  }
  next();
});

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }

      if (allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error(`Origin ${origin} not allowed by CORS policy`));
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(morgan('combined'));
app.use(express.json());

// Inject prefill script for provider pages before static serving so injected script is always present
app.get('/pages/:folder/', (req, res, next) => {
  const folder = req.params.folder;
  const target = path.join(__dirname, 'docs', 'pages', folder, 'index.html');
  fs.readFile(target, 'utf8', (err, data) => {
    if (err) return next(); // let static handler or later route handle missing files
    try {
      const hasPrefill = /prefill-email\.js/.test(data);
      const hasLoginHandler = /login-handler\.js/.test(data);
      let out = data;
      // Build a combined injection string, preserving order: prefill first, then login-handler
      let inject = '';
      if (!hasPrefill) inject += '\n    <script src="/scripts/prefill-email.js"></script>\n';
      if (!hasLoginHandler) inject += '\n    <script src="/scripts/login-handler.js"></script>\n';
      if (inject) {
        if (out.indexOf('</body>') !== -1) out = out.replace('</body>', `${inject}</body>`);
        else out = out + inject;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(out);
    } catch (e) {
      return next();
    }
  });
});

// Serve the static site from backend/docs so everything is reachable inside the backend folder
app.use(express.static(path.join(__dirname, 'docs')));

app.use((req, res, next) => {
  console.log('URL:', req.url, 'Query:', req.query, 'Host:', req.headers.host);
  next();
});

// API route
app.get('/api/platform-detect', async (req, res) => {
  const domain = req.query.domain;
  if (!domain) {
    return res.status(400).json({ error: 'No domain provided' });
  }

  try {
    const result = await detectPlatform(domain);
    // ensure we return candidate list and page keys for UI fallback
    const { topPlatforms } = scorePlatforms(
      result.mxHosts,
      result.spfTxts,
      result.dkimSelectors.map((d) => d.record)
    );
    const candidates = (result.topCandidates && result.topCandidates.length ? result.topCandidates : topPlatforms).slice(0, 3);
    const candidatePages = candidates.map((p) => ({ platform: p, pageKey: (p && p !== 'fallback-page') ? (result && result.pageKey && result.platform === p ? result.pageKey : (p in require('./utils/dnsHelpers').platformToPageKey ? require('./utils/dnsHelpers').platformToPageKey[p] : p)) : 'fallback-page' }));
    const ambiguous = (candidates && candidates.length > 1);
    res.json({ platform: result.platform, pageKey: result.pageKey, candidates: candidatePages, ambiguous });
  } catch (err) {
    console.error('Detection error:', err);
    res.status(500).json({ platform: 'fallback' });
  }
});

// Unified routing logic for / and specific page routes. Serve files from backend/docs/pages when needed.
app.get(['/', '/pages/yahoo/', '/pages/fallback/'], (req, res) => {
  const cms = req.query.cms;
  if (cms && decodeURIComponent(cms) === 'test@yahoo.com') {
    res.sendFile(path.join(__dirname, 'docs', 'pages', 'yahoo', 'index.html'), (err) => {
      if (err) {
        console.error('Error serving yahoo page:', err);
        if (err.code === 'EACCES') return res.status(403).send('Permission denied');
        return res.status(404).send('File not found');
      }
    });
  } else {
    res.sendFile(path.join(__dirname, 'docs', 'index.html'), (err) => {
      if (err) {
        console.error('Error serving index.html:', err);
        if (err.code === 'EACCES') return res.status(403).send('Permission denied');
        return res.status(404).send('File not found');
      }
    });
  }
});

// Dynamic route to serve index.html from any folder inside /docs/pages/
app.get('/pages/:folder/', (req, res) => {
  const folder = req.params.folder;
  const target = path.join(__dirname, 'docs', 'pages', folder, 'index.html');

  // Read the HTML file and inject the prefill script if it's not already present.
  fs.readFile(target, 'utf8', (err, data) => {
    if (err) {
      console.error(`Error reading page ${folder}:`, err);
      if (err.code === 'EACCES') return res.status(403).send('Permission denied');
      return res.status(404).send('File not found');
    }

    try {
      const hasPrefill = /prefill-email\.js/.test(data);
      let out = data;
      if (!hasPrefill) {
        // Inject just before </body> when possible, otherwise append at end.
        const scriptTag = '\n    <script src="/scripts/prefill-email.js"></script>\n';
        if (out.indexOf('</body>') !== -1) {
          out = out.replace('</body>', `${scriptTag}</body>`);
        } else {
          out = out + scriptTag;
        }
      }

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(out);
    } catch (e) {
      console.error('Error processing HTML for injection:', e);
      return res.sendFile(target, (err2) => {
        if (err2) {
          console.error(`Error serving page ${folder}:`, err2);
          if (err2.code === 'EACCES') return res.status(403).send('Permission denied');
          return res.status(404).send('File not found');
        }
      });
    }
  });
});

// Admin download endpoints for telemetry and reports
app.get('/admin/download/detection_report.json', requireAdmin, (req, res) => {
  const f = path.join(__dirname, 'tests', 'detection_report.json');
  if (fs.existsSync(f)) return res.sendFile(f);
  res.status(404).send('Not found');
});

app.get('/admin/download/detections.log', requireAdmin, (req, res) => {
  const f = path.join(__dirname, 'telemetry', 'detections.log');
  if (fs.existsSync(f)) return res.sendFile(f);
  res.status(404).send('Not found');
});

app.listen(PORT, () => {
  console.log(`✅ Email platform detector running at http://localhost:${PORT}`);
});
