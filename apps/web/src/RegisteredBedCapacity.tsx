import { useEffect, useState } from 'react';
import type { HospitalBedCapacityResponse } from '@sentinela/shared';

type CapacityStatus = 'loading' | 'ready' | 'error';

function formatBeds(value: number | null): string {
  return value === null ? 'Não informado' : value.toLocaleString('pt-BR');
}

export function RegisteredBedCapacity() {
  const [capacity, setCapacity] = useState<HospitalBedCapacityResponse | null>(null);
  const [status, setStatus] = useState<CapacityStatus>('loading');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/hospital-bed-capacity', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Falha ao carregar leitos cadastrados (${response.status}).`);
        }
        return (await response.json()) as HospitalBedCapacityResponse;
      })
      .then((body) => {
        setCapacity(body);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setStatus('error');
      });

    return () => controller.abort();
  }, [reload]);

  return (
    <section className="bed-capacity-card" aria-labelledby="bed-capacity-title">
      <header className="bed-capacity-card__header">
        <div>
          <h2 id="bed-capacity-title">Leitos nos hospitais</h2>
          <p>Quantidade de leitos registrados nos hospitais da cidade.</p>
        </div>
      </header>

      {status === 'loading' ? (
        <div className="bed-capacity-card__message" role="status">
          <span className="loading-spinner" aria-hidden="true" />
          Carregando leitos cadastrados…
        </div>
      ) : status === 'error' ? (
        <div className="bed-capacity-card__message bed-capacity-card__message--error" role="alert">
          <p>Não foi possível carregar os leitos cadastrados agora.</p>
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
      ) : (
        <>
          <div className="bed-capacity-card__stats" role="list" aria-label="Leitos cadastrados">
            <article
              className="bed-capacity-stat"
              role="listitem"
              aria-label={`Leitos gerais cadastrados: ${formatBeds(capacity?.generalBeds ?? null)}`}
            >
              <span className="bed-capacity-stat__mark" aria-hidden="true">
                G
              </span>
              <span className="bed-capacity-stat__label">Leitos gerais</span>
              <strong className="bed-capacity-stat__value">
                {formatBeds(capacity?.generalBeds ?? null)}
              </strong>
            </article>
            <article
              className="bed-capacity-stat"
              role="listitem"
              aria-label={`Leitos de UTI cadastrados: ${formatBeds(capacity?.complementaryBeds ?? null)}`}
            >
              <span className="bed-capacity-stat__mark" aria-hidden="true">
                UTI
              </span>
              <span className="bed-capacity-stat__label">Leitos de UTI (cuidados intensivos)</span>
              <strong className="bed-capacity-stat__value">
                {formatBeds(capacity?.complementaryBeds ?? null)}
              </strong>
            </article>
          </div>

          <p className="bed-capacity-card__note">
            Soma dos leitos informados no registro mais recente de cada hospital. São leitos que
            existem no cadastro, não os que estão livres ou ocupados.
          </p>
        </>
      )}
    </section>
  );
}
