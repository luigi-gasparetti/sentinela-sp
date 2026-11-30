import { useEffect, useMemo, useState } from 'react';
import type { FacilityCatalogItem, FacilityType } from '@sentinela/shared';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { EpidemicCurve } from './EpidemicCurve.tsx';
import { SymptomReport } from './SymptomReport.tsx';
import { AccessibilityToolbar } from './AccessibilityToolbar.tsx';
import { Faq } from './Faq.tsx';

type CatalogStatus = 'loading' | 'ready' | 'error';
type FacilityFilter = 'all' | FacilityType;

const defaultCenter: [number, number] = [-23.5505, -46.6333];

function markerIcon(type: FacilityType, selected: boolean) {
  const markerLabel = type === 'primary_care' ? '+' : 'H';
  return L.divIcon({
    className: 'map-marker-wrapper',
    html: `<span class="map-marker map-marker--${type}${selected ? ' map-marker--selected' : ''}">${markerLabel}</span>`,
    iconSize: [36, 42],
    iconAnchor: [18, 38],
    popupAnchor: [0, -36],
  });
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
}

function formatPostalCode(postalCode: string): string {
  return postalCode.replace(/^(\d{5})(\d{3})$/, '$1-$2');
}

function addressFor(facility: FacilityCatalogItem): string {
  const streetAddress = [facility.street, facility.streetNumber].filter(Boolean).join(', ');
  const address = [
    streetAddress,
    facility.addressComplement,
    facility.neighborhood,
    'São Paulo - SP',
    facility.postalCode ? `CEP ${formatPostalCode(facility.postalCode)}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return streetAddress || facility.neighborhood || facility.postalCode
    ? address
    : 'Endereço não informado';
}

function directionsUrlFor(facility: FacilityCatalogItem): string {
  const hasCoordinates = facility.latitude !== null && facility.longitude !== null;
  const address = addressFor(facility);
  const destination = hasCoordinates
    ? `${facility.latitude},${facility.longitude}`
    : [facility.name, address === 'Endereço não informado' ? 'São Paulo - SP' : address].join(', ');
  const params = new URLSearchParams({ api: '1', destination });

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function MapFocus({ facility }: { facility: FacilityCatalogItem | null }) {
  const map = useMap();

  useEffect(() => {
    if (
      facility?.latitude !== null &&
      facility?.latitude !== undefined &&
      facility.longitude !== null &&
      facility.longitude !== undefined
    ) {
      map.flyTo([facility.latitude, facility.longitude], 15, { duration: 0.45 });
    }
  }, [facility, map]);

  return null;
}

function FacilityCard({
  facility,
  selected,
  onSelect,
}: {
  facility: FacilityCatalogItem;
  selected: boolean;
  onSelect: () => void;
}) {
  const address = addressFor(facility);
  const label = facility.type === 'primary_care' ? 'UBS (posto)' : 'Hospital';

  return (
    <article className={`facility-card${selected ? ' facility-card--selected' : ''}`}>
      <button
        className="facility-card__select"
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
      >
        <span className="facility-card__topline">
          <span className="facility-card__name">{facility.name}</span>
          <span className={`facility-badge facility-badge--${facility.type}`}>{label}</span>
        </span>
        <span className="facility-card__address">{address}</span>
      </button>
      <div className="facility-card__actions">
        <a
          className="facility-card__directions"
          href={directionsUrlFor(facility)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Abrir rota para ${facility.name} no Google Maps`}
        >
          Como chegar
        </a>
        {facility.phoneNumber && (
          <a
            className="facility-card__phone"
            href={`tel:${facility.phoneNumber.replace(/[^\d+]/g, '')}`}
          >
            {facility.phoneNumber}
          </a>
        )}
      </div>
    </article>
  );
}

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'data indisponível';
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function App() {
  const [facilities, setFacilities] = useState<FacilityCatalogItem[]>([]);
  const [status, setStatus] = useState<CatalogStatus>('loading');
  const [activeSection, setActiveSection] = useState<
    'panorama' | 'relato' | 'catalogo' | 'duvidas'
  >('panorama');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FacilityFilter>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);

  useEffect(() => {
    const updateActiveSection = () => {
      const section = window.location.hash.slice(1);
      setActiveSection(
        section === 'relato' || section === 'catalogo' || section === 'duvidas'
          ? section
          : 'panorama',
      );
    };
    window.addEventListener('hashchange', updateActiveSection);
    updateActiveSection();
    return () => window.removeEventListener('hashchange', updateActiveSection);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetch('/api/facilities', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Falha ao carregar unidades (${response.status}).`);
        }
        const cached = response.headers.get('x-from-cache') === 'true';
        return {
          body: (await response.json()) as { facilities: FacilityCatalogItem[] },
          cached,
          at: cached ? response.headers.get('x-cached-at') : new Date().toISOString(),
        };
      })
      .then(({ body, cached, at }) => {
        setFacilities(body.facilities);
        setFromCache(cached);
        setUpdatedAt(at);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setStatus('error');
      });

    return () => controller.abort();
  }, [reload]);

  const filteredFacilities = useMemo(() => {
    const query = normalizeText(search.trim());
    return facilities.filter((facility) => {
      if (filter !== 'all' && facility.type !== filter) return false;
      if (!query) return true;

      const searchable = normalizeText(
        [
          facility.name,
          facility.neighborhood,
          facility.street,
          facility.streetNumber,
          facility.addressComplement,
          facility.postalCode,
        ]
          .filter(Boolean)
          .join(' '),
      );
      return searchable.includes(query);
    });
  }, [facilities, filter, search]);

  const selectedFacility =
    filteredFacilities.find((facility) => facility.id === selectedId) ?? null;
  const mappedCount = filteredFacilities.filter(
    (facility) => facility.latitude !== null && facility.longitude !== null,
  ).length;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#conteudo">
        Pular para o conteúdo
      </a>
      <AccessibilityToolbar />
      <header className="site-header">
        <a className="brand" href="#panorama" aria-label="Sentinela SP, início">
          <span className="brand__mark" aria-hidden="true">
            <span />
          </span>
          <span className="brand__wordmark">
            Sentinela<span>SP</span>
          </span>
        </a>
        <nav className="main-nav" aria-label="Navegação principal">
          <a
            className={activeSection === 'panorama' ? 'main-nav__active' : undefined}
            href="#panorama"
            aria-current={activeSection === 'panorama' ? 'location' : undefined}
          >
            Panorama
          </a>
          <a
            className={activeSection === 'relato' ? 'main-nav__active' : undefined}
            href="#relato"
            aria-current={activeSection === 'relato' ? 'location' : undefined}
          >
            Relato de sintomas
          </a>
          <a
            className={activeSection === 'catalogo' ? 'main-nav__active' : undefined}
            href="#catalogo"
            aria-current={activeSection === 'catalogo' ? 'location' : undefined}
          >
            Unidades de saúde
          </a>
          <a
            className={activeSection === 'duvidas' ? 'main-nav__active' : undefined}
            href="#duvidas"
            aria-current={activeSection === 'duvidas' ? 'location' : undefined}
          >
            Dúvidas
          </a>
        </nav>
      </header>

      <main id="conteudo" tabIndex={-1}>
        <section
          className="epidemic-dashboard"
          id="panorama"
          aria-labelledby="epidemic-dashboard-title"
        >
          <div className="epidemic-dashboard__content">
            <p className="eyebrow">DOENÇAS DO MOSQUITO EM SÃO PAULO</p>
            <h1 id="epidemic-dashboard-title">Panorama de dengue, zika e chikungunya</h1>
            <p className="epidemic-dashboard__subtitle">
              Veja quantos casos foram registrados por semana entre moradores da cidade de São
              Paulo.
            </p>
            <EpidemicCurve />
          </div>
        </section>

        <SymptomReport facilities={facilities} catalogStatus={status} />

        <div className="catalog-layout">
          <section className="catalog-panel" id="catalogo" aria-labelledby="catalog-title">
            <div className="catalog-panel__intro">
              <p className="eyebrow">ATENDIMENTO EM SÃO PAULO</p>
              <h2 id="catalog-title">Onde buscar atendimento?</h2>
              <p className="catalog-subtitle">
                Encontre postos de saúde (UBS) e hospitais na cidade de São Paulo.
              </p>
            </div>

            <label className="search-field">
              <span className="sr-only">Buscar por bairro, nome da unidade ou CEP</span>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                type="search"
                placeholder="Busque por bairro, unidade ou CEP"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>

            <div className="filter-row" role="group" aria-label="Filtrar tipo de unidade">
              {(
                [
                  ['all', 'Todas'],
                  ['primary_care', 'UBS (posto de saúde)'],
                  ['hospital', 'Hospital'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  className={`filter-chip${filter === value ? ' filter-chip--active' : ''}`}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => {
                    setFilter(value);
                    setSelectedId(null);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {status === 'loading' ? (
              <div className="catalog-message" role="status">
                <span className="loading-spinner" aria-hidden="true" />
                Carregando unidades de saúde…
              </div>
            ) : status === 'error' ? (
              <div className="catalog-message catalog-message--error" role="alert">
                <p>Não foi possível carregar o catálogo agora.</p>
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
            ) : filteredFacilities.length === 0 ? (
              <div className="catalog-message" role="status">
                <p>Nenhuma unidade encontrada.</p>
                <span>Experimente outro nome, bairro ou CEP.</span>
              </div>
            ) : (
              <>
                <p className="result-count" aria-live="polite">
                  {filteredFacilities.length}{' '}
                  {filteredFacilities.length === 1 ? 'unidade encontrada' : 'unidades encontradas'}
                </p>
                <div className="facility-list" aria-label="Unidades de saúde">
                  {filteredFacilities.map((facility) => (
                    <FacilityCard
                      key={facility.id}
                      facility={facility}
                      selected={facility.id === selectedId}
                      onSelect={() => setSelectedId(facility.id)}
                    />
                  ))}
                </div>
              </>
            )}

            {status === 'ready' && updatedAt ? (
              <p
                className={
                  fromCache ? 'catalog-updated catalog-updated--offline' : 'catalog-updated'
                }
                role="status"
              >
                {fromCache
                  ? 'Sem conexão: mostrando a lista salva neste aparelho. '
                  : 'Lista salva neste aparelho para uso sem internet. '}
                Última atualização: {formatUpdatedAt(updatedAt)}.
              </p>
            ) : null}

            <p className="catalog-source">
              Fonte: Ministério da Saúde · lista oficial de unidades de saúde
            </p>
          </section>

          <section className="map-panel" aria-label="Mapa das unidades de saúde">
            <div className="map-toolbar">
              <span className="map-toolbar__title">São Paulo, SP</span>
              <span className="map-toolbar__count">
                <span className="map-toolbar__dot" />
                {mappedCount} {mappedCount === 1 ? 'unidade no mapa' : 'unidades no mapa'}
              </span>
            </div>
            <MapContainer
              center={defaultCenter}
              zoom={12}
              minZoom={10}
              maxZoom={18}
              scrollWheelZoom
              className="facility-map"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <MapFocus facility={selectedFacility} />
              {filteredFacilities.map((facility) => {
                if (facility.latitude === null || facility.longitude === null) return null;
                return (
                  <Marker
                    key={facility.id}
                    position={[facility.latitude, facility.longitude]}
                    icon={markerIcon(facility.type, facility.id === selectedId)}
                    title={facility.name}
                    alt={`${facility.type === 'primary_care' ? 'UBS' : 'Hospital'}: ${facility.name}`}
                    eventHandlers={{ click: () => setSelectedId(facility.id) }}
                  >
                    <Popup>
                      <strong>{facility.name}</strong>
                      <br />
                      {facility.type === 'primary_care' ? 'UBS (posto de saúde)' : 'Hospital'}
                      {facility.neighborhood && ` · ${facility.neighborhood}`}
                    </Popup>
                  </Marker>
                );
              })}
            </MapContainer>
            <div className="map-legend" aria-label="Legenda do mapa">
              <span>
                <i className="map-legend__marker map-legend__marker--ubs">+</i> UBS (posto de saúde)
              </span>
              <span>
                <i className="map-legend__marker map-legend__marker--hospital">H</i> Hospital
              </span>
            </div>
            {status === 'ready' && mappedCount < filteredFacilities.length && (
              <p className="map-note">
                Algumas unidades não têm coordenadas cadastradas e aparecem apenas na lista.
              </p>
            )}
          </section>
        </div>

        <Faq />
      </main>
    </div>
  );
}
