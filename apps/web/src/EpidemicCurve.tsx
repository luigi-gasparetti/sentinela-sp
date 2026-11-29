import { useEffect, useMemo, useState } from 'react';
import type { EpidemicCurveResponse, EpidemicCurveWeek } from '@sentinela/shared';

type DiseaseKey = 'dengue' | 'chikungunya' | 'zika';
type CurveStatus = 'loading' | 'ready' | 'error';

const series: { key: DiseaseKey; label: string; color: string }[] = [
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

function weekLabel(week: EpidemicCurveWeek): string {
  return `${String(week.epiWeek).padStart(2, '0')}/${String(week.epiYear).slice(-2)}`;
}

function linePath(
  weeks: EpidemicCurveWeek[],
  disease: DiseaseKey,
  xFor: (index: number) => number,
  yFor: (count: number) => number,
): string {
  let drawing = false;
  const commands: string[] = [];

  weeks.forEach((week, index) => {
    const count = week[disease];
    if (count === null) {
      drawing = false;
      return;
    }

    commands.push(`${drawing ? 'L' : 'M'} ${xFor(index)} ${yFor(count)}`);
    drawing = true;
  });

  return commands.join(' ');
}

export function EpidemicCurve() {
  const [response, setResponse] = useState<EpidemicCurveResponse | null>(null);
  const [status, setStatus] = useState<CurveStatus>('loading');
  const [reload, setReload] = useState(0);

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

  const weeks = useMemo(() => (response?.weeks ?? []).slice(-52), [response]);
  const plot = useMemo(() => {
    const innerWidth = chart.width - chart.left - chart.right;
    const innerHeight = chart.height - chart.top - chart.bottom;
    const highestCount = Math.max(
      0,
      ...weeks.flatMap((week) =>
        series.flatMap(({ key }) => {
          const count = week[key];
          return count === null ? [] : [count];
        }),
      ),
    );
    const step = Math.max(1, Math.ceil(highestCount / 4));
    const topCount = step * 4;
    const xFor = (index: number) =>
      chart.left + (weeks.length <= 1 ? innerWidth / 2 : (index * innerWidth) / (weeks.length - 1));
    const yFor = (count: number) => chart.top + innerHeight - (count / topCount) * innerHeight;

    return { step, xFor, yFor };
  }, [weeks]);

  const xTicks = useMemo(() => {
    if (weeks.length === 0) return [];
    const indexes = new Set(
      Array.from({ length: Math.min(6, weeks.length) }, (_, index) =>
        Math.round((index * (weeks.length - 1)) / (Math.min(6, weeks.length) - 1 || 1)),
      ),
    );
    return [...indexes].flatMap((index) => {
      const week = weeks[index];
      return week ? [{ index, week }] : [];
    });
  }, [weeks]);

  return (
    <section className="epidemic-card" aria-label="Curva epidêmica semanal">
      {status === 'loading' ? (
        <div className="epidemic-message" role="status">
          <span className="loading-spinner" aria-hidden="true" />
          Carregando notificações…
        </div>
      ) : status === 'error' ? (
        <div className="epidemic-message epidemic-message--error" role="alert">
          <p>Não foi possível carregar a curva epidêmica agora.</p>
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
      ) : weeks.length === 0 ? (
        <div className="epidemic-message" role="status">
          <p>Ainda não há notificações para exibir.</p>
          <span>Os dados aparecerão aqui quando a base de notificações for carregada.</span>
        </div>
      ) : (
        <>
          <div className="epidemic-card__header">
            <div>
              <h2>Notificações por semana epidemiológica</h2>
              <p>
                Residentes do município de São Paulo · últimas {weeks.length} semanas disponíveis
              </p>
            </div>
          </div>
          <div className="epidemic-chart-scroll">
            <svg
              className="epidemic-chart"
              viewBox={`0 0 ${chart.width} ${chart.height}`}
              role="img"
              aria-label="Curva semanal de notificações de dengue, chikungunya e zika"
            >
              <title>Curva epidêmica semanal de arboviroses em São Paulo</title>
              <desc>
                Notificações agrupadas pela semana epidemiológica de início dos sintomas. Contagens
                pequenas podem ser suprimidas para preservar a privacidade.
              </desc>
              {[0, 1, 2, 3, 4].map((tick) => {
                const count = plot.step * tick;
                const y = plot.yFor(count);
                return (
                  <g className="epidemic-chart__grid-row" key={count}>
                    <line x1={chart.left} x2={chart.width - chart.right} y1={y} y2={y} />
                    <text x={chart.left - 10} y={y + 4} textAnchor="end">
                      {count}
                    </text>
                  </g>
                );
              })}
              {xTicks.map(({ index, week }) => (
                <text
                  className="epidemic-chart__x-label"
                  key={`${week.epiYear}-${week.epiWeek}`}
                  x={plot.xFor(index)}
                  y={chart.height - 16}
                  textAnchor="middle"
                >
                  {weekLabel(week)}
                </text>
              ))}
              {series.map(({ key, label, color }) => (
                <g key={key}>
                  <path
                    className="epidemic-chart__line"
                    d={linePath(weeks, key, plot.xFor, plot.yFor)}
                    stroke={color}
                  />
                  {weeks.map((week, index) => {
                    const count = week[key];
                    if (count === null) return null;
                    return (
                      <circle
                        className="epidemic-chart__point"
                        cx={plot.xFor(index)}
                        cy={plot.yFor(count)}
                        fill={color}
                        key={`${key}-${week.epiYear}-${week.epiWeek}`}
                        r="2.8"
                      >
                        <title>
                          {`${label}, SE ${weekLabel(week)}: ${count.toLocaleString('pt-BR')} notificações`}
                        </title>
                      </circle>
                    );
                  })}
                </g>
              ))}
            </svg>
          </div>
          <div className="epidemic-legend" role="list" aria-label="Legenda da curva">
            {series.map(({ key, label, color }) => (
              <span key={key} role="listitem">
                <i style={{ backgroundColor: color }} aria-hidden="true" />
                {label}
              </span>
            ))}
          </div>
          <p className="epidemic-card__note">
            Período definido pela semana de início dos sintomas. Contagens de 1 a 4 são suprimidas
            para proteger a privacidade.
          </p>
        </>
      )}
    </section>
  );
}
