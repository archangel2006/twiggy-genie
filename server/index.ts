import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from './config.ts';
import { getDb } from './db/client.ts';
import { runMigrations } from './db/schema.ts';
import { seedDatabase } from './db/seed.ts';
import { createApp } from './app.ts';

const isBundledServer =
  path.basename(fileURLToPath(import.meta.url)) === 'server.js';

async function start() {
  const db = getDb();
  await runMigrations(db);

  // Seed automatically if catalog tables are empty
  const countRes = await db.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM restaurants',
  );
  if (Number(countRes.rows[0]?.count ?? 0) === 0) {
    const counts = await seedDatabase(db);
    console.log(
      `[twiggy] Seeded ${counts.restaurants} restaurants and ${counts.dishes} dishes (${db.kind}).`,
    );
  } else {
    console.log(`[twiggy] Database ready (${db.kind}).`);
  }

  const app = createApp(db);

  if (
    (config.nodeEnv === 'production' || isBundledServer) &&
    fs.existsSync(config.distDir)
  ) {
    app.use(express.static(config.distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(config.distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`[twiggy] Server listening on http://localhost:${config.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
