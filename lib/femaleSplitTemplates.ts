import {
  DatabaseExercise,
  MUSCLE_GROUPS,
  MuscleGroup,
  TrainingGoalType,
  TrainingLevelKey,
} from '@/types';

export type SplitProfileKey = 'geral' | 'feminino';

export type SubgroupFocusKey =
  | 'adutores'
  | 'abdutores'
  | 'gluteo-composto'
  | 'gluteo-isolado'
  | 'deltoide-anterior'
  | 'deltoide-lateral'
  | 'deltoide-posterior'
  | 'dorsal-largura'
  | 'peito-estabilizacao'
  | 'metabolico-core';

export const SUBGROUP_FOCUS_LABELS: Record<SubgroupFocusKey, string> = {
  adutores: 'Adutores',
  abdutores: 'Abdutores',
  'gluteo-composto': 'Glúteo Composto',
  'gluteo-isolado': 'Glúteo Isolado',
  'deltoide-anterior': 'Deltóide Anterior',
  'deltoide-lateral': 'Deltóide Lateral',
  'deltoide-posterior': 'Deltóide Posterior',
  'dorsal-largura': 'Largura Dorsal',
  'peito-estabilizacao': 'Peito Leve / Estabilização',
  'metabolico-core': 'Metabólico / Core',
};

export interface SplitFocusSlot {
  muscle: MuscleGroup;
  focusKey: SubgroupFocusKey;
  label: string;
  /** Quantidade sugerida de séries para este slot quando o músculo é dividido ou específico */
  fixedSetsHint?: number;
}

export interface FemaleSplitSessionTemplate {
  label: string; // Ex: "Treino A", "Treino A2"
  title: string;
  weekDays: number[]; // 1=Seg .. 6=Sáb
  muscles: MuscleGroup[];
  focusSlots?: SplitFocusSlot[];
}

export interface FemaleSplitTemplate {
  id: string;
  profile: 'feminino';
  frequency: 3 | 4 | 5 | 6;
  name: string;
  shortSubtitle: string;
  rationale: string;
  attentionNote?: string;
  /** Multiplicadores aplicados sobre o volume base semanal por nível/objetivo */
  volumeMultipliers: Partial<Record<MuscleGroup, number>>;
  /** Teto opcional de séries por grupo para equilibrar sessões de alta frequência */
  maxSetsOverrides?: Partial<Record<MuscleGroup, number>>;
  /** Músculos sugeridos como prioridade (★) */
  suggestedPriorities: MuscleGroup[];
  /** Prévia textual compacta de Seg a Sáb (Domingo descanso) */
  weeklySummary: { day: string; focus: string }[];
  sessions: FemaleSplitSessionTemplate[];
}

export const FEMALE_SPLIT_FREQUENCIES: Array<3 | 4 | 5 | 6> = [3, 4, 5, 6];

