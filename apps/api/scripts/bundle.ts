// Empacota a API (incluindo @sentinela/shared) num único arquivo JS em dist/server.js,
// usado pela função do Vercel (api/index.js). O código-fonte usa imports com extensão
// .ts, que o compilador de funções do Vercel não reescreve; o pacote resolve isso.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/server.ts'],
  outfile: 'dist/server.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  // Dependência opcional do pg, não instalada.
  external: ['pg-native'],
  // express e pg são CommonJS e chamam require() de módulos do Node.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: 'info',
});
