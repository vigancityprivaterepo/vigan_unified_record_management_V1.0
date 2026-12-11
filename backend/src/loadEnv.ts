import fs from 'node:fs';
import path from 'node:path';

// Local runs (npm run dev / start on a host): read backend/.env into
// process.env before any module reads it. env.ts reads several settings
// (DOCUMENT_STORAGE, PORT, CORS_ORIGIN, COOKIE_SECURE...) once at load time,
// and nothing loaded .env before then -- Prisma does, but only later -- so
// those settings were silently ignored and uploads went to MinIO even with
// DOCUMENT_STORAGE=local. Must stay the first import in index.ts.
// Variables already set (Docker, the shell) win: loadEnvFile never overrides.
const file = path.resolve(process.cwd(), '.env');
if (fs.existsSync(file)) process.loadEnvFile(file);
