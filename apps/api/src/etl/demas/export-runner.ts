import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { exportarIngestao, exportarRegistros } from './exporter.ts';
import { lerRegistrosSinan } from './sinan-reader.ts';

const DOENCAS_DEMAS = ['chikungunya', 'zika'] as const;

const PASTA_PROJETO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../');

const PASTA_DEMAS = resolve(PASTA_PROJETO, 'data/processed/demas');
const PASTA_SINAN = resolve(PASTA_PROJETO, 'data/processed/sinan');

const ARQUIVO_SINAN = resolve(PASTA_SINAN, 'dengue-2026-bruto.json');

const dataReferencia = new Date().toLocaleDateString('sv-SE', {
  timeZone: 'America/Sao_Paulo',
});

async function salvarExportacao(
  pasta: string,
  doenca: string,
  exportacao: Awaited<ReturnType<typeof exportarIngestao>>,
): Promise<void> {
  const caminhoArquivo = resolve(pasta, `${doenca}.json`);

  await writeFile(caminhoArquivo, JSON.stringify(exportacao, null, 2) + '\n', 'utf-8');

  console.log(`Exportação de ${doenca} concluída.`);
  console.log(`Notificações: ${exportacao.qualidade.total}`);
  console.log(`Arquivo: ${caminhoArquivo}`);
}

async function main(): Promise<void> {
  await mkdir(PASTA_DEMAS, { recursive: true });
  await mkdir(PASTA_SINAN, { recursive: true });

  for (const doenca of DOENCAS_DEMAS) {
    console.log(`Iniciando exportação de ${doenca}...`);

    const exportacao = await exportarIngestao(doenca, {
      dataReferencia,
    });

    await salvarExportacao(PASTA_DEMAS, doenca, exportacao);
  }

  console.log('Iniciando exportação de dengue pelo SINAN...');

  const exportacaoDengue = await exportarRegistros(
    'dengue',
    'SINAN',
    lerRegistrosSinan(ARQUIVO_SINAN),
    dataReferencia,
  );

  await salvarExportacao(PASTA_SINAN, 'dengue', exportacaoDengue);
}

try {
  await main();
} catch (erro) {
  console.error('Falha durante a exportação:', erro);
  process.exitCode = 1;
}
