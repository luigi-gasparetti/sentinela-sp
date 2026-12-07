import { createDatabaseApp } from './server.ts';

const port = Number(process.env.PORT ?? 3000);

createDatabaseApp(process.env.DATABASE_URL).listen(port, () => {
  console.log(`API em http://localhost:${port}`);
});
