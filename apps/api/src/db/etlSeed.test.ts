import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { confirmationFromClassification, readEtlNotifications } from './etlSeed.ts';
import { notificationFromRecord } from './seed.ts';

let directory: string;

const exportSpecifications = [
  { disease: 'chikungunya', path: 'demas/chikungunya.json', source: 'DEMAS' },
  { disease: 'zika', path: 'demas/zika.json', source: 'DEMAS' },
  { disease: 'dengue', path: 'sinan/dengue.json', source: 'SINAN' },
] as const;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'sentinela-etl-'));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function writeExport(
  specification: (typeof exportSpecifications)[number],
  metadataDisease = specification.disease,
): Promise<void> {
  const path = resolve(directory, specification.path);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(
    path,
    JSON.stringify({
      metadados: {
        doenca: metadataDisease,
        municipioNotificacao: '355030',
        fonte: specification.source,
        dataReferencia: '2026-11-30',
      },
      notificacoes: [
        {
          doenca: specification.disease,
          anoNotificacao: 2026,
          anoNascimento: 2000,
          dataNotificacao: '2026-05-10',
          dataInicioSintomas: '2026-05-03',
          semanaInicioSintomas: { ano: 2026, semana: 18 },
          idade: { unidade: 'anos', quantidade: 26 },
          municipioNotificacao: '355030',
          municipioResidencia: '355030',
          cnes: '0123456',
          classificacaoFinal:
            specification.disease === 'chikungunya'
              ? '13'
              : specification.disease === 'zika'
                ? '1'
                : '10',
          hospitalizacao: '1',
          ...(specification.disease === 'zika'
            ? {}
            : {
                sintomas: {
                  febre: '1',
                  mialgia: '2',
                  cefaleia: '2',
                  exantema: '2',
                  vomito: '2',
                  nausea: '2',
                  dor_costas: '2',
                  conjuntvit: '2',
                  artrite: '2',
                  artralgia: '2',
                },
              }),
        },
      ],
      qualidade: { total: 1, semProblemas: 1, comAvisos: 0, comErros: 0, problemas: [] },
    }),
    'utf8',
  );
}

describe('ETL database seed adapter', () => {
  it('uses the disease-specific ETL classification rules', () => {
    expect(confirmationFromClassification('dengue', '10')).toBe(true);
    expect(confirmationFromClassification('dengue', '5')).toBe(false);
    expect(confirmationFromClassification('chikungunya', '13')).toBe(true);
    expect(confirmationFromClassification('chikungunya', '5')).toBe(false);
    expect(confirmationFromClassification('zika', '1')).toBe(true);
    expect(confirmationFromClassification('zika', '2')).toBe(false);
    expect(confirmationFromClassification('zika', '8')).toBeNull();
  });

  it('returns null when no ETL exports exist', async () => {
    await expect(readEtlNotifications(directory)).resolves.toBeNull();
  });

  it('loads all normalized exports and maps them to source-record fields', async () => {
    await Promise.all(exportSpecifications.map((specification) => writeExport(specification)));

    const records = await readEtlNotifications(directory);
    expect(records?.chikungunya[0]).toMatchObject({
      nu_ano: 2026,
      dt_notific: '2026-05-10',
      dt_sin_pri: '2026-05-03',
      sem_pri: '202618',
      nu_idade_n: '4026',
      id_municip: '355030',
      id_mn_resi: '355030',
      id_unidade: '0123456',
      classi_fin: '13',
      hospitaliz: '1',
      febre: '1',
      mialgia: '2',
    });
    expect(records?.dengue[0]).toMatchObject({ classi_fin: '10' });
    expect(records?.zika[0]).toMatchObject({ classi_fin: '1' });
  });

  it('maps normalized notifications to database rows without inventing absent symptoms', async () => {
    await Promise.all(exportSpecifications.map((specification) => writeExport(specification)));
    const records = await readEtlNotifications(directory);
    const chikungunya = records?.chikungunya[0];
    const zika = records?.zika[0];
    expect(chikungunya).toBeDefined();
    expect(zika).toBeDefined();
    if (!chikungunya || !zika) throw new Error('Expected normalized disease notifications.');

    expect(
      notificationFromRecord('chikungunya', chikungunya, new Map([['0123456', 42]])),
    ).toMatchObject({
      disease: 'chikungunya',
      notifiedAt: '2026-05-10',
      symptomOnsetAt: '2026-05-03',
      onsetEpiYear: 2026,
      onsetEpiWeek: 18,
      ageYears: 26,
      residenceMunicipalityCode: '355030',
      notifyingMunicipalityCode: '355030',
      reportingFacilityCnes: '0123456',
      reportingFacilityId: 42,
      isConfirmed: true,
      wasHospitalized: true,
      symptoms: expect.objectContaining({
        fever: 'present',
        myalgia: 'absent',
        retro_orbital_pain: 'unknown',
        diarrhea: 'unknown',
        prostration: 'unknown',
      }),
    });
    expect(notificationFromRecord('zika', zika, new Map())).toMatchObject({
      isConfirmed: true,
      symptoms: { fever: 'unknown', headache: 'unknown' },
    });
  });

  it('rejects incomplete or mismatched ETL exports', async () => {
    await writeExport(exportSpecifications[0]);
    await expect(readEtlNotifications(directory)).rejects.toThrow(/incompletas/);

    await Promise.all(
      exportSpecifications.slice(1).map((specification) => writeExport(specification)),
    );
    await writeExport(exportSpecifications[0], 'zika');
    await expect(readEtlNotifications(directory)).rejects.toThrow(/não corresponde à exportação/);
  });
});
