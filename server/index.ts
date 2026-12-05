import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { initDatabase, DB_PATH } from './db';
import { apiRouter } from './routes';

initDatabase();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '2mb' }));

app.use('/api', apiRouter);

const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send(
      'AgriCore API server is running. Run "npm run build" for production or "npm run dev" for the Vite frontend.'
    );
  });
}

app.listen(PORT, () => {
  console.log(`AgriCore Fertilizer Shop Server listening on http://localhost:${PORT}`);
  console.log(`SQLite database file: ${DB_PATH}`);
});

