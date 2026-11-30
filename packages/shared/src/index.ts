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
  all: ContagemPublica;
  dengue: ContagemPublica;
  chikungunya: ContagemPublica;
  zika: ContagemPublica;
}

export const AGE_GROUPS = [
  { key: '0-14', label: '0–14 anos', min: 0, max: 14 },
  { key: '15-29', label: '15–29 anos', min: 15, max: 29 },
  { key: '30-59', label: '30–59 anos', min: 30, max: 59 },
  { key: '60+', label: '60 anos ou mais', min: 60, max: null },
] as const;

export type AgeGroupKey = (typeof AGE_GROUPS)[number]['key'];

export interface EpidemicAgeGroup {
  ageGroup: AgeGroupKey;
  all: ContagemPublica;
  dengue: ContagemPublica;
  chikungunya: ContagemPublica;
  zika: ContagemPublica;
}

export interface EpidemicHospitalizationAgeGroup {
  ageGroup: AgeGroupKey;
  proportion: number | null;
}

export interface EpidemicHospitalizationByAge {
  ageGroups: EpidemicHospitalizationAgeGroup[];
  overallProportion: number | null;
}

export interface HospitalBedCapacityResponse {
  generalBeds: number | null;
  complementaryBeds: number | null;
}

export interface EpidemicCurveResponse {
  weeks: EpidemicCurveWeek[];
  availableYears: number[];
  ageGroups: EpidemicAgeGroup[];
  hospitalizationByAge: EpidemicHospitalizationByAge;
}

export * from './symptoms.ts';
