import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ALARM_SIGNS,
  COMMON_SYMPTOMS,
  classifyCareReferral,
  type FacilityCatalogItem,
  type FacilityType,
  type SymptomFrequencyResponse,
  type SymptomSelectionId,
} from '@sentinela/shared';

type CatalogStatus = 'loading' | 'ready' | 'error';
type FrequencyStatus = 'loading' | 'ready' | 'error';

interface Coordinates {
  latitude: number;
  longitude: number;
}

interface LocationResult {
  coordinates: Coordinates | null;
  message: string | null;
}

interface ReportResult {
  facilityType: FacilityType;
  coordinates: Coordinates | null;
  locationMessage: string | null;
}

interface NearbyFacility {
  facility: FacilityCatalogItem;
  distanceKm: number | null;
}

interface SymptomReportProps {
  facilities: FacilityCatalogItem[];
  catalogStatus: CatalogStatus;
}

function distanceInKm(from: Coordinates, to: Coordinates): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDifference = radians(to.latitude - from.latitude);
  const longitudeDifference = radians(to.longitude - from.longitude);
  const a =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(longitudeDifference / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function nearestFacilities(
  facilities: FacilityCatalogItem[],
  type: FacilityType,
  coordinates: Coordinates | null,
): NearbyFacility[] {
  const candidates = facilities.filter((facility) => facility.type === type);
  const ranked: NearbyFacility[] = coordinates
    ? candidates.flatMap((facility) => {
        if (facility.latitude === null || facility.longitude === null) return [];
        return [
          {
            facility,
            distanceKm: distanceInKm(coordinates, {
              latitude: facility.latitude,
              longitude: facility.longitude,
            }),
          },
        ];
      })
    : candidates.map((facility) => ({ facility, distanceKm: null }));

  ranked.sort((left, right) =>
    left.distanceKm !== null && right.distanceKm !== null
      ? left.distanceKm - right.distanceKm
      : left.facility.name.localeCompare(right.facility.name, 'pt-BR'),
  );
  return ranked.slice(0, 2);
}

function getVisitorLocation(): Promise<LocationResult> {
  if (!navigator.geolocation) {
    return Promise.resolve({
      coordinates: null,
      message:
        'A localização não está disponível. As unidades não estarão ordenadas por distância.',
    });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          coordinates: { latitude: coords.latitude, longitude: coords.longitude },
          message: null,
        }),
      (error) => {
        const message =
          error.code === error.PERMISSION_DENIED
            ? 'A localização foi recusada. As unidades não estarão ordenadas por distância.'
            : error.code === error.TIMEOUT
              ? 'A localização demorou demais. As unidades não estarão ordenadas por distância.'
              : 'Não foi possível obter a localização. As unidades não estarão ordenadas por distância.';
        resolve({ coordinates: null, message });
      },
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 8_000 },
    );
  });
}

