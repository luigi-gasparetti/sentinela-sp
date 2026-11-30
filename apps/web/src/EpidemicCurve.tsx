import { useEffect, useMemo, useState } from 'react';
import {
  AGE_GROUPS,
  type Doenca,
  type EpidemicCurveResponse,
  type EpidemicCurveWeek,
} from '@sentinela/shared';
import { HospitalizationByAge } from './HospitalizationByAge.tsx';
import { RegisteredBedCapacity } from './RegisteredBedCapacity.tsx';

type DiseaseFilter = 'all' | Doenca;
type CurveStatus = 'loading' | 'ready' | 'error';

const diseaseSeries: { key: Doenca; label: string; color: string }[] = [
  { key: 'dengue', label: 'Dengue', color: '#b94235' },
  { key: 'chikungunya', label: 'Chikungunya', color: '#9a6a00' },
  { key: 'zika', label: 'Zika', color: '#426fbe' },
];

const chart = {
  width: 820,
  height: 330,
  left: 58,
  right: 18,
  top: 18,
  bottom: 48,
};

interface CurvePoint {
  epiWeek: number;
  count: number | null;
}

interface CurveLine {
  key: string;
  label: string;
  color: string;
  year: number;
  points: CurvePoint[];
}

type DiseaseCounts = Pick<EpidemicCurveWeek, 'all' | Doenca>;

function linePath(
  points: CurvePoint[],
  xFor: (index: number) => number,
  yFor: (count: number) => number,
): string {
  const visiblePoints = points.flatMap(({ count }, index) =>
    count === null ? [] : [{ x: xFor(index), y: yFor(count) }],
  );
  const firstPoint = visiblePoints[0];
  if (!firstPoint) return '';

  const slopes = visiblePoints.slice(1).map((point, index) => {
    const previous = visiblePoints[index]!;
    return (point.y - previous.y) / (point.x - previous.x);
  });
  const tangents = new Array<number>(visiblePoints.length);
  tangents[0] = slopes[0] ?? 0;
  tangents[tangents.length - 1] = slopes[slopes.length - 1] ?? 0;

  for (let index = 1; index < visiblePoints.length - 1; index += 1) {
    const previousSlope = slopes[index - 1]!;
    const nextSlope = slopes[index]!;
    if (previousSlope * nextSlope <= 0) {
      tangents[index] = 0;
      continue;
    }

    const previousWidth = visiblePoints[index]!.x - visiblePoints[index - 1]!.x;
    const nextWidth = visiblePoints[index + 1]!.x - visiblePoints[index]!.x;
    const previousWeight = 2 * nextWidth + previousWidth;
    const nextWeight = nextWidth + 2 * previousWidth;
    tangents[index] =
      (previousWeight + nextWeight) / (previousWeight / previousSlope + nextWeight / nextSlope);
  }

  const commands = [`M ${firstPoint.x} ${firstPoint.y}`];
  for (let index = 0; index < visiblePoints.length - 1; index += 1) {
    const start = visiblePoints[index]!;
    const end = visiblePoints[index + 1]!;
    const width = end.x - start.x;
    commands.push(
      `C ${start.x + width / 3} ${start.y + (tangents[index]! * width) / 3} ${end.x - width / 3} ${end.y - (tangents[index + 1]! * width) / 3} ${end.x} ${end.y}`,
    );
  }

  return commands.join(' ');
}

function weekLabel(week: number): string {
  return `SE ${String(week).padStart(2, '0')}`;
}

function countFor(week: DiseaseCounts, disease: DiseaseFilter): number | null {
  return disease === 'all' ? week.all : week[disease];
}

