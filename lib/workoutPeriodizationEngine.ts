import periodizationModelsRaw from '@/public/assets/aistudio/periodizacao_modelos_21676740.json';
import { EQUIPMENT_OPTIONS } from '@/lib/exerciseDatabase';
import {
  DatabaseExercise,
  ExerciseItem,
  ExerciseSetDetail,
  MUSCLE_GROUPS,
  MuscleGroup,
  PeriodizationCycleKey,
  PeriodizationModelKey,
  TrainingGoalType,
  TrainingLevelKey,
  WorkoutPeriodizationMetadata,
  WorkoutProgram,
  WorkoutSplit,
} from '@/types';
import {
  FemaleSplitTemplate,
  SplitFocusSlot,
  SplitProfileKey,
  SubgroupFocusKey,
  matchesSubgroupFocus,
  scoreSubgroupBonus,
} from '@/lib/femaleSplitTemplates';

export interface PeriodizationWeekTemplate {
  week: number;
  phase?: string;
  block?: string;
  emphasis?: string;
  notes?: string;
  volume_sets_per_muscle: [number, number];
  reps_compound: [number, number];
  reps_isolation: [number, number];
  rir: [number, number];
  rpe: [number, number];
}

export interface PeriodizationModelTemplate {
  name: string;
  logic: string;
  cycles: Partial<Record<PeriodizationCycleKey, PeriodizationWeekTemplate[]>>;
}

export interface PeriodizationJsonSchema {
  schema_version: string;
  description: string;
  guidelines: {
    compounds_vs_isolations: string;
    load_progression: string;
    readiness_autoregulation: string;
  };
  periodization_models: Record<PeriodizationModelKey, PeriodizationModelTemplate>;
}

export const PERIODIZATION_TEMPLATES =
  periodizationModelsRaw as unknown as PeriodizationJsonSchema;

export const PERIODIZATION_MODEL_ORDER: PeriodizationModelKey[] = [
  'linear',
  'block',
  'reverse',
];

export const CYCLE_LABELS: Record<PeriodizationCycleKey, string> = {
  '4_weeks': '4 Semanas',
  '6_weeks': '6 Semanas',
  '8_weeks': '8 Semanas',
};

export const TRAINING_LEVEL_OPTIONS: {
  value: TrainingLevelKey;
  label: string;
  subtitle: string;
}[] = [
  {
    value: 'iniciante',
    label: 'Iniciante',
    subtitle: 'Movimentos estáveis, aprendizado motor e volume progressivo',
  },
  {
    value: 'intermediario',
    label: 'Intermediário',
    subtitle: 'Combinação equilibrada de compostos e isolados com maior volume',
  },
  {
    value: 'avancado',
    label: 'Avançado',
    subtitle: 'Alta variedade técnica, maior densidade e controle fino de fadiga',
  },
];

export const TRAINING_GOAL_OPTIONS: {
  value: TrainingGoalType;
  label: string;
  subtitle: string;
}[] = [
  {
    value: 'Hipertrofia',
    label: 'Hipertrofia',
    subtitle: 'Foco em tensão mecânica, volume efetivo e hipertrofia estrutural',
  },
  {
    value: 'Emagrecimento',
    label: 'Emagrecimento',
    subtitle: 'Alta densidade metabólica, pausas mais curtas e preservação de massa',
  },
  {
    value: 'Resistência Muscular',
    label: 'Resistência Muscular',
    subtitle: 'Faixas de repetições elevadas e tolerância à fadiga local',
  },
  {
    value: 'Força',
    label: 'Força',
    subtitle: 'Ênfase em multiarticulares, cargas mais altas e intervalos ampliados',
  },
];

export interface EquipmentPreset {
  id: string;
  label: string;
  equipments: string[];
}

export const EQUIPMENT_PRESETS: EquipmentPreset[] = [
  {
    id: 'academia',
    label: 'Academia Completa',
    equipments: ['barra', 'barra-w', 'cabo', 'halteres', 'maquina', 'peso-do-corpo'],
  },
  {
    id: 'casa',
    label: 'Halteres & Casa',
    equipments: ['halteres', 'peso-do-corpo', 'faixas', 'kettlebell', 'bola-de-exercicio'],
  },
  {
    id: 'calistenia',
    label: 'Peso do Corpo',
    equipments: ['peso-do-corpo'],
  },
  {
    id: 'todos',
    label: 'Todos',
    equipments: EQUIPMENT_OPTIONS.map((opt) => opt.value),
  },
];

export interface SplitBlueprint {
  id: string;
  label: string; // Ex: "Treino A"
  title: string; // Ex: "Superior — Empurrar"
  weekDays: number[];
  muscles: MuscleGroup[];
  focusSlots?: SplitFocusSlot[];
}

export interface MuscleVolumeConfig {
  muscle: MuscleGroup;
  enabled: boolean;
  weeklySets: number;
  prioritized: boolean;
}

export interface GeneratorConfig {
  clientId: string;
  clientName: string;
  baseProgramName: string;
  startDate: string; // YYYY-MM-DD
  frequency: number; // 1..6
  level: TrainingLevelKey;
  goalType: TrainingGoalType;
  selectedEquipments: string[];
  muscleConfigs: MuscleVolumeConfig[];
  splits: SplitBlueprint[];
  modelKey: PeriodizationModelKey;
  cycleKey: PeriodizationCycleKey;
  splitProfile?: SplitProfileKey;
  splitTemplateId?: string;
  splitTemplateName?: string;
}

export interface GenerationWarning {
  muscle: MuscleGroup;
  message: string;
}

export interface GeneratedPeriodizationResult {
  programs: WorkoutProgram[];
  warnings: GenerationWarning[];
  cycleGroupId: string;
}

const MAJOR_MUSCLES = new Set<MuscleGroup>([
  'Peitoral',
  'Dorsal',
  'Quadríceps',
  'Ísquios',
  'Glúteo',
]);

