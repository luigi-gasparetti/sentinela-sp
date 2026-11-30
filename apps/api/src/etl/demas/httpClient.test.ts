import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { DemasHttpClient, DemasHttpError, DemasPayloadError } from './httpClient.ts';

async function fixtureResponse(name: string, status = 200): Promise<Response> {
  const body = await readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const noSleep = () => Promise.resolve();

describe('DemasHttpClient', () => {
  it('applies request timeout', async () => {
    const fetcher = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (!signal) {
            reject(new Error('A request signal is required.'));
            return;
          }
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        }),
    );
    const client = new DemasHttpClient({ timeoutMs: 1, retries: 0, fetcher });

    await expect(client.getJson('/x')).rejects.toMatchObject({ name: 'TimeoutError' });
  });

  it('retries 429 and server errors with capped exponential backoff', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(await fixtureResponse('ubs-page-final.json'));
    const sleep = vi.fn<(ms: number) => Promise<void>>(noSleep);
    const client = new DemasHttpClient({
      fetcher,
      sleep,
      retries: 3,
      retryDelayMs: 100,
      maxRetryDelayMs: 150,
    });

    const result = await client.getJson<{ ubs: Array<{ id: string }> }>('/units');

    expect(result.ubs[0]?.id).toBe('ubs-003');
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([100, 150, 150]);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it('retries timed-out requests', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new DOMException('Request timed out', 'TimeoutError'))
      .mockResolvedValueOnce(await fixtureResponse('ubs-page-final.json'));
    const sleep = vi.fn<(ms: number) => Promise<void>>(noSleep);
    const client = new DemasHttpClient({
      fetcher,
      sleep,
      retries: 1,
      retryDelayMs: 25,
    });

    await expect(client.getJson('/units')).resolves.toMatchObject({
      ubs: [{ id: 'ubs-003' }],
    });
    expect(sleep).toHaveBeenCalledWith(25);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('does not retry client errors', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 404 }));
    const client = new DemasHttpClient({ fetcher, sleep: noSleep });

    await expect(client.getJson('/missing')).rejects.toBeInstanceOf(DemasHttpError);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not retry invalid JSON responses', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('{invalid', { status: 200 }));
    const client = new DemasHttpClient({ fetcher, sleep: noSleep });

    await expect(client.getJson('/invalid')).rejects.toBeInstanceOf(DemasPayloadError);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
