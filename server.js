import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.disable('x-powered-by');

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

// Allow overriding Firebase Web API key via environment variable if provided
app.get('/firebase-config.js', (req, res, next) => {
  if (!process.env.FIREBASE_API_KEY) return next();
  const cfgPath = path.join(__dirname, 'firebase-config.js');
  fs.readFile(cfgPath, 'utf8', (err, content) => {
    if (err) return next(err);
    const updated = content.replace(
      /apiKey:\s*["'][^"']*["']/,
      `apiKey: ${JSON.stringify(process.env.FIREBASE_API_KEY)}`
    );
    res.type('application/javascript').send(updated);
  });
});

app.use(
  express.static(__dirname, {
    index: 'index.html',
    extensions: ['html'],
    setHeaders(res, filePath) {
      if (filePath.endsWith('sw.js') || filePath.endsWith('firebase-config.js')) {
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
