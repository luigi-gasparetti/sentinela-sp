import type { Doenca, NotificacaoNormalizada, RegistroBruto } from './types.ts';
import type { ResultadoProcessamento } from './processor.ts';
import type { RelatorioIngestao } from './report.ts';
import type { OpcoesIngestao } from './pipeline.ts';

import { ingerirNotificacoes, processarRegistros } from './pipeline.ts';
import { resumirIngestao } from './report.ts';

const MUNICIPIO_SAO_PAULO = '355030';

export type FonteDados = 'DEMAS' | 'SINAN';

export interface MetadadosExportacao {
  doenca: Doenca;
  municipioNotificacao: string;
  fonte: FonteDados;
  dataReferencia: string;
}

export interface ExportacaoIngestao {
  metadados: MetadadosExportacao;
  notificacoes: NotificacaoNormalizada[];
  qualidade: RelatorioIngestao;
}

async function exportarResultados(
  doenca: Doenca,
  fonte: FonteDados,
  dataReferencia: string,
  resultados: AsyncIterable<ResultadoProcessamento>,
): Promise<ExportacaoIngestao> {
  const notificacoes: NotificacaoNormalizada[] = [];

  async function* registrarNotificacoes(): AsyncGenerator<ResultadoProcessamento> {
    for await (const resultado of resultados) {
      notificacoes.push(resultado.notificacao);
      yield resultado;
    }
  }

  const qualidade = await resumirIngestao(registrarNotificacoes());

  return {
    metadados: {
      doenca,
      municipioNotificacao: MUNICIPIO_SAO_PAULO,
      fonte,
      dataReferencia,
    },
    notificacoes,
    qualidade,
  };
}

export async function exportarRegistros(
  doenca: Doenca,
  fonte: FonteDados,
  registros: AsyncIterable<RegistroBruto>,
  dataReferencia: string,
): Promise<ExportacaoIngestao> {
  return exportarResultados(
    doenca,
    fonte,
    dataReferencia,
    processarRegistros(registros, doenca, dataReferencia),
  );
}

export async function exportarIngestao(
  doenca: Doenca,
  opcoes: Omit<OpcoesIngestao, 'municipioNotificacao'>,
  fetcher: typeof fetch = fetch,
): Promise<ExportacaoIngestao> {
  return exportarResultados(
    doenca,
    'DEMAS',
    opcoes.dataReferencia,
    ingerirNotificacoes(
      doenca,
      {
        ...opcoes,
        municipioNotificacao: MUNICIPIO_SAO_PAULO,
      },
      fetcher,
    ),
  );
}