export function EpidemicCurve() {
  const [response, setResponse] = useState<EpidemicCurveResponse | null>(null);
  const [status, setStatus] = useState<CurveStatus>('loading');
  const [reload, setReload] = useState(0);
  const [disease, setDisease] = useState<DiseaseFilter>('all');

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/epidemic-curve', { signal: controller.signal })
      .then(async (result) => {
        if (!result.ok) {
          throw new Error(`Falha ao carregar a curva epidêmica (${result.status}).`);
        }
        return (await result.json()) as EpidemicCurveResponse;
      })
      .then((body) => {
        setResponse(body);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setStatus('error');
      });

    return () => controller.abort();
  }, [reload]);

  const currentYear = response?.availableYears.at(-1) ?? null;
  const previousYear =
    currentYear !== null && response?.availableYears.includes(currentYear - 1)
      ? currentYear - 1
      : null;
  const currentWeeks = useMemo(
    () => response?.weeks.filter((week) => week.epiYear === currentYear) ?? [],
    [currentYear, response],
  );
  const latestEpiWeek = currentWeeks.at(-1)?.epiWeek ?? null;
  const currentByWeek = useMemo(
    () => new Map(currentWeeks.map((week) => [week.epiWeek, week])),
    [currentWeeks],
  );
  const previousByWeek = useMemo(
    () =>
      new Map(
        (response?.weeks ?? [])
          .filter((week) => week.epiYear === previousYear)
          .map((week) => [week.epiWeek, week]),
      ),
    [previousYear, response],
  );

  const lines = useMemo<CurveLine[]>(() => {
    if (currentYear === null || currentByWeek.size === 0) return [];
    const selectedSeries =
      disease === 'all' ? diseaseSeries : diseaseSeries.filter(({ key }) => key === disease);
    const years = previousYear === null ? [currentYear] : [currentYear, previousYear];

    return years.flatMap((year) => {
      const source = year === currentYear ? currentByWeek : previousByWeek;
      return selectedSeries.map(({ key, label, color }) => ({
        key: `${key}-${year}`,
        label,
        color,
        year,
        points: currentWeeks.map(({ epiWeek }) => {
          const week = source.get(epiWeek);
          return { epiWeek, count: week ? countFor(week, key) : null };
        }),
      }));
    });
  }, [currentByWeek, currentWeeks, currentYear, disease, previousByWeek, previousYear]);
  const drawLines = [...lines].sort((left, right) => left.year - right.year);

  const plot = useMemo(() => {
    const innerWidth = chart.width - chart.left - chart.right;
    const innerHeight = chart.height - chart.top - chart.bottom;
    const highestCount = Math.max(
      0,
      ...lines.flatMap((line) =>
        line.points.flatMap(({ count }) => (count === null ? [] : [count])),
      ),
    );
    const step = Math.max(1, Math.ceil(highestCount / 4));
    const topCount = step * 4;
    const xFor = (index: number) =>
      chart.left +
      (currentWeeks.length <= 1
        ? innerWidth / 2
        : (index * innerWidth) / (currentWeeks.length - 1));
    const yFor = (count: number) => chart.top + innerHeight - (count / topCount) * innerHeight;

    return { step, xFor, yFor };
  }, [currentWeeks.length, lines]);

  const xTicks = useMemo(() => {
    if (currentWeeks.length === 0) return [];
    const count = Math.min(6, currentWeeks.length);
    const indexes = new Set(
      Array.from({ length: count }, (_, index) =>
        Math.round((index * (currentWeeks.length - 1)) / (count - 1 || 1)),
      ),
    );
    return [...indexes].flatMap((index) => {
      const week = currentWeeks[index];
      return week ? [{ index, epiWeek: week.epiWeek }] : [];
    });
  }, [currentWeeks]);

  const ageRows = useMemo(
    () =>
      AGE_GROUPS.map(({ key, label }) => {
        const group = response?.ageGroups.find((item) => item.ageGroup === key);
        return { key, label, count: group ? countFor(group, disease) : null };
      }),
    [disease, response],
  );
  const highestAgeCount = Math.max(
    0,
    ...ageRows.flatMap(({ count }) => (count === null ? [] : [count])),
  );
  return (
    <div className="epidemic-panels epidemic-panels--with-aside">
      <section
        className="epidemic-card"
        aria-label="Panorama semanal de dengue, zika e chikungunya"
      >
        {status === 'loading' ? (
          <div className="epidemic-message" role="status">
            <span className="loading-spinner" aria-hidden="true" />
            Carregando casos…
          </div>
        ) : status === 'error' ? (
          <div className="epidemic-message epidemic-message--error" role="alert">
            <p>Não foi possível carregar os casos agora.</p>
            <button
              type="button"
              onClick={() => {
                setStatus('loading');
                setReload((value) => value + 1);
              }}
            >
              Tentar novamente
            </button>
          </div>
        ) : currentWeeks.length === 0 ? (
          <div className="epidemic-message" role="status">
            <p>Ainda não há casos para mostrar.</p>
            <span>Os dados aparecerão aqui quando forem carregados.</span>
          </div>
        ) : (
          <>
            <div className="epidemic-card__header">
              <div>
                <h2>Casos notificados por semana</h2>
                <p>
                  Moradores da cidade de São Paulo · semana epidemiológica (SE) é a contagem de
                  semanas do ano usada pela saúde pública
                </p>
              </div>
              <div className="disease-filter" role="group" aria-label="Filtrar por doença">
                {(
                  [
                    ['all', 'Todas'],
                    ['dengue', 'Dengue'],
                    ['zika', 'Zika'],
                    ['chikungunya', 'Chikungunya'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    className={`disease-filter__button${disease === value ? ' disease-filter__button--active' : ''}`}
                    type="button"
                    aria-pressed={disease === value}
                    onClick={() => setDisease(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="epidemic-chart-scroll"
              tabIndex={0}
              role="region"
              aria-label="Gráfico de casos por semana (use as setas para rolar)"
            >
              <svg
                className="epidemic-chart"
                viewBox={`0 0 ${chart.width} ${chart.height}`}
                role="img"
                aria-label={`Casos semanais de ${disease === 'all' ? 'dengue, zika e chikungunya' : disease} comparando ${currentYear}${previousYear === null ? '' : ` e ${previousYear}`}`}
              >
                <title>Curva semanal de casos de dengue, zika e chikungunya em São Paulo</title>
                <desc>
                  {previousYear === null
                    ? `Círculos preenchidos e linhas contínuas representam ${currentYear}. A linha liga os pontos visíveis; os trechos sobre semanas sem número são só um guia, não valores reais.`
                    : `Círculos preenchidos e linhas contínuas representam ${currentYear}; círculos maiores e translúcidos com linhas tracejadas representam ${previousYear}. A linha liga os pontos visíveis; os trechos sobre semanas sem número são só um guia, não valores reais. Os anos estão alinhados pela semana até ${weekLabel(currentWeeks.at(-1)?.epiWeek ?? 1)}.`}
                </desc>
                {[0, 1, 2, 3, 4].map((tick) => {
                  const count = plot.step * tick;
                  const y = plot.yFor(count);
                  return (
                    <g className="epidemic-chart__grid-row" key={count}>
                      <line x1={chart.left} x2={chart.width - chart.right} y1={y} y2={y} />
                      <text x={chart.left - 10} y={y + 4} textAnchor="end">
                        {count.toLocaleString('pt-BR')}
                      </text>
                    </g>
                  );
                })}
                {xTicks.map(({ index, epiWeek }) => (
                  <text
                    className="epidemic-chart__x-label"
                    key={epiWeek}
                    x={plot.xFor(index)}
                    y={chart.height - 16}
                    textAnchor="middle"
                  >
                    {weekLabel(epiWeek)}
                  </text>
                ))}
                {drawLines.map((line) => {
                  const isPreviousYear = line.year === previousYear;
                  return (
                    <path
                      className={`epidemic-chart__line${isPreviousYear ? ' epidemic-chart__line--previous' : ''}`}
                      d={linePath(line.points, plot.xFor, plot.yFor)}
                      key={line.key}
                      stroke={line.color}
                      strokeDasharray={isPreviousYear ? '7 5' : undefined}
                    />
                  );
                })}
                {[...drawLines].reverse().map((line) => {
                  const isPreviousYear = line.year === previousYear;
                  return (
                    <g key={line.key}>
                      {line.points.map(({ epiWeek, count }, index) => {
                        if (count === null) return null;
                        return (
                          <circle
                            className={`epidemic-chart__point${isPreviousYear ? ' epidemic-chart__point--previous' : ''}`}
                            cx={plot.xFor(index)}
                            cy={plot.yFor(count)}
                            fill={line.color}
                            key={`${line.key}-${epiWeek}`}
                            r={isPreviousYear ? 5.2 : 3.7}
                          >
                            <title>
                              {`${line.label}, ${line.year}, ${weekLabel(epiWeek)}: ${count.toLocaleString('pt-BR')} notificações`}
                            </title>
                          </circle>
                        );
                      })}
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="epidemic-legend" role="list" aria-label="Legenda da comparação">
              {lines.map((line) => (
                <span key={line.key} role="listitem">
                  <svg className="epidemic-legend__sample" viewBox="0 0 42 18" aria-hidden="true">
                    <line
                      x1="1"
                      x2="41"
                      y1="9"
                      y2="9"
                      stroke={line.color}
                      strokeDasharray={line.year === previousYear ? '7 5' : undefined}
                      strokeWidth={line.year === previousYear ? 2 : 3}
                    />
                    {line.year === previousYear ? (
                      <circle
                        cx="21"
                        cy="9"
                        fill={line.color}
                        opacity="0.55"
                        r="5"
                        stroke="#fff"
                        strokeWidth="1.6"
                      />
                    ) : (
                      <circle
                        cx="21"
                        cy="9"
                        r="4"
                        fill={line.color}
                        stroke="#fff"
                        strokeWidth="1.5"
                      />
                    )}
                  </svg>
                  {line.label} · {line.year} (
                  {line.year === previousYear ? 'ano anterior' : 'ano atual'} ·{' '}
                  {line.points.filter(({ count }) => count !== null).length}/{line.points.length}{' '}
                  semanas visíveis)
                </span>
              ))}
            </div>
            <p className="epidemic-card__comparison-note">
              {previousYear === null ? (
                'Não há dados do ano anterior para comparação neste período.'
              ) : (
                <>
                  Círculos preenchidos e linha contínua: {currentYear}. Círculos maiores e
                  translúcidos com linha tracejada: {previousYear}. As linhas ligam os pontos
                  visíveis; os trechos sobre semanas sem número são só um guia, não valores reais.
                  As semanas estão alinhadas; a comparação vai até{' '}
                  {weekLabel(currentWeeks.at(-1)?.epiWeek ?? 1)}. Semana sem marcador pode ter
                  número oculto para proteger a privacidade.{' '}
                  {disease === 'all'
                    ? 'A escala vertical é compartilhada; filtre uma doença para ampliar a curva.'
                    : `Escala vertical ajustada para ${diseaseSeries.find(({ key }) => key === disease)?.label ?? disease}.`}
                </>
              )}
            </p>

            <details className="epidemic-table">
              <summary>Ver os números do gráfico em tabela</summary>
              <div
                className="epidemic-table__scroll"
                tabIndex={0}
                role="region"
                aria-label="Tabela de casos por semana"
              >
                <table>
                  <caption className="sr-only">Casos notificados por semana</caption>
                  <thead>
                    <tr>
                      <th scope="col">Semana</th>
                      {lines.map((line) => (
                        <th scope="col" key={line.key}>
                          {line.label} {line.year}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {currentWeeks.map(({ epiWeek }, index) => (
                      <tr key={epiWeek}>
                        <th scope="row">{weekLabel(epiWeek)}</th>
                        {lines.map((line) => {
                          const count = line.points[index]?.count ?? null;
                          return (
                            <td key={line.key}>
                              {count === null ? 'Oculto' : count.toLocaleString('pt-BR')}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>

            <section className="age-distribution" aria-labelledby="age-distribution-title">
              <div className="age-distribution__header">
                <div>
                  <h3 id="age-distribution-title">Casos por faixa de idade</h3>
                  <p>Distribuição no ano {currentYear}</p>
                </div>
                <span className="age-distribution__unit">Casos notificados</span>
              </div>
              <div className="age-bars" role="list" aria-label="Casos notificados por faixa etária">
                {ageRows.map(({ key, label, count }) => (
                  <div className="age-bar" key={key} role="listitem">
                    <span className="age-bar__label">{label}</span>
                    <div
                      className="age-bar__track"
                      role="img"
                      aria-label={`${label}: ${count === null ? 'contagem oculta' : `${count.toLocaleString('pt-BR')} notificações`}`}
                    >
                      {count !== null && count > 0 && (
                        <span
                          className="age-bar__fill"
                          style={{
                            width: `${Math.max(2, (count / highestAgeCount) * 100)}%`,
                          }}
                        />
                      )}
                    </div>
                    <span
                      className={`age-bar__value${count === null ? ' age-bar__value--suppressed' : ''}`}
                    >
                      {count === null ? 'Oculto' : count.toLocaleString('pt-BR')}
                    </span>
                  </div>
                ))}
              </div>
            </section>
            <p className="epidemic-card__note">
              Faixas de idade: 0–14, 15–29, 30–59 e 60 anos ou mais. Números de 1 a 4 casos ficam
              ocultos para proteger a privacidade das pessoas.
            </p>
          </>
        )}
      </section>
      <aside className="epidemic-panels__aside" aria-label="Gravidade e leitos hospitalares">
        {status === 'ready' && response && currentYear !== null && latestEpiWeek !== null && (
          <HospitalizationByAge
            data={response.hospitalizationByAge}
            epiYear={currentYear}
            throughWeek={latestEpiWeek}
          />
        )}
        <RegisteredBedCapacity />
      </aside>
    </div>
  );
}
