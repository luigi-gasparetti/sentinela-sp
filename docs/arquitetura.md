# Documento de arquitetura – Sentinela SP

Arquitetura do projeto (issue #33). Diagramas em [Mermaid](https://mermaid.js.org/), renderizados pelo GitHub.

## 1. Visão geral e requisitos que guiam a arquitetura

O Sentinela SP é um painel cidadão sobre dengue, zika e chikungunya em São Paulo. Os requisitos que mais influenciaram as decisões:

- **Privacidade:** nenhum dado individual sai da API; contagens de 1 a 4 são suprimidas (inclusive células complementares).
- **Dados abertos oficiais:** a fonte é a API DEMAS do Ministério da Saúde e os microdados SINAN/OpenDataSUS.
- **Uso em trânsito:** catálogo de unidades disponível offline e instalável como PWA (E5).
- **Acessibilidade e linguagem simples** (E6).
- **Sem diagnóstico:** aviso permanente; orientação baseada em protocolo.

## 2. Diagrama de contexto (C4 – nível 1)

```mermaid
flowchart LR
  citizen([Cidadão<br/>navegador / PWA])
  system[Sentinela SP<br/>painel de arboviroses]
  demas[(API DEMAS<br/>Ministério da Saúde)]
  sinan[(Microdados SINAN<br/>OpenDataSUS)]
  osm[(OpenStreetMap<br/>tiles do mapa)]
  gmaps[Google Maps<br/>rotas]

  citizen -->|consulta panorama, unidades e relata sintomas| system
  system -->|ETL: UBS, hospitais, leitos, CNES| demas
  system -->|ETL: notificações de dengue| sinan
  citizen -->|carrega mapa| osm
  citizen -->|abre rota até a unidade| gmaps
```

## 3. Diagrama de containers (C4 – nível 2)

```mermaid
flowchart TB
  subgraph browser[Navegador do cidadão]
    web[Front-end web<br/>React 19 + Vite + Leaflet]
    sw[Service worker<br/>cache do catálogo e do app]
    ls[(localStorage<br/>preferências de acessibilidade)]
    web --- sw
    web --- ls
  end

  subgraph server[Servidor]
    api[API REST<br/>Express 5 + TypeScript]
    etl[ETL<br/>scripts Node: demas, facilities, sinan]
    db[(PostgreSQL 17<br/>Docker Compose)]
  end

  shared[[packages/shared<br/>tipos e constantes]]

  web -->|HTTP /api/*| sw -->|rede ou cache| api
  api -->|Drizzle ORM| db
  etl -->|carga / seed| db
  etl -->|HTTPS| ext[(DEMAS / SINAN)]
  web -.usa.-> shared
  api -.usa.-> shared
```

| Container | Tecnologia | Responsabilidade |
|---|---|---|
| Front-end (`apps/web`) | React 19, Vite, Leaflet | Interface, mapa, gráficos, relato de sintomas, acessibilidade |
| Service worker (`apps/web/public/sw.js`) | JavaScript puro | Cache do catálogo de unidades e do shell; fallback offline (US13/US14) |
| API (`apps/api`) | Node 24+, Express 5 | Endpoints JSON agregados e já com supressão de contagens pequenas |
| ETL (`apps/api/src/etl`) | Node, Drizzle | Baixar, normalizar, validar, agregar e carregar dados |
| Banco | PostgreSQL 17 (Docker) | Estabelecimentos, leitos, notificações e agregados |
| Pacote compartilhado (`packages/shared`) | TypeScript | Contratos de resposta da API e lista de sintomas |

## 4. Diagrama de componentes (C4 – nível 3)

### 4.1 API

```mermaid
flowchart LR
  subgraph api[apps/api/src]
    index[index.ts<br/>composição: pool, consultas Drizzle, porta]
    app[app.ts<br/>createApp: rotas /api/*]
    epi[epidemiology/<br/>epidemicCurve, symptomFrequency]
    fac[facilities/bedCapacity]
    priv[privacy/suppression]
    schema[db/schema.ts + age.ts]
  end
  index --> app
  index --> epi
  index --> fac
  epi --> priv
  index --> schema
  schema --> pg[(PostgreSQL)]
```

Rotas: `GET /api/health`, `/api/facilities`, `/api/epidemic-curve`, `/api/hospital-bed-capacity`, `/api/symptom-frequency` (503 se o carregador não foi configurado; 500 em falha).

### 4.2 ETL

```mermaid
flowchart LR
  demas[(DEMAS)] --> http[httpClient<br/>timeout, retentativas]
  http --> pag[paginate + checkpoint]
  pag --> norm[normalizers]
  norm --> val[validators]
  val --> cls[classification / interpretations]
  cls --> agg[aggregates / report]
  agg --> exp[exporter<br/>JSON processado]
  exp --> seed[db/etlSeed + seed]
  fz[facilities/transform + load] --> db[(PostgreSQL)]
  sinan[(SINAN csv.zip)] --> sr[sinan-reader / runner] --> norm
  seed --> db
```

### 4.3 Front-end

```mermaid
flowchart TB
  main[main.tsx<br/>registra o service worker] --> App
  App --> Toolbar[AccessibilityToolbar + InstallButton]
  App --> Curve[EpidemicCurve<br/>curva, idade, ano anterior]
  App --> Hosp[HospitalizationByAge]
  App --> Beds[RegisteredBedCapacity]
  App --> Symp[SymptomReport<br/>sintomas, rota de cuidado, frequência]
  App --> Cat[Catálogo + mapa Leaflet]
  App --> Faq
  Toolbar --> a11y[accessibility.ts]
```

## 5. Modelo de dados

Tabelas (Drizzle, `apps/api/src/db/schema.ts`): `health_facilities` (UBS e hospitais, enum `facility_type`), `hospital_capacity_snapshots` (leitos cadastrados), `arbovirus_notifications` (notificações, enum `arbovirus`), `weekly_case_counts` e `weekly_case_counts_by_facility` (agregados semanais).

## 6. Fluxos principais

- **Panorama:** web → `GET /api/epidemic-curve` → consulta no banco → `buildEpidemicCurve` aplica supressão → JSON.
- **Catálogo offline:** web → service worker tenta a rede, grava a resposta com `x-cached-at`; sem rede, responde do cache com `x-from-cache` e a interface mostra a data da última atualização.
- **Relato de sintomas:** a classificação (`classifyCareReferral`) e a escolha ocorrem só no navegador; a localização nunca é enviada; a API fornece apenas o agregado de frequência.

## 7. Decisões de arquitetura

| # | Decisão | Justificativa | Alternativa descartada |
|---|---|---|---|
| D1 | Monorepo npm workspaces (`api`, `web`, `shared`) | Contratos tipados compartilhados; CI e scripts únicos | Repositórios separados (tipos duplicados) |
| D2 | TypeScript em todo o código | Segurança de tipos ponta a ponta | JavaScript |
| D3 | Express com `createApp` recebendo *loaders* injetados | Rotas testáveis com `supertest` sem banco | Consultas dentro das rotas |
| D4 | PostgreSQL + Drizzle ORM, via Docker Compose | Dados relacionais e agregações; migrations versionadas; ambiente reproduzível | Arquivos JSON lidos a cada requisição |
| D5 | ETL separado com checkpoints e retentativas | A API DEMAS é lenta e instável (429/5xx); permite retomar | Consultar a DEMAS em tempo real |
| D6 | Dengue via microdados SINAN | O endpoint `/arboviroses/dengue` não responde para anos recentes (#37) | Esperar correção da API |
| D7 | Supressão de contagens pequenas na API (`privacy/suppression`) | Privacidade garantida antes de sair do servidor; testada exaustivamente | Ocultar só no front-end |
| D8 | Agregados e relatório de sintomas sem dados individuais; classificação no cliente | Nada de localização/sintomas trafega; sem diagnóstico | Enviar sintomas ao servidor |
| D9 | React + Vite + Leaflet | Ecossistema maduro, build rápido, mapa sem chave de API (OSM) | Google Maps (chave e custo) |
| D10 | Service worker manual, sem biblioteca | Escopo pequeno (catálogo + shell); evita dependência | `vite-plugin-pwa` |
| D11 | Acessibilidade por preferências em `localStorage` e `zoom` CSS | Funciona sem conta; aplicado antes da renderização (sem *flash*) | Preferências no servidor |
| D12 | CI no GitHub Actions: lint, typecheck, testes, build, `format:check` | Qualidade automática em cada PR | Verificação manual |

## 8. Qualidade e implantação

- **Testes:** Vitest (API e web); ver [plano](./testes/plano-de-testes.md) e [relatório](./testes/relatorio-de-testes.md).
- **Execução local:** `npm run db:up`, `npm run dev:api` (porta 3000), `npm run dev:web` (porta 5173; proxy `/api`). O service worker só é registrado na build de produção.
- **Limitações conhecidas:** o mapa depende dos tiles do OpenStreetMap (não funciona offline); apenas o catálogo é cacheado; não há autenticação (todos os dados são públicos e agregados).
