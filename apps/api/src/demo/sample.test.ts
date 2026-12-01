import { describe, expect, it } from 'vitest';
import { collectSample, createPageClient } from './sample.ts';

describe('demo source sampling', () => {
  it('limits pages, keeps São Paulo records, and samples the latest hospital pages', async () => {
    const calls: string[] = [];
    const sample = await collectSample(async (path, _key, params) => {
      calls.push(`${path}:${params.offset}`);
      if (path.includes('unidade-basicas')) {
        return [
          { ibge: '355030', cnes: '1234567', nome: 'UBS' },
          { ibge: '999999', cnes: '7654321', nome: 'Outra' },
        ];
      }
      if (path.includes('hospitais-e-leitos')) {
        return Number(params.offset) < 300
          ? [
              {
                codigo_ibge_do_municipio: '355030',
                nome_do_hospital: 'Hospital',
                codigo_do_tipo_da_unidade: '05',
              },
            ]
          : [];
      }
      if (path.includes('/cnes/')) return [{ codigo_municipio: 355030 }];
      return [
        { id_municip: '355030', nu_ano: '2026' },
        { id_municip: '999999', nu_ano: '2026' },
        { id_municip: '355030', nu_ano: '2025' },
      ];
    }, 2026);
    expect(sample.primaryCare).toHaveLength(1);
    expect(sample.hospitals).toHaveLength(1);
    expect(sample.chikungunya).toHaveLength(1);
    expect(sample.zika).toHaveLength(1);
    expect(calls.filter((call) => call.includes('unidade-basicas'))).toHaveLength(40);
    expect(calls.filter((call) => call.includes('/cnes/'))).toHaveLength(5);
  });

  it('rejects empty disease samples', async () => {
    await expect(collectSample(async () => [], 2026)).rejects.toThrow(/fonte/);
  });

  it('respects cancellation of source requests', async () => {
    const page = createPageClient(AbortSignal.abort());
    await expect(page('/arboviroses/zikavirus', 'zikavirus', {})).rejects.toThrow();
  });
});
