# Relatório de refatorações – Sentinela SP

Relatório das refatorações realizadas (issue #36).

> **Nota sobre a origem:** a issue pede que o relatório parta dos commits `refactor`. Até 30/11/2026 o histórico (`git log --all`) **não contém nenhum commit com o prefixo `refactor`**: as refatorações foram feitas dentro de commits de funcionalidade. Por isso, este relatório foi montado a partir da análise dos diffs desses commits, indicando o commit de cada mudança. Para registrar no padrão da issue, as mudanças abaixo podem ser descritas em commits `refactor:` ao fazer o *squash*/documentação final.

## Resumo

| # | Refatoração | Code smell | Commit | Verificação |
|---|---|---|---|---|
| R1 | Extrair decodificação de idade de `seed.ts` para `age.ts` | Função longa e regra de domínio no script de carga; lógica não testável | `73be4a5` | `age.test.ts` (3 testes) |
| R2 | Extrair `loadFacilitiesInTransaction` de `loadFacilities` | Função monolítica com a transação embutida; impossível reutilizar a carga em outra transação | `73be4a5` | `load.test.ts` |
| R3 | Substituir a tabela de códigos de classificação duplicada em `seed.ts` pela regra do ETL | Código duplicado e números mágicos (`'1'`, `'2'`, `'5'`…) | `6f08ca9`, `047f0a5` | `etlSeed.test.ts`, `seed.test.ts` |
| R4 | Tornar `seed.ts` importável e inserir notificações em lotes | Efeito colateral na importação (`main()` sempre executado); insert único gigante | `6f08ca9` | `seed.test.ts`; carga real de 916 unidades |
| R5 | Restringir o parâmetro de `interpretarClassificacaoFinal` | Parâmetro mais amplo que o necessário (acoplamento) | `6f08ca9` | `classification.test.ts`, `typecheck` |

Nenhuma refatoração alterou o comportamento observável: a suíte de testes passou antes e depois (196 testes na API).

---

## R1 – Decodificação de idade extraída para `age.ts`

- **Motivo (code smell):** *Long Method / Divergent Change*. `seed.ts` misturava leitura de arquivos, mapeamento de registros e a regra de domínio de decodificar `NU_IDADE_N` (unidade + valor), a idade legada e o fallback por ano de nascimento. A regra também é necessária para as faixas etárias (US02/US11), mas estava presa a um script de carga e sem testes.
- **Mudança:** a função `parseAgeYears` saiu de `apps/api/src/db/seed.ts` e virou `decodeAgeYears` em `apps/api/src/db/age.ts`, recebendo valores simples em vez do registro bruto, com testes dedicados (`age.test.ts`: formato `NU_IDADE_N`, fallback legado/ano de nascimento, idades inválidas e unidades desconhecidas).

Antes (`seed.ts`):

```ts
function parseAgeYears(record: JsonRecord, referenceDate: string | null): number | null {
  const encodedAge = valueAsText(record.nu_idade_n);
  if (encodedAge && /^\d{4}$/.test(encodedAge)) { /* … 25 linhas … */ }
  /* … */
}
// …
ageYears: parseAgeYears(record, symptomOnsetAt ?? notifiedAt),
```

Depois:

```ts
import { decodeAgeYears } from './age.ts';
// …
ageYears: decodeAgeYears(
  record.nu_idade_n,
  record.nu_idade,
  parseInteger(record.ano_nasc),
  symptomOnsetAt ?? notifiedAt,
),
```

- **Resultado:** `seed.ts` perdeu cerca de 28 linhas, a regra tem um único dono e passou a ter cobertura (`age.ts` com 92,3% de instruções).

## R2 – `loadFacilitiesInTransaction`

- **Motivo (code smell):** *Long Method* e baixa reutilização. `loadFacilities` abria a transação e continha toda a lógica (upsert de UBS, remoção das que saíram, recarga de hospitais e snapshots de leitos), de modo que só podia ser usada com uma transação própria.
- **Mudança:** a lógica foi movida para `loadFacilitiesInTransaction(tx, …)`, que aceita qualquer objeto com `insert`/`delete` (`type FacilityLoadTransaction = Pick<NodePgDatabase, 'insert' | 'delete'>`). `loadFacilities` ficou como um invólucro de uma linha.

Antes:

```ts
return db.transaction(async (tx) => {
  const now = new Date();
  // … toda a lógica de carga …
});
```

Depois:

```ts
return db.transaction((tx) => loadFacilitiesInTransaction(tx, primaryCare, hospitals));

export async function loadFacilitiesInTransaction(tx: FacilityLoadTransaction, primaryCare, hospitals) {
  const now = new Date();
  // … mesma lógica, um nível a menos de indentação …
}
```

- **Resultado:** a carga de estabelecimentos pode ser composta com outras operações na mesma transação e testada com um duplo de `tx` simples. Comportamento idêntico (`load.test.ts` continua passando).

## R3 – Regra de classificação final reutilizada do ETL

- **Motivo (code smell):** *Duplicated Code* e *Magic Numbers*. `seed.ts` repetia, em `parseConfirmation`, a tabela de códigos de classificação final (dengue `1,2,3,4,10,11,12` confirmados, `5` descartado; demais doenças `1` e `2`), que já existe no ETL (`interpretarClassificacaoFinal`). Qualquer correção na regra precisaria ser feita em dois lugares.
- **Mudança:** `parseConfirmation` passou a delegar para `confirmationFromClassification` (`etlSeed.ts`), que usa `normalizarNotificacao` + `interpretarClassificacaoFinal` do ETL.

Antes:

```ts
if (disease === 'dengue' && ['1', '2', '3', '4', '10', '11', '12'].includes(classification)) return true;
if (disease !== 'dengue' && classification === '1') return true;
if ((disease === 'dengue' && classification === '5') || (disease !== 'dengue' && classification === '2')) return false;
return null;
```

Depois:

```ts
function parseConfirmation(disease: Disease, value: unknown): boolean | null {
  return confirmationFromClassification(disease, value);
}
```

- **Resultado:** uma única fonte de verdade para "confirmado/descartado/indefinido", usada pelo ETL e pela carga; coberta por `etlSeed.test.ts`.

## R4 – `seed.ts` sem efeito colateral na importação e com inserção em lotes

- **Motivo (code smell):** *Side effects on import* e *Long Method*. O módulo executava `main()` ao ser importado, o que impedia testar funções como `notificationFromRecord`; além disso, todas as notificações eram inseridas em um único `insert`, o que não escala para o volume dos microdados do SINAN.
- **Mudança:** `notificationFromRecord` passou a ser exportada; `main()` só roda quando o arquivo é o ponto de entrada; as notificações são inseridas em lotes de 1000.

Antes:

```ts
if (linkedNotifications.length) {
  await tx.insert(arbovirusNotifications).values(linkedNotifications);
}
// …
main().catch(/* … */);
```

Depois:

```ts
const notificationBatchSize = 1000;
for (let index = 0; index < linkedNotifications.length; index += notificationBatchSize) {
  await tx.insert(arbovirusNotifications).values(linkedNotifications.slice(index, index + notificationBatchSize));
}
// …
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(/* … */);
}
```

- **Resultado:** `seed.test.ts` pode importar o módulo sem tocar no banco; a carga das notificações do SINAN em volume passa a ser feita em partes menores.

## R5 – Parâmetro mínimo em `interpretarClassificacaoFinal`

- **Motivo (code smell):** acoplamento excessivo. A função recebia a `NotificacaoNormalizada` inteira, embora usasse apenas `doenca` e `classificacaoFinal`; isso obrigava quem só tinha esses dois campos (como a carga do banco, R3) a montar uma notificação completa.
- **Mudança:**

```ts
// antes
export function interpretarClassificacaoFinal(notificacao: NotificacaoNormalizada)
// depois
export function interpretarClassificacaoFinal(
  notificacao: Pick<NotificacaoNormalizada, 'doenca' | 'classificacaoFinal'>,
)
```

- **Resultado:** assinatura compatível com todos os chamadores existentes, sem mudança de comportamento (`classification.test.ts`, `tsc --noEmit`).

---

## Validação

Depois das refatorações e das funcionalidades seguintes, a suíte completa foi executada em 30/11/2026: 24 arquivos / 196 testes na API e 2 arquivos / 11 testes no front-end, todos aprovados; `npm run typecheck` e `npm run lint` sem erros (ver [relatório de testes](./relatorio-de-testes.md)).

## Oportunidades não realizadas

- `App.tsx` (~17 KB), `EpidemicCurve.tsx` (~20 KB) e `SymptomReport.tsx` (~18 KB) concentram estado, busca de dados e apresentação; extrair hooks (`useFacilities`, `useEpidemicCurve`) e subcomponentes reduziria o tamanho, mas não foi feito para não arriscar regressões sem testes de componente.
- `styles.css` (~40 KB) em um único arquivo poderia ser dividido por componente.
