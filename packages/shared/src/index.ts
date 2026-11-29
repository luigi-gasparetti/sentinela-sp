export const DOENCAS = ['dengue', 'chikungunya', 'zika'] as const;
export type Doenca = (typeof DOENCAS)[number];

/** Menor contagem que pode ser exibida. Contagens de 1 a LIMIAR_SUPRESSAO - 1 são suprimidas. */
export const LIMIAR_SUPRESSAO = 5;

/** Contagem como sai da API: `null` quando foi suprimida para proteger dados individuais. */
export type ContagemPublica = number | null;

export interface HealthResponse {
  status: 'ok';
}

export type FacilityType = 'primary_care' | 'hospital';

export interface FacilityCatalogItem {
  id: number;
  type: FacilityType;
  name: string;
  neighborhood: string | null;
  street: string | null;
  streetNumber: string | null;
  addressComplement: string | null;
  postalCode: string | null;
  phoneNumber: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface FacilityCatalogResponse {
  facilities: FacilityCatalogItem[];
}

export interface EpidemicCurveWeek {
  epiYear: number;
  epiWeek: number;
  dengue: ContagemPublica;
  chikungunya: ContagemPublica;
  zika: ContagemPublica;
}

export interface EpidemicCurveResponse {
  weeks: EpidemicCurveWeek[];
}
