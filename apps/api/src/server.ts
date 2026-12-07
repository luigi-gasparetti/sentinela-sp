import { createApp } from './app.ts';
import { and, count, desc, eq, gte, inArray, isNotNull, lte } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import {
  arbovirusNotifications,
  healthFacilities,
  hospitalCapacitySnapshots,
} from './db/schema.ts';
import {
  buildAgeDistribution,
  buildEpidemicCurve,
  buildHospitalizationByAge,
} from './epidemiology/epidemicCurve.ts';
import { buildSymptomFrequency } from './epidemiology/symptomFrequency.ts';
import { buildRegisteredBedCapacity } from './facilities/bedCapacity.ts';
import { DOENCAS } from '@sentinela/shared';

/**
 * Monta a API com as consultas ao banco, sem abrir porta.
 * Usada pelo servidor local (index.ts) e pela função do Vercel (api/index.js).
 */
export function createDatabaseApp(databaseUrl: string | undefined) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL não definida. Configure o arquivo .env.');
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const db = drizzle({ client: pool });

  return createApp(
    async () => {
      const rows = await db
        .select({
          id: healthFacilities.id,
          type: healthFacilities.type,
          name: healthFacilities.name,
          neighborhood: healthFacilities.neighborhood,
          street: healthFacilities.street,
          streetNumber: healthFacilities.streetNumber,
          addressComplement: healthFacilities.addressComplement,
          postalCode: healthFacilities.postalCode,
          phoneNumber: healthFacilities.phoneNumber,
          latitude: healthFacilities.latitude,
          longitude: healthFacilities.longitude,
        })
        .from(healthFacilities)
        .where(
          and(
            eq(healthFacilities.stateCode, 'SP'),
            eq(healthFacilities.municipalityCode, '355030'),
          ),
        )
        .orderBy(healthFacilities.name);

      return rows.map((facility) => ({
        ...facility,
        latitude: facility.latitude === null ? null : Number(facility.latitude),
        longitude: facility.longitude === null ? null : Number(facility.longitude),
      }));
    },
    async () => {
      const rows = await db
        .select({
          disease: arbovirusNotifications.disease,
          epiYear: arbovirusNotifications.onsetEpiYear,
          epiWeek: arbovirusNotifications.onsetEpiWeek,
          total: count(),
        })
        .from(arbovirusNotifications)
        .where(
          and(
            eq(arbovirusNotifications.residenceMunicipalityCode, '355030'),
            inArray(arbovirusNotifications.disease, DOENCAS),
            isNotNull(arbovirusNotifications.onsetEpiYear),
            isNotNull(arbovirusNotifications.onsetEpiWeek),
            gte(arbovirusNotifications.onsetEpiYear, 1900),
            lte(arbovirusNotifications.onsetEpiYear, 2100),
            gte(arbovirusNotifications.onsetEpiWeek, 1),
            lte(arbovirusNotifications.onsetEpiWeek, 53),
          ),
        )
        .groupBy(
          arbovirusNotifications.disease,
          arbovirusNotifications.onsetEpiYear,
          arbovirusNotifications.onsetEpiWeek,
        )
        .orderBy(arbovirusNotifications.onsetEpiYear, arbovirusNotifications.onsetEpiWeek);

      const curve = buildEpidemicCurve(
        rows.flatMap((row) =>
          row.epiYear === null || row.epiWeek === null
            ? []
            : [
                {
                  disease: row.disease,
                  epiYear: row.epiYear,
                  epiWeek: row.epiWeek,
                  total: row.total,
                },
              ],
        ),
      );

      const latestWeek = curve.weeks[curve.weeks.length - 1];
      if (!latestWeek) {
        return {
          ...curve,
          ageGroups: buildAgeDistribution([]),
          hospitalizationByAge: buildHospitalizationByAge([]),
        };
      }

      const ageRows = await db
        .select({
          disease: arbovirusNotifications.disease,
          ageYears: arbovirusNotifications.ageYears,
          wasHospitalized: arbovirusNotifications.wasHospitalized,
          total: count(),
        })
        .from(arbovirusNotifications)
        .where(
          and(
            eq(arbovirusNotifications.residenceMunicipalityCode, '355030'),
            inArray(arbovirusNotifications.disease, DOENCAS),
            eq(arbovirusNotifications.onsetEpiYear, latestWeek.epiYear),
            gte(arbovirusNotifications.onsetEpiWeek, 1),
            lte(arbovirusNotifications.onsetEpiWeek, latestWeek.epiWeek),
            isNotNull(arbovirusNotifications.ageYears),
            gte(arbovirusNotifications.ageYears, 0),
            lte(arbovirusNotifications.ageYears, 120),
          ),
        )
        .groupBy(
          arbovirusNotifications.disease,
          arbovirusNotifications.ageYears,
          arbovirusNotifications.wasHospitalized,
        );

      return {
        ...curve,
        ageGroups: buildAgeDistribution(
          ageRows.flatMap((row) =>
            row.ageYears === null
              ? []
              : [{ disease: row.disease, ageYears: row.ageYears, total: row.total }],
          ),
        ),
        hospitalizationByAge: buildHospitalizationByAge(
          ageRows.flatMap((row) =>
            row.ageYears === null || row.wasHospitalized === null
              ? []
              : [
                  {
                    ageYears: row.ageYears,
                    wasHospitalized: row.wasHospitalized,
                    total: row.total,
                  },
                ],
          ),
        ),
      };
    },
    async () => {
      const rows = await db
        .select({
          facilityId: healthFacilities.id,
          observedAt: hospitalCapacitySnapshots.observedAt,
          generalBedsTotal: hospitalCapacitySnapshots.generalBedsTotal,
          intensiveCareBedsTotal: hospitalCapacitySnapshots.intensiveCareBedsTotal,
        })
        .from(hospitalCapacitySnapshots)
        .innerJoin(healthFacilities, eq(healthFacilities.id, hospitalCapacitySnapshots.facilityId))
        .where(
          and(
            eq(healthFacilities.type, 'hospital'),
            eq(healthFacilities.stateCode, 'SP'),
            eq(healthFacilities.municipalityCode, '355030'),
          ),
        )
        .orderBy(desc(hospitalCapacitySnapshots.observedAt));

      return buildRegisteredBedCapacity(rows);
    },
    async () => {
      const epiYear = new Date().getFullYear();
      const rows = await db
        .select({
          disease: arbovirusNotifications.disease,
          epiYear: arbovirusNotifications.onsetEpiYear,
          isConfirmed: arbovirusNotifications.isConfirmed,
          residenceMunicipalityCode: arbovirusNotifications.residenceMunicipalityCode,
          symptoms: arbovirusNotifications.symptoms,
        })
        .from(arbovirusNotifications)
        .where(
          and(
            eq(arbovirusNotifications.residenceMunicipalityCode, '355030'),
            inArray(arbovirusNotifications.disease, ['chikungunya', 'zika']),
            eq(arbovirusNotifications.onsetEpiYear, epiYear),
            eq(arbovirusNotifications.isConfirmed, true),
          ),
        );

      return buildSymptomFrequency(rows, epiYear);
    },
  );
}
