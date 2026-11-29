import express from 'express';
import type {
  FacilityCatalogItem,
  FacilityCatalogResponse,
  HealthResponse,
} from '@sentinela/shared';

export type FacilityCatalogLoader = () => Promise<FacilityCatalogItem[]>;

export function createApp(loadFacilities?: FacilityCatalogLoader) {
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

  return app;
}
