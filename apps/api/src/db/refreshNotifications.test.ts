import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { replaceNotificationsInTransaction, validateReplacement } from './refreshNotifications.ts';
import { arbovirusNotifications, healthFacilities, hospitalCapacitySnapshots } from './schema.ts';

const records = {
  dengue: [{ id_unidade: '1234567', dt_notific: '2026-01-01' }],
  chikungunya: [{ dt_notific: '2026-01-02' }],
  zika: [{ dt_notific: '2026-01-03' }],
};

describe('notification snapshot validation', () => {
  it('rejects a completely empty snapshot and an empty disease that already has data', () => {
    expect(() => validateReplacement({ dengue: [], chikungunya: [], zika: [] }, [])).toThrow(
      /Todas as exportações/,
    );
    expect(() => validateReplacement({ ...records, dengue: [] }, ['dengue'])).toThrow(/dengue/);
    expect(() => validateReplacement({ ...records, zika: [] }, ['dengue'])).not.toThrow();
  });
});

try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  // The environment may already provide DATABASE_URL.
}
const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)('notification snapshot database import', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

  beforeAll(() => {
    pool = new Pool({ connectionString: databaseUrl });
    db = drizzle({ client: pool });
  });
  afterAll(async () => pool.end());

  async function withRollback(run: (tx: Transaction) => Promise<void>): Promise<void> {
    const rollback = Symbol('rollback');
    let failure: unknown;
    try {
      await db.transaction(async (tx) => {
        try {
          await run(tx);
        } catch (error) {
          failure = error;
        }
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    if (failure !== undefined) throw failure;
  }

  it('replaces notifications idempotently and preserves facilities and bed data', async () => {
    await withRollback(async (tx) => {
      await tx.delete(arbovirusNotifications);
      await tx.delete(hospitalCapacitySnapshots);
      await tx.delete(healthFacilities);
      const [facility] = await tx
        .insert(healthFacilities)
        .values({ type: 'primary_care', name: 'UBS', cnes: '1234567' })
        .returning();
      const [hospital] = await tx
        .insert(healthFacilities)
        .values({ type: 'hospital', name: 'Hospital' })
        .returning();
      await tx
        .insert(hospitalCapacitySnapshots)
        .values({ facilityId: hospital!.id, generalBedsTotal: 7 });
      await tx.insert(arbovirusNotifications).values({ disease: 'dengue' });

      expect(await replaceNotificationsInTransaction(tx, records)).toBe(3);
      expect(await replaceNotificationsInTransaction(tx, records)).toBe(3);

      const rows = await tx.select().from(arbovirusNotifications);
      expect(rows).toHaveLength(3);
      expect(rows.find((row) => row.disease === 'dengue')).toMatchObject({
        reportingFacilityCnes: '1234567',
        reportingFacilityId: facility!.id,
      });
      expect(await tx.select().from(healthFacilities)).toHaveLength(2);
      const beds = await tx.select().from(hospitalCapacitySnapshots);
      expect(beds).toHaveLength(1);
      expect(beds[0]!.generalBedsTotal).toBe(7);
    });
  });

  it('does not delete existing records when a disease export is empty', async () => {
    await withRollback(async (tx) => {
      await tx.delete(arbovirusNotifications);
      const [old] = await tx
        .insert(arbovirusNotifications)
        .values({ disease: 'dengue' })
        .returning();
      await expect(
        replaceNotificationsInTransaction(tx, { ...records, dengue: [] }),
      ).rejects.toThrow(/dengue/);
      expect(
        await tx
          .select()
          .from(arbovirusNotifications)
          .where(eq(arbovirusNotifications.id, old!.id)),
      ).toHaveLength(1);
    });
  });

  it('rolls back deletion when inserting a replacement fails', async () => {
    await withRollback(async (tx) => {
      await tx.delete(arbovirusNotifications);
      const [old] = await tx
        .insert(arbovirusNotifications)
        .values({ disease: 'dengue' })
        .returning();
      await expect(
        tx.transaction((nested) =>
          replaceNotificationsInTransaction(nested, {
            ...records,
            dengue: [{ id_unidade: '12345678901234567890' }],
          }),
        ),
      ).rejects.toThrow();
      expect(
        await tx
          .select()
          .from(arbovirusNotifications)
          .where(eq(arbovirusNotifications.id, old!.id)),
      ).toHaveLength(1);
    });
  });
});
