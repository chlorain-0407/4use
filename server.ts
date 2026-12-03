import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createAiRouter } from './server/aiRoutes.ts';
import { createPropertyImportRouter } from './server/propertyImportRoutes.ts';
import { dbRouter } from './server/dbRoutes.ts';
import { warmupDatabase } from './server/db.ts';
import { academy, requireAcademyMember } from './server/academy.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(academy.express());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api', requireAcademyMember, express.json({ limit: '25mb' }));
app.get('/api/me', (req, res) => {
  const { user, entitlement, env } = req.academy!;
  res.json({ user, entitlement, env });
});

// MongoDB Persistence API Routes (all DB access strictly server-side)
app.use('/api/db', dbRouter);

app.use('/api/ai', createAiRouter());
app.use('/api/property-import', createPropertyImportRouter());

async function startServer() {
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: '找不到指定的 API。' });
  });
  app.get(['/', '/index.html'], requireAcademyMember);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use('/assets', express.static(path.join(distDir, 'assets'), { index: false }));
    app.get(['/', '/index.html'], (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    void warmupDatabase();
  });
}

startServer();
