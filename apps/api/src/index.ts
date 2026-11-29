import { createApp } from './app.ts';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { healthFacilities } from './db/schema.ts';

const port = Number(process.env.PORT ?? 3000);
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL não definida. Configure o arquivo .env.');
}

const pool = new Pool({ connectionString: databaseUrl });
const db = drizzle({ client: pool });

createApp(async () => {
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
      and(eq(healthFacilities.stateCode, 'SP'), eq(healthFacilities.municipalityCode, '355030')),
    )
    .orderBy(healthFacilities.name);

  return rows.map((facility) => ({
    ...facility,
    latitude: facility.latitude === null ? null : Number(facility.latitude),
    longitude: facility.longitude === null ? null : Number(facility.longitude),
  }));
}).listen(port, () => {
  console.log(`API em http://localhost:${port}`);
});