const MUSCLE_EXECUTION_ORDER: Record<MuscleGroup, number> = {
  Quadríceps: 1,
  Dorsal: 2,
  Peitoral: 3,
  Ísquios: 4,
  Glúteo: 5,
  'Deltóide Anterior': 6,
  'Deltóide Lateral': 7,
  'Deltóide Posterior': 8,
  Trapézio: 9,
  Tríceps: 10,
  Bíceps: 11,
  Panturrilha: 12,
  Abdômen: 13,
};

export function getAvailableCyclesForModel(
  modelKey: PeriodizationModelKey
): PeriodizationCycleKey[] {
  const model = PERIODIZATION_TEMPLATES.periodization_models[modelKey];
  if (!model?.cycles) return ['4_weeks'];
  const ordered: PeriodizationCycleKey[] = ['4_weeks', '6_weeks', '8_weeks'];
  return ordered.filter(
    (key) => Array.isArray(model.cycles[key]) && (model.cycles[key]?.length || 0) > 0
  );
}

export function getCycleWeeks(
  modelKey: PeriodizationModelKey,
  cycleKey: PeriodizationCycleKey
): PeriodizationWeekTemplate[] {
  const model = PERIODIZATION_TEMPLATES.periodization_models[modelKey];
  const weeks = model?.cycles?.[cycleKey];
  if (weeks && weeks.length > 0) return weeks;
  const fallbackKey = getAvailableCyclesForModel(modelKey)[0] || '4_weeks';
  return model?.cycles?.[fallbackKey] || [];
}

export function getWeekPhaseLabel(week: PeriodizationWeekTemplate): string {
  return week.phase || week.block || `Semana ${week.week}`;
}

export function isDeloadWeek(week: PeriodizationWeekTemplate): boolean {
  const label = `${week.phase || ''} ${week.block || ''} ${week.emphasis || ''}`.toLowerCase();
  const mid = (week.volume_sets_per_muscle[0] + week.volume_sets_per_muscle[1]) / 2;
  return /deload|descarga|recupera/.test(label) || mid <= 6.5;
}

export function formatRangeTuple(
  range: [number, number],
  decimals = 0
): string {
  const [min, max] = range;
  const formatNum = (val: number) =>
    decimals > 0 && !Number.isInteger(val) ? val.toFixed(decimals) : String(val);
  if (min === max) return formatNum(min);
  return `${formatNum(min)}-${formatNum(max)}`;
}

/**
 * Calcula o multiplicador proporcional da semana em relação à média das semanas
 * produtivas (não-deload) do ciclo JSON escolhido.
 * Assim, as séries escolhidas pelo treinador funcionam como 100% da carga produtiva
 * e acompanham fielmente a onda de acúmulo, intensificação e deload do JSON.
 */
export function calculateWeeklyVolumeMultiplier(
  weeks: PeriodizationWeekTemplate[],
  weekIndex: number
): number {
  if (!weeks.length || !weeks[weekIndex]) return 1;
  const mids = weeks.map(
    (w) => (w.volume_sets_per_muscle[0] + w.volume_sets_per_muscle[1]) / 2
  );
  const workingMids = weeks
    .map((w, idx) => ({ w, mid: mids[idx] }))
    .filter(({ w }) => !isDeloadWeek(w))
    .map(({ mid }) => mid);

  const referenceMean =
    workingMids.length > 0
      ? workingMids.reduce((acc, v) => acc + v, 0) / workingMids.length
      : mids.reduce((acc, v) => acc + v, 0) / mids.length;

  if (!referenceMean || referenceMean <= 0) return 1;
  const raw = mids[weekIndex] / referenceMean;
  return Math.round(raw * 100) / 100;
}

export function getDefaultMuscleConfigs(
  level: TrainingLevelKey,
  goalType: TrainingGoalType
): MuscleVolumeConfig[] {
  const levelBaseMajor =
    level === 'iniciante' ? 8 : level === 'intermediario' ? 12 : 16;
  const levelBaseSecondary =
    level === 'iniciante' ? 6 : level === 'intermediario' ? 9 : 12;
  const levelBaseSmall =
    level === 'iniciante' ? 6 : level === 'intermediario' ? 8 : 10;

  const goalAdjust =
    goalType === 'Força'
      ? -2
      : goalType === 'Resistência Muscular'
      ? 0
      : goalType === 'Emagrecimento'
      ? -1
      : 0;

  return MUSCLE_GROUPS.map((muscle) => {
    let base = levelBaseSmall;
    if (MAJOR_MUSCLES.has(muscle)) {
      base = levelBaseMajor;
    } else if (
      muscle === 'Deltóide Anterior' ||
      muscle === 'Deltóide Lateral' ||
      muscle === 'Deltóide Posterior' ||
      muscle === 'Tríceps' ||
      muscle === 'Bíceps'
    ) {
      base = levelBaseSecondary;
    }

    const weeklySets = Math.max(4, Math.min(24, base + goalAdjust));
    return {
      muscle,
      enabled: true,
      weeklySets,
      prioritized: false,
    };
  });
}

