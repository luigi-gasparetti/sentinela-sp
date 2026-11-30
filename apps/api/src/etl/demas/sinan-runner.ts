import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';

const PASTA_PROJETO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../');

const PYTHON =
  process.env.PYTHON ??
  resolve(
    PASTA_PROJETO,
    '.venv-sinan',
    ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']),
  );

const SCRIPT_BAIXAR = resolve(PASTA_PROJETO, 'apps/api/scripts/baixar-sinan.py');
const SCRIPT_LER = resolve(PASTA_PROJETO, 'apps/api/scripts/ler-sinan.py');
const SCRIPT_EXPORTAR = resolve(PASTA_PROJETO, 'apps/api/src/etl/demas/export-runner.ts');

const PASTA_SINAN_BRUTO = resolve(PASTA_PROJETO, 'data/processed/sinan');

async function executar(
  comando: string,
  argumentos: string[],
  arquivoSaida?: string,
): Promise<void> {
  const processo = spawn(comando, argumentos, {
    cwd: PASTA_PROJETO,
    stdio: ['inherit', arquivoSaida ? 'pipe' : 'inherit', 'inherit'],
  });

  const encerramento = new Promise<void>((resolvePromise, reject) => {
    processo.on('error', reject);

    processo.on('close', (codigo) => {
      if (codigo === 0) {
        resolvePromise();
      } else {
        reject(new Error(`Processo ${comando} terminou com código ${codigo}.`));
      }
    });
  });

  if (!arquivoSaida) {
    await encerramento;
    return;
  }

  if (!processo.stdout) {
    processo.kill();
    throw new Error('Não foi possível capturar a saída do processo.');
  }

  const escrita = pipeline(processo.stdout, createWriteStream(arquivoSaida));

  try {
    await Promise.all([encerramento, escrita]);
  } catch (erro) {
    processo.kill();
    await Promise.allSettled([encerramento, escrita]);
    throw erro;
  }
}

function interpretarArgumentos(): { anos: string; usarCache: boolean } {
  const argumentos = process.argv.slice(2);
  let anos: string | undefined;
  let usarCache = false;

  for (let i = 0; i < argumentos.length; i++) {
    if (argumentos[i] === '--anos') {
      anos = argumentos[++i];
    } else if (argumentos[i] === '--usar-cache') {
      usarCache = true;
    } else {
      throw new Error(`Argumento desconhecido: ${argumentos[i]}`);
    }
  }

  if (!anos || !/^\d{4}(-\d{4})?$/.test(anos)) {
    throw new Error('Uso: sinan-runner.ts --anos AAAA ou AAAA-AAAA [--usar-cache]');
  }

  const [inicio, fim = inicio] = anos.split('-').map(Number);

  if (inicio! < 2000 || fim! > 2099 || inicio! > fim!) {
    throw new Error('Intervalo de anos inválido.');
  }

  return { anos, usarCache };
}

async function main(): Promise<void> {
  const { anos, usarCache } = interpretarArgumentos();

  const [inicio, fim = inicio] = anos.split('-');
  const sufixo = inicio === fim ? inicio : `${inicio}-${fim}`;

  await mkdir(PASTA_SINAN_BRUTO, { recursive: true });

  const caminhoBruto = resolve(PASTA_SINAN_BRUTO, `dengue-${sufixo}-bruto.json`);
  const caminhoTemporario = `${caminhoBruto}.tmp`;

  console.log(`Iniciando ingestão do SINAN para ${anos}...`);

  const argumentosDownload = [SCRIPT_BAIXAR, '--anos', anos];

  if (usarCache) {
    argumentosDownload.push('--usar-cache');
  }

  console.log('Etapa 1/3: obtenção dos Parquets...');
  await executar(PYTHON, argumentosDownload);

  const anosNumericos = Array.from(
    { length: Number(fim) - Number(inicio) + 1 },
    (_, i) => Number(inicio) + i,
  );

  const arquivos = anosNumericos.map((ano) =>
    resolve(PASTA_PROJETO, 'data/raw/sinan', `DENGBR${String(ano).slice(-2)}.parquet`),
  );

  console.log('Etapa 2/3: leitura e filtragem dos registros...');

  await rm(caminhoTemporario, { force: true });

  try {
    await executar(PYTHON, [SCRIPT_LER, ...arquivos], caminhoTemporario);
    await rename(caminhoTemporario, caminhoBruto);
  } finally {
    await rm(caminhoTemporario, { force: true });
  }

  console.log('Etapa 3/3: exportação das doenças...');
  await executar(process.execPath, [SCRIPT_EXPORTAR, caminhoBruto]);

  console.log('Ingestão concluída.');
}

try {
  await main();
} catch (erro) {
  console.error('Falha durante a ingestão:', erro);
  process.exitCode = 1;
}
