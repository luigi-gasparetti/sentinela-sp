import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { fileURLToPath } from 'node:url';
import type { NewHealthFacility } from '../../db/schema.ts';
import { FileCheckpointStore } from '../demas/checkpoint.ts';
import { paginate, type JsonRecord } from '../demas/paginate.ts';
import { loadFacilities } from './load.ts';
import { facilityFromUbs, SAO_PAULO_IBGE, selectCurrentHospitals } from './transform.ts';

/** Lê a fonte inteira, guardando só os registros que passam no filtro. */
async function collect(
  source: AsyncIterable<JsonRecord>,
  keep: (record: JsonRecord) => boolean,
  label: string,
): Promise<JsonRecord[]> {
  const kept: JsonRecord[] = [];
  let read = 0;
  for await (const record of source) {
    if (keep(record)) kept.push(record);
    if (++read % 20_000 === 0) console.log(`${label}: ${read} registros lidos`);
  }
  return kept;
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL não definida. Copie o .env.example para .env.');
  }

  const checkpointStore = new FileCheckpointStore(
    fileURLToPath(new URL('../../../../../data/checkpoints/demas/facilities', import.meta.url)),
  );

  // A API ignora filtros de município nas UBS: percorre o país e filtra aqui.
  const primaryCare: NewHealthFacility[] = [];
  for await (const record of paginate('/assistencia-a-saude/unidade-basicas-de-saude', 'ubs', {
    checkpointStore,
  })) {
    const facility = facilityFromUbs(record);
    if (facility) primaryCare.push(facility);
  }
  console.log(`UBS no município: ${primaryCare.length}`);

  const hospitalRecords = await collect(
    paginate('/assistencia-a-saude/hospitais-e-leitos', 'hospitais_leitos', {
      params: { uf: 'SP' },
      checkpointStore,
    }),
    // Só as linhas recentes do município interessam (ver selectCurrentHospitals).
    (record) => String(record.codigo_ibge_do_municipio) === SAO_PAULO_IBGE,
    'Hospitais (SP)',
  );
  const hospitalTypeCodes = [
    ...new Set(
      hospitalRecords
        .map((record) => Number(record.codigo_do_tipo_da_unidade))
        .filter((code) => Number.isInteger(code) && code > 0),
    ),
  ];
  const hospitalLocationRecords: JsonRecord[] = [];
  for (const typeCode of hospitalTypeCodes) {
    const records = await collect(
      paginate('/cnes/estabelecimentos', 'estabelecimentos', {
        params: {
          codigo_municipio: SAO_PAULO_IBGE,
          codigo_uf: '35',
          codigo_tipo_unidade: String(typeCode),
        },
        pageSize: 20,
        checkpointStore,
      }),
      (record) =>
        String(record.codigo_municipio) === SAO_PAULO_IBGE &&
        Number(record.codigo_tipo_unidade) === typeCode,
      `Coordenadas CNES tipo ${typeCode}`,
    );
    hospitalLocationRecords.push(...records);
  }

  const hospitals = selectCurrentHospitals(hospitalRecords, hospitalLocationRecords);
  const hospitalsWithCoordinates = hospitals.filter(
    ({ facility }) => facility.latitude !== null && facility.longitude !== null,
  ).length;
  console.log(
    `Hospitais atuais no município: ${hospitals.length} (${hospitalsWithCoordinates} com coordenadas)`,
  );

  // Uma resposta vazia indica problema na fonte; carregá-la apagaria os dados atuais.
  if (primaryCare.length === 0 || hospitals.length === 0) {
    throw new Error('A fonte não devolveu UBS ou hospitais do município. Carga abortada.');
  }
  if (hospitalsWithCoordinates === 0) {
    throw new Error('A fonte CNES não devolveu coordenadas para nenhum hospital. Carga abortada.');
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const result = await loadFacilities(drizzle({ client: pool }), primaryCare, hospitals);
    await checkpointStore.clearAll();
    console.log(
      `Carga concluída: ${result.primaryCare} UBS (${result.removedPrimaryCare} removidas) e ${result.hospitals} hospitais.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error('Falha no ETL de estabelecimentos:', error);
  process.exitCode = 1;
});
