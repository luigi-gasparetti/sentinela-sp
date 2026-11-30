import { createReadStream } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { mkdir, open, readFile, rename, rm, stat, truncate } from 'node:fs/promises';
import type { JsonRecord } from './paginate.ts';

interface CheckpointManifest {
  version: 1;
  identity: string;
  nextOffset: number;
  recordsBytes: number;
  complete: boolean;
}

export interface CheckpointState {
  nextOffset: number;
  recordsBytes: number;
  complete: boolean;
}

export interface PageCheckpointStore {
  load(identity: string): Promise<CheckpointState>;
  readRecords(identity: string, bytes: number): AsyncIterable<JsonRecord>;
  appendPage(
    identity: string,
    offset: number,
    records: JsonRecord[],
    nextOffset: number,
    complete: boolean,
  ): Promise<void>;
}

const DEFAULT_DIRECTORY = fileURLToPath(
  new URL('../../../../../data/checkpoints/demas', import.meta.url),
);

function isMissingFile(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

export class FileCheckpointStore implements PageCheckpointStore {
  private readonly directory: string;

  constructor(directory = DEFAULT_DIRECTORY) {
    this.directory = directory;
  }

  private paths(identity: string): { directory: string; manifest: string; records: string } {
    const key = createHash('sha256').update(identity).digest('hex');
    const directory = join(this.directory, key);
    return {
      directory,
      manifest: join(directory, 'checkpoint.json'),
      records: join(directory, 'records.ndjson'),
    };
  }

  async load(identity: string): Promise<CheckpointState> {
    const paths = this.paths(identity);
    await mkdir(paths.directory, { recursive: true });

    let manifestContent: string | undefined;
    try {
      manifestContent = await readFile(paths.manifest, 'utf8');
    } catch (error) {
      if (!isMissingFile(error)) {
        throw new Error('Nao foi possivel ler o checkpoint DEMAS.', { cause: error });
      }
    }

    if (manifestContent === undefined) {
      let existingRecordsSize = 0;
      try {
        existingRecordsSize = (await stat(paths.records)).size;
      } catch (statError) {
        if (!isMissingFile(statError)) throw statError;
      }
      if (existingRecordsSize > 0) {
        throw new Error('Checkpoint DEMAS possui dados sem manifesto; remova-o manualmente.');
      }
      return { nextOffset: 0, recordsBytes: 0, complete: false };
    }

    let parsedManifest: unknown;
    try {
      parsedManifest = JSON.parse(manifestContent);
    } catch (error) {
      throw new Error('Checkpoint DEMAS contem um manifesto JSON invalido.', { cause: error });
    }
    if (
      typeof parsedManifest !== 'object' ||
      parsedManifest === null ||
      Array.isArray(parsedManifest)
    ) {
      throw new Error('Checkpoint DEMAS invalido ou incompatível com esta carga.');
    }
    const manifest = parsedManifest as CheckpointManifest;
    if (
      manifest.version !== 1 ||
      manifest.identity !== identity ||
      !Number.isInteger(manifest.nextOffset) ||
      manifest.nextOffset < 0 ||
      !Number.isInteger(manifest.recordsBytes) ||
      manifest.recordsBytes < 0 ||
      typeof manifest.complete !== 'boolean'
    ) {
      throw new Error('Checkpoint DEMAS invalido ou incompatível com esta carga.');
    }

    let recordsSize = 0;
    try {
      recordsSize = (await stat(paths.records)).size;
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }
    if (recordsSize < manifest.recordsBytes) {
      throw new Error('Arquivo de registros do checkpoint DEMAS esta incompleto.');
    }
    if (recordsSize > manifest.recordsBytes) {
      await truncate(paths.records, manifest.recordsBytes);
    }

    return {
      nextOffset: manifest.nextOffset,
      recordsBytes: manifest.recordsBytes,
      complete: manifest.complete,
    };
  }

  async *readRecords(identity: string, bytes: number): AsyncIterable<JsonRecord> {
    if (bytes === 0) return;

    const { records } = this.paths(identity);
    const lines = createInterface({
      input: createReadStream(records, { start: 0, end: bytes - 1, encoding: 'utf8' }),
      crlfDelay: Infinity,
    });

    for await (const line of lines) {
      try {
        const record: unknown = JSON.parse(line);
        if (typeof record !== 'object' || record === null || Array.isArray(record)) {
          throw new Error('O registro nao e um objeto JSON.');
        }
        yield record as JsonRecord;
      } catch (error) {
        throw new Error('Arquivo de registros do checkpoint DEMAS esta invalido.', {
          cause: error,
        });
      }
    }
  }

  async appendPage(
    identity: string,
    offset: number,
    records: JsonRecord[],
    nextOffset: number,
    complete: boolean,
  ): Promise<void> {
    const state = await this.load(identity);
    if (state.complete || state.nextOffset !== offset || nextOffset < offset) {
      throw new Error('Checkpoint DEMAS fora de sequência; a carga foi interrompida.');
    }

    const paths = this.paths(identity);
    const serialized = records.map((record) => `${JSON.stringify(record)}\n`).join('');
    const appendedBytes = Buffer.byteLength(serialized);

    if (serialized) {
      const file = await open(paths.records, 'a');
      try {
        await file.writeFile(serialized, 'utf8');
        await file.sync();
      } finally {
        await file.close();
      }
    }

    const manifest: CheckpointManifest = {
      version: 1,
      identity,
      nextOffset,
      recordsBytes: state.recordsBytes + appendedBytes,
      complete,
    };
    await this.writeManifest(paths.manifest, manifest);
  }

  async clear(identity: string): Promise<void> {
    await rm(this.paths(identity).directory, { recursive: true, force: true });
  }

  async clearAll(): Promise<void> {
    await rm(this.directory, { recursive: true, force: true });
  }

  private async writeManifest(path: string, manifest: CheckpointManifest): Promise<void> {
    const temporaryPath = `${path}.${process.pid}.${randomUUID()}.tmp`;
    try {
      const file = await open(temporaryPath, 'wx');
      try {
        await file.writeFile(`${JSON.stringify(manifest)}\n`, 'utf8');
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporaryPath, path);
    } catch (error) {
      await rm(temporaryPath, { force: true });
      throw error;
    }
  }
}
