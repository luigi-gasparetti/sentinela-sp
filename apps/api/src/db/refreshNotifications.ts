import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Doenca } from '@sentinela/shared';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { readEtlNotifications } from './etlSeed.ts';
import { notificationFromRecord } from './seed.ts';
import { arbovirusNotifications, healthFacilities } from './schema.ts';

type Records = Record<Doenca, Record<string, unknown>[]>;
type NotificationTransaction = Pick<NodePgDatabase, 'select' | 'delete' | 'insert'>;
const diseases = ['dengue', 'chikungunya', 'zika'] as const;

export function validateReplacement(records: Records, existingDiseases: readonly Doenca[]): void {
  if (diseases.every((disease) => records[disease].length === 0)) {
    throw new Error('Todas as exportações estão vazias; nenhuma notificação foi alterada.');
  }
  for (const disease of existingDiseases) {
    if (records[disease].length === 0) {
      throw new Error(
        `A exportação de ${disease} está vazia; as notificações existentes foram preservadas.`,
      );
    }
  }
}

export async function replaceNotificationsInTransaction(
  tx: NotificationTransaction,
  records: Records,
): Promise<number> {
  const existing = await tx
    .select({ disease: arbovirusNotifications.disease })
    .from(arbovirusNotifications)
    .groupBy(arbovirusNotifications.disease);
  validateReplacement(
    records,
    existing.map(({ disease }) => disease),
  );

  const facilities = await tx
    .select({ id: healthFacilities.id, cnes: healthFacilities.cnes })
    .from(healthFacilities);
  const facilityIds = new Map(
    facilities.flatMap(({ id, cnes }) => (cnes ? [[cnes, id] as const] : [])),
  );
  const notifications = diseases.flatMap((disease) =>
    records[disease].map((record) => notificationFromRecord(disease, record, facilityIds)),
  );

  await tx.delete(arbovirusNotifications);
  for (let index = 0; index < notifications.length; index += 1000) {
    await tx.insert(arbovirusNotifications).values(notifications.slice(index, index + 1000));
  }
  return notifications.length;
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL não definida. Copie .env.example para .env.');
  }
  const directory = fileURLToPath(new URL('../../../../data/processed', import.meta.url));
  const records = await readEtlNotifications(directory);
  if (!records) {
    throw new Error(`Nenhuma exportação ETL foi encontrada em ${directory}.`);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const db = drizzle({ client: pool });
    const count = await db.transaction((tx) => replaceNotificationsInTransaction(tx, records));
    console.log(`Carga concluída: ${count} notificações de ${directory}.`);
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error('Falha ao atualizar notificações:', error);
    process.exitCode = 1;
  });
}