export const FEMALE_SPLIT_TEMPLATES: FemaleSplitTemplate[] = [
  // ==================== 6x / SEMANA (4 modelos do documento anexado) ====================
  {
    id: 'fem-6x-abc2x',
    profile: 'feminino',
    frequency: 6,
    name: 'ABC 2x (Push / Pull / Legs)',
    shortSubtitle: 'Divisão clássica 6x com pernas separadas por domínio articular',
    rationale:
      'Divide os treinos de inferiores entre um dia dominante de joelho (quadríceps) e outro dominante de quadril (glúteos e posteriores), reduzindo fadiga do SNC e otimizando volume.',
    volumeMultipliers: {
      Glúteo: 1.0,
      Ísquios: 0.92,
      Quadríceps: 1.12,
      Panturrilha: 0.9,
      Dorsal: 1.0,
      'Deltóide Lateral': 1.05,
      'Deltóide Posterior': 1.05,
      'Deltóide Anterior': 0.8,
      Peitoral: 0.72,
      Tríceps: 0.8,
      Bíceps: 0.75,
      Trapézio: 0.7,
      Abdômen: 1.0,
    },
    suggestedPriorities: ['Glúteo'],
    weeklySummary: [
      { day: 'Seg', focus: 'A — Quad, Pant e Abd' },
      { day: 'Ter', focus: 'B — Costas, Bíceps e Post. Ombro' },
      { day: 'Qua', focus: 'C — Peito, Ombros e Tríceps' },
      { day: 'Qui', focus: 'A2 — Glúteos, Post. e Pant' },
      { day: 'Sex', focus: 'B2 — Costas, Bíceps e Trapézio' },
      { day: 'Sáb', focus: 'C2 — Ombros, Peito leve e Tríceps' },
    ],
    sessions: [
      {
        label: 'Treino A',
        title: 'Quadríceps, Panturrilhas e Abdômen',
        weekDays: [1],
        muscles: ['Quadríceps', 'Panturrilha', 'Abdômen'],
      },
      {
        label: 'Treino B',
        title: 'Costas, Bíceps e Posterior de Ombro',
        weekDays: [2],
        muscles: ['Dorsal', 'Bíceps', 'Deltóide Posterior'],
        focusSlots: [
          { muscle: 'Deltóide Posterior', focusKey: 'deltoide-posterior', label: 'Posterior de Ombro' },
        ],
      },
      {
        label: 'Treino C',
        title: 'Peito, Ombros (Ant./Lat.) e Tríceps',
        weekDays: [3],
        muscles: ['Peitoral', 'Deltóide Anterior', 'Deltóide Lateral', 'Tríceps'],
        focusSlots: [
          { muscle: 'Deltóide Anterior', focusKey: 'deltoide-anterior', label: 'Deltóide Anterior' },
          { muscle: 'Deltóide Lateral', focusKey: 'deltoide-lateral', label: 'Deltóide Lateral' },
        ],
      },
      {
        label: 'Treino A2',
        title: 'Glúteos, Posteriores e Panturrilhas',
        weekDays: [4],
        muscles: ['Glúteo', 'Ísquios', 'Panturrilha'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-composto', label: 'Glúteo Composto' },
        ],
      },
      {
        label: 'Treino B2',
        title: 'Costas, Bíceps e Trapézio',
        weekDays: [5],
        muscles: ['Dorsal', 'Bíceps', 'Trapézio'],
        focusSlots: [
          { muscle: 'Dorsal', focusKey: 'dorsal-largura', label: 'Costas / Largura' },
        ],
      },
      {
        label: 'Treino C2',
        title: 'Ombros, Peito (leve/estabilização) e Tríceps',
        weekDays: [6],
        muscles: ['Deltóide Lateral', 'Peitoral', 'Tríceps'],
        focusSlots: [
          { muscle: 'Deltóide Lateral', focusKey: 'deltoide-lateral', label: 'Deltóide Lateral' },
          { muscle: 'Peitoral', focusKey: 'peito-estabilizacao', label: 'Peito Leve / Estabilização' },
        ],
      },
    ],
  },
  {
    id: 'fem-6x-ul3x',
    profile: 'feminino',
    frequency: 6,
    name: 'Upper / Lower 3x',
    shortSubtitle: 'Máxima frequência de inferiores (3x/sem) alternando com superiores',
    rationale:
      'Alterna estímulos entre membros inferiores e superiores 3x por semana, permitindo foco distinto em quadríceps, glúteos e posteriores sem acumular fadiga articular.',
    attentionNote:
      'Como há 3 treinos de perna na semana, o volume diário por sessão foi automaticamente reduzido e controlado para proteger a lombar e garantir recuperação.',
    volumeMultipliers: {
      Glúteo: 1.25,
      Ísquios: 1.15,
      Quadríceps: 1.05,
      Panturrilha: 0.9,
      Dorsal: 0.95,
      'Deltóide Lateral': 1.0,
      'Deltóide Posterior': 0.95,
      'Deltóide Anterior': 0.75,
      Peitoral: 0.68,
      Tríceps: 0.78,
      Bíceps: 0.72,
      Trapézio: 0.65,
      Abdômen: 1.05,
    },
    maxSetsOverrides: {
      Quadríceps: 16,
      Ísquios: 16,
      Glúteo: 20,
    },
    suggestedPriorities: ['Glúteo'],
    weeklySummary: [
      { day: 'Seg', focus: 'Inf. 1 — Quadríceps + Pant.' },
      { day: 'Ter', focus: 'Sup. 1 — Costas e Ombros' },
      { day: 'Qua', focus: 'Inf. 2 — Glúteos + Abdômen' },
      { day: 'Qui', focus: 'Sup. 2 — Peito, Braços e Delt. Lat.' },
      { day: 'Sex', focus: 'Inf. 3 — Post. + Glúteos isolados' },
      { day: 'Sáb', focus: 'Sup. 3 — Metabólico + Core' },
    ],
    sessions: [
      {
        label: 'Treino A',
        title: 'Inferiores 1 (Quadríceps + Panturrilha)',
        weekDays: [1],
        muscles: ['Quadríceps', 'Panturrilha'],
      },
      {
        label: 'Treino B',
        title: 'Superiores 1 (Costas e Ombros)',
        weekDays: [2],
        muscles: ['Dorsal', 'Deltóide Lateral', 'Deltóide Posterior'],
        focusSlots: [
          { muscle: 'Dorsal', focusKey: 'dorsal-largura', label: 'Largura Dorsal' },
          { muscle: 'Deltóide Posterior', focusKey: 'deltoide-posterior', label: 'Posterior de Ombro' },
        ],
      },
      {
        label: 'Treino C',
        title: 'Inferiores 2 (Glúteos + Abdômen)',
        weekDays: [3],
        muscles: ['Glúteo', 'Abdômen'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-composto', label: 'Glúteo Composto' },
        ],
      },
      {
        label: 'Treino D',
        title: 'Superiores 2 (Peito, Braços e Deltóide Lateral)',
        weekDays: [4],
        muscles: ['Peitoral', 'Deltóide Lateral', 'Bíceps', 'Tríceps'],
        focusSlots: [
          { muscle: 'Deltóide Lateral', focusKey: 'deltoide-lateral', label: 'Deltóide Lateral' },
        ],
      },
      {
        label: 'Treino E',
        title: 'Inferiores 3 (Posteriores + Glúteos isolados)',
        weekDays: [5],
        muscles: ['Ísquios', 'Glúteo'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-isolado', label: 'Glúteo Isolado' },
        ],
      },
      {
        label: 'Treino F',
        title: 'Superiores 3 (Metabólico / Pontos fracos + Core)',
        weekDays: [6],
        muscles: ['Deltóide Posterior', 'Deltóide Lateral', 'Dorsal', 'Abdômen'],
        focusSlots: [
          { muscle: 'Abdômen', focusKey: 'metabolico-core', label: 'Metabólico / Core' },
          { muscle: 'Deltóide Lateral', focusKey: 'deltoide-lateral', label: 'Deltóide Lateral' },
        ],
      },
    ],
  },
  {
    id: 'fem-6x-abcd-ab',
    profile: 'feminino',
    frequency: 6,
    name: 'ABCD + AB (Glúteos & Posteriores)',
    shortSubtitle: 'Ênfase extrema em cadeia posterior e cintura escapular',
    rationale:
      'Ideal para mulheres com boa resposta de quadríceps que querem direcionar a maior parte da energia para glúteos, isquiotibiais e largura dorsal (efeito visual de cintura mais fina).',
    volumeMultipliers: {
      Glúteo: 1.4,
      Ísquios: 1.32,
      Quadríceps: 0.92,
      Panturrilha: 0.9,
      Dorsal: 1.15,
      'Deltóide Lateral': 1.05,
      'Deltóide Posterior': 0.95,
      'Deltóide Anterior': 0.78,
      Peitoral: 0.68,
      Tríceps: 0.78,
      Bíceps: 0.78,
      Trapézio: 0.6,
      Abdômen: 1.0,
    },
    suggestedPriorities: ['Glúteo', 'Ísquios', 'Dorsal'],
    weeklySummary: [
      { day: 'Seg', focus: 'A — Glúteos (princ.) + Post.' },
      { day: 'Ter', focus: 'B — Costas e Bíceps' },
      { day: 'Qua', focus: 'C — Quadríceps e Pant.' },
      { day: 'Qui', focus: 'D — Ombros, Peito e Tríceps' },
      { day: 'Sex', focus: 'A2 — Post. (princ.) + Glúteos' },
      { day: 'Sáb', focus: 'B2 — Costas (largura) + Abd.' },
    ],
    sessions: [
      {
        label: 'Treino A',
        title: 'Glúteos (Foco principal) + Posteriores',
        weekDays: [1],
        muscles: ['Glúteo', 'Ísquios'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-composto', label: 'Glúteo Principal (Composto)' },
        ],
      },
      {
        label: 'Treino B',
        title: 'Costas e Bíceps',
        weekDays: [2],
        muscles: ['Dorsal', 'Bíceps'],
      },
      {
        label: 'Treino C',
        title: 'Quadríceps e Panturrilhas',
        weekDays: [3],
        muscles: ['Quadríceps', 'Panturrilha'],
      },
      {
        label: 'Treino D',
        title: 'Ombros, Peito e Tríceps',
        weekDays: [4],
        muscles: ['Deltóide Anterior', 'Deltóide Lateral', 'Peitoral', 'Tríceps'],
        focusSlots: [
          { muscle: 'Deltóide Lateral', focusKey: 'deltoide-lateral', label: 'Deltóide Lateral' },
        ],
      },
      {
        label: 'Treino A2',
        title: 'Posteriores (Foco principal) + Glúteos',
        weekDays: [5],
        muscles: ['Ísquios', 'Glúteo'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-isolado', label: 'Glúteo Complementar' },
        ],
      },
      {
        label: 'Treino B2',
        title: 'Costas (Largura / Dorsal) + Abdômen',
        weekDays: [6],
        muscles: ['Dorsal', 'Abdômen'],
        focusSlots: [
          { muscle: 'Dorsal', focusKey: 'dorsal-largura', label: 'Largura Dorsal' },
        ],
      },
    ],
  },
  {
    id: 'fem-6x-4inf-2sup',
    profile: 'feminino',
    frequency: 6,
    name: '4 Inferiores / 2 Superiores',
    shortSubtitle: 'Especialização máxima em membros inferiores (intermediária/avançada)',
    rationale:
      'Agrupa todo o trabalho de superiores em dois dias completos e dedica quatro sessões semanais aos inferiores com foco distinto em quadríceps, adutores, glúteos pesados, posteriores e abdutores.',
    attentionNote:
      'Voltada para intermediárias a avançadas. Evite exaustão lombar excessiva no dia de posteriores quando o treino de glúteos com cargas altas ocorrer na véspera.',
    volumeMultipliers: {
      Glúteo: 1.45,
      Ísquios: 1.25,
      Quadríceps: 1.18,
      Panturrilha: 1.0,
      Dorsal: 0.9,
      'Deltóide Lateral': 0.92,
      'Deltóide Posterior': 0.85,
      'Deltóide Anterior': 0.72,
      Peitoral: 0.62,
      Tríceps: 0.72,
      Bíceps: 0.68,
      Trapézio: 0.55,
      Abdômen: 0.95,
    },
    suggestedPriorities: ['Glúteo', 'Ísquios', 'Quadríceps'],
    weeklySummary: [
      { day: 'Seg', focus: 'Inf. — Quadríceps + Adutores' },
      { day: 'Ter', focus: 'Sup. — Completo' },
      { day: 'Qua', focus: 'Inf. — Glúteos (cargas) + Abd.' },
      { day: 'Qui', focus: 'Inf. — Posteriores + Pant.' },
      { day: 'Sex', focus: 'Sup. — Delt., Dorsal e Tríceps' },
      { day: 'Sáb', focus: 'Inf. — Glúteos (isol.) + Abdut.' },
    ],
    sessions: [
      {
        label: 'Treino A',
        title: 'Quadríceps + Adutores',
        weekDays: [1],
        muscles: ['Quadríceps', 'Glúteo'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'adutores', label: 'Adutores', fixedSetsHint: 4 },
        ],
      },
      {
        label: 'Treino B',
        title: 'Superiores Completo (Costas, Ombros, Peito e Braços)',
        weekDays: [2],
        muscles: ['Dorsal', 'Deltóide Anterior', 'Deltóide Lateral', 'Peitoral', 'Bíceps', 'Tríceps'],
      },
      {
        label: 'Treino C',
        title: 'Glúteos (Cargas altas / Multiarticulares) + Abdômen',
        weekDays: [3],
        muscles: ['Glúteo', 'Abdômen'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-composto', label: 'Glúteo Composto (Carga)' },
        ],
      },
      {
        label: 'Treino D',
        title: 'Posteriores de Coxa + Panturrilhas',
        weekDays: [4],
        muscles: ['Ísquios', 'Panturrilha'],
      },
      {
        label: 'Treino E',
        title: 'Superiores Completo (Deltóides, Dorsais e Tríceps)',
        weekDays: [5],
        muscles: ['Deltóide Lateral', 'Deltóide Posterior', 'Dorsal', 'Tríceps'],
        focusSlots: [
          { muscle: 'Dorsal', focusKey: 'dorsal-largura', label: 'Largura Dorsal' },
          { muscle: 'Deltóide Lateral', focusKey: 'deltoide-lateral', label: 'Deltóide Lateral' },
        ],
      },
      {
        label: 'Treino F',
        title: 'Glúteos (Metabólico / Isoladores) + Abdutores',
        weekDays: [6],
        muscles: ['Glúteo'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-isolado', label: 'Glúteo Isolado / Metabólico' },
          { muscle: 'Glúteo', focusKey: 'abdutores', label: 'Abdutores', fixedSetsHint: 4 },
        ],
      },
    ],
  },

  // ==================== 5x / SEMANA (2 modelos complementares) ====================
  {
    id: 'fem-5x-3inf-2sup',
    profile: 'feminino',
    frequency: 5,
    name: '3 Inferiores / 2 Superiores',
    shortSubtitle: 'Alta prioridade de pernas e glúteos com 2 dias de descanso',
    rationale:
      'Concentra o volume semanal em três sessões distintas de membros inferiores (quadríceps/adutores, glúteos compostos e posteriores/abdutores) alternadas com dois dias de superiores.',
    volumeMultipliers: {
      Glúteo: 1.35,
      Ísquios: 1.22,
      Quadríceps: 1.15,
      Panturrilha: 1.0,
      Dorsal: 0.98,
      'Deltóide Lateral': 1.02,
      'Deltóide Posterior': 0.92,
      'Deltóide Anterior': 0.78,
      Peitoral: 0.68,
      Tríceps: 0.78,
      Bíceps: 0.74,
      Trapézio: 0.6,
      Abdômen: 1.0,
    },
    suggestedPriorities: ['Glúteo', 'Ísquios'],
    weeklySummary: [
      { day: 'Seg', focus: 'Inf. A — Quad + Adutores' },
      { day: 'Ter', focus: 'Sup. A — Costas, Ombros e Core' },
      { day: 'Qua', focus: 'Inf. B — Glúteos (cargas) + Pant.' },
      { day: 'Qui', focus: 'Sup. B — Peito leve, Braços e Delt.' },
      { day: 'Sex', focus: 'Inf. C — Post. + Glút. isol. + Abdut.' },
    ],
    sessions: [
      {
        label: 'Treino A',
        title: 'Inferior A (Quadríceps + Adutores)',
        weekDays: [1],
        muscles: ['Quadríceps', 'Glúteo'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'adutores', label: 'Adutores', fixedSetsHint: 4 },
        ],
      },
      {
        label: 'Treino B',
        title: 'Superior A (Costas, Ombros e Core)',
        weekDays: [2],
        muscles: ['Dorsal', 'Deltóide Lateral', 'Deltóide Posterior', 'Abdômen'],
        focusSlots: [
          { muscle: 'Dorsal', focusKey: 'dorsal-largura', label: 'Largura Dorsal' },
        ],
      },
      {
        label: 'Treino C',
        title: 'Inferior B (Glúteos Compostos + Panturrilha)',
        weekDays: [3],
        muscles: ['Glúteo', 'Panturrilha'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-composto', label: 'Glúteo Composto' },
        ],
      },
      {
        label: 'Treino D',
        title: 'Superior B (Peito leve, Braços e Deltóides)',
        weekDays: [4],
        muscles: ['Peitoral', 'Deltóide Anterior', 'Deltóide Lateral', 'Bíceps', 'Tríceps'],
        focusSlots: [
          { muscle: 'Peitoral', focusKey: 'peito-estabilizacao', label: 'Peito Leve / Estabilização' },
        ],
      },
      {
        label: 'Treino E',
        title: 'Inferior C (Posteriores + Glúteo isolado + Abdutores)',
        weekDays: [5],
        muscles: ['Ísquios', 'Glúteo'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-isolado', label: 'Glúteo Isolado' },
          { muscle: 'Glúteo', focusKey: 'abdutores', label: 'Abdutores', fixedSetsHint: 3 },
        ],
      },
    ],
  },
  {
    id: 'fem-5x-abcd-a',
    profile: 'feminino',
    frequency: 5,
    name: 'ABCD + A (Ênfase Glúteos)',
    shortSubtitle: 'Estímulo duplo de glúteos com divisão equilibrada de tronco',
    rationale:
      'Repete o estímulo de glúteos na semana alternando um dia pesado (composto) no início e um dia metabólico/isolador com abdutores e core no fechamento.',
    volumeMultipliers: {
      Glúteo: 1.38,
      Ísquios: 1.25,
      Quadríceps: 1.05,
      Panturrilha: 0.95,
      Dorsal: 1.05,
      'Deltóide Lateral': 1.05,
      'Deltóide Posterior': 0.95,
      'Deltóide Anterior': 0.78,
      Peitoral: 0.7,
      Tríceps: 0.8,
      Bíceps: 0.75,
      Trapézio: 0.6,
      Abdômen: 1.05,
    },
    suggestedPriorities: ['Glúteo', 'Ísquios'],
    weeklySummary: [
      { day: 'Seg', focus: 'A — Glúteos (comp.) + Post.' },
      { day: 'Ter', focus: 'B — Costas e Bíceps' },
      { day: 'Qua', focus: 'C — Quadríceps e Pant.' },
      { day: 'Qui', focus: 'D — Ombros, Peito e Tríceps' },
      { day: 'Sex', focus: 'A2 — Glút. metabólico + Abdut. + Core' },
    ],
    sessions: [
      {
        label: 'Treino A',
        title: 'Glúteos (Composto) + Posteriores',
        weekDays: [1],
        muscles: ['Glúteo', 'Ísquios'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-composto', label: 'Glúteo Composto' },
        ],
      },
      {
        label: 'Treino B',
        title: 'Costas e Bíceps',
        weekDays: [2],
        muscles: ['Dorsal', 'Deltóide Posterior', 'Bíceps'],
        focusSlots: [
          { muscle: 'Dorsal', focusKey: 'dorsal-largura', label: 'Largura Dorsal' },
        ],
      },
      {
        label: 'Treino C',
        title: 'Quadríceps e Panturrilhas',
        weekDays: [3],
        muscles: ['Quadríceps', 'Panturrilha'],
      },
      {
        label: 'Treino D',
        title: 'Ombros, Peito e Tríceps',
        weekDays: [4],
        muscles: ['Deltóide Anterior', 'Deltóide Lateral', 'Peitoral', 'Tríceps'],
        focusSlots: [
          { muscle: 'Deltóide Lateral', focusKey: 'deltoide-lateral', label: 'Deltóide Lateral' },
        ],
      },
      {
        label: 'Treino A2',
        title: 'Glúteos (Metabólico) + Abdutores + Core',
        weekDays: [5],
        muscles: ['Glúteo', 'Abdômen'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-isolado', label: 'Glúteo Isolado' },
          { muscle: 'Glúteo', focusKey: 'abdutores', label: 'Abdutores', fixedSetsHint: 3 },
          { muscle: 'Abdômen', focusKey: 'metabolico-core', label: 'Core' },
        ],
      },
    ],
  },

  // ==================== 4x / SEMANA (2 modelos complementares) ====================
  {
    id: 'fem-4x-ul-gluteo',
    profile: 'feminino',
    frequency: 4,
    name: 'Upper / Lower 2x (Ênfase Glúteos)',
    shortSubtitle: 'Equilíbrio prático 4x com adutores e abdutores direcionados',
    rationale:
      'Garante frequência 2x na semana para todos os grandes grupos com ótima janela de recuperação (3 dias de descanso) e direcionamento específico de glúteos, adutores e abdutores.',
    volumeMultipliers: {
      Glúteo: 1.08,
      Ísquios: 0.95,
      Quadríceps: 1.12,
      Panturrilha: 0.9,
      Dorsal: 0.9,
      'Deltóide Lateral': 0.8,
      'Deltóide Posterior': 0.72,
      'Deltóide Anterior': 0.6,
      Peitoral: 0.55,
      Tríceps: 0.62,
      Bíceps: 0.6,
      Trapézio: 0.55,
      Abdômen: 0.8,
    },
    suggestedPriorities: ['Glúteo'],
    weeklySummary: [
      { day: 'Seg', focus: 'Inf. A — Quad + Adutores + Pant.' },
      { day: 'Ter', focus: 'Sup. A — Costas e Ombros' },
      { day: 'Qui', focus: 'Inf. B — Glút. + Post. + Abdut.' },
      { day: 'Sex', focus: 'Sup. B — Peito leve, Braços e Core' },
    ],
    sessions: [
      {
        label: 'Treino A',
        title: 'Inferior A (Quadríceps + Adutores + Panturrilha)',
        weekDays: [1],
        muscles: ['Quadríceps', 'Glúteo', 'Panturrilha'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'adutores', label: 'Adutores', fixedSetsHint: 3 },
        ],
      },
      {
        label: 'Treino B',
        title: 'Superior A (Costas e Ombros)',
        weekDays: [2],
        muscles: ['Dorsal', 'Deltóide Lateral', 'Deltóide Posterior'],
        focusSlots: [
          { muscle: 'Dorsal', focusKey: 'dorsal-largura', label: 'Largura Dorsal' },
        ],
      },
      {
        label: 'Treino C',
        title: 'Inferior B (Glúteos + Posteriores + Abdutores)',
        weekDays: [4],
        muscles: ['Glúteo', 'Ísquios'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-composto', label: 'Glúteo Composto' },
          { muscle: 'Glúteo', focusKey: 'abdutores', label: 'Abdutores', fixedSetsHint: 3 },
        ],
      },
      {
        label: 'Treino D',
        title: 'Superior B (Peito leve, Delt. Lat., Braços e Core)',
        weekDays: [5],
        muscles: ['Peitoral', 'Deltóide Lateral', 'Bíceps', 'Tríceps', 'Abdômen'],
        focusSlots: [
          { muscle: 'Peitoral', focusKey: 'peito-estabilizacao', label: 'Peito Leve' },
        ],
      },
    ],
  },
  {
    id: 'fem-4x-abcd-post',
    profile: 'feminino',
    frequency: 4,
    name: 'ABCD (Cadeia Posterior Priorizada)',
    shortSubtitle: 'Um treino dedicado por foco: Glúteos, Costas, Quad e Ombros',
    rationale:
      'Permite sessões focadas e sem pressa para cada área principal, abrindo a semana com glúteos e posteriores com energia total.',
    volumeMultipliers: {
      Glúteo: 1.08,
      Ísquios: 0.95,
      Quadríceps: 1.05,
      Panturrilha: 0.85,
      Dorsal: 0.85,
      'Deltóide Lateral': 0.72,
      'Deltóide Posterior': 0.7,
      'Deltóide Anterior': 0.55,
      Peitoral: 0.5,
      Tríceps: 0.62,
      Bíceps: 0.6,
      Trapézio: 0.55,
      Abdômen: 0.75,
    },
    suggestedPriorities: ['Glúteo'],
    weeklySummary: [
      { day: 'Seg', focus: 'A — Glúteos e Posteriores' },
      { day: 'Ter', focus: 'B — Costas e Bíceps' },
      { day: 'Qui', focus: 'C — Quadríceps e Panturrilha' },
      { day: 'Sex', focus: 'D — Ombros, Peito, Tríceps e Core' },
    ],
    sessions: [
      {
        label: 'Treino A',
        title: 'Glúteos & Posteriores',
        weekDays: [1],
        muscles: ['Glúteo', 'Ísquios'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-composto', label: 'Glúteo Composto' },
          { muscle: 'Glúteo', focusKey: 'abdutores', label: 'Abdutores', fixedSetsHint: 3 },
        ],
      },
      {
        label: 'Treino B',
        title: 'Costas & Bíceps',
        weekDays: [2],
        muscles: ['Dorsal', 'Deltóide Posterior', 'Bíceps'],
        focusSlots: [
          { muscle: 'Dorsal', focusKey: 'dorsal-largura', label: 'Largura Dorsal' },
        ],
      },
      {
        label: 'Treino C',
        title: 'Quadríceps & Panturrilha',
        weekDays: [4],
        muscles: ['Quadríceps', 'Panturrilha'],
      },
      {
        label: 'Treino D',
        title: 'Ombros, Peito, Tríceps & Core',
        weekDays: [5],
        muscles: ['Deltóide Anterior', 'Deltóide Lateral', 'Peitoral', 'Tríceps', 'Abdômen'],
        focusSlots: [
          { muscle: 'Deltóide Lateral', focusKey: 'deltoide-lateral', label: 'Deltóide Lateral' },
        ],
      },
    ],
  },

  // ==================== 3x / SEMANA (2 modelos complementares) ====================
  {
    id: 'fem-3x-inf-sup-gluteo',
    profile: 'feminino',
    frequency: 3,
    name: 'Inferiores / Superiores / Glúteos & Post.',
    shortSubtitle: 'Ideal para rotina corrida de 3 dias mantendo foco em inferiores',
    rationale:
      'Entrega 2 estímulos semanais de membros inferiores (um geral e outro focado na cadeia posterior com abdutores) e 1 dia completo de superiores com foco em costas e ombros.',
    volumeMultipliers: {
      Glúteo: 0.98,
      Ísquios: 0.88,
      Quadríceps: 1.05,
      Panturrilha: 0.75,
      Dorsal: 0.65,
      'Deltóide Lateral': 0.55,
      'Deltóide Posterior': 0.5,
      'Deltóide Anterior': 0.5,
      Peitoral: 0.42,
      Tríceps: 0.5,
      Bíceps: 0.48,
      Trapézio: 0.45,
      Abdômen: 0.65,
    },
    suggestedPriorities: ['Glúteo'],
    weeklySummary: [
      { day: 'Seg', focus: 'A — Inferiores (Quad + Glúteo)' },
      { day: 'Qua', focus: 'B — Superiores Completo' },
      { day: 'Sex', focus: 'C — Glúteos, Post., Abdut. e Core' },
    ],
    sessions: [
      {
        label: 'Treino A',
        title: 'Inferiores Completo (Quad + Glúteo + Pant.)',
        weekDays: [1],
        muscles: ['Quadríceps', 'Glúteo', 'Panturrilha'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'adutores', label: 'Adutores', fixedSetsHint: 3 },
        ],
      },
      {
        label: 'Treino B',
        title: 'Superiores Completo (Costas, Ombros e Braços)',
        weekDays: [3],
        muscles: ['Dorsal', 'Deltóide Lateral', 'Deltóide Posterior', 'Peitoral', 'Bíceps', 'Tríceps'],
      },
      {
        label: 'Treino C',
        title: 'Glúteos, Posteriores, Abdutores & Core',
        weekDays: [5],
        muscles: ['Glúteo', 'Ísquios', 'Abdômen'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-composto', label: 'Glúteo Composto' },
          { muscle: 'Glúteo', focusKey: 'abdutores', label: 'Abdutores', fixedSetsHint: 3 },
        ],
      },
    ],
  },
  {
    id: 'fem-3x-fullbody',
    profile: 'feminino',
    frequency: 3,
    name: 'Full Body Feminino 3x',
    shortSubtitle: 'Frequência 3x no corpo inteiro alternando ênfase inferior',
    rationale:
      'Excelente para iniciantes e intermediárias em 3 dias/semana: cada sessão abre com um foco inferior distinto (quadríceps, glúteos ou posteriores) e completa com superiores equilibrados.',
    volumeMultipliers: {
      Glúteo: 1.25,
      Ísquios: 1.12,
      Quadríceps: 1.05,
      Panturrilha: 0.75,
      Dorsal: 0.85,
      'Deltóide Lateral': 0.68,
      'Deltóide Posterior': 0.6,
      'Deltóide Anterior': 0.55,
      Peitoral: 0.48,
      Tríceps: 0.55,
      Bíceps: 0.55,
      Trapézio: 0.5,
      Abdômen: 0.75,
    },
    suggestedPriorities: ['Glúteo'],
    weeklySummary: [
      { day: 'Seg', focus: 'A — Foco Quad + Costas e Peito leve' },
      { day: 'Qua', focus: 'B — Foco Glúteos + Ombros e Core' },
      { day: 'Sex', focus: 'C — Foco Post. + Dorsal e Braços' },
    ],
    sessions: [
      {
        label: 'Treino A',
        title: 'Full Body A (Foco Quadríceps)',
        weekDays: [1],
        muscles: ['Quadríceps', 'Dorsal', 'Peitoral', 'Panturrilha'],
        focusSlots: [
          { muscle: 'Peitoral', focusKey: 'peito-estabilizacao', label: 'Peito Leve' },
        ],
      },
      {
        label: 'Treino B',
        title: 'Full Body B (Foco Glúteos)',
        weekDays: [3],
        muscles: ['Glúteo', 'Deltóide Lateral', 'Abdômen'],
        focusSlots: [
          { muscle: 'Glúteo', focusKey: 'gluteo-composto', label: 'Glúteo Composto' },
          { muscle: 'Glúteo', focusKey: 'abdutores', label: 'Abdutores', fixedSetsHint: 3 },
        ],
      },
      {
        label: 'Treino C',
        title: 'Full Body C (Foco Posteriores)',
        weekDays: [5],
        muscles: ['Ísquios', 'Dorsal', 'Bíceps', 'Tríceps'],
        focusSlots: [
          { muscle: 'Dorsal', focusKey: 'dorsal-largura', label: 'Largura Dorsal' },
        ],
      },
    ],
  },
];

