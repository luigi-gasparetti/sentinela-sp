import {
  AGE_GROUPS,
  type EpidemicHospitalizationByAge as HospitalizationData,
} from '@sentinela/shared';

const percentageFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  maximumFractionDigits: 1,
});
const ringCircumference = 2 * Math.PI * 32;

function percentage(value: number | null): string {
  return value === null ? 'Oculto' : percentageFormatter.format(value);
}

export function HospitalizationByAge({
  data,
  epiYear,
  throughWeek,
}: {
  data: HospitalizationData;
  epiYear: number;
  throughWeek: number;
}) {
  const maximumProportion = Math.max(0, ...data.ageGroups.map(({ proportion }) => proportion ?? 0));

  return (
    <section className="hospitalization-card" aria-labelledby="hospitalization-title">
      <header className="hospitalization-card__header">
        <div>
          <h2 id="hospitalization-title">Internações por idade</h2>
          <p>De cada 100 casos notificados, quantos precisaram ser internados.</p>
        </div>
        <span className="hospitalization-card__scope">Dengue, zika e chikungunya</span>
      </header>

      <div className="hospitalization-card__summary">
        <div
          className="hospitalization-summary"
          role="img"
          aria-label={`Proporção geral: ${percentage(data.overallProportion)}`}
        >
          <svg viewBox="0 0 84 84" aria-hidden="true">
            <circle className="hospitalization-summary__track" cx="42" cy="42" r="32" />
            {data.overallProportion !== null && (
              <circle
                className="hospitalization-summary__value"
                cx="42"
                cy="42"
                r="32"
                strokeDasharray={`${ringCircumference} ${ringCircumference}`}
                strokeDashoffset={ringCircumference * (1 - data.overallProportion)}
                transform="rotate(-90 42 42)"
              />
            )}
          </svg>
          <div className="hospitalization-summary__text">
            <strong>{percentage(data.overallProportion)}</strong>
            <span>dos casos com dados completos</span>
          </div>
        </div>

        <div
          className="hospitalization-bars"
          role="list"
          aria-label="Internações por faixa de idade"
        >
          {AGE_GROUPS.map(({ key, label }) => {
            const proportion =
              data.ageGroups.find(({ ageGroup }) => ageGroup === key)?.proportion ?? null;
            const width =
              proportion === null || maximumProportion === 0
                ? 0
                : (proportion / maximumProportion) * 100;

            return (
              <div className="hospitalization-bar" key={key} role="listitem">
                <span className="hospitalization-bar__label">{label}</span>
                <div
                  className="hospitalization-bar__track"
                  role="img"
                  aria-label={`${label}: ${percentage(proportion)}`}
                >
                  <span className="hospitalization-bar__fill" style={{ width: `${width}%` }} />
                </div>
                <span
                  className={`hospitalization-bar__value${proportion === null ? ' hospitalization-bar__value--suppressed' : ''}`}
                >
                  {percentage(proportion)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <p className="hospitalization-card__note">
        Período: ano {epiYear}, até a semana {String(throughWeek).padStart(2, '0')} (SE). Só entram
        casos com idade e informação de internação preenchidas. Valores baseados em menos de 5 casos
        ficam ocultos para proteger a privacidade.
      </p>
    </section>
  );
}
