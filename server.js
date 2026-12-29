import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.disable('x-powered-by');

// Baseline browser security headers. CSP is intentionally not forced here yet:
// the existing app still has inline scripts and third-party Firebase module imports.
// Add a nonce/hash-based CSP only after those assets are migrated and tested.
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

// Serve firebase-config.js safely, applying environment overrides when available
// and never crashing with ENOENT if the local gitignored config file has not been created yet.
app.get('/firebase-config.js', (_req, res, next) => {
  const cfgPath = path.join(__dirname, 'firebase-config.js');
  fs.readFile(cfgPath, 'utf8', (err, content) => {
    if (err && err.code !== 'ENOENT') return next(err);
    res.setHeader('Cache-Control', 'no-store');
    if (err) {
      const apiKey = process.env.FIREBASE_API_KEY;
      const projectId = process.env.FIREBASE_PROJECT_ID;
      if (apiKey && projectId) {
        const cfg = {
          apiKey,
          projectId,
          ...(process.env.DRIVE_UPLOAD_URL ? { driveUploadUrl: process.env.DRIVE_UPLOAD_URL } : {})
        };
        return res.type('application/javascript').send(`window.SS_CONFIG = ${JSON.stringify(cfg)};\n`);
      }
      return res.type('application/javascript').send('// firebase-config.js is not configured yet; copy firebase-config.example.js to firebase-config.js.\nwindow.SS_CONFIG = window.SS_CONFIG || null;\n');
    }
    let updated = content;
    if (process.env.FIREBASE_API_KEY) {
      updated = updated.replace(/apiKey:\s*["'][^"']*["']/, `apiKey: ${JSON.stringify(process.env.FIREBASE_API_KEY)}`);
    }
    if (process.env.FIREBASE_PROJECT_ID) {
      updated = updated.replace(/projectId:\s*["'][^"']*["']/, `projectId: ${JSON.stringify(process.env.FIREBASE_PROJECT_ID)}`);
    }
    if (process.env.DRIVE_UPLOAD_URL) {
      updated = updated.replace(/driveUploadUrl:\s*["'][^"']*["']/, `driveUploadUrl: ${JSON.stringify(process.env.DRIVE_UPLOAD_URL)}`);
    }
    res.type('application/javascript').send(updated);
  });
});

app.use(
  express.static(__dirname, {
    index: 'index.html',
    extensions: ['html'],
    setHeaders(res, filePath) {
      if (/\.(js|css|html|webmanifest)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'no-store');
      }
    },
  })
);

app.use((req, res, next) => {
  if (req.method !== 'GET' || path.extname(req.path)) return next();
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`ScholarSuite running at http://${HOST}:${PORT}`);
});