const SPLIT_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function getDefaultSplitsForFrequency(
  frequency: number,
  enabledMuscles?: MuscleGroup[]
): SplitBlueprint[] {
  const safeFreq = Math.max(1, Math.min(6, Math.round(frequency)));
  const activeSet =
    enabledMuscles && enabledMuscles.length > 0
      ? new Set<MuscleGroup>(enabledMuscles)
      : new Set<MuscleGroup>(MUSCLE_GROUPS);

  const filterActive = (list: MuscleGroup[]): MuscleGroup[] =>
    list.filter((m) => activeSet.has(m));

  let presets: { title: string; weekDays: number[]; muscles: MuscleGroup[] }[] = [];

  if (safeFreq === 1) {
    presets = [
      {
        title: 'Full Body Completo',
        weekDays: [1],
        muscles: [...MUSCLE_GROUPS],
      },
    ];
  } else if (safeFreq === 2) {
    presets = [
      {
        title: 'Superiores Completo',
        weekDays: [1],
        muscles: [
          'Peitoral',
          'Dorsal',
          'Deltóide Anterior',
          'Deltóide Lateral',
          'Deltóide Posterior',
          'Trapézio',
          'Tríceps',
          'Bíceps',
        ],
      },
      {
        title: 'Inferiores & Core',
        weekDays: [4],
        muscles: ['Quadríceps', 'Ísquios', 'Glúteo', 'Panturrilha', 'Abdômen'],
      },
    ];
  } else if (safeFreq === 3) {
    presets = [
      {
        title: 'Empurrar (Push)',
        weekDays: [1],
        muscles: ['Peitoral', 'Deltóide Anterior', 'Deltóide Lateral', 'Tríceps'],
      },
      {
        title: 'Puxar (Pull)',
        weekDays: [3],
        muscles: ['Dorsal', 'Deltóide Posterior', 'Trapézio', 'Bíceps'],
      },
      {
        title: 'Inferiores & Core (Legs)',
        weekDays: [5],
        muscles: ['Quadríceps', 'Ísquios', 'Glúteo', 'Panturrilha', 'Abdômen'],
      },
    ];
  } else if (safeFreq === 4) {
    presets = [
      {
        title: 'Superior A (Peitoral & Dorsal)',
        weekDays: [1],
        muscles: [
          'Peitoral',
          'Dorsal',
          'Deltóide Anterior',
          'Deltóide Lateral',
          'Tríceps',
          'Bíceps',
        ],
      },
      {
        title: 'Inferior A (Ênfase Quadríceps)',
        weekDays: [2],
        muscles: ['Quadríceps', 'Ísquios', 'Glúteo', 'Panturrilha', 'Abdômen'],
      },
      {
        title: 'Superior B (Costas & Ombros)',
        weekDays: [4],
        muscles: [
          'Dorsal',
          'Peitoral',
          'Deltóide Lateral',
          'Deltóide Posterior',
          'Trapézio',
          'Bíceps',
          'Tríceps',
        ],
      },
      {
        title: 'Inferior B (Ênfase Posteriores & Glúteo)',
        weekDays: [5],
        muscles: ['Ísquios', 'Glúteo', 'Quadríceps', 'Panturrilha', 'Abdômen'],
      },
    ];
  } else if (safeFreq === 5) {
    presets = [
      {
        title: 'Peitoral, Deltóide Ant. & Tríceps',
        weekDays: [1],
        muscles: ['Peitoral', 'Deltóide Anterior', 'Tríceps'],
      },
      {
        title: 'Quadríceps & Panturrilha',
        weekDays: [2],
        muscles: ['Quadríceps', 'Panturrilha', 'Abdômen'],
      },
      {
        title: 'Dorsal, Trapézio & Deltóide Post.',
        weekDays: [3],
        muscles: ['Dorsal', 'Trapézio', 'Deltóide Posterior', 'Bíceps'],
      },
      {
        title: 'Posteriores, Glúteo & Core',
        weekDays: [4],
        muscles: ['Ísquios', 'Glúteo', 'Panturrilha', 'Abdômen'],
      },
      {
        title: 'Ombros, Braços & Reforço Superior',
        weekDays: [5],
        muscles: ['Deltóide Lateral', 'Peitoral', 'Dorsal', 'Bíceps', 'Tríceps'],
      },
    ];
  } else {
    presets = [
      {
        title: 'Push A (Peitoral & Ombros)',
        weekDays: [1],
        muscles: ['Peitoral', 'Deltóide Anterior', 'Deltóide Lateral', 'Tríceps'],
      },
      {
        title: 'Pull A (Dorsal & Bíceps)',
        weekDays: [2],
        muscles: ['Dorsal', 'Deltóide Posterior', 'Trapézio', 'Bíceps'],
      },
      {
        title: 'Legs A (Quadríceps & Core)',
        weekDays: [3],
        muscles: ['Quadríceps', 'Ísquios', 'Glúteo', 'Panturrilha', 'Abdômen'],
      },
      {
        title: 'Push B (Ombros & Peitoral)',
        weekDays: [4],
        muscles: ['Peitoral', 'Deltóide Lateral', 'Deltóide Anterior', 'Tríceps'],
      },
      {
        title: 'Pull B (Costas & Posterior)',
        weekDays: [5],
        muscles: ['Dorsal', 'Trapézio', 'Deltóide Posterior', 'Bíceps'],
      },
      {
        title: 'Legs B (Posteriores & Glúteo)',
        weekDays: [6],
        muscles: ['Ísquios', 'Glúteo', 'Quadríceps', 'Panturrilha', 'Abdômen'],
      },
    ];
  }

  return presets.map((preset, idx) => ({
    id: `gen-split-${SPLIT_LETTERS[idx] || idx + 1}`,
    label: `Treino ${SPLIT_LETTERS[idx] || idx + 1}`,
    title: preset.title,
    weekDays: preset.weekDays,
    muscles: filterActive(preset.muscles),
  }));
}

export function buildSplitsFromFemaleTemplate(
  template: FemaleSplitTemplate,
  enabledMuscles?: MuscleGroup[]
): SplitBlueprint[] {
  const activeSet =
    enabledMuscles && enabledMuscles.length > 0
      ? new Set<MuscleGroup>(enabledMuscles)
      : new Set<MuscleGroup>(MUSCLE_GROUPS);

  return template.sessions.map((session, idx) => {
    const filteredMuscles = session.muscles.filter((m) => activeSet.has(m));
    const filteredSlots = session.focusSlots?.filter((slot) =>
      filteredMuscles.includes(slot.muscle)
    );
    return {
      id: `${template.id}-split-${idx + 1}`,
      label: session.label,
      title: session.title,
      weekDays: [...session.weekDays],
      muscles: filteredMuscles,
      focusSlots: filteredSlots && filteredSlots.length > 0 ? filteredSlots : undefined,
    };
  });
}

