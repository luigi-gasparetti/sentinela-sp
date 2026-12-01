import { DemasHttpClient, DemasPayloadError } from '../etl/demas/httpClient.ts';
import type { JsonRecord } from '../etl/demas/paginate.ts';
import { facilityFromUbs, selectCurrentHospitals } from '../etl/facilities/transform.ts';

type Params = Record<string, string | number>;
type Page = (path: string, key: string, params: Params) => Promise<JsonRecord[]>;

export function createPageClient(signal: AbortSignal): Page {
  const client = new DemasHttpClient({
    timeoutMs: 15_000,
    retries: 0,
    fetcher: (url, init) =>
      fetch(url, { ...init, signal: AbortSignal.any([signal, init!.signal!]) }),
  });
  return async (path, key, params) => {
    const body = await client.getJson<unknown>(path, params);
    if (typeof body !== 'object' || body === null || !(key in body)) {
      throw new DemasPayloadError(`Resposta sem coleção ${key}.`);
    }
    const records = (body as Record<string, unknown>)[key];
    if (
      !Array.isArray(records) ||
      records.some((item) => typeof item !== 'object' || item === null || Array.isArray(item))
    ) {
      throw new DemasPayloadError(`Coleção ${key} inválida.`);
    }
    return records as JsonRecord[];
  };
}

export async function collectSample(page: Page, year: number) {
  const hospitalPath = '/assistencia-a-saude/hospitais-e-leitos';
  const ubsPath = '/assistencia-a-saude/unidade-basicas-de-saude';
  const notifications = async (path: string, key: string) => {
    const records = await page(path, key, {
      id_municip: '355030',
      nu_ano: year,
      limit: 100,
      offset: 0,
    });
    return records.filter(
      (record) => String(record.id_municip) === '355030' && String(record.nu_ano) === String(year),
    );
  };

  const [chikungunya, zika] = await Promise.all([
    notifications('/arboviroses/chikungunya', 'chikungunya'),
    notifications('/arboviroses/zikavirus', 'zikavirus'),
  ]);
  const ubsPages: JsonRecord[][] = [];
  for (let start = 0; start < 40; start += 5) {
    ubsPages.push(
      ...(await Promise.all(
        Array.from({ length: 5 }, (_, index) =>
          page(ubsPath, 'ubs', { limit: 100, offset: (start + index) * 100 }),
        ),
      )),
    );
  }
  const ubs = ubsPages.flat().flatMap((record) => {
    const facility = facilityFromUbs(record);
    return facility ? [facility] : [];
  });
  const primaryCare = [...new Map(ubs.map((facility) => [facility.cnes, facility])).values()];

  // Find the final SP page instead of assuming a fixed offset in a growing dataset.
  let low = 0;
  let high = 1;
  const hospitalPage = (index: number) =>
    page(hospitalPath, 'hospitais_leitos', { uf: 'SP', limit: 100, offset: index * 100 });
  while ((await hospitalPage(high)).length > 0) {
    low = high;
    high *= 2;
    if (high > 65536) throw new Error('Não foi possível localizar o final dos hospitais.');
  }
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if ((await hospitalPage(middle)).length > 0) low = middle;
    else high = middle;
  }
  const hospitalPages = await Promise.all(
    Array.from({ length: Math.min(low + 1, 10) }, (_, index) => hospitalPage(low - index)),
  );
  const hospitalRecords = hospitalPages
    .reverse()
    .flat()
    .filter((record) => String(record.codigo_ibge_do_municipio) === '355030');
  const types = [
    ...new Set(hospitalRecords.map((record) => Number(record.codigo_do_tipo_da_unidade))),
  ]
    .filter((type) => Number.isInteger(type) && type > 0)
    .slice(0, 8);
  const locations: JsonRecord[] = [];
  for (const type of types) {
    const pages = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        page('/cnes/estabelecimentos', 'estabelecimentos', {
          codigo_municipio: '355030',
          codigo_uf: '35',
          codigo_tipo_unidade: type,
          limit: 20,
          offset: index * 20,
        }),
      ),
    );
    locations.push(
      ...pages.flat().filter((record) => String(record.codigo_municipio) === '355030'),
    );
  }
  const hospitals = selectCurrentHospitals(hospitalRecords, locations);
  if (
    !primaryCare.length ||
    !hospitals.length ||
    !chikungunya.length ||
    !zika.length ||
    !locations.length
  ) {
    throw new Error('Uma fonte não retornou dados suficientes para a demonstração.');
  }
  return { primaryCare, hospitals, chikungunya, zika };
}
