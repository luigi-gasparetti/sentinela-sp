# Sentinela SP

Painel cidadão sobre arboviroses (dengue, chikungunya e zika) no município de São Paulo, que relaciona a **situação epidemiológica** com a **rede de atendimento** e com a **orientação oficial** sobre qual serviço procurar.

Projeto da disciplina **MAC0332 / MAC5783 – Engenharia de Software**

> ⚠️ **O Sentinela SP não realiza diagnóstico e não substitui a avaliação de um profissional de saúde.** Também não exibe dados individuais. Em caso de emergência, ligue 192 (SAMU).

## Problema

Quando aparecem os primeiros sintomas, o morador de São Paulo precisa de duas informações que hoje estão em lugares separados:

1. **Qual é a situação epidemiológica onde moro?** Os boletins oficiais são técnicos e voltados a gestores.
2. **Onde devo procurar atendimento?** As ferramentas de busca de unidades não ligam isso ao cenário epidemiológico nem indicam qual porta de entrada é adequada.

O Sentinela SP reúne essas informações em uma fonte única, em linguagem acessível.

## Funcionalidades

| Épico | User stories |
|---|---|
| **E1 – Panorama de arboviroses** | US01 curva epidêmica semanal · US02 distribuição por faixa etária · US03 comparação com o ano anterior |
| **E2 – Onde buscar atendimento** | US04 catálogo de UBS e hospitais · US05 busca e filtro por tipo · US06 endereço e rota até a unidade |
| **E3 – Relato de sintomas e rota de cuidado** | US07 lista de sintomas e sinais de alarme (SINAN) · US08 encaminhamento por protocolo do MS · US09 frequência do conjunto de sintomas entre casos confirmados · US10 aviso não descartável |
| **E4 – Gravidade e retaguarda** | US11 proporção de internação por faixa etária · US12 capacidade instalada de leitos |
| **E5 – Capacidades offline** | US13 cache de estabelecimentos (service worker em `apps/web/public/sw.js`, ativo na build de produção; lista abre sem conexão com a data da última atualização) · US14 instalação como PWA (`manifest.webmanifest` com nome, ícones e cores; botão "Instalar aplicativo" quando o navegador oferece a instalação) |
| **E6 – Acessibilidade** | US15 alto contraste e escala de fonte (100–150%), com preferências salvas no navegador · US16 navegação por teclado (link "Pular para o conteúdo", foco visível, tabela alternativa ao gráfico) · US17 linguagem simples (termos técnicos explicados e seção "Dúvidas") |