export function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToIsoDate(isoDate: string, daysToAdd: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + daysToAdd);
    const fy = fallback.getFullYear();
    const fm = String(fallback.getMonth() + 1).padStart(2, '0');
    const fd = String(fallback.getDate()).padStart(2, '0');
    return `${fy}-${fm}-${fd}`;
  }
  const dt = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  dt.setDate(dt.getDate() + daysToAdd);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIsoDateBr(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function isCompoundExercise(ex: Pick<DatabaseExercise, 'mechanic' | 'name' | 'muscleGroup'>): boolean {
  if (ex.mechanic === 'composto') return true;
  if (ex.mechanic === 'isolado') return false;
  const lower = (ex.name || '').toLowerCase();
  if (
    /supino|agachamento|leg press|remada|puxada|barra fixa|desenvolvimento|terra|stiff|afundo|búlgaro|bulgaro|hack|mergulho|paralela|flexão de braço|flexao de braco|hip thrust|elevação pélvica|elevacao pelvica/.test(
      lower
    )
  ) {
    return true;
  }
  return false;
}

export function getCompatibleExercisesForMuscle(
  database: DatabaseExercise[],
  muscleGroup: MuscleGroup,
  selectedEquipments: string[],
  level: TrainingLevelKey,
  goalType: TrainingGoalType,
  subgroupFocus?: SubgroupFocusKey
): {
  exercises: DatabaseExercise[];
  usedEquipmentFallback: boolean;
  usedSubgroupFallback: boolean;
} {
  const byMuscle = database.filter((ex) => ex.muscleGroup === muscleGroup);
  const equipmentSet = new Set(selectedEquipments);
  const matchesEquipment = (ex: DatabaseExercise) => {
    if (equipmentSet.size === 0) return true;
    const eq = ex.equipment || 'peso-do-corpo';
    return equipmentSet.has(eq);
  };

  let usedEquipmentFallback = false;
  let usedSubgroupFallback = false;
  let pool: DatabaseExercise[] = [];

  if (subgroupFocus) {
    // Adutores e abdutores podem estar classificados em quadríceps ou glúteo no banco
    const subgroupSource =
      subgroupFocus === 'adutores' || subgroupFocus === 'abdutores'
        ? database
        : byMuscle;
    const subgroupAll = subgroupSource.filter((ex) =>
      matchesSubgroupFocus(ex, subgroupFocus)
    );
    const subgroupWithEq = subgroupAll.filter(matchesEquipment);

    if (subgroupWithEq.length > 0) {
      pool = subgroupWithEq;
    } else if (subgroupAll.length > 0) {
      pool = subgroupAll;
      usedEquipmentFallback = true;
    } else {
      usedSubgroupFallback = true;
    }
  }

  if (pool.length === 0) {
    if (byMuscle.length === 0) {
      return {
        exercises: [],
        usedEquipmentFallback: false,
        usedSubgroupFallback,
      };
    }
    pool = byMuscle.filter(matchesEquipment);
    if (pool.length === 0) {
      pool = byMuscle;
      usedEquipmentFallback = true;
    }
  }

  const scoreExercise = (ex: DatabaseExercise): number => {
    let score = 0;

    // Bônus forte para correspondência anatômica exata do subgrupo
    if (subgroupFocus) {
      score += scoreSubgroupBonus(ex, subgroupFocus);
    }

    // Priorizar exercícios com vídeo demonstrativo cadastrado
    if (ex.videoUrl) score += 26;
    if (ex.isCustom) score += 10;

    // Nível do praticante
    const exLevel = (ex.level || 'intermediario').toLowerCase();
    if (level === 'iniciante') {
      if (exLevel === 'iniciante') score += 40;
      else if (exLevel === 'intermediario') score += 14;
      else score -= 18;
    } else if (level === 'intermediario') {
      if (exLevel === 'intermediario') score += 36;
      else if (exLevel === 'iniciante') score += 22;
      else score += 14;
    } else {
      if (exLevel === 'avancado') score += 36;
      else if (exLevel === 'intermediario') score += 30;
      else score += 12;
    }

    // Categoria
    const cat = (ex.category || 'forca').toLowerCase();
    if (cat === 'forca' || cat === 'powerlifting') score += 16;
    else if (cat === 'alongamento') score -= 35;
    else if (cat === 'pliometria' && level === 'iniciante') score -= 18;
    else if (cat === 'levantamento-olimpico' && level === 'iniciante') score -= 24;

    // Tipo de treino
    const compound = isCompoundExercise(ex);
    if (goalType === 'Força') {
      if (compound) score += 18;
      if (ex.equipment === 'barra' || ex.equipment === 'maquina' || ex.equipment === 'halteres') {
        score += 8;
      }
    } else if (goalType === 'Emagrecimento' || goalType === 'Resistência Muscular') {
      if (compound) score += 10;
      if (
        ex.equipment === 'halteres' ||
        ex.equipment === 'cabo' ||
        ex.equipment === 'peso-do-corpo' ||
        ex.equipment === 'kettlebell' ||
        ex.equipment === 'maquina'
      ) {
        score += 6;
      }
    } else {
      // Hipertrofia
      if (
        ex.equipment === 'maquina' ||
        ex.equipment === 'halteres' ||
        ex.equipment === 'cabo' ||
        ex.equipment === 'barra' ||
        ex.equipment === 'barra-w'
      ) {
        score += 8;
      }
    }

    return score;
  };

  const ranked = [...pool].sort((a, b) => {
    const diff = scoreExercise(b) - scoreExercise(a);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name, 'pt-BR');
  });

  return { exercises: ranked, usedEquipmentFallback, usedSubgroupFallback };
}

function calibrateRepRangeForGoal(
  baseRange: [number, number],
  goalType: TrainingGoalType,
  compound: boolean
): string {
  let [min, max] = baseRange;

  if (goalType === 'Força') {
    const shift = compound ? -2 : -1;
    min = Math.max(compound ? 3 : 6, min + shift);
    max = Math.max(min + 2, max + shift);
  } else if (goalType === 'Resistência Muscular') {
    const shift = compound ? 3 : 4;
    min = Math.min(20, min + shift);
    max = Math.min(25, Math.max(min + 2, max + shift));
  } else if (goalType === 'Emagrecimento') {
    const shift = compound ? 1 : 2;
    min = Math.min(18, min + shift);
    max = Math.min(22, Math.max(min + 2, max + shift));
  }

  return `${min}-${max}`;
}

