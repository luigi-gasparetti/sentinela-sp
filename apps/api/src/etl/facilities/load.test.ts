import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  arbovirusNotifications,
  healthFacilities,
  hospitalCapacitySnapshots,
  type NewHealthFacility,
} from '../../db/schema.ts';
import { loadFacilitiesInTransaction } from './load.ts';
import type { HospitalWithCapacity } from './transform.ts';

// Localmente, lê o .env da raiz. No CI, DATABASE_URL vem do próprio workflow.
try {
  process.loadEnvFile(new URL('../../../../../.env', import.meta.url));
} catch {
  // Sem .env: segue com as variáveis de ambiente que já existirem.
}

const databaseUrl = process.env.DATABASE_URL;

function ubs(cnes: string, name = `UBS ${cnes}`): NewHealthFacility {
  return { cnes, type: 'primary_care', name, municipalityCode: '355030' };
}

function hospital(name: string, generalBedsTotal: number): HospitalWithCapacity {
  return {
    facility: { cnes: null, type: 'hospital', name, municipalityCode: '355030' },
    capacity: {
      generalBedsTotal,
      generalBedsSus: null,
      intensiveCareBedsTotal: null,
      intensiveCareBedsSus: null,
    },
  };
}

// Precisa de um PostgreSQL com o schema sincronizado. Sem DATABASE_URL, é pulado.
describe.skipIf(!databaseUrl)('loadFacilities', () => {
  let pool: Pool;
  let db: NodePgDatabase;
  type TestTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

  beforeAll(() => {
    pool = new Pool({ connectionString: databaseUrl });
    db = drizzle({ client: pool });
  });

  afterAll(async () => {
    await pool.end();
  });

  async function withRollback(run: (tx: TestTransaction) => Promise<void>): Promise<void> {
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

  it('grava UBS, hospitais e os leitos de cada hospital', async () => {
    await withRollback(async (tx) => {
      const result = await loadFacilitiesInTransaction(
        tx,
        [ubs('9999998'), ubs('9999999')],
        [hospital('Hospital A', 120), hospital('Hospital B', 40)],
      );

      expect(result).toMatchObject({ primaryCare: 2, hospitals: 2 });
      const snapshots = await tx
        .select({ name: healthFacilities.name, beds: hospitalCapacitySnapshots.generalBedsTotal })
        .from(hospitalCapacitySnapshots)
        .innerJoin(healthFacilities, eq(healthFacilities.id, hospitalCapacitySnapshots.facilityId))
        .orderBy(healthFacilities.name);
      expect(snapshots).toEqual([
        { name: 'Hospital A', beds: 120 },
        { name: 'Hospital B', beds: 40 },
      ]);
    });
  });

  it('atualiza UBS pelo CNES mantendo o id e o vínculo das notificações', async () => {
    await withRollback(async (tx) => {
      await loadFacilitiesInTransaction(tx, [ubs('9999998', 'Nome antigo')], []);
      const [before] = await tx
        .select()
        .from(healthFacilities)
        .where(eq(healthFacilities.cnes, '9999998'));
      const [createdNotification] = await tx
        .insert(arbovirusNotifications)
        .values({ disease: 'dengue', reportingFacilityId: before!.id })
        .returning({ id: arbovirusNotifications.id });

      await loadFacilitiesInTransaction(tx, [ubs('9999998', 'Nome novo')], []);

      const [after] = await tx
        .select()
        .from(healthFacilities)
        .where(eq(healthFacilities.cnes, '9999998'));
      expect(after).toMatchObject({ id: before!.id, name: 'Nome novo' });
      const [notification] = await tx
        .select()
        .from(arbovirusNotifications)
        .where(eq(arbovirusNotifications.id, createdNotification!.id));
      expect(notification!.reportingFacilityId).toBe(before!.id);
    });
  });

  it('remove UBS que saíram da fonte', async () => {
    await withRollback(async (tx) => {
      await loadFacilitiesInTransaction(tx, [ubs('9999998'), ubs('9999999')], []);

      const result = await loadFacilitiesInTransaction(tx, [ubs('9999999')], []);

      expect(result.removedPrimaryCare).toBe(1);
      const rows = await tx.select({ cnes: healthFacilities.cnes }).from(healthFacilities);
      expect(rows).toEqual([{ cnes: '9999999' }]);
    });
  });

  it('substitui os hospitais e os leitos a cada carga', async () => {
    await withRollback(async (tx) => {
      await loadFacilitiesInTransaction(
        tx,
        [],
        [hospital('Hospital A', 100), hospital('Hospital B', 50)],
      );

      await loadFacilitiesInTransaction(tx, [], [hospital('Hospital A', 110)]);

      const hospitals = await tx
        .select({ name: healthFacilities.name })
        .from(healthFacilities)
        .where(eq(healthFacilities.type, 'hospital'));
      expect(hospitals).toEqual([{ name: 'Hospital A' }]);
      const snapshots = await tx.select().from(hospitalCapacitySnapshots);
      expect(snapshots).toHaveLength(1);
      expect(snapshots[0]!.generalBedsTotal).toBe(110);
    });
  });
});
