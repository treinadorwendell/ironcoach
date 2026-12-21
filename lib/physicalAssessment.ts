import {
  BodyCircumferences,
  Gender,
  PhysicalAssessmentResults,
  SkinfoldMeasurements,
  SkinfoldProtocol,
} from '@/types';

export interface SkinfoldFieldMeta {
  key: keyof SkinfoldMeasurements;
  label: string;
  shortLabel: string;
  hint: string;
}

export const SKINFOLD_FIELDS_META: SkinfoldFieldMeta[] = [
  {
    key: 'chest',
    label: 'Peitoral (Torácica)',
    shortLabel: 'Peitoral',
    hint: 'Diagonal entre axila anterior e mamilo (H: 1/2, M: 1/3)',
  },
  {
    key: 'midaxillary',
    label: 'Axilar Média',
    shortLabel: 'Axilar Média',
    hint: 'Linha axilar média na altura do processo xifoide',
  },
  {
    key: 'triceps',
    label: 'Tríceps (Tricipital)',
    shortLabel: 'Tríceps',
    hint: 'Face posterior do braço, ponto médio acrômio-olécrano',
  },
  {
    key: 'subscapular',
    label: 'Subescapular',
    shortLabel: 'Subescapular',
    hint: 'Diagonal logo abaixo do ângulo inferior da escápula',
  },
  {
    key: 'abdomen',
    label: 'Abdômen (Abdominal)',
    shortLabel: 'Abdômen',
    hint: 'Vertical a ~2 cm lateral à cicatriz umbilical',
  },
  {
    key: 'suprailiac',
    label: 'Suprailíaca',
    shortLabel: 'Suprailíaca',
    hint: 'Diagonal logo acima da crista ilíaca na linha axilar anterior',
  },
  {
    key: 'thigh',
    label: 'Coxa (Medial)',
    shortLabel: 'Coxa',
    hint: 'Vertical na face anterior, ponto médio inguinal-patela',
  },
];

export interface TrunkCircumferenceMeta {
  key: keyof Pick<
    BodyCircumferences,
    'neck' | 'shoulders' | 'chest' | 'waist' | 'abdomen' | 'hip'
  >;
  label: string;
}

export const TRUNK_CIRCUMFERENCE_META: TrunkCircumferenceMeta[] = [
  { key: 'neck', label: 'Pescoço' },
  { key: 'shoulders', label: 'Ombros' },
  { key: 'chest', label: 'Tórax / Peitoral' },
  { key: 'waist', label: 'Cintura' },
  { key: 'abdomen', label: 'Abdômen' },
  { key: 'hip', label: 'Quadril' },
];

export interface BilateralCircumferenceMeta {
  id: string;
  label: string;
  rightKey: keyof BodyCircumferences;
  leftKey: keyof BodyCircumferences;
}

export const BILATERAL_CIRCUMFERENCE_META: BilateralCircumferenceMeta[] = [
  {
    id: 'armRelaxed',
    label: 'Braço Relaxado',
    rightKey: 'armRelaxedRight',
    leftKey: 'armRelaxedLeft',
  },
  {
    id: 'armFlexed',
    label: 'Braço Contraído',
    rightKey: 'armFlexedRight',
    leftKey: 'armFlexedLeft',
  },
  {
    id: 'forearm',
    label: 'Antebraço',
    rightKey: 'forearmRight',
    leftKey: 'forearmLeft',
  },
  {
    id: 'thigh',
    label: 'Coxa',
    rightKey: 'thighRight',
    leftKey: 'thighLeft',
  },
  {
    id: 'calf',
    label: 'Panturrilha',
    rightKey: 'calfRight',
    leftKey: 'calfLeft',
  },
];

export function getRequiredSkinfoldKeys(
  protocol: SkinfoldProtocol,
  gender: Gender
): (keyof SkinfoldMeasurements)[] {
  if (protocol === 'jp3') {
    return gender === 'Masculino'
      ? ['chest', 'abdomen', 'thigh']
      : ['triceps', 'suprailiac', 'thigh'];
  }
  return [
    'chest',
    'midaxillary',
    'triceps',
    'subscapular',
    'abdomen',
    'suprailiac',
    'thigh',
  ];
}

