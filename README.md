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

As notificações de **dengue** vêm dos [microdados SINAN do OpenDataSUS](https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br/SINAN/Dengue/parquet/) (arquivos anuais Parquet), pois o endpoint `/arboviroses/dengue` não responde para anos recentes (#37).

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

## Como rodar pela primeira vez

Os comandos abaixo são executados na **raiz do repositório**, no terminal. Não
é necessário instalar o Make. Para experimentar rapidamente, use a opção de
demonstração; a carga completa está descrita em seguida.

### Opção rápida: demonstração com amostra

Esta opção cria um PostgreSQL **separado** na porta `55432` e não altera o
banco completo da aplicação. Requer Git, Node.js 24 ou superior, Docker com
Compose em execução e Python 3.10 ou superior com `venv` e `pip`. Clone e configure:

```bash
git clone https://github.com/luigi-gasparetti/sentinela-sp.git
cd sentinela-sp
npm install
```

Crie o ambiente Python:

```powershell
# Windows (PowerShell)
py -3 -m venv .venv-sinan
.\.venv-sinan\Scripts\python.exe -m pip install pandas pyarrow
```

```bash
# macOS ou Linux
python3 -m venv .venv-sinan
.venv-sinan/bin/python -m pip install pandas pyarrow
```

Inicie o Docker e, na raiz, execute:

```bash
npm run demo:setup
```

Ou, com GNU Make, use `make demo-setup`. O comando inicia o banco de
demonstração, cria o schema e coleta uma amostra de dengue do SINAN, de
chikungunya e zika do DEMAS, de UBS e hospitais/leitos do DEMAS e de
coordenadas do CNES. São usados no máximo 100 registros de cada doença, parte
das páginas de UBS, hospitais e CNES e apenas um ano de dengue. O SINAN ainda
precisa baixar o arquivo anual completo quando não está em cache. O ano padrão
é o atual; para escolher outro ano disponível, defina `DEMO_ANO` no ambiente
antes de executar o comando. Por exemplo:

```powershell
# Windows (PowerShell)
$env:DEMO_ANO = "2026"
npm run demo:setup
```

```bash
# macOS ou Linux
DEMO_ANO=2026 npm run demo:setup
```

O processo interrompe a coleta após nove minutos e informa o erro se as fontes
forem lentas ou estiverem indisponíveis; o primeiro download da imagem Docker,
a conexão e o computador afetam o tempo total. Se a coleta falhar, nenhuma
amostra nova é gravada no banco. Após configurar, abra dois terminais:

```bash
# Terminal 1: API conectada ao banco de demonstração
npm run demo:api
```

```bash
# Terminal 2: interface
npm run dev:web
```

Acesse **http://localhost:5173**. Pare outra API que esteja usando a porta
3000 antes de iniciar `demo:api`. A demonstração substitui apenas os dados do
seu próprio banco ao ser executada novamente. Para pará-lo sem apagar os dados,
use `make demo-down` ou
`docker compose -p sentinela-sp-demo -f compose.demo.yaml down`.

**A amostra é parcial e não representativa.** Contagens, tendências,
comparações, estabelecimentos, leitos e coordenadas podem estar ausentes ou
incompletos; não use os resultados para decisões de saúde. A API e o banco não
atualizam os dados automaticamente. Para obter o conjunto completo, siga a
opção abaixo.

### Opção completa

### 1. Pré-requisitos

- Git e Node.js 24 ou superior, com npm (`node --version` e `npm --version`).
- Docker com Docker Compose; inicie o Docker Desktop ou o serviço Docker antes
  de continuar (`docker compose version`).
- Python 3.10 ou superior com suporte a `venv` e `pip`, necessário para importar a dengue.
- Conexão com a internet e espaço em disco para baixar e processar os dados.
- GNU Make é opcional. Se não estiver disponível (por exemplo, no Windows),
  siga os comandos alternativos indicados abaixo.

### 2. Clonar e configurar

```bash
git clone https://github.com/luigi-gasparetti/sentinela-sp.git
cd sentinela-sp
npm install
```

Se ainda não existir um arquivo `.env` na raiz, crie-o a partir do exemplo.
Se já existir, preserve-o e confira suas configurações:

```powershell
# Windows (PowerShell)
Copy-Item .env.example .env
```

```bash
# macOS ou Linux
cp .env.example .env
```

Os valores de exemplo são para desenvolvimento local. Se alterar a porta ou as
credenciais do PostgreSQL, atualize também `DATABASE_URL` no `.env`.

### 3. Preparar o Python para o ETL

Crie o ambiente virtual e instale as dependências. O runner procura
`.venv-sinan` automaticamente; não é necessário ativá-lo.

```powershell
# Windows (PowerShell)
py -3 -m venv .venv-sinan
.\.venv-sinan\Scripts\python.exe -m pip install pandas pyarrow
```

```bash
# macOS ou Linux
python3 -m venv .venv-sinan
.venv-sinan/bin/python -m pip install pandas pyarrow
```

Se a variável de ambiente `PYTHON` estiver definida, o runner usa esse
interpretador em vez do ambiente virtual; ele também precisa dessas
dependências.

### 4. Criar o banco e carregar os dados

Escolha o intervalo de anos de dengue que deseja manter no banco e execute:

```bash
make db-setup ANOS=2025-2026
```

Sem GNU Make, execute as mesmas etapas **na ordem**, aguardando o término de
cada uma:

```bash
npm run db:up
docker compose ps
npm run db:push -w @sentinela/api
npm run etl:arboviroses -w @sentinela/api -- --anos 2025-2026
npm run etl:facilities -w @sentinela/api
npm run db:refresh-notifications -w @sentinela/api
```

Após `db:up`, aguarde o serviço `db` ficar saudável antes de executar
`db:push`. O banco usa a porta local 5432 por padrão; se ela estiver ocupada,
altere `POSTGRES_PORT` e a porta em `DATABASE_URL`. O volume do Docker conserva
os dados entre reinicializações.

O intervalo `2025-2026` é apenas um exemplo inclusivo: use anos disponíveis e
inclua **todos os anos de dengue que deseja manter**. O processo baixa arquivos
SINAN e consulta o DEMAS e o CNES; pode demorar, depende da disponibilidade das
fontes e grava arquivos ignorados pelo Git em `data/`. Não são necessários
arquivos JSON de exemplo. Se alguma etapa falhar, corrija o erro e execute
novamente; não avance para a próxima etapa manualmente.

### Atualizar um banco existente

Com o banco e o schema já configurados, execute:

```bash
make data-update ANOS=2025-2026
```

Sem Make, inicie o banco e execute os três comandos `etl:arboviroses`,
`etl:facilities` e `db:refresh-notifications` mostrados acima, na mesma ordem.
O importador lê as exportações geradas em `data/processed/`.

**Atenção:** cada atualização substitui todas as notificações existentes pelo
conjunto exportado, inclusive os anos de dengue fora do intervalo escolhido.
Não é uma atualização incremental. A substituição ocorre em uma transação e
preserva os estabelecimentos e leitos; o ETL de estabelecimentos atualiza UBS e
substitui os hospitais e seus retratos de leitos em uma transação separada.
Se uma exportação estiver ausente, inválida ou vazia para uma doença que já tem
notificações, a importação de notificações é abortada. Uma falha após a
atualização dos estabelecimentos pode deixar estes atualizados e as
notificações antigas: confira o erro e execute o processo novamente. Não rode
duas atualizações ao mesmo tempo.

O comando é manual: não existe agendamento automático. Mais detalhes sobre as
fontes e o ETL estão em [docs/etl/README.md](docs/etl/README.md).

### 5. Iniciar a aplicação

Abra **dois terminais** na raiz do projeto:

```bash
# Terminal 1: API
npm run dev:api
```

```bash
# Terminal 2: interface
npm run dev:web
```

Acesse **http://localhost:5173**. Mantenha os dois terminais e o Docker ativos.
Para encerrar cada servidor, pressione `Ctrl+C`; `npm run db:down` para o banco
sem remover seu volume. Nas próximas execuções, inicie o Docker, rode
`npm run db:up` e inicie os dois servidores; não é necessário importar tudo
novamente.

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
| `npm run db:seed -w @sentinela/api` | Importa notificações e estabelecimentos dos arquivos locais |
| `npm run db:refresh-notifications -w @sentinela/api` | Substitui as notificações pelas exportações ETL |
| `make db-setup ANOS=2025-2026` | Inicia o banco, sincroniza o schema e importa os dados |
| `make data-update ANOS=2025-2026` | Atualiza os dados de um banco já configurado |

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
