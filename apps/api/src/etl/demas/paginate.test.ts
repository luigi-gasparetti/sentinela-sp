import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { FileCheckpointStore } from './checkpoint.ts';
import { DemasHttpClient } from './httpClient.ts';
import { MAX_PAGE_SIZE, paginate, type JsonRecord } from './paginate.ts';

async function fixtureResponse(name: string): Promise<Response> {
  const body = await readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

async function collect(source: AsyncIterable<JsonRecord>): Promise<JsonRecord[]> {
  const result: JsonRecord[] = [];
  for await (const record of source) result.push(record);
  return result;
}

describe('paginate', () => {
  it('uses recorded pages and advances offsets by the returned record count', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(await fixtureResponse('ubs-page-full.json'))
      .mockResolvedValueOnce(await fixtureResponse('ubs-page-final.json'));
    const client = new DemasHttpClient({ fetcher, retries: 0 });

    const records = await collect(
      paginate('/assistencia-a-saude/unidade-basicas-de-saude', 'ubs', {
        pageSize: 2,
        client,
        params: { uf: 'SP' },
      }),
    );

    expect(records.map((record) => record.id)).toEqual(['ubs-001', 'ubs-002', 'ubs-003']);
    const urls = fetcher.mock.calls.map(([url]) => new URL(String(url)));
    expect(urls.map((url) => url.searchParams.get('offset'))).toEqual(['0', '2']);
    expect(urls.map((url) => url.searchParams.get('limit'))).toEqual(['2', '2']);
    expect(urls[0]?.searchParams.get('uf')).toBe('SP');
  });

  it('defaults to the API page limit and rejects larger pages', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(await fixtureResponse('ubs-page-final.json'));
    const client = new DemasHttpClient({ fetcher, retries: 0 });

    await collect(paginate('/units', 'ubs', { client }));

    expect(new URL(String(fetcher.mock.calls[0]?.[0])).searchParams.get('limit')).toBe('100');
    expect(MAX_PAGE_SIZE).toBe(100);
    await expect(collect(paginate('/units', 'ubs', { pageSize: 101, client }))).rejects.toThrow(
      RangeError,
    );
  });

  it('resumes from saved pages after an interrupted consumer', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'sentinela-demas-checkpoint-'));
    const checkpointStore = new FileCheckpointStore(directory);
    const path = '/assistencia-a-saude/unidade-basicas-de-saude';

    try {
      const firstFetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(await fixtureResponse('ubs-page-full.json'));
      const firstClient = new DemasHttpClient({ fetcher: firstFetcher, retries: 0 });
      const firstPage: JsonRecord[] = [];

      for await (const record of paginate(path, 'ubs', {
        pageSize: 2,
        client: firstClient,
        checkpointStore,
      })) {
        firstPage.push(record);
        break;
      }

      expect(firstPage.map((record) => record.id)).toEqual(['ubs-001']);

      const resumeFetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(await fixtureResponse('ubs-page-final.json'));
      const resumeClient = new DemasHttpClient({ fetcher: resumeFetcher, retries: 0 });
      const records = await collect(
        paginate(path, 'ubs', {
          pageSize: 2,
          client: resumeClient,
          checkpointStore,
        }),
      );

      expect(records.map((record) => record.id)).toEqual(['ubs-001', 'ubs-002', 'ubs-003']);
      expect(new URL(String(resumeFetcher.mock.calls[0]?.[0])).searchParams.get('offset')).toBe(
        '2',
      );

      const unusedFetcher = vi.fn<typeof fetch>();
      const cachedRecords = await collect(
        paginate(path, 'ubs', {
          pageSize: 2,
          client: new DemasHttpClient({ fetcher: unusedFetcher, retries: 0 }),
          checkpointStore,
        }),
      );
      expect(cachedRecords).toHaveLength(3);
      expect(unusedFetcher).not.toHaveBeenCalled();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
