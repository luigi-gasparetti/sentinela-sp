// Função do Vercel: serve a API Express em /api/*.
// O vercel.json reescreve /api/(.*) para cá; o Express recebe o caminho original.
// apps/api/dist/server.js é gerado no build (npm run build -w @sentinela/api).
import { createDatabaseApp } from '../apps/api/dist/server.js';

export default createDatabaseApp(process.env.DATABASE_URL);
