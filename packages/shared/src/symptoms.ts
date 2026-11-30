import type { ContagemPublica, FacilityType } from './index.ts';

export const COMMON_SYMPTOMS = [
  { id: 'fever', label: 'Febre' },
  { id: 'headache', label: 'Dor de cabeça (cefaleia)' },
  { id: 'myalgia', label: 'Dores no corpo / músculos (mialgia)' },
  { id: 'rash', label: 'Manchas vermelhas (exantema)' },
  { id: 'retro_orbital_pain', label: 'Dor atrás dos olhos (retro-orbital)' },
  { id: 'arthralgia', label: 'Dor nas articulações (artralgia)' },
  { id: 'arthritis', label: 'Inchaço nas articulações (artrite)' },
  { id: 'nausea', label: 'Náuseas' },
  { id: 'vomiting', label: 'Vômitos' },
  { id: 'back_pain', label: 'Dor nas costas' },
  { id: 'conjunctivitis', label: 'Olhos vermelhos (conjuntivite)' },
  { id: 'prostration', label: 'Fraqueza ou prostração' },
  { id: 'diarrhea', label: 'Diarreia' },
] as const;

export type CommonSymptomId = (typeof COMMON_SYMPTOMS)[number]['id'];

export const ALARM_SIGNS = [
  { id: 'abdominal_pain', label: 'Dor abdominal intensa' },
  { id: 'persistent_vomiting', label: 'Vômitos persistentes' },
  { id: 'dizziness_or_fainting', label: 'Tontura intensa ou desmaio' },
  { id: 'petechiae', label: 'Pequenas manchas vermelhas (petéquias)' },
  { id: 'bleeding', label: 'Sangramento (gengiva, nariz ou outro)' },
  { id: 'breathing_difficulty', label: 'Falta de ar ou dificuldade para respirar' },
  { id: 'chest_pain', label: 'Dor no peito ou palpitações' },
  { id: 'neurologic_signs', label: 'Confusão, convulsão ou fraqueza intensa' },
  { id: 'reduced_urine', label: 'Diminuição importante da urina' },
] as const;

export type AlarmSignId = (typeof ALARM_SIGNS)[number]['id'];
export type SymptomSelectionId = CommonSymptomId | AlarmSignId;

export interface CareReferral {
  level: 'primary_care' | 'emergency';
  facilityType: FacilityType;
}

export function classifyCareReferral(symptoms: readonly SymptomSelectionId[]): CareReferral {
  const hasAlarmSign = symptoms.some((symptom) => ALARM_SIGNS.some(({ id }) => id === symptom));
  return hasAlarmSign
    ? { level: 'emergency', facilityType: 'hospital' }
    : { level: 'primary_care', facilityType: 'primary_care' };
}

export interface SymptomFrequencyPattern {
  symptoms: CommonSymptomId[];
  count: ContagemPublica;
}

export interface SymptomFrequencyResponse {
  epiYear: number;
  denominator: ContagemPublica;
  patterns: SymptomFrequencyPattern[];
}
