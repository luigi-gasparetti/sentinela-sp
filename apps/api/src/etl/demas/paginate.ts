import { DemasHttpClient, DemasPayloadError, type QueryParams } from './httpClient.ts';
import type { PageCheckpointStore } from './checkpoint.ts';

export { DemasHttpError, DemasPayloadError } from './httpClient.ts';
export const MAX_PAGE_SIZE = 100;

export type JsonRecord = Record<string, unknown>;

export interface PaginateOptions {
  params?: QueryParams;
  pageSize?: number;
  client?: DemasHttpClient;
  checkpointStore?: PageCheckpointStore;
  baseUrl?: string;
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  maxRetryDelayMs?: number;
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

function extractRecords(payload: unknown, collectionKey: string): JsonRecord[] {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new DemasPayloadError('Resposta inválida da API do DEMAS: o corpo não é um objeto.');
  }
  const records = (payload as Record<string, unknown>)[collectionKey];
  if (!Array.isArray(records)) {
    throw new DemasPayloadError(
      `Resposta inválida da API do DEMAS: "${collectionKey}" não é uma lista.`,
    );
  }
  return records.map((record, index) => {
    if (typeof record !== 'object' || record === null || Array.isArray(record)) {
      throw new DemasPayloadError(`Registro inválido na posição ${index} de "${collectionKey}".`);
    }
    return record as JsonRecord;
  });
}

function checkpointIdentity(
  path: string,
  collectionKey: string,
  pageSize: number,
  params: QueryParams,
  client: DemasHttpClient,
): string {
  return JSON.stringify({
    baseUrl: client.baseUrl,
    path,
    collectionKey,
    pageSize,
    params: Object.entries(params).sort(([left], [right]) => left.localeCompare(right)),
  });
}

/** Iterates a DEMAS collection and resumes from any successfully checkpointed page. */
export async function* paginate(
  path: string,
  collectionKey: string,
  options: PaginateOptions = {},
): AsyncGenerator<JsonRecord> {
  const pageSize = options.pageSize ?? MAX_PAGE_SIZE;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    throw new RangeError(`pageSize deve ser um inteiro entre 1 e ${MAX_PAGE_SIZE}.`);
  }

  const params = options.params ?? {};
  if ('limit' in params || 'offset' in params) {
    throw new RangeError('limit e offset sao reservados para a paginacao.');
  }

  const client =
    options.client ??
    new DemasHttpClient({
      baseUrl: options.baseUrl,
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      retryDelayMs: options.retryDelayMs,
      maxRetryDelayMs: options.maxRetryDelayMs,
      fetcher: options.fetcher,
      sleep: options.sleep,
    });

  const identity = checkpointIdentity(path, collectionKey, pageSize, params, client);
  const store = options.checkpointStore;
  let offset = 0;

  if (store) {
    const state = await store.load(identity);
    for await (const record of store.readRecords(identity, state.recordsBytes)) {
      yield record;
    }
    if (state.complete) return;
    offset = state.nextOffset;
  }

  for (;;) {
    const payload = await client.getJson<unknown>(path, {
      ...params,
      limit: pageSize,
      offset,
    });
    const records = extractRecords(payload, collectionKey);
    if (records.length > pageSize) {
      throw new DemasPayloadError(
        `DEMAS retornou mais de ${pageSize} registros para uma única página.`,
      );
    }

    const complete = records.length < pageSize;
    const nextOffset = offset + records.length;
    if (store) {
      await store.appendPage(identity, offset, records, nextOffset, complete);
    }
    yield* records;
    if (complete) return;
    offset = nextOffset;
  }
}
