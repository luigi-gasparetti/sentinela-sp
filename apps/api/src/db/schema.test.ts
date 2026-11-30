import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  arbovirusNotifications,
  healthFacilities,
  weeklyCaseCounts,
  weeklyCaseCountsByFacility,
} from './schema.ts';

// Localmente, lê o .env da raiz. No CI, DATABASE_URL vem do próprio workflow.
try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  // Sem .env: segue com as variáveis de ambiente que já existirem.
}

const databaseUrl = process.env.DATABASE_URL;

// Estes testes precisam do schema sincronizado (npm run db:push -w @sentinela/api).
// Cada caso roda em uma transação que é revertida ao final.
describe.skipIf(!databaseUrl)('schema do banco', () => {
  let pool: Pool;
  let client: PoolClient;
  let db: NodePgDatabase;

  beforeAll(() => {
    pool = new Pool({ connectionString: databaseUrl });
    db = drizzle({ client: pool });
  });

  afterAll(async () => {
    await pool.end();
  });

  beforeEach(async () => {
    client = await pool.connect();
    await client.query('BEGIN');
    db = drizzle({ client });
  });

  afterEach(async () => {
    await client.query('ROLLBACK');
    client.release();
  });

  it('grava uma notificação ligada ao estabelecimento que a registrou', async () => {
    const [facility] = await db
      .insert(healthFacilities)
      .values({ type: 'primary_care', name: 'UBS Teste' })
      .returning({ id: healthFacilities.id });

    await db.insert(arbovirusNotifications).values({
      disease: 'dengue',
      onsetEpiYear: 2026,
      onsetEpiWeek: 18,
      reportingFacilityId: facility!.id,
    });

    const rows = await db
      .select()
      .from(arbovirusNotifications)
      .where(eq(arbovirusNotifications.reportingFacilityId, facility!.id));

    expect(rows).toHaveLength(1);
    expect(rows[0]!.disease).toBe('dengue');
    expect(rows[0]!.symptoms).toEqual({});
  });

  it('mantém a notificação quando o estabelecimento é apagado', async () => {
    const [facility] = await db
      .insert(healthFacilities)
      .values({ type: 'hospital', name: 'Hospital Teste' })
      .returning({ id: healthFacilities.id });
    const [createdNotification] = await db
      .insert(arbovirusNotifications)
      .values({ disease: 'zika', reportingFacilityId: facility!.id })
      .returning({ id: arbovirusNotifications.id });

    await db.delete(healthFacilities).where(eq(healthFacilities.id, facility!.id));

    const [notification] = await db
      .select()
      .from(arbovirusNotifications)
      .where(eq(arbovirusNotifications.id, createdNotification!.id));
    expect(notification!.reportingFacilityId).toBeNull();
  });

  it('não aceita dois totais para a mesma doença e semana', async () => {
    const week = { disease: 'chikungunya' as const, epiYear: 9999, epiWeek: 53 };
    await db.insert(weeklyCaseCounts).values({ ...week, total: 25 });

    await expect(db.insert(weeklyCaseCounts).values({ ...week, total: 30 })).rejects.toThrow();
  });

  it('trata notificações sem CNES como um único grupo por semana', async () => {
    const week = { disease: 'dengue' as const, epiYear: 9999, epiWeek: 53 };
    await db.insert(weeklyCaseCountsByFacility).values({ ...week, facilityCnes: null, total: 3 });

    await expect(
      db.insert(weeklyCaseCountsByFacility).values({ ...week, facilityCnes: null, total: 4 }),
    ).rejects.toThrow();
  });
});