[Protótipo no Figma](https://www.figma.com/proto/ZeUHuFk32qVMJ1oax3kFW0/Sentinela-SP?node-id=1-2&p=f&t=SchZelGCWii63nvS-1&scaling=min-zoom&content-scaling=fixed&page-id=0%3A1)

## Fonte de dados

[API de Dados Abertos do Ministério da Saúde (DEMAS)](https://apidadosabertos.saude.gov.br/v1/), base `https://apidadosabertos.saude.gov.br` (os endpoints não usam o prefixo `/v1`)

| Endpoint | Uso |
|---|---|
| `/arboviroses/chikungunya`, `/arboviroses/zikavirus` | Notificações (SINAN) |
| `/assistencia-a-saude/unidade-basicas-de-saude` | UBS |
| `/assistencia-a-saude/hospitais-e-leitos` | Hospitais e leitos cadastrados (sem ocupação) |
| `/cnes/estabelecimentos` | Coordenadas oficiais CNES associadas aos hospitais por endereço |

O cliente HTTP reutilizável do ETL aplica timeout de 60 s e até 3 novas tentativas para falhas de rede, timeout, HTTP 429 e erros 5xx, com espera exponencial limitada a 8 s. A paginação limita páginas a 100 registros e salva checkpoints em `data/checkpoints/demas`; eles são removidos após a carga no banco concluir.

As notificações de **dengue** vêm dos [microdados SINAN do OpenDataSUS](https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br/SINAN/Dengue/csv/) (`DENGBR25.csv.zip` e `DENGBR26.csv.zip`), pois o endpoint `/arboviroses/dengue` não responde para anos recentes (#37).

O campo `id_unidade` das notificações é o **código CNES** da unidade notificadora. Ele permite ligar cada notificação ao estabelecimento que a registrou.

## Arquitetura

- **Cliente-servidor:** o PWA consome só o backend (API REST), nunca a API do Ministério diretamente.
- **Camadas:** rotas → serviços → repositórios → integração externa.
- **ETL em background:** ingere, normaliza e agrega os dados sem bloquear as requisições.
- **Monólito modular.**

`GET /api/epidemic-curve` agrupa notificações pela semana de início dos sintomas para residentes do município de São Paulo (código IBGE `355030`), completa semanas sem registros com zero e aplica supressão primária e complementar às contagens pequenas. A resposta inclui o total de arboviroses, os totais por doença, os anos com dados e a distribuição etária do ano mais recente. A comparação visual alinha as semanas epidemiológicas do ano mais recente e do ano anterior, quando disponíveis.

As faixas etárias são fixas: 0–14, 15–29, 30–59 e 60 anos ou mais. A idade é decodificada do campo SINAN `NU_IDADE_N` (unidade 4 em anos; unidades 1–3 representam menos de um ano), com fallback para idade legada e ano de nascimento. Registros sem idade válida não entram na distribuição etária. Células de 1 a 4 e células complementares são exibidas como suprimidas, nunca como zero.

O relato de sintomas não é enviado nem salvo: a seleção e a localização do navegador permanecem na página, que calcula a rota e ordena unidades no próprio cliente. `GET /api/symptom-frequency` fornece apenas padrões agregados de fichas completas e confirmadas de chikungunya e zika para residentes de São Paulo no ano corrente; contagens pequenas e complementares são suprimidas com o mesmo limiar de privacidade. O encaminhamento diferencia Atenção Primária e urgência por sinais de alerta, sem sugerir diagnóstico, e mantém visível o aviso para procurar atendimento imediato e ligar 192 em emergências.

```
┌──────────────┐  HTTPS/JSON  ┌──────────────────────────────────────────┐
│ PWA (React)  │ ───────────▶ │ Backend (Express)                        │
└──────────────┘              │  routes → services → repositories        │
                              │                 ▼                        │
                              │           PostgreSQL ◀── ETL             │
                              └────────────────────────────▲─────────────┘
                                                           │
                                                 API DEMAS (MS)
```

## Tecnologias

TypeScript · React · Vite · Express · Vitest · Supertest · ESLint · Prettier · PostgreSQL

## Como rodar

Requer Node 24 (`nvm use`) e Docker Compose. O Makefile é opcional e requer
GNU Make instalado.

```bash
npm install
cp .env.example .env
make db-setup
npm run dev:api   # http://localhost:3000
npm run dev:web   # http://localhost:5173
```

O PostgreSQL local fica disponível em `localhost:5432`. Para importar os
arquivos JSON de exemplo, coloque-os em `data/` (ignorado pelo Git) ou defina
`SEED_DATA_DIR` no `.env` com o caminho da pasta. `make db-setup` inicia o
PostgreSQL, sincroniza o schema sem apagar dados existentes e importa os dados. Ele não sobrescreve tabelas
que já tenham dados; para executar as etapas separadamente, use:

```bash
npm run db:up
npm run db:push -w @sentinela/api
npm run db:seed -w @sentinela/api
```

Por padrão, o importador não sobrescreve dados existentes. Para limpar e
recarregar as tabelas de unidades, capacidade e notificações, execute
`npm run db:seed -w @sentinela/api -- --reset`. Use essa opção apenas no banco
local de desenvolvimento.

Para popular o banco com as exportações do ETL, gere os arquivos processados e
execute o importador:

```bash
npm run etl:arboviroses -w @sentinela/api -- --anos 2025-2026
npm run db:seed -w @sentinela/api -- --reset
npm run etl:facilities -w @sentinela/api
```

O importador lê as notificações de `data/processed/` e, por padrão, os arquivos
de hospitais e UBS de `data/`. Se esses arquivos de estabelecimentos estiverem
em outra pasta, configure também `SEED_DATA_DIR` e `ETL_DATA_DIR` no `.env`.
Por exemplo, para usar os arquivos de exemplo em `data/bounded-seed/`:

```dotenv
SEED_DATA_DIR=../../data/bounded-seed
ETL_DATA_DIR=../../data/processed
```

Esses caminhos relativos são resolvidos a partir de `apps/api`.
Como os exemplos de hospitais não incluem coordenadas, execute o ETL de
estabelecimentos depois do seed para atualizar UBS e hospitais e habilitar seus
marcadores no mapa.

Outros comandos úteis: `make db-status` mostra o estado dos serviços e
`make db-down` para o PostgreSQL sem remover o volume de dados. Sem GNU Make,
os comandos `npm run` acima continuam disponíveis.

| Comando | O que faz |
|---|---|
| `npm test` | Testes de todos os pacotes |
| `npm run lint` | ESLint |
| `npm run typecheck` | Checagem de tipos |
| `npm run format` | Formata o código com Prettier |
| `npm run build` | Build de produção do frontend |
| `npm run db:up` | Inicia o PostgreSQL local |
| `npm run db:down` | Para o PostgreSQL local |
| `npm run db:push -w @sentinela/api` | Sincroniza o schema com o banco local |
| `npm run db:seed -w @sentinela/api` | Importa os JSONs de exemplo |

## Estrutura

```
apps/api         backend (Express)
apps/web         frontend (React + Vite)
packages/shared  tipos compartilhados entre api e web
```

## Padrão de commits

```
<tipo>(<escopo>): <descrição curta>
```

| Tipo | Quando usar |
|---|---|
| `feat` | Nova funcionalidade |
| `fix` | Correção de bug (muda o comportamento) |
| `refactor` | Melhoria de código sem mudar o comportamento |
| `docs` | Documentação |
| `chore` | Configuração, dependências e infraestrutura |

- O escopo é opcional: `api`, `web` ou `etl`.
- As mensagens ficam em português.
- Os testes vão no mesmo commit do `feat` ou `fix` correspondente.

```
feat(etl): ingere notificações de chikungunya
fix(api): corrige supressão de contagens pequenas
refactor(web): extrai componente de gráfico
```

## Equipe

Cauê Fornielles da Costa · Felipe Kelemen Bernardino · Felipe Sousa dos Santos · Luigi Gasparetti · Pedro Miguelez · Raul Mello Silva
