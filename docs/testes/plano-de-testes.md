# Plano de testes – Sentinela SP

Plano de testes das funcionalidades desenvolvidas (issue #34). Os resultados da execução estão em [relatorio-de-testes.md](./relatorio-de-testes.md).

## 1. Escopo

Todas as user stories implementadas (US01 a US17, épicos E1 a E6), a camada de dados (ETL do Ministério da Saúde, carga no PostgreSQL) e a API Express que alimenta o front-end React.

Fora do escopo: desempenho/carga, testes em dispositivos móveis reais, disponibilidade das APIs externas (DEMAS, OpenStreetMap).

## 2. Estratégia por nível

| Nível | O que valida | Ferramenta | Onde | Execução |
|---|---|---|---|---|
| **Unitário** | Regras puras: supressão de contagens pequenas, faixas etárias, curva epidêmica, internação por idade, frequência de sintomas, capacidade de leitos, protocolo de encaminhamento, normalizadores e validadores do ETL, preferências de acessibilidade, manifest PWA | Vitest | `apps/api/src/**/*.test.ts`, `apps/web/src/*.test.ts` | Automática (`npm test`) |
| **Integração** | Rotas HTTP da API (`supertest`); ETL completo com cliente HTTP simulado, paginação, checkpoints e exportação; carga e consultas no PostgreSQL real (Docker Compose); esquema do banco | Vitest + supertest + PostgreSQL | `app.test.ts`, `etl/**`, `db/**` | Automática; exige `npm run db:up` |
| **Aceitação** | Critérios de aceitação de cada user story, vistos pelo usuário no navegador (incluindo teclado, alto contraste, modo offline e instalação PWA) | Roteiro manual guiado por Playwright | Seção 4 | Manual/semiautomática, em `vite dev` e em `vite preview` (build de produção) |

Critérios gerais:

- **Entrada:** `npm run typecheck`, `npm run lint` e `npm run build` sem erros.
- **Saída:** 100% dos testes automatizados aprovados; todos os casos de aceitação com resultado "Aprovado"; falhas encontradas corrigidas ou registradas.
- **Cobertura:** meta de ≥ 70% de instruções na API e 100% de linhas nas regras puras do front-end (`@vitest/coverage-v8`). Os pontos de entrada (`index.ts`, `*-runner.ts`, `run.ts`) dependem de rede/banco reais e são cobertos pela aceitação.
- **Privacidade (transversal):** nenhum valor entre 1 e 4 pode ser exibido; nenhum dado individual sai da API.

## 3. Ambiente

- Node.js ≥ 24, PostgreSQL via `docker compose` (`npm run db:up`), dados carregados por `npm run db:seed` / `npm run etl:*`.
- Navegador Chromium (Playwright). Service worker e instalação PWA testados com `npm run build -w @sentinela/web` + `vite preview` (o service worker só é registrado na build de produção).

Comandos:

```
npm test                                   # todos os testes automatizados
npm run test -w @sentinela/api -- --coverage
npm run test -w @sentinela/web -- --coverage
npm run typecheck && npm run lint
```

## 4. Casos de teste por user story

Legenda de nível: **U** unitário, **I** integração, **A** aceitação. Os casos automatizados indicam o arquivo; os de aceitação seguem o formato *passos → resultado esperado*.

### E1 – Panorama de arboviroses

| ID | US | Nível | Caso | Resultado esperado | Referência |
|---|---|---|---|---|---|
| CT-01 | US01 | U | Pivotar doenças por semana epidemiológica preenchendo semanas sem casos com zero | Uma linha por semana; dengue, chikungunya e zika presentes | `epidemicCurve.test.ts` |
| CT-02 | US01 | U | Nenhuma notificação elegível | Curva vazia, sem erro | `epidemicCurve.test.ts` |
| CT-03 | US01 | I | `GET /api/epidemic-curve` | 200 com contagens semanais; 503 se o carregador não está configurado | `app.test.ts` |
| CT-04 | US01 | A | Abrir o painel → conferir gráfico semanal e filtro de doença | Gráfico com linha por doença; "Todas" ativo; tabela alternativa em "dados do gráfico" | manual |
| CT-05 | US01 | U | Supressão primária e complementar por semana | Células 1–4 ocultas e uma complementar também | `epidemicCurve.test.ts`, `suppression.test.ts` |
| CT-06 | US02 | U | Faixas etárias documentadas e idades-limite | Cada idade cai na faixa correta | `epidemicCurve.test.ts`, `age.test.ts` |
| CT-07 | US02 | U | Idade inválida ou contagem negativa | Erro explícito | `epidemicCurve.test.ts`, `age.test.ts` |
| CT-08 | US02 | U | Subtotal por idade não pode revelar célula suprimida | Célula adicional suprimida | `epidemicCurve.test.ts` |
| CT-09 | US03 | A | Ativar a comparação com o ano anterior | Linha do ano anterior em tom mais claro e com marcadores distintos; linha contínua sem cortes | manual |

### E2 – Onde buscar atendimento

| ID | US | Nível | Caso | Resultado esperado | Referência |
|---|---|---|---|---|---|
| CT-10 | US04 | I | `GET /api/facilities` | Catálogo com UBS e hospitais da cidade; 503 sem carregador | `app.test.ts` |
| CT-11 | US04 | U/I | Transformar e carregar UBS e hospitais (coordenadas CNES por endereço) | Registros normalizados, carga idempotente | `etl/facilities/*.test.ts` |
| CT-12 | US04 | A | Abrir a seção "Unidades de saúde" | 916 unidades listadas; mapa com marcadores de UBS (+) e hospitais (H) | manual |
| CT-13 | US05 | A | Buscar "Butantã" e filtrar "Hospital" | Contagem atualizada; "Nenhuma unidade encontrada" quando vazio | manual |
| CT-14 | US06 | A | Abrir a rota de uma unidade | Link do Google Maps com as coordenadas da unidade | manual |

### E3 – Relato de sintomas e rota de cuidado

| ID | US | Nível | Caso | Resultado esperado | Referência |
|---|---|---|---|---|---|
| CT-15 | US07 | A | Marcar sintomas comuns e sinais de alerta | Botão "Gerar relatório" desabilitado até marcar um item | manual |
| CT-16 | US08 | U | Sintomas comuns apenas | Encaminhamento para atenção primária (UBS) | `careReferral.test.ts` |
| CT-17 | US08 | U | Sinal de alerta junto com sintomas comuns | Urgência/emergência prevalece | `careReferral.test.ts` |
| CT-18 | US08 | A | Relatório com sinal de alerta | Orienta UPA/pronto-socorro e cita 192 (SAMU); lista hospitais | manual |
| CT-19 | US09 | U | Frequência de conjuntos de sintomas (confirmados, ano corrente, residentes) | Apenas casos elegíveis; denominador só com registros completos | `symptomFrequency.test.ts` |
| CT-20 | US09 | U | Células pequenas e denominador < 5 | Suprimidos | `symptomFrequency.test.ts` |
| CT-21 | US09 | I | `GET /api/symptom-frequency` | Apenas o agregado; 503 sem dados | `app.test.ts` |
| CT-22 | US10 | A | Ver o aviso "não realiza diagnóstico" | Aviso visível e não descartável, também no relatório | manual |

### E4 – Gravidade e retaguarda

| ID | US | Nível | Caso | Resultado esperado | Referência |
|---|---|---|---|---|---|
| CT-23 | US11 | U | Proporção de internação com status conhecido | Geral e por faixa corretos | `epidemicCurve.test.ts` |
| CT-24 | US11 | U | Contagem ou complemento < 5; sem registros | Proporção oculta | `epidemicCurve.test.ts`, `suppression.test.ts` |
| CT-25 | US12 | U | Somar apenas o registro mais recente de cada hospital | Totais de leitos gerais e UTI corretos | `bedCapacity.test.ts` |
| CT-26 | US12 | U | Categoria sem valor registrado; contagem inválida | `null`; erro | `bedCapacity.test.ts` |
| CT-27 | US12 | I | `GET /api/hospital-bed-capacity` | Leitos cadastrados, sem dados de ocupação | `app.test.ts` |
| CT-28 | US12 | A | Painel "Leitos nos hospitais" | Mostra totais e explica que são leitos cadastrados, não livres | manual |

### E5 – Capacidades offline

| ID | US | Nível | Caso | Resultado esperado | Referência |
|---|---|---|---|---|---|
| CT-29 | US13 | U | Conteúdo do service worker | Intercepta `/api/facilities`, grava data (`x-cached-at`) e responde do cache (`x-from-cache`) | `pwa.test.ts` |
| CT-30 | US13 | A | Abrir online, recarregar, ficar offline, recarregar | Catálogo (916) abre e mostra "Última atualização: dd/mm/aaaa, hh:mm" | manual (preview) |
| CT-31 | US14 | U | Manifest | Nome, nome curto, `standalone`, cores, ícones 192/512 e maskable existentes em `public/` | `pwa.test.ts` |
| CT-32 | US14 | A | Instalabilidade | `Page.getInstallabilityErrors` vazio; botão "Instalar aplicativo" quando o navegador oferece | manual (preview) |

### E6 – Acessibilidade

| ID | US | Nível | Caso | Resultado esperado | Referência |
|---|---|---|---|---|---|
| CT-33 | US15 | U | Escala de fonte limitada a 100–150% em passos de 10; valores não finitos | Valores ajustados; padrão 100% | `accessibility.test.ts` |
| CT-34 | US15 | U | Salvar/restaurar preferências; dados adulterados ou armazenamento bloqueado | Restauradas; sanitizadas; sem exceção | `accessibility.test.ts` |
| CT-35 | US15 | U | Aplicar preferências ao documento | `data-contrast`, `--font-scale`, `data-text-scale` | `accessibility.test.ts` |
| CT-36 | US15 | A | Alto contraste + 150% e recarregar | Preferências persistem; sem rolagem horizontal em 900 e 1280 px | manual |
| CT-37 | US16 | A | Navegar só com Tab | "Pular para o conteúdo" é o primeiro foco; foco sempre visível; tabela alternativa ao gráfico | manual |
| CT-38 | US17 | A | Ler os termos técnicos | Termos explicados e seção "Dúvidas frequentes" com 7 perguntas | manual |

### Transversal – privacidade, ETL e infraestrutura

| ID | Nível | Caso | Referência |
|---|---|---|---|
| CT-39 | U | Supressão de contagens 1–4, complementar, varredura exaustiva, proporções | `suppression.test.ts` |
| CT-40 | U/I | Cliente HTTP: timeout, retentativas (429/5xx), paginação e checkpoints | `httpClient.test.ts`, `paginate.test.ts` |
| CT-41 | U/I | Normalização, validação, classificação, agregação, relatório e exportação do ETL | `etl/demas/*.test.ts` |
| CT-42 | I | Carga e semeadura no PostgreSQL; esquema | `etlSeed.test.ts`, `seed.test.ts`, `schema.test.ts` |
| CT-43 | I | `GET /api/health` | `app.test.ts` |
