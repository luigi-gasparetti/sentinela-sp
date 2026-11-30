import type { Doenca, RegistroBruto } from './types.ts';
import { iterarNotificacoes } from './client.ts';
import type { OpcoesConsulta } from './client.ts';
import { processarNotificacao } from './processor.ts';
import type { ResultadoProcessamento } from './processor.ts';

export interface OpcoesIngestao extends OpcoesConsulta {
  dataReferencia: string;
}

export async function* processarRegistros(
  registros: AsyncIterable<RegistroBruto>,
  doenca: Doenca,
  dataReferencia: string,
): AsyncGenerator<ResultadoProcessamento> {
  for await (const registro of registros) {
    yield processarNotificacao(registro, doenca, dataReferencia);
  }
}

export async function* ingerirNotificacoes(
  doenca: Doenca,
  opcoes: OpcoesIngestao,
  fetcher: typeof fetch = fetch,
): AsyncGenerator<ResultadoProcessamento> {
  yield* processarRegistros(
    iterarNotificacoes(doenca, opcoes, fetcher),
    doenca,
    opcoes.dataReferencia,
  );
}
