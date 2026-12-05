import fs from 'node:fs';
import os from 'node:os';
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

app.listen(PORT, '0.0.0.0', () => {
  console.log(`HARI HARA FERTILIZERS Server listening on:`);
  console.log(`  Computer: http://localhost:${PORT}`);
  const nets = os.networkInterfaces();
  for (const ifaces of Object.values(nets)) {
    for (const iface of ifaces ?? []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        console.log(`  Mobile (same Wi-Fi): http://${iface.address}:${PORT}`);
      }
    }
  }
  console.log(`SQLite database file: ${DB_PATH}`);
});

