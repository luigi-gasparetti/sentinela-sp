import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { interpretarClassificacaoFinal } from '../etl/demas/classification.ts';
import { normalizarNotificacao } from '../etl/demas/normalizers.ts';
import type { Doenca } from '../etl/demas/types.ts';

type JsonRecord = Record<string, unknown>;

const ETL_EXPORTS = [
  { disease: 'chikungunya', relativePath: 'demas/chikungunya.json', source: 'DEMAS' },
  { disease: 'zika', relativePath: 'demas/zika.json', source: 'DEMAS' },
  { disease: 'dengue', relativePath: 'sinan/dengue.json', source: 'SINAN' },
] as const satisfies readonly {
  disease: Doenca;
  relativePath: string;
  source: string;
}[];

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function encodeWeek(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (
    !isRecord(value) ||
    !Number.isInteger(value.ano) ||
    !Number.isInteger(value.semana) ||
    Number(value.ano) < 1 ||
    Number(value.ano) > 9999 ||
    Number(value.semana) < 1 ||
    Number(value.semana) > 53
  ) {
    throw new Error('Notificação ETL contém semana epidemiológica inválida.');
  }

  return `${String(value.ano).padStart(4, '0')}${String(value.semana).padStart(2, '0')}`;
}

function encodeAge(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value) || !Number.isInteger(value.quantidade)) {
    throw new Error('Notificação ETL contém idade inválida.');
  }

  const units: Record<string, string> = {
    horas: '1',
    dias: '2',
    meses: '3',
    anos: '4',
  };
  const unit = typeof value.unidade === 'string' ? units[value.unidade] : undefined;
  const quantity = Number(value.quantidade);
  if (!unit || quantity < 0 || quantity > 999) {
    throw new Error('Notificação ETL contém unidade ou quantidade de idade inválida.');
  }

  return `${unit}${String(quantity).padStart(3, '0')}`;
}

export function etlNotificationToSourceRecord(value: unknown, disease: Doenca): JsonRecord {
  if (!isRecord(value) || value.doenca !== disease) {
    throw new Error(`Notificação ETL inválida para ${disease}.`);
  }

  const symptoms = value.sintomas;
  if (symptoms !== undefined && symptoms !== null && !isRecord(symptoms)) {
    throw new Error(`Notificação ETL de ${disease} contém sintomas inválidos.`);
  }

  const symptomFields = isRecord(symptoms) ? symptoms : {};
  for (const symptomValue of Object.values(symptomFields)) {
    if (symptomValue !== null && typeof symptomValue !== 'string') {
      throw new Error(`Notificação ETL de ${disease} contém código de sintoma inválido.`);
    }
  }

  return {
    nu_ano: value.anoNotificacao,
    ano_nasc: value.anoNascimento,
    dt_notific: value.dataNotificacao,
    dt_sin_pri: value.dataInicioSintomas,
    sem_pri: encodeWeek(value.semanaInicioSintomas),
    nu_idade_n: encodeAge(value.idade),
    id_mn_resi: value.municipioResidencia,
    id_municip: value.municipioNotificacao,
    id_unidade: value.cnes,
    classi_fin: value.classificacaoFinal,
    hospitaliz: value.hospitalizacao,
    ...symptomFields,
  };
}

export function confirmationFromClassification(disease: Doenca, value: unknown): boolean | null {
  if (value === null || value === undefined) return null;
  const code = String(value).trim();
  if (!code || ['nan', 'null', 'none'].includes(code.toLowerCase())) return null;

  const situation = interpretarClassificacaoFinal(
    normalizarNotificacao({ classi_fin: code }, disease),
  ).situacao;
  if (situation === 'confirmado') return true;
  if (situation === 'descartado') return false;
  return null;
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

async function readExport(directory: string, specification: (typeof ETL_EXPORTS)[number]) {
  const path = resolve(directory, specification.relativePath);
  const parsed: unknown = JSON.parse(await readFile(path, 'utf8'));
  if (
    !isRecord(parsed) ||
    !isRecord(parsed.metadados) ||
    !Array.isArray(parsed.notificacoes) ||
    !isRecord(parsed.qualidade)
  ) {
    throw new Error(`${path} não contém metadados, notificações e qualidade válidos.`);
  }

  const metadata = parsed.metadados;
  if (
    metadata.doenca !== specification.disease ||
    metadata.fonte !== specification.source ||
    metadata.municipioNotificacao !== '355030'
  ) {
    throw new Error(`${path} não corresponde à exportação esperada de ${specification.disease}.`);
  }

  return parsed.notificacoes.map((notification) =>
    etlNotificationToSourceRecord(notification, specification.disease),
  );
}

export async function readEtlNotifications(
  directory: string,
): Promise<Record<Doenca, JsonRecord[]> | null> {
  const available = await Promise.all(
    ETL_EXPORTS.map(async (specification) => ({
      specification,
      path: resolve(directory, specification.relativePath),
      exists: await exists(resolve(directory, specification.relativePath)),
    })),
  );
  const present = available.filter(({ exists: fileExists }) => fileExists);
  if (present.length === 0) return null;

  const missing = available.filter(({ exists: fileExists }) => !fileExists);
  if (missing.length > 0) {
    throw new Error(
      `Exportações ETL incompletas em ${directory}; faltam: ${missing.map(({ path }) => path).join(', ')}.`,
    );
  }

  const records: Record<Doenca, JsonRecord[]> = {
    dengue: [],
    chikungunya: [],
    zika: [],
  };
  for (const { specification } of available) {
    records[specification.disease] = await readExport(directory, specification);
  }
  return records;
}