export function getFemaleSplitTemplatesForFrequency(
  frequency: number
): FemaleSplitTemplate[] {
  return FEMALE_SPLIT_TEMPLATES.filter((t) => t.frequency === frequency);
}

export function getFemaleSplitTemplateById(
  id: string | null | undefined
): FemaleSplitTemplate | undefined {
  if (!id) return undefined;
  return FEMALE_SPLIT_TEMPLATES.find((t) => t.id === id);
}

export function getRecommendedMuscleConfigsForFemaleTemplate(
  template: FemaleSplitTemplate,
  level: TrainingLevelKey,
  goalType: TrainingGoalType
): {
  muscle: MuscleGroup;
  enabled: boolean;
  weeklySets: number;
  prioritized: boolean;
}[] {
  const majorMuscles = new Set<MuscleGroup>([
    'Peitoral',
    'Dorsal',
    'Quadríceps',
    'Ísquios',
    'Glúteo',
  ]);

  const levelBaseMajor =
    level === 'iniciante' ? 8 : level === 'intermediario' ? 12 : 16;
  const levelBaseSecondary =
    level === 'iniciante' ? 6 : level === 'intermediario' ? 9 : 12;
  const levelBaseSmall =
    level === 'iniciante' ? 6 : level === 'intermediario' ? 8 : 10;

  const goalAdjust =
    goalType === 'Força'
      ? -2
      : goalType === 'Emagrecimento'
      ? -1
      : 0;

  const musclesInTemplate = new Set<MuscleGroup>();
  template.sessions.forEach((s) => s.muscles.forEach((m) => musclesInTemplate.add(m)));
  const prioritySet = new Set<MuscleGroup>(template.suggestedPriorities);

  return MUSCLE_GROUPS.map((muscle) => {
    let base = levelBaseSmall;
    if (majorMuscles.has(muscle)) {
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

    const mult = template.volumeMultipliers[muscle] ?? 1;
    let weeklySets = Math.round((base + goalAdjust) * mult);
    const maxCap = template.maxSetsOverrides?.[muscle] ?? 22;
    weeklySets = Math.max(4, Math.min(maxCap, weeklySets));

    const enabled = musclesInTemplate.has(muscle);
    return {
      muscle,
      enabled,
      weeklySets,
      prioritized: enabled && prioritySet.has(muscle),
    };
  });
}

function normalizeStr(value?: string | null): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Avalia se um exercício pertence a um subgrupo anatômico/funcional específico.
 * Retorna true para correspondência direta (ex.: adutores, abdutores, posterior de ombro).
 */
export function matchesSubgroupFocus(
  ex: DatabaseExercise,
  focusKey: SubgroupFocusKey
): boolean {
  const primaries = (ex.primaryMuscles || []).map((p) => p.toLowerCase());
  const name = normalizeStr(ex.name);
  const category = (ex.category || 'forca').toLowerCase();
  const isStretch = category === 'alongamento' || /alongamento|liberacao|rolo de espuma/.test(name);
  if (isStretch) return false;

  const isUpperBody =
    primaries.includes('ombros') ||
    primaries.includes('deltoide-anterior') ||
    primaries.includes('deltoide-medial') ||
    primaries.includes('deltoide-posterior') ||
    primaries.includes('peito') ||
    ex.muscleGroup === 'Deltóide Lateral' ||
    ex.muscleGroup === 'Deltóide Anterior' ||
    ex.muscleGroup === 'Deltóide Posterior';

  switch (focusKey) {
    case 'adutores':
      if (isUpperBody) return false;
      return (
        primaries.includes('adutores') ||
        /\badut|\baduc/.test(name)
      );

    case 'abdutores':
      if (isUpperBody) return false;
      return (
        primaries.includes('abdutores') ||
        /\babdut|\babduc|ostra|clamshell|caminhada lateral|caminhada de monstro/.test(name)
      );

    case 'gluteo-composto':
      if (isUpperBody) return false;
      return (
        (primaries.includes('gluteos') || ex.muscleGroup === 'Glúteo') &&
        !/\badut|\baduc|\babdut|\babduc/.test(name) &&
        (ex.mechanic === 'composto' ||
          /elevacao pelvica|elevacao de quadril|hip thrust|agachamento|sumo|bulgaro|afundo|passada|terra|stiff|step up/.test(
            name
          ))
      );

    case 'gluteo-isolado':
      if (isUpperBody) return false;
      return (
        (primaries.includes('gluteos') || ex.muscleGroup === 'Glúteo') &&
        !/\badut|\baduc/.test(name) &&
        (ex.mechanic === 'isolado' ||
          /coice|extensao de quadril|ponte|gluteo na polia|caneleira|quatro apoios|abdutora|abducao/.test(
            name
          ))
      );

    case 'deltoide-posterior':
      return (
        primaries.includes('deltoide-posterior') ||
        ex.muscleGroup === 'Deltóide Posterior' ||
        /posterior|inverso|invertido|face pull|voador inverso/.test(name)
      );

    case 'deltoide-lateral':
      return (
        primaries.includes('deltoide-medial') ||
        ex.muscleGroup === 'Deltóide Lateral' ||
        /elevacao lateral|lateral na polia|lateral com halter|arnold/.test(name)
      );

    case 'deltoide-anterior':
      return (
        primaries.includes('deltoide-anterior') ||
        ex.muscleGroup === 'Deltóide Anterior' ||
        /desenvolvimento|elevacao frontal|militar/.test(name)
      );

    case 'dorsal-largura':
      return (
        primaries.includes('dorsais') ||
        /puxada|pulldown|barra fixa|pullover|graviton/.test(name)
      );

    case 'peito-estabilizacao':
      return (
        (primaries.includes('peito') || ex.muscleGroup === 'Peitoral') &&
        /cabo|polia|crucifixo|voador|peck deck|maquina|flexao|halter/.test(name)
      );

    case 'metabolico-core':
      return (
        primaries.includes('abdominais') ||
        ex.muscleGroup === 'Abdômen' ||
        /prancha|infra|obliquo|dead bug|pallof|escalador|bicicleta|abdominal|roda/.test(
          name
        )
      );

    default:
      return false;
  }
}

/**
 * Pontuação extra para priorizar exercícios mais específicos dentro do subgrupo.
 */
export function scoreSubgroupBonus(
  ex: DatabaseExercise,
  focusKey: SubgroupFocusKey
): number {
  const name = normalizeStr(ex.name);
  const primaries = (ex.primaryMuscles || []).map((p) => p.toLowerCase());
  const eq = ex.equipment || '';

  switch (focusKey) {
    case 'adutores':
      if (/cadeira adutora|adutor de coxas|aducao de quadril na polia/.test(name)) return 45;
      if (primaries.includes('adutores') && (eq === 'maquina' || eq === 'cabo' || eq === 'faixas')) return 32;
      if (/adut|aduc/.test(name)) return 18;
      return 0;

    case 'abdutores':
      if (/cadeira abdutora|abdutor de coxas|abducao de quadril na polia/.test(name)) return 45;
      if (primaries.includes('abdutores') && (eq === 'maquina' || eq === 'cabo' || eq === 'faixas')) return 32;
      if (/abdut|abduc/.test(name)) return 18;
      return 0;

    case 'gluteo-composto':
      if (/elevacao pelvica|hip thrust|elevacao de quadril com barra/.test(name)) return 40;
      if (/bulgaro|sumo|stiff|step up|agachamento/.test(name)) return 26;
      if (ex.mechanic === 'composto') return 20;
      return 0;

    case 'gluteo-isolado':
      if (/coice|extensao de quadril|ponte|quatro apoios/.test(name)) return 38;
      if (ex.mechanic === 'isolado') return 22;
      return 0;

    case 'deltoide-lateral':
      if (/elevacao lateral/.test(name)) return 46;
      if (/abducao/.test(name) && !/frontal/.test(name)) return 30;
      if (primaries.includes('deltoide-medial') && /lateral|cabo|polia|halter/.test(name) && !/desenvolvimento/.test(name)) return 26;
      return 8;

    case 'deltoide-posterior':
      if (/crucifixo inverso|voador inverso|face pull/.test(name)) return 44;
      if (/posterior|inverso|invertido/.test(name)) return 30;
      return 12;

    case 'dorsal-largura':
      if (/puxada|pulldown|barra fixa|graviton/.test(name)) return 35;
      if (/pullover/.test(name)) return 20;
      return 0;

    case 'peito-estabilizacao':
      if (/cabo|polia|crossover|voador|crucifixo|flexao/.test(name)) return 30;
      if (eq === 'halteres' || eq === 'maquina') return 18;
      return 0;

    case 'metabolico-core':
      if (/prancha|pallof|dead bug|abdominal|infra|obliquo/.test(name)) return 28;
      return 0;

    default:
      return matchesSubgroupFocus(ex, focusKey) ? 24 : 0;
  }
}