function addressFor(facility: FacilityCatalogItem): string {
  return [
    [facility.street, facility.streetNumber].filter(Boolean).join(', '),
    facility.neighborhood,
    facility.postalCode ? `CEP ${facility.postalCode}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function formatDistance(distanceKm: number): string {
  return `${distanceKm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
}

function frequencyText(
  response: SymptomFrequencyResponse,
  selectedSymptoms: SymptomSelectionId[],
): string {
  if (response.denominator === null) {
    return 'Não há registros completos suficientes para divulgar esta frequência.';
  }
  if (response.denominator === 0) {
    return `Ainda não há notificações confirmadas com ficha de sintomas completa em ${response.epiYear}.`;
  }

  const selectedCommonSymptoms = COMMON_SYMPTOMS.filter(({ id }) =>
    selectedSymptoms.includes(id),
  ).map(({ id }) => id);
  const pattern = response.patterns.find(({ symptoms }) =>
    sameSymptomSet(symptoms, selectedCommonSymptoms),
  );
  if (pattern?.count === null) {
    return 'A frequência desta combinação não é divulgada para proteger a privacidade.';
  }

  const percentage = pattern ? Math.round((pattern.count / response.denominator) * 100) : 0;
  return `Entre as notificações confirmadas de chikungunya e zika em São Paulo, em ${response.epiYear}, ${percentage}% também registraram esta combinação de sintomas.`;
}

function sameSymptomSet(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((symptom, index) => symptom === right[index]);
}

export function SymptomReport({ facilities, catalogStatus }: SymptomReportProps) {
  const [selectedSymptoms, setSelectedSymptoms] = useState<SymptomSelectionId[]>([]);
  const [frequency, setFrequency] = useState<SymptomFrequencyResponse | null>(null);
  const [frequencyStatus, setFrequencyStatus] = useState<FrequencyStatus>('loading');
  const [frequencyReload, setFrequencyReload] = useState(0);
  const [report, setReport] = useState<ReportResult | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const locationRequestId = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/symptom-frequency', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Falha ao carregar o contexto dos sintomas (${response.status}).`);
        }
        return (await response.json()) as SymptomFrequencyResponse;
      })
      .then((body) => {
        setFrequency(body);
        setFrequencyStatus('ready');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setFrequencyStatus('error');
      });

    return () => controller.abort();
  }, [frequencyReload]);

  const containsAlarmSign = useMemo(
    () => selectedSymptoms.some((symptom) => ALARM_SIGNS.some(({ id }) => id === symptom)),
    [selectedSymptoms],
  );
  const referral = useMemo(() => classifyCareReferral(selectedSymptoms), [selectedSymptoms]);
  const shownFacilities = report
    ? nearestFacilities(facilities, report.facilityType, report.coordinates)
    : [];
  const sourceGuide =
    'https://www.gov.br/saude/pt-br/centrais-de-conteudo/publicacoes/guias-e-manuais/2025/chikungunya-manejo-clinico-2o-edicao-revisada.pdf/view';
  const sourceSymptoms = 'https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/c/chikungunya';

  function toggleSymptom(symptom: SymptomSelectionId): void {
    locationRequestId.current += 1;
    setIsLocating(false);
    setSelectedSymptoms((current) =>
      current.includes(symptom)
        ? current.filter((item) => item !== symptom)
        : [...current, symptom],
    );
    setReport(null);
  }

  function generateReport(): void {
    if (selectedSymptoms.length === 0) return;
    const careReferral = classifyCareReferral(selectedSymptoms);
    setReport({
      facilityType: careReferral.facilityType,
      coordinates: null,
      locationMessage: null,
    });
  }

  async function orderByLocation(): Promise<void> {
    if (!report || isLocating) return;
    const requestId = ++locationRequestId.current;
    setIsLocating(true);
    const location = await getVisitorLocation();
    if (requestId !== locationRequestId.current) return;
    setReport((current) =>
      current
        ? {
            ...current,
            coordinates: location.coordinates,
            locationMessage: location.message,
          }
        : null,
    );
    setIsLocating(false);
  }

  return (
    <section className="symptom-report" id="relato" aria-labelledby="symptom-report-title">
      <div className="symptom-report__content">
        <p className="eyebrow">RELATO DE SINTOMAS E ROTA DE CUIDADO</p>
        <h2 id="symptom-report-title">Relate seus sintomas</h2>
        <p className="symptom-report__intro">
          Selecione o que está sentindo para ver uma orientação de atendimento e unidades de saúde
          em São Paulo.
        </p>

        <aside className="symptom-report__warning" aria-label="Aviso importante">
          <strong>ATENÇÃO:</strong> Esta ferramenta não realiza diagnóstico e não substitui a
          avaliação de um profissional de saúde. Se apresentar sinais graves, procure atendimento
          imediatamente. Em uma emergência, ligue <strong>192 (SAMU)</strong>.
        </aside>

        <div className="symptom-report__privacy" role="note">
          Sua seleção e localização são usadas apenas nesta página: não são enviadas nem
          armazenadas. O contexto epidemiológico é agregado e protegido por supressão de contagens
          pequenas.
        </div>

        <form
          id="symptoms-form"
          className="symptom-form"
          onSubmit={(event) => {
            event.preventDefault();
            generateReport();
          }}
        >
          <fieldset className="symptom-group">
            <legend>Sintomas comuns</legend>
            <div className="symptom-grid">
              {COMMON_SYMPTOMS.map(({ id, label }) => (
                <label
                  key={id}
                  className={`symptom-option${selectedSymptoms.includes(id) ? ' symptom-option--selected' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={selectedSymptoms.includes(id)}
                    onChange={() => toggleSymptom(id)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="symptom-group symptom-group--alarm">
            <legend>Sinais de alerta</legend>
            <p className="symptom-group__hint">
              Marque qualquer um destes sinais para receber orientação de atendimento de urgência.
            </p>
            <div className="symptom-grid">
              {ALARM_SIGNS.map(({ id, label }) => (
                <label
                  key={id}
                  className={`symptom-option${selectedSymptoms.includes(id) ? ' symptom-option--selected' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={selectedSymptoms.includes(id)}
                    onChange={() => toggleSymptom(id)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="symptom-form__actions">
            <button
              className="symptom-report__button"
              type="submit"
              disabled={selectedSymptoms.length === 0}
            >
              Gerar relatório
            </button>
            {selectedSymptoms.length === 0 && (
              <span className="symptom-form__hint">Marque pelo menos um item.</span>
            )}
          </div>
        </form>

        {report && (
          <section
            className="symptom-result"
            aria-labelledby="symptom-result-title"
            aria-live="polite"
          >
            <h2 id="symptom-result-title">Relatório de retorno</h2>
            <div
              className={`symptom-result__referral${referral.level === 'emergency' ? ' symptom-result__referral--emergency' : ''}`}
              role={referral.level === 'emergency' ? 'alert' : 'status'}
            >
              <h3>
                {referral.level === 'emergency'
                  ? 'Procure um serviço de urgência'
                  : 'Atenção Primária à Saúde recomendada'}
              </h3>
              <p>
                {referral.level === 'emergency'
                  ? 'Você marcou pelo menos um sinal de alerta. Procure agora uma UPA ou pronto-socorro com retaguarda hospitalar. Se houver risco imediato ou não puder chegar com segurança, ligue 192 (SAMU).'
                  : 'Com os sintomas selecionados e sem sinal de alerta marcado, a porta de entrada indicada para avaliação é uma Unidade Básica de Saúde (UBS). Se o quadro piorar ou surgir um sinal de alerta, procure urgência.'}
              </p>
            </div>

            <div className="symptom-result__units">
              <h3>{report.coordinates ? 'Unidades mais próximas' : 'Unidades em São Paulo'}</h3>
              {catalogStatus === 'loading' ? (
                <p role="status">Carregando unidades de saúde…</p>
              ) : catalogStatus === 'error' ? (
                <p role="alert">
                  Não foi possível carregar as unidades. Em emergência, ligue 192 (SAMU).
                </p>
              ) : shownFacilities.length > 0 ? (
                <>
                  {!report.coordinates && (
                    <p className="symptom-result__note">
                      A lista está em ordem alfabética. Você pode usar sua localização para
                      ordená-la por proximidade; ela não é enviada nem armazenada.
                    </p>
                  )}
                  {report.locationMessage && (
                    <p className="symptom-result__note">{report.locationMessage}</p>
                  )}
                  {!report.coordinates && (
                    <button
                      className="symptom-result__retry"
                      type="button"
                      disabled={isLocating}
                      onClick={() => void orderByLocation()}
                    >
                      {isLocating ? 'Obtendo localização…' : 'Ordenar pela minha localização'}
                    </button>
                  )}
                  <div className="symptom-result__facility-list">
                    {shownFacilities.map(({ facility, distanceKm }) => (
                      <article className="symptom-facility-card" key={facility.id}>
                        <div className="symptom-facility-card__topline">
                          <h4>{facility.name}</h4>
                          <span>{facility.type === 'primary_care' ? 'UBS' : 'Hospital'}</span>
                        </div>
                        <p>{addressFor(facility) || 'Endereço não informado'}</p>
                        {distanceKm !== null && (
                          <p className="symptom-facility-card__distance">
                            A aproximadamente {formatDistance(distanceKm)}
                          </p>
                        )}
                        {facility.phoneNumber && (
                          <a href={`tel:${facility.phoneNumber.replace(/[^\d+]/g, '')}`}>
                            {facility.phoneNumber}
                          </a>
                        )}
                      </article>
                    ))}
                  </div>
                </>
              ) : (
                <p role="status">
                  Não há unidades deste tipo com coordenadas disponíveis para ordenar. Em
                  emergência, ligue 192 (SAMU).
                </p>
              )}
            </div>

            <div className="symptom-result__frequency">
              <h3>Contexto epidemiológico</h3>
              {containsAlarmSign ? (
                <p>
                  A frequência não é exibida para sinais de alerta. Procure atendimento conforme a
                  orientação acima.
                </p>
              ) : frequencyStatus === 'loading' ? (
                <p role="status">Carregando dados agregados…</p>
              ) : frequencyStatus === 'error' ? (
                <div>
                  <p>Não foi possível carregar o contexto epidemiológico agora.</p>
                  <button
                    className="symptom-result__retry"
                    type="button"
                    onClick={() => {
                      setFrequencyStatus('loading');
                      setFrequencyReload((value) => value + 1);
                    }}
                  >
                    Tentar novamente
                  </button>
                </div>
              ) : frequency ? (
                <>
                  <p>{frequencyText(frequency, selectedSymptoms)}</p>
                  <p className="symptom-result__note">
                    Cálculo descritivo sobre fichas completas de notificações confirmadas de
                    chikungunya e zika no município e ano indicados. Não representa diagnóstico
                    individual.
                  </p>
                </>
              ) : null}
            </div>

            <p className="symptom-result__source">
              Fontes:{' '}
              <a href={sourceGuide} target="_blank" rel="noopener noreferrer">
                Ministério da Saúde — Guia Chikungunya: Manejo Clínico
              </a>
              {' · '}
              <a href={sourceSymptoms} target="_blank" rel="noopener noreferrer">
                Ministério da Saúde — sintomas
              </a>
            </p>
            <button
              className="symptom-result__edit"
              type="button"
              onClick={() => {
                locationRequestId.current += 1;
                setIsLocating(false);
                setReport(null);
              }}
            >
              Editar sintomas
            </button>
          </section>
        )}
      </div>
    </section>
  );
}