function calibrateRestSeconds(
  goalType: TrainingGoalType,
  compound: boolean,
  deload: boolean
): number {
  if (deload) return compound ? 90 : 60;
  if (goalType === 'Força') return compound ? 180 : 105;
  if (goalType === 'Hipertrofia') return compound ? 120 : 75;
  if (goalType === 'Emagrecimento') return compound ? 60 : 45;
  return compound ? 50 : 40; // Resistência Muscular
}

export function buildSetDetailsForExercise(
  setsCount: number,
  repZone: string,
  method = 'Normal'
): ExerciseSetDetail[] {
  const safeCount = Math.max(1, Math.min(12, Math.round(setsCount)));
  return Array.from({ length: safeCount }, (_, idx) => ({
    id: `set-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}-${idx + 1}`,
    setNumber: idx + 1,
    repZone,
    method,
  }));
}

function buildExerciseObservations(
  week: PeriodizationWeekTemplate,
  totalWeeks: number,
  compound: boolean,
  isPrioritized: boolean,
  subgroupLabel?: string
): string {
  const phase = getWeekPhaseLabel(week);
  const rirStr = formatRangeTuple(week.rir, 0);
  const rpeStr = formatRangeTuple(week.rpe, 1);
  const parts: string[] = [
    `Sem ${week.week}/${totalWeeks} · ${phase}`,
    `RIR ${rirStr}`,
    `PSE ${rpeStr}`,
    compound ? 'Composto' : 'Isolado',
  ];
  if (subgroupLabel) parts.push(subgroupLabel);
  if (isPrioritized) parts.push('Prioridade');
  if (week.notes) parts.push(week.notes);
  return parts.join(' · ');
}

function distributeSetsAcrossItems(totalSets: number, count: number): number[] {
  if (count <= 0) return [];
  const safeTotal = Math.max(count, Math.round(totalSets));
  const base = Math.floor(safeTotal / count);
  const remainder = safeTotal % count;
  return Array.from({ length: count }, (_, idx) => base + (idx < remainder ? 1 : 0));
}

function chooseExerciseCountForSplitVolume(
  setsOnSplit: number,
  isPrioritized: boolean,
  availableCount: number
): number {
  let desired = 1;
  if (setsOnSplit >= 13) desired = 4;
  else if (setsOnSplit >= 9) desired = 3;
  else if (setsOnSplit >= 5) desired = 2;
  else if (setsOnSplit >= 4 && isPrioritized) desired = 2;
  return Math.max(1, Math.min(desired, Math.max(1, availableCount)));
}

interface BasePlannedExercise {
  slotKey: string; // Estável entre semanas para sincronizar trocas
  dbExercise: DatabaseExercise;
  muscleGroup: MuscleGroup;
  baseSetsOnSplit: number;
  isPrioritized: boolean;
  subgroupFocus?: SubgroupFocusKey;
  subgroupLabel?: string;
}

interface BasePlannedSplit {
  blueprint: SplitBlueprint;
  items: BasePlannedExercise[];
}

function pickExercisesForMuscleOnSplit(
  rankedCandidates: DatabaseExercise[],
  count: number,
  usedInPreviousSplits: Set<string>,
  usedInCurrentSplit: Set<string>,
  preferIsolatedOnly = false
): DatabaseExercise[] {
  const picked: DatabaseExercise[] = [];
  const localUsed = new Set<string>(usedInCurrentSplit);

  const pickNext = (preferCompound: boolean): DatabaseExercise | undefined => {
    const available = rankedCandidates.filter((ex) => !localUsed.has(ex.id));
    if (available.length === 0) return undefined;

    // 1. Preferência: não usado ainda em outro dia + mecânica desejada
    const freshAndMechanic = available.find(
      (ex) =>
        !usedInPreviousSplits.has(ex.id) &&
        isCompoundExercise(ex) === preferCompound
    );
    if (freshAndMechanic) return freshAndMechanic;

    // 2. Qualquer exercício ainda não usado em outro dia
    const freshAny = available.find((ex) => !usedInPreviousSplits.has(ex.id));
    if (freshAny) return freshAny;

    // 3. Mecânica desejada mesmo repetindo entre dias
    const sameMechanic = available.find(
      (ex) => isCompoundExercise(ex) === preferCompound
    );
    if (sameMechanic) return sameMechanic;

    return available[0];
  };

  for (let i = 0; i < count; i++) {
    // Quando o slot é de isoladores (ex.: adutores, abdutores, glúteo isolado), prioriza isolados
    const preferCompound = preferIsolatedOnly
      ? false
      : i === 0 || (count >= 3 && i === 1);
    const chosen = pickNext(preferCompound);
    if (!chosen) break;
    picked.push(chosen);
    localUsed.add(chosen.id);
  }

  return picked;
}

