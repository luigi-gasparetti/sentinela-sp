import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { loadFacilitiesInTransaction } from '../etl/facilities/load.ts';
import { replaceNotificationsInTransaction } from '../db/refreshNotifications.ts';
import { collectSample, createPageClient } from './sample.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../');
const api = resolve(root, 'apps/api');
const databaseUrl = 'postgresql://sentinela_demo:sentinela_demo@127.0.0.1:55432/sentinela_demo';
const run = promisify(execFile);
const controller = new AbortController();
const signal = AbortSignal.any([AbortSignal.timeout(540_000), controller.signal]);

async function main() {
  const year = Number(process.env.DEMO_ANO ?? new Date().getFullYear());
  if (!Number.isInteger(year) || year < 2000 || year > 2099) {
    throw new Error('DEMO_ANO deve ser um ano entre 2000 e 2099.');
  }
  const python =
    process.env.PYTHON ??
    resolve(
      root,
      '.venv-sinan',
      ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']),
    );
  const options = { cwd: root, signal, maxBuffer: 8 * 1024 * 1024 };

  console.log(`Preparando amostra de ${year} em banco de demonstração separado...`);
  const docker = process.platform === 'win32' ? 'docker.exe' : 'docker';
  const compose = ['compose', '-p', 'sentinela-sp-demo', '-f', 'compose.demo.yaml'];
  await run(docker, [...compose, 'up', '-d', '--wait', 'db-demo'], options);
  await run(
    process.execPath,
    [resolve(root, 'node_modules/drizzle-kit/bin.cjs'), 'push', '--config', 'drizzle.config.ts'],
    {
      ...options,
      cwd: api,
      env: { ...process.env, DATABASE_URL: databaseUrl },
    },
  );

  console.log('Baixando uma amostra SINAN e consultando as fontes DEMAS/CNES...');
  const sinan = async () => {
    await run(
      python,
      [resolve(api, 'scripts/baixar-sinan.py'), '--anos', String(year), '--usar-cache'],
      options,
    );
    const file = resolve(root, 'data/raw/sinan', `DENGBR${String(year).slice(-2)}.parquet`);
    const { stdout } = await run(
      python,
      [resolve(api, 'scripts/ler-sinan.py'), '--limite', '100', '--residencia', '355030', file],
      options,
    );
    const records: unknown = JSON.parse(stdout);
    if (
      !Array.isArray(records) ||
      records.length === 0 ||
      records.some(
        (record) => typeof record !== 'object' || record === null || Array.isArray(record),
      )
    )
      throw new Error('O SINAN não retornou notificações para a amostra.');
    return records as Record<string, unknown>[];
  };
  const sampleTask = collectSample(createPageClient(signal), year);
  const sinanTask = sinan();
  let sample: Awaited<typeof sampleTask>;
  let dengue: Awaited<typeof sinanTask>;
  try {
    [sample, dengue] = await Promise.all([sampleTask, sinanTask]);
  } catch (error) {
    controller.abort();
    await Promise.allSettled([sampleTask, sinanTask]);
    throw error;
  }
  if (signal.aborted) throw new Error('Prazo de demonstração excedido.');

  const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 10_000 });
  try {
    const db = drizzle({ client: pool });
    await db.transaction(async (tx) => {
      await tx.execute("SET LOCAL statement_timeout = '30s'");
      if (signal.aborted) throw new Error('Prazo de demonstração excedido.');
      await loadFacilitiesInTransaction(tx, sample.primaryCare, sample.hospitals);
      if (signal.aborted) throw new Error('Prazo de demonstração excedido.');
      await replaceNotificationsInTransaction(tx, {
        dengue,
        chikungunya: sample.chikungunya,
        zika: sample.zika,
      });
      if (signal.aborted) throw new Error('Prazo de demonstração excedido.');
    });
  } finally {
    await pool.end();
  }
  const mapped = sample.hospitals.filter(
    ({ facility }) => facility.latitude && facility.longitude,
  ).length;
  console.log(
    `Amostra pronta: ${dengue.length} dengue, ${sample.chikungunya.length} chikungunya, ${sample.zika.length} zika; ${sample.primaryCare.length} UBS e ${sample.hospitals.length} hospitais (${mapped} com coordenadas).`,
  );
}

main().catch((error: unknown) => {
  console.error(
    'Falha ao preparar demonstração:',
    error instanceof Error ? error.message : String(error),
  );
  process.exitCode = 1;
});
