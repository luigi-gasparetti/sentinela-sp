export const DEMAS_BASE_URL = 'https://apidadosabertos.saude.gov.br';

export type QueryParams = Readonly<Record<string, string | number>>;

export interface DemasHttpClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  maxRetryDelayMs?: number;
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export class DemasHttpError extends Error {
  readonly url: URL;
  readonly status: number;

  constructor(url: URL, status: number) {
    super(`DEMAS respondeu HTTP ${status} em ${url.pathname}${url.search}`);
    this.name = 'DemasHttpError';
    this.url = url;
    this.status = status;
  }
}

export class DemasPayloadError extends Error {
  override name = 'DemasPayloadError';
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isRetryable(error: unknown): boolean {
  if (error instanceof DemasHttpError) {
    return error.status === 429 || error.status >= 500;
  }
  if (error instanceof DemasPayloadError) return false;
  return (
    error instanceof TypeError ||
    (error instanceof DOMException && ['AbortError', 'TimeoutError'].includes(error.name))
  );
}

function assertOptions(options: Required<DemasHttpClientOptions>): void {
  if (!Number.isInteger(options.timeoutMs) || options.timeoutMs < 1) {
    throw new RangeError('timeoutMs deve ser um inteiro positivo.');
  }
  if (!Number.isInteger(options.retries) || options.retries < 0) {
    throw new RangeError('retries deve ser um inteiro maior ou igual a zero.');
  }
  if (!Number.isFinite(options.retryDelayMs) || options.retryDelayMs < 0) {
    throw new RangeError('retryDelayMs deve ser maior ou igual a zero.');
  }
  if (!Number.isFinite(options.maxRetryDelayMs) || options.maxRetryDelayMs < 0) {
    throw new RangeError('maxRetryDelayMs deve ser maior ou igual a zero.');
  }
}

export class DemasHttpClient {
  readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly retryDelayMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly fetcher: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: DemasHttpClientOptions = {}) {
    const resolved = {
      baseUrl: options.baseUrl ?? DEMAS_BASE_URL,
      timeoutMs: options.timeoutMs ?? 60_000,
      retries: options.retries ?? 3,
      retryDelayMs: options.retryDelayMs ?? 1_000,
      maxRetryDelayMs: options.maxRetryDelayMs ?? 8_000,
      fetcher: options.fetcher ?? fetch,
      sleep: options.sleep ?? defaultSleep,
    };
    assertOptions(resolved);

    this.baseUrl = resolved.baseUrl;
    this.timeoutMs = resolved.timeoutMs;
    this.retries = resolved.retries;
    this.retryDelayMs = resolved.retryDelayMs;
    this.maxRetryDelayMs = resolved.maxRetryDelayMs;
    this.fetcher = resolved.fetcher;
    this.sleep = resolved.sleep;
  }

  async getJson<T = unknown>(path: string, params: QueryParams = {}): Promise<T> {
    const url = new URL(path, this.baseUrl);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, String(value));
    }

    for (let attempt = 0; ; attempt++) {
      try {
        const response = await this.fetcher(url, {
          method: 'GET',
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (!response.ok) {
          void response.body?.cancel();
          throw new DemasHttpError(url, response.status);
        }

        try {
          return (await response.json()) as T;
        } catch (error) {
          if (error instanceof SyntaxError) {
            throw new DemasPayloadError(`DEMAS retornou JSON inválido em ${url.pathname}.`);
          }
          throw error;
        }
      } catch (error) {
        if (attempt >= this.retries || !isRetryable(error)) throw error;
        const delay = Math.min(this.retryDelayMs * 2 ** attempt, this.maxRetryDelayMs);
        await this.sleep(delay);
      }
    }
  }
}