function truncateProgramName(rawName: string, maxLength = 120): string {
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, maxLength - 1).trim()}…`;
}

export function generatePeriodizedPrograms(
  config: GeneratorConfig,
  exerciseDatabase: DatabaseExercise[]
): GeneratedPeriodizationResult {
  const model = PERIODIZATION_TEMPLATES.periodization_models[config.modelKey];
  const weeks = getCycleWeeks(config.modelKey, config.cycleKey);
  const totalWeeks = weeks.length;
  const cycleGroupId = `cycle-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;

  const muscleMap = new Map<MuscleGroup, MuscleVolumeConfig>();
  config.muscleConfigs.forEach((mc) => muscleMap.set(mc.muscle, mc));

  const priorityMuscles = config.muscleConfigs
    .filter((mc) => mc.enabled && mc.prioritized)
    .map((mc) => mc.muscle);
  const prioritySet = new Set<MuscleGroup>(priorityMuscles);

  // Helper: slots acessórios dedicados (adutores/abdutores) têm séries fixas e não drenam o volume principal do músculo
  const isAccessoryOnlyMuscleInSplit = (split: SplitBlueprint, muscle: MuscleGroup): boolean => {
    const matching = (split.focusSlots || []).filter((slot) => slot.muscle === muscle);
    return (
      matching.length > 0 &&
      matching.every((slot) => slot.focusKey === 'adutores' || slot.focusKey === 'abdutores')
    );
  };

  // Quantas vezes cada músculo aparece com volume PRINCIPAL na divisão configurada
  const muscleOccurrences = new Map<MuscleGroup, number[]>();
  config.splits.forEach((split, splitIdx) => {
    split.muscles.forEach((muscle) => {
      const mc = muscleMap.get(muscle);
      if (!mc || !mc.enabled) return;
      if (isAccessoryOnlyMuscleInSplit(split, muscle)) return;
      const arr = muscleOccurrences.get(muscle) || [];
      arr.push(splitIdx);
      muscleOccurrences.set(muscle, arr);
    });
  });

  // Avisos deduplicados por músculo/subgrupo
  const warnings: GenerationWarning[] = [];
  const warningKeys = new Set<string>();
  const pushWarning = (muscle: MuscleGroup, message: string) => {
    const key = `${muscle}::${message}`;
    if (warningKeys.has(key)) return;
    warningKeys.add(key);
    warnings.push({ muscle, message });
  };

  // Distribuição base semanal de séries (com bônus de +20% para músculos priorizados)
  const setsPerMusclePerOccurrence = new Map<MuscleGroup, number[]>();
  muscleOccurrences.forEach((splitIndices, muscle) => {
    const mc = muscleMap.get(muscle);
    const rawWeekly = mc ? mc.weeklySets : 8;
    const effectiveWeekly = mc?.prioritized
      ? Math.max(rawWeekly + 2, Math.round(rawWeekly * 1.2))
      : rawWeekly;
    setsPerMusclePerOccurrence.set(
      muscle,
      distributeSetsAcrossItems(effectiveWeekly, splitIndices.length)
    );
  });

  // Montar a estrutura base coerente de exercícios por treino (A..F), respeitando subgrupos
  const usedAcrossSplitsByMuscle = new Map<string, Set<string>>();
  const occurrenceCounter = new Map<MuscleGroup, number>();

  const baseSplits: BasePlannedSplit[] = config.splits.map((blueprint, splitIdx) => {
    const orderedMuscles = [...blueprint.muscles]
      .filter((m) => muscleMap.get(m)?.enabled)
      .sort((a, b) => {
        const aAcc = isAccessoryOnlyMuscleInSplit(blueprint, a) ? 1 : 0;
        const bAcc = isAccessoryOnlyMuscleInSplit(blueprint, b) ? 1 : 0;
        if (aAcc !== bAcc) return aAcc - bAcc;
        const aPrio = prioritySet.has(a) ? 0 : 1;
        const bPrio = prioritySet.has(b) ? 0 : 1;
        if (aPrio !== bPrio) return aPrio - bPrio;
        return (MUSCLE_EXECUTION_ORDER[a] || 99) - (MUSCLE_EXECUTION_ORDER[b] || 99);
      });

    const usedInCurrentSplit = new Set<string>();
    const plannedItems: BasePlannedExercise[] = [];

    orderedMuscles.forEach((muscle) => {
      const isAccessoryOnly = isAccessoryOnlyMuscleInSplit(blueprint, muscle);
      const isPrioritized = prioritySet.has(muscle);
      let setsOnSplit = 4;

      if (!isAccessoryOnly) {
        const occIdx = occurrenceCounter.get(muscle) || 0;
        occurrenceCounter.set(muscle, occIdx + 1);
        const setsList = setsPerMusclePerOccurrence.get(muscle) || [4];
        setsOnSplit = setsList[occIdx] ?? setsList[0] ?? 4;
      }

      const matchingSlots = (blueprint.focusSlots || []).filter(
        (slot) => slot.muscle === muscle
      );

      // Monta a lista de sub-alocações (1 padrão ou múltiplas via focusSlots)
      const subAllocations: {
        focusKey?: SubgroupFocusKey;
        label?: string;
        sets: number;
        preferIsolatedOnly: boolean;
      }[] = [];

      if (matchingSlots.length === 0) {
        subAllocations.push({
          sets: setsOnSplit,
          preferIsolatedOnly: false,
        });
      } else if (matchingSlots.length === 1) {
        const slot = matchingSlots[0];
        const isAccessoryFocus =
          slot.focusKey === 'adutores' || slot.focusKey === 'abdutores';
        const targetSets =
          isAccessoryFocus && slot.fixedSetsHint
            ? Math.max(2, Math.min(6, slot.fixedSetsHint))
            : setsOnSplit;
        subAllocations.push({
          focusKey: slot.focusKey,
          label: slot.label,
          sets: targetSets,
          preferIsolatedOnly:
            isAccessoryFocus || slot.focusKey === 'gluteo-isolado',
        });
      } else {
        // Múltiplos slots para o mesmo músculo (ex.: Glúteo Isolado + Abdutores)
        const fixedSlots = matchingSlots.filter((s) => s.fixedSetsHint);
        const mainSlots = matchingSlots.filter((s) => !s.fixedSetsHint);

        if (mainSlots.length > 0 && fixedSlots.length > 0) {
          const mainSetsArr = distributeSetsAcrossItems(setsOnSplit, mainSlots.length);

          mainSlots.forEach((slot, idx) => {
            subAllocations.push({
              focusKey: slot.focusKey,
              label: slot.label,
              sets: mainSetsArr[idx] ?? 3,
              preferIsolatedOnly:
                slot.focusKey === 'gluteo-isolado' ||
                slot.focusKey === 'adutores' ||
                slot.focusKey === 'abdutores',
            });
          });
          fixedSlots.forEach((slot) => {
            subAllocations.push({
              focusKey: slot.focusKey,
              label: slot.label,
              sets: Math.max(2, Math.min(6, slot.fixedSetsHint || 3)),
              preferIsolatedOnly:
                slot.focusKey === 'gluteo-isolado' ||
                slot.focusKey === 'adutores' ||
                slot.focusKey === 'abdutores',
            });
          });
        } else {
          const splitSetsArr = distributeSetsAcrossItems(
            setsOnSplit,
            matchingSlots.length
          );
          matchingSlots.forEach((slot, idx) => {
            subAllocations.push({
              focusKey: slot.focusKey,
              label: slot.label,
              sets: splitSetsArr[idx] ?? 3,
              preferIsolatedOnly:
                slot.focusKey === 'gluteo-isolado' ||
                slot.focusKey === 'adutores' ||
                slot.focusKey === 'abdutores',
            });
          });
        }
      }

      subAllocations.forEach((alloc, allocIdx) => {
        const result = getCompatibleExercisesForMuscle(
          exerciseDatabase,
          muscle,
          config.selectedEquipments,
          config.level,
          config.goalType,
          alloc.focusKey
        );

        if (result.usedSubgroupFallback && alloc.label) {
          pushWarning(
            muscle,
            `Poucas opções específicas de ${alloc.label}; exercícios gerais de ${muscle} foram usados.`
          );
        } else if (result.usedEquipmentFallback) {
          const targetLabel = alloc.label || muscle;
          pushWarning(
            muscle,
            `Sem exercício de ${targetLabel} nos equipamentos selecionados; o banco completo foi usado como apoio.`
          );
        }

        const candidates = result.exercises;
        if (candidates.length === 0) return;

        const isFocusedAccessory =
          alloc.focusKey === 'adutores' || alloc.focusKey === 'abdutores';
        const exerciseCount = isFocusedAccessory
          ? Math.min(alloc.sets >= 5 ? 2 : 1, candidates.length)
          : chooseExerciseCountForSplitVolume(
              alloc.sets,
              isPrioritized,
              candidates.length
            );

        const usedKey = alloc.focusKey ? `${muscle}:${alloc.focusKey}` : muscle;
        const usedPrev = usedAcrossSplitsByMuscle.get(usedKey) || new Set<string>();
        const chosenExercises = pickExercisesForMuscleOnSplit(
          candidates,
          exerciseCount,
          usedPrev,
          usedInCurrentSplit,
          alloc.preferIsolatedOnly
        );

        chosenExercises.forEach((ex) => {
          usedPrev.add(ex.id);
          usedInCurrentSplit.add(ex.id);
        });
        usedAcrossSplitsByMuscle.set(usedKey, usedPrev);

        const sortedChosen = [...chosenExercises].sort((a, b) => {
          const aComp = isCompoundExercise(a) ? 0 : 1;
          const bComp = isCompoundExercise(b) ? 0 : 1;
          return alloc.preferIsolatedOnly ? bComp - aComp : aComp - bComp;
        });

        const setsPerExercise = distributeSetsAcrossItems(
          alloc.sets,
          sortedChosen.length
        );

        sortedChosen.forEach((dbEx, idx) => {
          plannedItems.push({
            slotKey: `s${splitIdx}-${muscle}-${alloc.focusKey || 'base'}-${allocIdx}-${idx}`,
            dbExercise: dbEx,
            muscleGroup: muscle,
            baseSetsOnSplit: setsPerExercise[idx] ?? 3,
            isPrioritized: isPrioritized && !isFocusedAccessory,
            subgroupFocus: alloc.focusKey,
            subgroupLabel: alloc.label,
          });
        });
      });
    });

    return {
      blueprint,
      items: plannedItems,
    };
  });

  // Gerar 1 WorkoutProgram completo por semana do ciclo JSON
  const nowIso = new Date().toISOString();
  const baseNameClean =
    config.baseProgramName.trim() ||
    `${config.goalType} ${model.name.replace(/^Periodização\s+/i, '')}`;

  const programs: WorkoutProgram[] = weeks.map((weekSpec, weekIdx) => {
    const multiplier = calculateWeeklyVolumeMultiplier(weeks, weekIdx);
    const deload = isDeloadWeek(weekSpec);
    const phaseLabel = getWeekPhaseLabel(weekSpec);
    const weekStart = addDaysToIsoDate(config.startDate, weekIdx * 7);
    const weekEnd = addDaysToIsoDate(config.startDate, weekIdx * 7 + 6);

    const periodizationMeta: WorkoutPeriodizationMetadata = {
      cycleGroupId,
      baseProgramName: baseNameClean,
      modelKey: config.modelKey,
      modelName: model.name,
      cycleKey: config.cycleKey,
      weekNumber: weekSpec.week,
      totalWeeks,
      phaseLabel,
      emphasis: weekSpec.emphasis,
      notes: weekSpec.notes,
      volumeMultiplier: multiplier,
      targetRir: formatRangeTuple(weekSpec.rir, 0),
      targetRpe: formatRangeTuple(weekSpec.rpe, 1),
      repsCompound: formatRangeTuple(weekSpec.reps_compound, 0),
      repsIsolation: formatRangeTuple(weekSpec.reps_isolation, 0),
      level: config.level,
      frequencyPerWeek: config.frequency,
      priorityMuscles,
      selectedEquipments: [...config.selectedEquipments],
      ...(config.splitProfile ? { splitProfile: config.splitProfile } : {}),
      ...(config.splitTemplateId ? { splitTemplateId: config.splitTemplateId } : {}),
      ...(config.splitTemplateName ? { splitTemplateName: config.splitTemplateName } : {}),
      guidelines: PERIODIZATION_TEMPLATES.guidelines,
    };

    const programSplits: WorkoutSplit[] = baseSplits.map((baseSplit, splitIdx) => {
      const splitDisplayName = baseSplit.blueprint.title.trim()
        ? `${baseSplit.blueprint.label} - ${baseSplit.blueprint.title.trim()}`
        : baseSplit.blueprint.label;

      const exercises: ExerciseItem[] = baseSplit.items.map((planned, exIdx) => {
        const dbEx = planned.dbExercise;
        const compound = isCompoundExercise(dbEx);
        const rawScaled = Math.round(planned.baseSetsOnSplit * multiplier);
        const minFloor = deload ? 1 : planned.baseSetsOnSplit >= 2 ? 2 : 1;
        const scaledSets = Math.max(minFloor, Math.min(10, rawScaled));

        const repZone = calibrateRepRangeForGoal(
          compound ? weekSpec.reps_compound : weekSpec.reps_isolation,
          config.goalType,
          compound
        );
        const restSeconds = calibrateRestSeconds(config.goalType, compound, deload);

        const exerciseItem: ExerciseItem = {
          id: `${cycleGroupId}-w${weekSpec.week}-s${splitIdx}-e${exIdx}-${planned.slotKey}`,
          name: dbEx.name,
          muscleGroup: planned.muscleGroup,
          sets: scaledSets,
          repZone,
          restSeconds,
          method: 'Normal',
          observations: buildExerciseObservations(
            weekSpec,
            totalWeeks,
            compound,
            planned.isPrioritized,
            planned.subgroupLabel
          ),
          extraBlocks: [],
          setDetails: buildSetDetailsForExercise(scaledSets, repZone, 'Normal'),
          primaryMuscles: dbEx.primaryMuscles,
          secondaryMuscles: dbEx.secondaryMuscles,
          equipment: dbEx.equipment ?? null,
          level: dbEx.level,
          mechanic: dbEx.mechanic ?? (compound ? 'composto' : 'isolado'),
          force: dbEx.force ?? null,
          category: dbEx.category,
          instructions: dbEx.instructions,
          images: dbEx.images,
          videoUrl: dbEx.videoUrl,
          gifUrl: dbEx.gifUrl,
          mediaType: dbEx.mediaType,
          ...(planned.subgroupFocus ? { subgroupFocus: planned.subgroupFocus } : {}),
          ...(planned.subgroupLabel ? { subgroupLabel: planned.subgroupLabel } : {}),
        };

        return exerciseItem;
      });

      return {
        id: `${cycleGroupId}-w${weekSpec.week}-split-${splitIdx}`,
        name: splitDisplayName,
        weekDays:
          baseSplit.blueprint.weekDays.length > 0
            ? [...baseSplit.blueprint.weekDays]
            : [(splitIdx % 6) + 1],
        exercises,
      };
    });

    const fullProgramName = truncateProgramName(
      `${baseNameClean} — Sem ${weekSpec.week}/${totalWeeks} (${phaseLabel})`,
      120
    );

    return {
      id: `prog-${cycleGroupId}-w${weekSpec.week}`,
      clientId: config.clientId,
      name: fullProgramName,
      goal: config.goalType,
      startDate: weekStart,
      endDate: weekEnd,
      splits: programSplits,
      periodization: periodizationMeta,
      createdAt: nowIso,
    };
  });

  return {
    programs,
    warnings,
    cycleGroupId,
  };
}

