import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import type {
  EpidemicCurveResponse,
  FacilityCatalogItem,
  HospitalBedCapacityResponse,
  SymptomFrequencyResponse,
} from '@sentinela/shared';

describe('GET /api/health', () => {
  it('responde ok', async () => {
    const res = await request(createApp()).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('GET /api/facilities', () => {
  it('returns the city facility catalog', async () => {
    const facilities: FacilityCatalogItem[] = [
      {
        id: 1,
        type: 'primary_care',
        name: 'UBS Sé',
        neighborhood: 'Sé',
        street: 'Praça da Sé',
        streetNumber: '100',
        addressComplement: null,
        postalCode: '01001000',
        phoneNumber: null,
        latitude: -23.55,
        longitude: -46.63,
      },
    ];

    const res = await request(createApp(async () => facilities)).get('/api/facilities');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ facilities });
  });

  it('reports when the catalog loader is not configured', async () => {
    const res = await request(createApp()).get('/api/facilities');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'O catálogo de unidades está indisponível.' });
  });
});

describe('GET /api/epidemic-curve', () => {
  it('returns weekly counts for dengue, chikungunya, and zika', async () => {
    const curve: EpidemicCurveResponse = {
      weeks: [
        {
          epiYear: 2026,
          epiWeek: 18,
          all: 20,
          dengue: 20,
          chikungunya: 0,
          zika: null,
        },
      ],
      availableYears: [2026],
      ageGroups: [],
      hospitalizationByAge: {
        ageGroups: [],
        overallProportion: null,
      },
    };
    const res = await request(createApp(undefined, async () => curve)).get('/api/epidemic-curve');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(curve);
  });

  it('reports when the epidemic curve loader is not configured', async () => {
    const res = await request(createApp()).get('/api/epidemic-curve');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'A curva epidêmica está indisponível.' });
  });
});

describe('GET /api/hospital-bed-capacity', () => {
  it('returns registered general and complementary beds without occupancy data', async () => {
    const capacity: HospitalBedCapacityResponse = {
      generalBeds: 125,
      complementaryBeds: 18,
    };
    const res = await request(createApp(undefined, undefined, async () => capacity)).get(
      '/api/hospital-bed-capacity',
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual(capacity);
  });

  it('reports when the registered bed capacity loader is not configured', async () => {
    const res = await request(createApp()).get('/api/hospital-bed-capacity');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'A capacidade de leitos está indisponível.' });
  });
});

describe('GET /api/symptom-frequency', () => {
  it('returns only the aggregate symptom-frequency response', async () => {
    const frequency: SymptomFrequencyResponse = {
      epiYear: 2026,
      denominator: 25,
      patterns: [{ symptoms: ['fever', 'headache'], count: 8 }],
    };
    const res = await request(
      createApp(undefined, undefined, undefined, async () => frequency),
    ).get('/api/symptom-frequency');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(frequency);
  });

  it('reports when symptom-frequency data is unavailable', async () => {
    const res = await request(createApp()).get('/api/symptom-frequency');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: 'O contexto epidemiológico dos sintomas está indisponível.',
    });
  });
});
