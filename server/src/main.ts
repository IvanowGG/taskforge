import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { buildApp } from './app.ts';
import { openDb } from './db.ts';

const dataDir = process.env.DATA_DIR ?? path.resolve('data');
mkdirSync(dataDir, { recursive: true });
const db = openDb(path.join(dataDir, 'taskforge.db'));
const { app } = await buildApp({
  db,
  staticDir: process.env.STATIC_DIR ?? path.resolve('dist'),
  secureCookies: process.env.SECURE_COOKIES === '1',
  trustProxy: process.env.TRUST_PROXY === '1',
});

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
await app.listen({ port, host });
console.log(`taskforge listening on http://${host}:${port}`);

const stop = async () => {
  await app.close();
  db.close();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
