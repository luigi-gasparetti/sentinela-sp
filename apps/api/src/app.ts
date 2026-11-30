import express from 'express';
import type {
  EpidemicCurveResponse,
  FacilityCatalogItem,
  FacilityCatalogResponse,
  HealthResponse,
} from '@sentinela/shared';

export type FacilityCatalogLoader = () => Promise<FacilityCatalogItem[]>;
export type EpidemicCurveLoader = () => Promise<EpidemicCurveResponse>;

export function createApp(
  loadFacilities?: FacilityCatalogLoader,
  loadEpidemicCurve?: EpidemicCurveLoader,
) {
  const app = express();

  app.get('/api/health', (_req, res) => {
    const body: HealthResponse = { status: 'ok' };
    res.json(body);
  });

  app.get('/api/facilities', async (_req, res) => {
    if (!loadFacilities) {
      res.status(503).json({ error: 'O catálogo de unidades está indisponível.' });
      return;
    }

    try {
      const body: FacilityCatalogResponse = { facilities: await loadFacilities() };
      res.json(body);
    } catch (error) {
      console.error('Falha ao carregar o catálogo de unidades:', error);
      res.status(500).json({ error: 'Não foi possível carregar as unidades de saúde.' });
    }
  });

  app.get('/api/epidemic-curve', async (_req, res) => {
    if (!loadEpidemicCurve) {
      res.status(503).json({ error: 'A curva epidêmica está indisponível.' });
      return;
    }

    try {
      res.json(await loadEpidemicCurve());
    } catch (error) {
      console.error('Falha ao carregar a curva epidêmica:', error);
      res.status(500).json({ error: 'Não foi possível carregar a curva epidêmica.' });
    }
  });

  return app;
}
