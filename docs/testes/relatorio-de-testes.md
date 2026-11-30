# Relatório de testes – Sentinela SP

Resultado da execução do [plano de testes](./plano-de-testes.md) (issue #35). Execução em 30/11/2026, Windows, Node.js 26, PostgreSQL 17 em Docker Compose com a carga real do ETL (916 unidades de saúde).

## 1. Resumo

| Nível | Casos/arquivos | Resultado |
|---|---|---|
| Unitário + integração – API (`@sentinela/api`) | 24 arquivos, **196 testes** | 196 aprovados, 0 falhas |
| Unitário – front-end (`@sentinela/web`) | 2 arquivos, **11 testes** | 11 aprovados, 0 falhas |
| Aceitação (manual guiado por Playwright) | 11 casos executados | 11 aprovados |
| Verificações estáticas | `typecheck`, `lint`, `build` | Sem erros |

**Total automatizado: 207 testes, 207 aprovados.**

## 2. Resultados e cobertura

Cobertura medida com `@vitest/coverage-v8` (`npm run test -w <pacote> -- --coverage`).

### API (`apps/api/src`)

| Métrica | Valor |
|---|---|
| Instruções | 70,29% (800/1138) |
| Ramos | 72,61% (663/913) |
| Funções | 75,22% (170/226) |
| Linhas | 70,90% (741/1045) |

Por módulo (instruções):

| Módulo | Cobertura | Observação |
|---|---|---|
| `privacy/suppression.ts` | 100% | Inclui varredura exaustiva |
| `epidemiology/epidemicCurve.ts` | 93,2% | Curva, faixa etária e internação |
| `epidemiology/symptomFrequency.ts` | coberto | Ver `symptomFrequency.test.ts` |
| `facilities/bedCapacity.ts` | 92,0% | |
| `db/age.ts` | 92,3% | |
| `etl/demas/*` (exceto runners) | 71,6% no diretório; 86–100% nos módulos de regra | `aggregates`, `classification`, `normalizers`, `report` = 100% |
| `etl/facilities/transform.ts`, `load.ts` | 95% e 85,7% | |
| `app.ts` | 78,9% | Rotas cobertas com `supertest` |
| `db/seed.ts` | 37,6% | Caminhos de semeadura demo e leitura de arquivos |
| `index.ts`, `export-runner.ts`, `sinan-reader.ts`, `sinan-runner.ts`, `facilities/run.ts` | 0% | Pontos de entrada/CLI que dependem de rede e de arquivos grandes; exercitados manualmente ao popular o banco |

A meta de 70% de instruções da API foi atingida.

### Front-end (`apps/web/src`)

| Arquivo | Instruções | Ramos | Funções | Linhas |
|---|---|---|---|---|
| `accessibility.ts` | 100% | 91,7% | 100% | 100% |

Os componentes React (`App.tsx`, gráficos, relato de sintomas) não têm testes automatizados; são validados na aceitação manual abaixo. Registrado como limitação (seção 5).

## 3. Execução dos casos de aceitação

Executados no navegador contra `vite dev` (API real, banco populado) e, para offline/PWA, contra a build de produção (`vite preview`).

| ID | Caso | Resultado | Evidência |
|---|---|---|---|
| CT-04 | Painel e gráfico semanal | Aprovado | Gráficos SVG renderizados; tabela alternativa "dados do gráfico" presente |
| CT-12 | Catálogo e mapa | Aprovado | "916 unidades encontradas"; 786 marcadores no mapa (unidades com coordenadas) |
| CT-13 | Busca e filtro | Aprovado | "Butantã" → 9 unidades; filtro Hospital → 293 |
| CT-14 | Rota até a unidade | Aprovado | 916 links `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>` |
| CT-15 | Seleção de sintomas | Aprovado | "Gerar relatório" desabilitado sem itens ("Marque pelo menos um item.") |
| CT-18 | Encaminhamento por protocolo | Aprovado | Febre → "Procure um posto de saúde (UBS)"; febre + dor abdominal intensa → "Procure um serviço de urgência", com 192 (SAMU) e lista de hospitais |
| CT-22 | Aviso não descartável | Aprovado | Aviso "ATENÇÃO: não realiza diagnóstico… 192 (SAMU)" sempre visível |
| CT-28 | Leitos hospitalares | Aprovado | 46.320 leitos gerais e 8.079 de UTI, com texto explicando que são leitos cadastrados |
| CT-30 | Catálogo offline | Aprovado | Offline + recarregar: 916 unidades e "Sem conexão: mostrando a lista salva… Última atualização: 30/11/2026, 19:14." |
| CT-32 | Instalabilidade PWA | Aprovado | Manifest e 3 ícones carregados (192, 512, 512 maskable); `getInstallabilityErrors` = `[]`; service worker ativo |
| CT-36/37/38 | Acessibilidade (E6) | Aprovado | Verificados na entrega do E6 (150% + alto contraste persistem após recarregar; link "Pular para o conteúdo" é o primeiro foco; sem rolagem horizontal em 900 e 1280 px) e novamente o painel mostra a barra de acessibilidade e as 7 "Dúvidas" |

Não reexecutado nesta rodada: **CT-09** (comparação com o ano anterior), verificado na entrega do US03 e mantido pelos testes de `epidemicCurve`.

## 4. Falhas encontradas e correções

| # | Falha | Detectada por | Correção |
|---|---|---|---|
| 1 | Hospitais não apareciam no mapa (só UBS), duas vezes: coordenadas ausentes/incorretas na carga | Aceitação manual | Coordenadas CNES associadas aos hospitais por endereço no ETL (`npm run etl:facilities`); 786 de 916 unidades hoje têm coordenadas |
| 2 | Integração inicial do ETL novo com falhas; alterações revertidas | Aceitação / execução do ETL | Nova versão do ETL integrada, banco recriado e semeado; 196 testes passam |
| 3 | Endpoint `/arboviroses/dengue` não responde para anos recentes (#37) | Execução do ETL | Dengue passou a ser lida dos microdados SINAN do OpenDataSUS (`etl:arboviroses`/`sinan-runner`) |
| 4 | Linha do ano anterior ilegível, "linha flutuante" e cortes em semanas sem dados | Aceitação visual | Linha contínua, marcadores circulares em tom mais claro para o ano anterior |
| 5 | CI da PR #52 falhou em `format:check` (`.vscode/settings.json` com indentação de 4 espaços) | CI | Arquivo reformatado com Prettier |
| 6 | `npm run lint` acusou globais do service worker (`self`, `caches`, `fetch`) em `sw.js` | Lint | Globais `serviceworker` configuradas em `eslint.config.js` |

Defeitos abertos / observações:

- O relatório de urgência lista os hospitais em ordem alfabética, incluindo hospitais especializados (por exemplo, centro de oncologia). Sugere-se, em evolução futura, filtrar por tipo de pronto atendimento.
- 130 das 916 unidades não têm coordenadas e, portanto, não aparecem no mapa (aparecem na lista).

## 5. Limitações

- Componentes React e o service worker não possuem testes automatizados de comportamento (o `pwa.test.ts` verifica manifest, ícones e o conteúdo do service worker). A validação é manual.
- Mapas dependem de tiles do OpenStreetMap e não funcionam offline; apenas a lista de unidades é cacheada (US13).
- Testes de integração com banco exigem PostgreSQL ativo (`npm run db:up`).
- Cobertura dos executáveis de ETL (runners) é 0% nos testes automatizados.