export function parseAssessmentAge(
  birthDate: string | undefined,
  referenceDateIso?: string
): number {
  if (!birthDate) return 28;
  let day = 1;
  let month = 1;
  let year = 1995;

  if (birthDate.includes('/')) {
    const parts = birthDate.split('/').map((n) => parseInt(n, 10));
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      day = parts[0];
      month = parts[1];
      year = parts[2];
    }
  } else if (birthDate.includes('-')) {
    const parts = birthDate.split('-').map((n) => parseInt(n, 10));
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      year = parts[0];
      month = parts[1];
      day = parts[2];
    }
  } else {
    return 28;
  }

  let ref = new Date();
  if (referenceDateIso && referenceDateIso.includes('-')) {
    const [ry, rm, rd] = referenceDateIso.split('-').map((n) => parseInt(n, 10));
    if (!Number.isNaN(ry) && !Number.isNaN(rm) && !Number.isNaN(rd)) {
      ref = new Date(ry, rm - 1, rd);
    }
  }

  let age = ref.getFullYear() - year;
  const monthDiff = ref.getMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && ref.getDate() < day)) {
    age -= 1;
  }
  return Math.max(10, Math.min(100, age));
}

export function formatAssessmentDateBr(isoDate: string): string {
  if (!isoDate) return '--/--/----';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatAssessmentDateShortBr(isoDate: string): string {
  if (!isoDate) return '--/--';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export function classifyBmi(bmi: number): string {
  if (bmi < 18.5) return 'Abaixo do peso';
  if (bmi < 25) return 'Eutrófico (Normal)';
  if (bmi < 30) return 'Sobrepeso';
  if (bmi < 35) return 'Obesidade Grau I';
  if (bmi < 40) return 'Obesidade Grau II';
  return 'Obesidade Grau III';
}

export function classifyWhrRisk(whr: number, gender: Gender): string {
  if (gender === 'Masculino') {
    if (whr < 0.88) return 'Risco Baixo';
    if (whr < 0.95) return 'Risco Moderado';
    if (whr < 1.0) return 'Risco Alto';
    return 'Risco Muito Alto';
  }
  // Feminino
  if (whr < 0.75) return 'Risco Baixo';
  if (whr < 0.82) return 'Risco Moderado';
  if (whr < 0.86) return 'Risco Alto';
  return 'Risco Muito Alto';
}

/**
 * Classificação de % de gordura corporal baseada na tabela de Pollock & Wilmore
 * ajustada por sexo e faixa etária.
 */
export function classifyBodyFat(
  bfPercent: number,
  gender: Gender,
  ageYears: number
): string {
  // Deslocamento progressivo leve por faixa etária (referência base 18-25 anos)
  const ageShift =
    ageYears < 26
      ? 0
      : ageYears < 36
      ? 2.5
      : ageYears < 46
      ? 5.0
      : ageYears < 56
      ? 7.0
      : 8.5;

  if (gender === 'Masculino') {
    if (bfPercent < 6 + ageShift * 0.4) return 'Atleta';
    if (bfPercent < 10 + ageShift * 0.65) return 'Excelente';
    if (bfPercent < 13.5 + ageShift * 0.75) return 'Bom';
    if (bfPercent < 16.5 + ageShift * 0.8) return 'Acima da Média';
    if (bfPercent < 20 + ageShift * 0.85) return 'Média';
    if (bfPercent < 24 + ageShift * 0.85) return 'Abaixo da Média';
    return 'Elevado (Risco)';
  }

  // Feminino
  if (bfPercent < 14 + ageShift * 0.4) return 'Atleta';
  if (bfPercent < 17.5 + ageShift * 0.6) return 'Excelente';
  if (bfPercent < 21 + ageShift * 0.75) return 'Bom';
  if (bfPercent < 24.5 + ageShift * 0.8) return 'Acima da Média';
  if (bfPercent < 28 + ageShift * 0.85) return 'Média';
  if (bfPercent < 32 + ageShift * 0.85) return 'Abaixo da Média';
  return 'Elevado (Risco)';
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function calculatePhysicalAssessment(params: {
  protocol: SkinfoldProtocol;
  gender: Gender;
  ageYears: number;
  weightKg: number;
  heightCm: number;
  skinfolds: SkinfoldMeasurements;
  circumferences: BodyCircumferences;
}): PhysicalAssessmentResults {
  const { protocol, gender, ageYears, weightKg, heightCm, skinfolds, circumferences } = params;

  // 1. IMC
  let bmi: number | null = null;
  let bmiCategory: string | null = null;
  if (weightKg > 0 && heightCm > 50) {
    const heightM = heightCm / 100;
    bmi = roundTo(weightKg / (heightM * heightM), 1);
    bmiCategory = classifyBmi(bmi);
  }

  // 2. RCQ (Cintura / Quadril)
  let whr: number | null = null;
  let whrRisk: string | null = null;
  if (
    typeof circumferences.waist === 'number' &&
    circumferences.waist > 0 &&
    typeof circumferences.hip === 'number' &&
    circumferences.hip > 0
  ) {
    whr = roundTo(circumferences.waist / circumferences.hip, 2);
    whrRisk = classifyWhrRisk(whr, gender);
  }

  // 3. Jackson & Pollock (3 ou 7 dobras) + Siri (1961)
  const requiredKeys = getRequiredSkinfoldKeys(protocol, gender);
  const allRequiredFilled = requiredKeys.every((key) => {
    const val = skinfolds[key];
    return typeof val === 'number' && Number.isFinite(val) && val > 0;
  });

  if (!allRequiredFilled) {
    return {
      skinfoldSumMm: null,
      bodyDensity: null,
      bodyFatPercent: null,
      bodyFatClassification: null,
      fatMassKg: null,
      leanMassKg: null,
      bmi,
      bmiCategory,
      whr,
      whrRisk,
    };
  }

  const sum = requiredKeys.reduce((acc, key) => acc + (skinfolds[key] || 0), 0);
  const age = Math.max(10, Math.min(100, ageYears || 25));

  let density = 1.05;
  if (protocol === 'jp3') {
    if (gender === 'Masculino') {
      // Jackson & Pollock (1978) — 3 dobras Masculino (Peitoral, Abdômen, Coxa)
      density = 1.10938 - 0.0008267 * sum + 0.0000016 * sum * sum - 0.0002574 * age;
    } else {
      // Jackson, Pollock & Ward (1980) — 3 dobras Feminino (Tríceps, Suprailíaca, Coxa)
      density = 1.0994921 - 0.0009929 * sum + 0.0000023 * sum * sum - 0.0001392 * age;
    }
  } else {
    if (gender === 'Masculino') {
      // Jackson & Pollock (1978) — 7 dobras Masculino
      density = 1.112 - 0.00043499 * sum + 0.00000055 * sum * sum - 0.00028826 * age;
    } else {
      // Jackson, Pollock & Ward (1980) — 7 dobras Feminino
      density = 1.097 - 0.00046971 * sum + 0.00000056 * sum * sum - 0.00012828 * age;
    }
  }

  // Equação de Siri (1961): %G = (495 / D) - 450
  const rawBf = density > 0.8 ? 495 / density - 450 : 0;
  const clampedBf = Math.max(2.0, Math.min(65.0, rawBf));
  const bodyFatPercent = roundTo(clampedBf, 1);
  const bodyDensity = roundTo(density, 4);
  const skinfoldSumMm = roundTo(sum, 1);
  const bodyFatClassification = classifyBodyFat(bodyFatPercent, gender, age);

  let fatMassKg: number | null = null;
  let leanMassKg: number | null = null;
  if (weightKg > 0) {
    fatMassKg = roundTo(weightKg * (bodyFatPercent / 100), 1);
    leanMassKg = roundTo(Math.max(0, weightKg - fatMassKg), 1);
  }

  return {
    skinfoldSumMm,
    bodyDensity,
    bodyFatPercent,
    bodyFatClassification,
    fatMassKg,
    leanMassKg,
    bmi,
    bmiCategory,
    whr,
    whrRisk,
  };
}

export interface BilateralAsymmetryResult {
  diffCm: number; // absoluto em cm
  signedDiffCm: number; // Direito - Esquerdo
  diffPercent: number; // % relativo ao maior lado
  dominantSide: 'Direito' | 'Esquerdo' | 'Simétrico';
  hasAlert: boolean; // alerta quando > 1.5cm ou >= 5%
}

export function calculateBilateralAsymmetry(
  rightCm?: number,
  leftCm?: number
): BilateralAsymmetryResult | null {
  if (
    typeof rightCm !== 'number' ||
    typeof leftCm !== 'number' ||
    !Number.isFinite(rightCm) ||
    !Number.isFinite(leftCm) ||
    rightCm <= 0 ||
    leftCm <= 0
  ) {
    return null;
  }

  const signedDiffCm = roundTo(rightCm - leftCm, 1);
  const diffCm = roundTo(Math.abs(rightCm - leftCm), 1);
  const maxSide = Math.max(rightCm, leftCm);
  const diffPercent = maxSide > 0 ? roundTo((diffCm / maxSide) * 100, 1) : 0;
  const dominantSide =
    diffCm < 0.1 ? 'Simétrico' : rightCm > leftCm ? 'Direito' : 'Esquerdo';
  const hasAlert = diffCm >= 1.5 || diffPercent >= 5.0;

  return {
    diffCm,
    signedDiffCm,
    diffPercent,
    dominantSide,
    hasAlert,
  };
}