/**
 * Troca um exercício no rascunho de pré-visualização (Etapa 4), recalculando
 * automaticamente faixa de repetições (composto vs isolado), descanso e observações
 * para manter a coerência de cada semana do ciclo.
 */
export function replaceExerciseInDraftPrograms(
  programs: WorkoutProgram[],
  targetWeekIdx: number,
  splitIdx: number,
  exerciseIdx: number,
  replacement: DatabaseExercise,
  goalType: TrainingGoalType,
  propagateAllWeeks: boolean
): WorkoutProgram[] {
  const compound = isCompoundExercise(replacement);

  return programs.map((program, wIdx) => {
    if (!propagateAllWeeks && wIdx !== targetWeekIdx) return program;

    const pMeta = program.periodization;
    const weeks = pMeta
      ? getCycleWeeks(pMeta.modelKey, pMeta.cycleKey)
      : [];
    const weekSpec = weeks[wIdx];

    const updatedSplits = program.splits.map((split, sIdx) => {
      if (sIdx !== splitIdx) return split;
      const updatedExercises = split.exercises.map((ex, eIdx) => {
        if (eIdx !== exerciseIdx) return ex;

        const deload = weekSpec ? isDeloadWeek(weekSpec) : false;
        const repZone = weekSpec
          ? calibrateRepRangeForGoal(
              compound ? weekSpec.reps_compound : weekSpec.reps_isolation,
              goalType,
              compound
            )
          : ex.repZone;
        const restSeconds = calibrateRestSeconds(goalType, compound, deload);
        const isPrioritized = Boolean(
          pMeta?.priorityMuscles?.includes(ex.muscleGroup)
        );
        const observations = weekSpec
          ? buildExerciseObservations(
              weekSpec,
              weeks.length,
              compound,
              isPrioritized,
              ex.subgroupLabel
            )
          : ex.observations;

        return {
          ...ex,
          name: replacement.name,
          repZone,
          restSeconds,
          observations,
          setDetails: buildSetDetailsForExercise(ex.sets, repZone, ex.method || 'Normal'),
          primaryMuscles: replacement.primaryMuscles,
          secondaryMuscles: replacement.secondaryMuscles,
          equipment: replacement.equipment ?? null,
          level: replacement.level,
          mechanic: replacement.mechanic ?? (compound ? 'composto' : 'isolado'),
          force: replacement.force ?? null,
          category: replacement.category,
          instructions: replacement.instructions,
          images: replacement.images,
          videoUrl: replacement.videoUrl,
          gifUrl: replacement.gifUrl,
          mediaType: replacement.mediaType,
        };
      });

      return {
        ...split,
        exercises: updatedExercises,
      };
    });

    return {
      ...program,
      splits: updatedSplits,
    };
  });
}

/**
 * Ajusta o número de séries de um exercício diretamente na pré-visualização,
 * com opção de aplicar proporcionalmente ou somente na semana visualizada.
 */
export function updateExerciseSetsInDraftPrograms(
  programs: WorkoutProgram[],
  targetWeekIdx: number,
  splitIdx: number,
  exerciseIdx: number,
  delta: number
): WorkoutProgram[] {
  return programs.map((program, wIdx) => {
    if (wIdx !== targetWeekIdx) return program;
    const updatedSplits = program.splits.map((split, sIdx) => {
      if (sIdx !== splitIdx) return split;
      const updatedExercises = split.exercises.map((ex, eIdx) => {
        if (eIdx !== exerciseIdx) return ex;
        const nextSets = Math.max(1, Math.min(12, ex.sets + delta));
        if (nextSets === ex.sets) return ex;
        return {
          ...ex,
          sets: nextSets,
          setDetails: buildSetDetailsForExercise(
            nextSets,
            ex.repZone,
            ex.method || 'Normal'
          ),
        };
      });
      return { ...split, exercises: updatedExercises };
    });
    return { ...program, splits: updatedSplits };
  });
}
