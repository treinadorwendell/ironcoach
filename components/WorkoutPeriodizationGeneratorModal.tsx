'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Info,
  Layers,
  Minus,
  PlayCircle,
  Plus,
  RefreshCw,
  Repeat2,
  RotateCcw,
  Search,
  Shuffle,
  Sliders,
  Sparkles,
  Star,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  Client,
  DatabaseExercise,
  MUSCLE_GROUPS,
  MuscleGroup,
  PeriodizationCycleKey,
  PeriodizationModelKey,
  TrainingGoalType,
  TrainingLevelKey,
  WorkoutProgram,
} from '@/types';
import {
  EQUIPMENT_LABELS,
  EQUIPMENT_OPTIONS,
  formatEquipment,
  formatLevel,
} from '@/lib/exerciseDatabase';
import {
  CYCLE_LABELS,
  EQUIPMENT_PRESETS,
  GenerationWarning,
  MuscleVolumeConfig,
  PERIODIZATION_MODEL_ORDER,
  PERIODIZATION_TEMPLATES,
  SplitBlueprint,
  TRAINING_GOAL_OPTIONS,
  TRAINING_LEVEL_OPTIONS,
  addDaysToIsoDate,
  buildSplitsFromFemaleTemplate,
  calculateWeeklyVolumeMultiplier,
  formatIsoDateBr,
  formatRangeTuple,
  generatePeriodizedPrograms,
  getAvailableCyclesForModel,
  getCompatibleExercisesForMuscle,
  getCycleWeeks,
  getDefaultMuscleConfigs,
  getDefaultSplitsForFrequency,
  getLocalTodayIso,
  getWeekPhaseLabel,
  isCompoundExercise,
  isDeloadWeek,
  replaceExerciseInDraftPrograms,
  updateExerciseSetsInDraftPrograms,
} from '@/lib/workoutPeriodizationEngine';
import {
  FEMALE_SPLIT_FREQUENCIES,
  FemaleSplitTemplate,
  SplitProfileKey,
  SubgroupFocusKey,
  getFemaleSplitTemplateById,
  getFemaleSplitTemplatesForFrequency,
  getRecommendedMuscleConfigsForFemaleTemplate,
} from '@/lib/femaleSplitTemplates';

interface WorkoutPeriodizationGeneratorModalProps {
  client: Client;
  exerciseDatabase: DatabaseExercise[];
  onClose: () => void;
  onSavePrograms: (programs: WorkoutProgram[]) => void;
}

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const FREQUENCY_HINTS: Record<number, string> = {
  1: 'Full Body 1x',
  2: 'Superior / Inferior',
  3: 'Push / Pull / Legs',
  4: 'Upper / Lower 2x',
  5: 'Split 5 Dias',
  6: 'PPL 2x (6 Dias)',
};

const STEP_LABELS = [
  { step: 1, label: 'Perfil & Equipamentos' },
  { step: 2, label: 'Músculos & Divisão' },
  { step: 3, label: 'Periodização' },
  { step: 4, label: 'Pré-visualização' },
] as const;

export default function WorkoutPeriodizationGeneratorModal({
  client,
  exerciseDatabase,
  onClose,
  onSavePrograms,
}: WorkoutPeriodizationGeneratorModalProps) {
  const todayIso = useMemo(() => getLocalTodayIso(), []);

  // Controle de etapas
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);

  // Etapa 1: Parâmetros principais
  const [frequency, setFrequency] = useState<number>(4);
  const [level, setLevel] = useState<TrainingLevelKey>('intermediario');
  const [goalType, setGoalType] = useState<TrainingGoalType>('Hipertrofia');
  const [selectedEquipments, setSelectedEquipments] = useState<string[]>(
    EQUIPMENT_PRESETS[0].equipments
  );

  // Etapa 2: Músculos, séries, prioridades e divisão
  const [splitProfile, setSplitProfile] = useState<SplitProfileKey>('geral');
  const [selectedFemaleTemplateId, setSelectedFemaleTemplateId] = useState<string | null>(
    null
  );
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [muscleConfigs, setMuscleConfigs] = useState<MuscleVolumeConfig[]>(() =>
    getDefaultMuscleConfigs('intermediario', 'Hipertrofia')
  );
  const [splits, setSplits] = useState<SplitBlueprint[]>(() =>
    getDefaultSplitsForFrequency(4)
  );

  // Etapa 3: Periodização JSON
  const [modelKey, setModelKey] = useState<PeriodizationModelKey>('linear');
  const [cycleKey, setCycleKey] = useState<PeriodizationCycleKey>('4_weeks');
  const [baseProgramName, setBaseProgramName] = useState<string>(
    `Hipertrofia 4x — ${client.name.split(' ')[0]}`
  );
  const [hasEditedBaseName, setHasEditedBaseName] = useState<boolean>(false);
  const [startDate, setStartDate] = useState<string>(todayIso);

  // Etapa 4: Pré-visualização e troca rápida
  const [draftPrograms, setDraftPrograms] = useState<WorkoutProgram[]>([]);
  const [generationWarnings, setGenerationWarnings] = useState<GenerationWarning[]>([]);
  const [activeWeekIdx, setActiveWeekIdx] = useState<number>(0);
  const [activeSplitIdx, setActiveSplitIdx] = useState<number>(0);
  const [propagateSwapAllWeeks, setPropagateSwapAllWeeks] = useState<boolean>(true);
  const [pickerTarget, setPickerTarget] = useState<{
    splitIdx: number;
    exerciseIdx: number;
    muscleGroup: MuscleGroup;
    currentName: string;
    subgroupFocus?: SubgroupFocusKey;
    subgroupLabel?: string;
  } | null>(null);
  const [pickerSearch, setPickerSearch] = useState<string>('');
  const [pickerFilterByEquipment, setPickerFilterByEquipment] = useState<boolean>(true);
  const [pickerFilterBySubgroup, setPickerFilterBySubgroup] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Helpers derivados
  const enabledMuscles = useMemo(
    () => muscleConfigs.filter((m) => m.enabled).map((m) => m.muscle),
    [muscleConfigs]
  );

  const muscleConfigMap = useMemo(() => {
    const map = new Map<MuscleGroup, MuscleVolumeConfig>();
    muscleConfigs.forEach((mc) => map.set(mc.muscle, mc));
    return map;
  }, [muscleConfigs]);

  const compatibleCatalogCount = useMemo(() => {
    if (selectedEquipments.length === 0) return exerciseDatabase.length;
    const eqSet = new Set(selectedEquipments);
    return exerciseDatabase.filter((ex) => eqSet.has(ex.equipment || 'peso-do-corpo')).length;
  }, [exerciseDatabase, selectedEquipments]);

  const totalWeeklyBaseSets = useMemo(() => {
    return muscleConfigs
      .filter((mc) => mc.enabled)
      .reduce((sum, mc) => {
        const eff = mc.prioritized
          ? Math.max(mc.weeklySets + 2, Math.round(mc.weeklySets * 1.2))
          : mc.weeklySets;
        return sum + eff;
      }, 0);
  }, [muscleConfigs]);

  const prioritizedCount = useMemo(
    () => muscleConfigs.filter((mc) => mc.enabled && mc.prioritized).length,
    [muscleConfigs]
  );

  // Músculos ativos que ainda não foram atribuídos a nenhum treino
  const unassignedActiveMuscles = useMemo(() => {
    const assigned = new Set<MuscleGroup>();
    splits.forEach((sp) => sp.muscles.forEach((m) => assigned.add(m)));
    return enabledMuscles.filter((m) => !assigned.has(m));
  }, [splits, enabledMuscles]);

  // Mapa de em quais treinos cada músculo está alocado
  const splitLabelsByMuscle = useMemo(() => {
    const map = new Map<MuscleGroup, string[]>();
    splits.forEach((sp) => {
      const shortLetter = sp.label.replace(/^Treino\s+/i, '');
      sp.muscles.forEach((m) => {
        const arr = map.get(m) || [];
        arr.push(shortLetter);
        map.set(m, arr);
      });
    });
    return map;
  }, [splits]);

  // Estimativa de séries por split (alinhada ao motor para subgrupos acessórios)
  const estimatedSetsPerSplit = useMemo(() => {
    const isAccessoryOnly = (sp: SplitBlueprint, m: MuscleGroup) => {
      const slots = (sp.focusSlots || []).filter((s) => s.muscle === m);
      return (
        slots.length > 0 &&
        slots.every((s) => s.focusKey === 'adutores' || s.focusKey === 'abdutores')
      );
    };

    const occurrences = new Map<MuscleGroup, number>();
    splits.forEach((sp) => {
      sp.muscles.forEach((m) => {
        if (!muscleConfigMap.get(m)?.enabled) return;
        if (isAccessoryOnly(sp, m)) return;
        occurrences.set(m, (occurrences.get(m) || 0) + 1);
      });
    });

    return splits.map((sp) => {
      let total = 0;
      sp.muscles.forEach((m) => {
        const mc = muscleConfigMap.get(m);
        if (!mc || !mc.enabled) return;
        const matchingSlots = (sp.focusSlots || []).filter((s) => s.muscle === m);
        if (isAccessoryOnly(sp, m)) {
          matchingSlots.forEach((s) => {
            total += Math.max(2, Math.min(6, s.fixedSetsHint || 3));
          });
          return;
        }
        const occ = occurrences.get(m) || 1;
        const eff = mc.prioritized
          ? Math.max(mc.weeklySets + 2, Math.round(mc.weeklySets * 1.2))
          : mc.weeklySets;
        total += Math.round(eff / occ);
        // Soma slots acessórios extras no mesmo músculo (ex.: Glúteo Isolado + Abdutores)
        matchingSlots
          .filter((s) => (s.focusKey === 'adutores' || s.focusKey === 'abdutores') && s.fixedSetsHint)
          .forEach((s) => {
            total += Math.max(2, Math.min(6, s.fixedSetsHint || 3));
          });
      });
      return total;
    });
  }, [splits, muscleConfigMap]);

  const availableCycles = useMemo(
    () => getAvailableCyclesForModel(modelKey),
    [modelKey]
  );

  const cycleWeeks = useMemo(
    () => getCycleWeeks(modelKey, cycleKey),
    [modelKey, cycleKey]
  );

  const cycleEndDate = useMemo(() => {
    const totalDays = Math.max(1, cycleWeeks.length * 7) - 1;
    return addDaysToIsoDate(startDate, totalDays);
  }, [startDate, cycleWeeks.length]);

  const femaleTemplatesForFreq = useMemo(
    () => getFemaleSplitTemplatesForFrequency(frequency),
    [frequency]
  );

  const selectedFemaleTemplate = useMemo(
    () =>
      splitProfile === 'feminino'
        ? getFemaleSplitTemplateById(selectedFemaleTemplateId)
        : undefined,
    [splitProfile, selectedFemaleTemplateId]
  );

  const applyFemaleTemplate = (
    template: FemaleSplitTemplate,
    nextLevel: TrainingLevelKey = level,
    nextGoal: TrainingGoalType = goalType
  ) => {
    const recConfigs = getRecommendedMuscleConfigsForFemaleTemplate(
      template,
      nextLevel,
      nextGoal
    );
    setSplitProfile('feminino');
    setSelectedFemaleTemplateId(template.id);
    setFrequency(template.frequency);
    setMuscleConfigs(recConfigs);
    setSplits(buildSplitsFromFemaleTemplate(template));
    setTemplateNotice(
      `Modelo "${template.name}" aplicado com volume ajustado para glúteos e inferiores.`
    );
    if (!hasEditedBaseName) {
      setBaseProgramName(
        `${template.name} — ${client.name.split(' ')[0]}`
      );
    }
  };

  const handleSelectSplitProfile = (nextProfile: SplitProfileKey) => {
    setSplitProfile(nextProfile);
    if (nextProfile === 'geral') {
      setSelectedFemaleTemplateId(null);
      setTemplateNotice(null);
      setMuscleConfigs(getDefaultMuscleConfigs(level, goalType));
      setSplits(getDefaultSplitsForFrequency(frequency));
      if (!hasEditedBaseName) {
        setBaseProgramName(`${goalType} ${frequency}x — ${client.name.split(' ')[0]}`);
      }
      return;
    }

    const available = getFemaleSplitTemplatesForFrequency(frequency);
    if (available.length > 0) {
      const stillValid = available.find((t) => t.id === selectedFemaleTemplateId);
      applyFemaleTemplate(stillValid || available[0], level, goalType);
    } else {
      setSelectedFemaleTemplateId(null);
      setTemplateNotice(null);
    }
  };

  // Handlers de Etapa 1
  const handleSelectFrequency = (nextFreq: number) => {
    setFrequency(nextFreq);
    if (splitProfile === 'feminino') {
      const femaleForFreq = getFemaleSplitTemplatesForFrequency(nextFreq);
      if (femaleForFreq.length > 0) {
        applyFemaleTemplate(femaleForFreq[0], level, goalType);
        return;
      }
      setSelectedFemaleTemplateId(null);
      setTemplateNotice(null);
    }
    setSplits(getDefaultSplitsForFrequency(nextFreq, enabledMuscles));
    if (!hasEditedBaseName) {
      setBaseProgramName(`${goalType} ${nextFreq}x — ${client.name.split(' ')[0]}`);
    }
  };

  const handleSelectLevel = (nextLevel: TrainingLevelKey) => {
    setLevel(nextLevel);
    if (splitProfile === 'feminino' && selectedFemaleTemplate) {
      setMuscleConfigs(
        getRecommendedMuscleConfigsForFemaleTemplate(
          selectedFemaleTemplate,
          nextLevel,
          goalType
        )
      );
      return;
    }
    const recommended = getDefaultMuscleConfigs(nextLevel, goalType);
    setMuscleConfigs((prev) =>
      recommended.map((rec) => {
        const existing = prev.find((p) => p.muscle === rec.muscle);
        return existing
          ? {
              ...rec,
              enabled: existing.enabled,
              prioritized: existing.prioritized,
            }
          : rec;
      })
    );
  };

  const handleSelectGoal = (nextGoal: TrainingGoalType) => {
    setGoalType(nextGoal);
    if (splitProfile === 'feminino' && selectedFemaleTemplate) {
      setMuscleConfigs(
        getRecommendedMuscleConfigsForFemaleTemplate(
          selectedFemaleTemplate,
          level,
          nextGoal
        )
      );
      return;
    }
    if (!hasEditedBaseName) {
      setBaseProgramName(`${nextGoal} ${frequency}x — ${client.name.split(' ')[0]}`);
    }
  };

  const toggleEquipment = (eqValue: string) => {
    setSelectedEquipments((prev) => {
      if (prev.includes(eqValue)) {
        if (prev.length === 1) return prev; // manter ao menos 1 equipamento
        return prev.filter((item) => item !== eqValue);
      }
      return [...prev, eqValue];
    });
  };

  // Handlers de Etapa 2
  const toggleMuscleEnabled = (muscle: MuscleGroup) => {
    setMuscleConfigs((prev) => {
      const enabledCount = prev.filter((m) => m.enabled).length;
      return prev.map((mc) => {
        if (mc.muscle !== muscle) return mc;
        if (mc.enabled && enabledCount <= 1) return mc;
        const nextEnabled = !mc.enabled;
        return {
          ...mc,
          enabled: nextEnabled,
          prioritized: nextEnabled ? mc.prioritized : false,
        };
      });
    });

    // Se desabilitou, remove dos splits; se habilitou, aloca no split com menos músculos
    setSplits((prevSplits) => {
      const currentlyEnabled = muscleConfigMap.get(muscle)?.enabled;
      if (currentlyEnabled) {
        return prevSplits.map((sp) => ({
          ...sp,
          muscles: sp.muscles.filter((m) => m !== muscle),
        }));
      }
      const alreadyInSome = prevSplits.some((sp) => sp.muscles.includes(muscle));
      if (alreadyInSome || prevSplits.length === 0) return prevSplits;
      let targetIdx = 0;
      prevSplits.forEach((sp, idx) => {
        if (sp.muscles.length < prevSplits[targetIdx].muscles.length) {
          targetIdx = idx;
        }
      });
      return prevSplits.map((sp, idx) =>
        idx === targetIdx ? { ...sp, muscles: [...sp.muscles, muscle] } : sp
      );
    });
  };

  const adjustMuscleSets = (muscle: MuscleGroup, delta: number) => {
    setMuscleConfigs((prev) =>
      prev.map((mc) => {
        if (mc.muscle !== muscle) return mc;
        return {
          ...mc,
          weeklySets: Math.max(2, Math.min(26, mc.weeklySets + delta)),
        };
      })
    );
  };

  const toggleMusclePriority = (muscle: MuscleGroup) => {
    setMuscleConfigs((prev) =>
      prev.map((mc) => {
        if (mc.muscle !== muscle || !mc.enabled) return mc;
        return { ...mc, prioritized: !mc.prioritized };
      })
    );
  };

  const toggleMuscleInSplit = (splitIdx: number, muscle: MuscleGroup) => {
    setSplits((prev) =>
      prev.map((sp, idx) => {
        if (idx !== splitIdx) return sp;
        const exists = sp.muscles.includes(muscle);
        return {
          ...sp,
          muscles: exists
            ? sp.muscles.filter((m) => m !== muscle)
            : [...sp.muscles, muscle],
        };
      })
    );
  };

  const toggleWeekDayInSplit = (splitIdx: number, dayNum: number) => {
    setSplits((prev) =>
      prev.map((sp, idx) => {
        if (idx !== splitIdx) return sp;
        const exists = sp.weekDays.includes(dayNum);
        if (exists && sp.weekDays.length <= 1) return sp;
        const nextDays = exists
          ? sp.weekDays.filter((d) => d !== dayNum)
          : [...sp.weekDays, dayNum].sort((a, b) => a - b);
        return { ...sp, weekDays: nextDays };
      })
    );
  };

  const updateSplitTitle = (splitIdx: number, title: string) => {
    setSplits((prev) =>
      prev.map((sp, idx) => (idx === splitIdx ? { ...sp, title } : sp))
    );
  };

  const autoAssignUnassignedMuscles = () => {
    if (unassignedActiveMuscles.length === 0 || splits.length === 0) return;
    setSplits((prev) => {
      const next = prev.map((sp) => ({ ...sp, muscles: [...sp.muscles] }));
      unassignedActiveMuscles.forEach((muscle) => {
        let minIdx = 0;
        for (let i = 1; i < next.length; i++) {
          if (next[i].muscles.length < next[minIdx].muscles.length) {
            minIdx = i;
          }
        }
        next[minIdx].muscles.push(muscle);
      });
      return next;
    });
  };

  // Handlers de Etapa 3
  const handleSelectModel = (nextModel: PeriodizationModelKey) => {
    setModelKey(nextModel);
    const cycles = getAvailableCyclesForModel(nextModel);
    if (!cycles.includes(cycleKey)) {
      setCycleKey(cycles[0] || '4_weeks');
    }
  };

  // Geração da Pré-visualização (Etapa 4)
  const buildDraftPreview = () => {
    const validSplits = splits.filter((sp) => sp.muscles.length > 0);
    const splitsToUse =
      validSplits.length > 0
        ? validSplits
        : getDefaultSplitsForFrequency(frequency, enabledMuscles);

    const result = generatePeriodizedPrograms(
      {
        clientId: client.id,
        clientName: client.name,
        baseProgramName,
        startDate,
        frequency: splitsToUse.length,
        level,
        goalType,
        selectedEquipments,
        muscleConfigs,
        splits: splitsToUse,
        modelKey,
        cycleKey,
        splitProfile,
        splitTemplateId: selectedFemaleTemplate?.id,
        splitTemplateName: selectedFemaleTemplate?.name,
      },
      exerciseDatabase
    );

    setDraftPrograms(result.programs);
    setGenerationWarnings(result.warnings);
    setActiveWeekIdx(0);
    setActiveSplitIdx(0);
    setPickerTarget(null);
    setCurrentStep(4);
  };

  // Troca rápida 1-clique: Sortear outro exercício compatível do banco
  const handleShuffleExercise = (splitIdx: number, exerciseIdx: number) => {
    const activeProgram = draftPrograms[activeWeekIdx];
    const activeSplit = activeProgram?.splits[splitIdx];
    const currentExercise = activeSplit?.exercises[exerciseIdx];
    if (!activeSplit || !currentExercise) return;

    const { exercises: candidates } = getCompatibleExercisesForMuscle(
      exerciseDatabase,
      currentExercise.muscleGroup,
      selectedEquipments,
      level,
      goalType,
      currentExercise.subgroupFocus as SubgroupFocusKey | undefined
    );

    if (candidates.length <= 1) return;

    const usedNamesInSplit = new Set(
      activeSplit.exercises.map((ex) => ex.name.trim().toLowerCase())
    );
    const currentLower = currentExercise.name.trim().toLowerCase();
    const currentIdxInPool = candidates.findIndex(
      (ex) => ex.name.trim().toLowerCase() === currentLower
    );

    // Procurar próximo exercício diferente e ainda não usado no mesmo treino
    let replacement: DatabaseExercise | undefined;
    for (let offset = 1; offset <= candidates.length; offset++) {
      const candidate = candidates[(currentIdxInPool + offset) % candidates.length];
      if (!usedNamesInSplit.has(candidate.name.trim().toLowerCase())) {
        replacement = candidate;
        break;
      }
    }

    // Se todos já estiverem no treino, pegar o próximo diferente do atual
    if (!replacement) {
      replacement = candidates[(currentIdxInPool + 1) % candidates.length];
    }

    if (!replacement) return;

    setDraftPrograms((prev) =>
      replaceExerciseInDraftPrograms(
        prev,
        activeWeekIdx,
        splitIdx,
        exerciseIdx,
        replacement!,
        goalType,
        propagateSwapAllWeeks
      )
    );
  };

  // Candidatos para o seletor manual de substituição
  const pickerCandidates = useMemo(() => {
    if (!pickerTarget) return [];
    const { exercises } = getCompatibleExercisesForMuscle(
      exerciseDatabase,
      pickerTarget.muscleGroup,
      pickerFilterByEquipment ? selectedEquipments : [],
      level,
      goalType,
      pickerFilterBySubgroup ? pickerTarget.subgroupFocus : undefined
    );
    const query = pickerSearch.trim().toLowerCase();
    if (!query) return exercises;
    return exercises.filter(
      (ex) =>
        ex.name.toLowerCase().includes(query) ||
        formatEquipment(ex.equipment).toLowerCase().includes(query)
    );
  }, [
    pickerTarget,
    exerciseDatabase,
    pickerFilterByEquipment,
    pickerFilterBySubgroup,
    selectedEquipments,
    level,
    goalType,
    pickerSearch,
  ]);

  const handlePickReplacement = (replacement: DatabaseExercise) => {
    if (!pickerTarget) return;
    setDraftPrograms((prev) =>
      replaceExerciseInDraftPrograms(
        prev,
        activeWeekIdx,
        pickerTarget.splitIdx,
        pickerTarget.exerciseIdx,
        replacement,
        goalType,
        propagateSwapAllWeeks
      )
    );
    setPickerTarget(null);
    setPickerSearch('');
  };

  const handleAdjustDraftSets = (
    splitIdx: number,
    exerciseIdx: number,
    delta: number
  ) => {
    setDraftPrograms((prev) =>
      updateExerciseSetsInDraftPrograms(
        prev,
        activeWeekIdx,
        splitIdx,
        exerciseIdx,
        delta
      )
    );
  };

  const handleConfirmSave = () => {
    if (draftPrograms.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      onSavePrograms(draftPrograms);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const activeDraftProgram = draftPrograms[activeWeekIdx];
  const activeDraftSplit = activeDraftProgram?.splits[activeSplitIdx];
  const activeWeekTotalSets = useMemo(() => {
    if (!activeDraftProgram) return 0;
    return activeDraftProgram.splits.reduce(
      (acc, sp) => acc + sp.exercises.reduce((s, ex) => s + ex.sets, 0),
      0
    );
  }, [activeDraftProgram]);

  const canProceedFromStep2 = splits.some((sp) => sp.muscles.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-end sm:items-center justify-center pt-[max(0.5rem,var(--sat))] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Gerador de Treino e Periodização"
    >
      <div className="w-full max-w-5xl max-h-[94dvh] sm:max-h-[92dvh] bg-slate-950 border border-slate-800 rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden pb-[var(--sab)] sm:pb-0">
        {/* Top Header */}
        <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-slate-800/90 bg-slate-900/70 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-cyan-400 shrink-0" />
                <h2 className="text-lg sm:text-xl font-bold text-slate-100 truncate">
                  Gerador de Treino &amp; Periodização
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5 truncate">
                {client.name} · {frequency}x/sem · {formatLevel(level)} · {goalType}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar gerador"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 4-Step Indicator */}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2 mt-3">
            {STEP_LABELS.map(({ step, label }) => {
              const isActive = currentStep === step;
              const isCompleted = currentStep > step;
              const canJump =
                step < currentStep ||
                (step === 4 && draftPrograms.length > 0) ||
                (step === 2 && currentStep === 1) ||
                (step === 3 && canProceedFromStep2 && currentStep < 4);

              return (
                <button
                  key={step}
                  type="button"
                  disabled={!canJump && !isActive}
                  onClick={() => {
                    if (step === 4) {
                      buildDraftPreview();
                    } else if (canJump) {
                      setCurrentStep(step as 1 | 2 | 3 | 4);
                    }
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-left transition-colors min-h-[40px] ${
                    isActive
                      ? 'bg-cyan-950/60 border-cyan-500/60 text-cyan-200'
                      : isCompleted
                      ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300 hover:bg-emerald-950/50'
                      : 'bg-slate-900/60 border-slate-800 text-slate-500'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                      isActive
                        ? 'bg-cyan-500 text-slate-950'
                        : isCompleted
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {isCompleted ? <Check className="w-3 h-3" /> : step}
                  </span>
                  <span className="text-[11px] sm:text-xs font-medium truncate">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Step Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-6">
          {/* ================= ETAPA 1 ================= */}
          {currentStep === 1 && (
            <>
              {/* Frequência por Semana */}
              <section className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
                    Frequência por Semana
                  </h3>
                  <span className="text-xs text-cyan-400 tabular-nums">
                    {FREQUENCY_HINTS[frequency]}
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[1, 2, 3, 4, 5, 6].map((freq) => {
                    const active = frequency === freq;
                    return (
                      <button
                        key={freq}
                        type="button"
                        onClick={() => handleSelectFrequency(freq)}
                        className={`min-h-[56px] px-3 py-2.5 rounded-xl border transition-all flex flex-col items-center justify-center ${
                          active
                            ? 'bg-emerald-600/20 border-emerald-500 text-emerald-200'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <span className="text-lg font-bold tabular-nums">{freq}x</span>
                        <span className="text-[11px] text-slate-400 truncate max-w-full">
                          {freq === 1 ? 'dia/sem' : 'dias/sem'}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {femaleTemplatesForFreq.length > 0 && (
                  <p className="text-xs text-slate-400">
                    Para {frequency}x/sem há divisões <strong className="text-slate-200">Geral</strong> e{' '}
                    <strong className="text-emerald-300">
                      {femaleTemplatesForFreq.length}{' '}
                      {femaleTemplatesForFreq.length === 1
                        ? 'modelo feminino'
                        : 'modelos femininos'}
                    </strong>{' '}
                    na próxima etapa.
                  </p>
                )}
              </section>

              {/* Nível do Praticante */}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
                  Nível do Praticante
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {TRAINING_LEVEL_OPTIONS.map((opt) => {
                    const active = level === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSelectLevel(opt.value)}
                        className={`p-3.5 rounded-xl border text-left transition-all ${
                          active
                            ? 'bg-emerald-600/20 border-emerald-500 text-slate-100'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm">{opt.label}</span>
                          {active && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                        </div>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                          {opt.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Tipo de Treino */}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
                  Tipo de Treino
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {TRAINING_GOAL_OPTIONS.map((opt) => {
                    const active = goalType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSelectGoal(opt.value)}
                        className={`p-3.5 rounded-xl border text-left transition-all ${
                          active
                            ? 'bg-cyan-600/20 border-cyan-500 text-slate-100'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm">{opt.label}</span>
                          {active && <Check className="w-4 h-4 text-cyan-400 shrink-0" />}
                        </div>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                          {opt.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Tipos de Equipamentos */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
                      Equipamentos Disponíveis
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                      {selectedEquipments.length} selecionados · {compatibleCatalogCount} exercícios compatíveis no banco
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {EQUIPMENT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelectedEquipments([...preset.equipments])}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/60 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {EQUIPMENT_OPTIONS.map((eq) => {
                    const active = selectedEquipments.includes(eq.value);
                    return (
                      <button
                        key={eq.value}
                        type="button"
                        onClick={() => toggleEquipment(eq.value)}
                        className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-emerald-600/15 border-emerald-500/70 text-slate-100'
                            : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">
                            {EQUIPMENT_LABELS[eq.value] || eq.label}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {eq.count} exerc.
                          </div>
                        </div>
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                            active
                              ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                              : 'border-slate-700 bg-slate-950'
                          }`}
                        >
                          {active && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {/* ================= ETAPA 2 ================= */}
          {currentStep === 2 && (
            <>
              {/* Seletor Geral / Feminino + Cards de Modelos */}
              <section className="space-y-3 pb-4 border-b border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
                      Perfil da Divisão
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Escolha entre a divisão geral ou modelos femininos com foco em glúteos, posteriores e subgrupos.
                    </p>
                  </div>
                  <div
                    role="tablist"
                    aria-label="Perfil da divisão"
                    className="inline-flex items-center p-1 rounded-xl bg-slate-900 border border-slate-800 shrink-0"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={splitProfile === 'geral'}
                      onClick={() => handleSelectSplitProfile('geral')}
                      className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        splitProfile === 'geral'
                          ? 'bg-slate-800 text-slate-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Geral
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={splitProfile === 'feminino'}
                      onClick={() => handleSelectSplitProfile('feminino')}
                      className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        splitProfile === 'feminino'
                          ? 'bg-emerald-600/25 text-emerald-200 border border-emerald-500/40'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Feminino
                    </button>
                  </div>
                </div>

                {splitProfile === 'feminino' && (
                  <>
                    {femaleTemplatesForFreq.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-xs text-slate-300 leading-relaxed">
                          Os modelos femininos especializados estão disponíveis para{' '}
                          <strong className="text-slate-100">3x, 4x, 5x e 6x/semana</strong>.
                          Alterne a frequência abaixo sem perder seus demais ajustes.
                        </div>
                        <div className="flex flex-wrap gap-1.5 shrink-0">
                          {FEMALE_SPLIT_FREQUENCIES.map((freqOpt) => (
                            <button
                              key={freqOpt}
                              type="button"
                              onClick={() => handleSelectFrequency(freqOpt)}
                              className="min-h-[40px] min-w-[48px] px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 hover:border-emerald-500 text-xs font-semibold text-emerald-300 tabular-nums transition-colors"
                            >
                              {freqOpt}x
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {femaleTemplatesForFreq.map((template) => {
                          const isSelected = selectedFemaleTemplateId === template.id;
                          return (
                            <button
                              key={template.id}
                              type="button"
                              onClick={() => applyFemaleTemplate(template)}
                              className={`p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-3 ${
                                isSelected
                                  ? 'bg-emerald-950/25 border-emerald-500 text-slate-100'
                                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                              }`}
                            >
                              <div className="space-y-1.5">
                                <div className="flex items-start justify-between gap-2">
                                  <span className="text-sm font-semibold text-slate-100 leading-snug">
                                    {template.name}
                                  </span>
                                  {isSelected && (
                                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                                  )}
                                </div>
                                <p className="text-xs text-slate-400 leading-relaxed">
                                  {template.shortSubtitle}
                                </p>
                              </div>

                              <div className="space-y-1 pt-2 border-t border-slate-800/80 text-[11px] text-slate-300">
                                {template.weeklySummary.map((item) => (
                                  <div
                                    key={item.day}
                                    className="flex items-baseline gap-2 leading-snug"
                                  >
                                    <span className="w-7 font-semibold text-cyan-400 shrink-0">
                                      {item.day}
                                    </span>
                                    <span className="text-slate-300">{item.focus}</span>
                                  </div>
                                ))}
                                {template.frequency === 6 && (
                                  <div className="flex items-baseline gap-2 leading-snug text-slate-500">
                                    <span className="w-7 font-semibold shrink-0">Dom</span>
                                    <span>Descanso</span>
                                  </div>
                                )}
                              </div>

                              {template.attentionNote && (
                                <div className="flex items-start gap-2 pt-2 border-t border-slate-800/80 text-[11px] text-amber-200/90 leading-relaxed">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                                  <span>{template.attentionNote}</span>
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {templateNotice && selectedFemaleTemplate && (
                      <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-emerald-950/20 border border-emerald-500/30 text-xs text-emerald-200">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{templateNotice}</span>
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* Barra de resumo + ações rápidas */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                <div className="text-xs sm:text-sm text-slate-300 tabular-nums">
                  <strong className="text-slate-100">{enabledMuscles.length}</strong> músculos ativos
                  {' · '}
                  <strong className="text-emerald-400">{totalWeeklyBaseSets}</strong> séries base/sem
                  {' · '}
                  <strong className="text-amber-400">{prioritizedCount}</strong> priorizados
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (splitProfile === 'feminino' && selectedFemaleTemplate) {
                        setMuscleConfigs(
                          getRecommendedMuscleConfigsForFemaleTemplate(
                            selectedFemaleTemplate,
                            level,
                            goalType
                          )
                        );
                      } else {
                        setMuscleConfigs(getDefaultMuscleConfigs(level, goalType));
                      }
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Séries sugeridas
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (splitProfile === 'feminino' && selectedFemaleTemplate) {
                        applyFemaleTemplate(selectedFemaleTemplate);
                      } else {
                        setSplits(getDefaultSplitsForFrequency(frequency, enabledMuscles));
                      }
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-slate-600 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    {splitProfile === 'feminino' && selectedFemaleTemplate
                      ? 'Restaurar modelo'
                      : `Restaurar divisão ${frequency}x`}
                  </button>
                </div>
              </div>

              {/* Aviso caso haja músculo ativo sem treino */}
              {unassignedActiveMuscles.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      Músculos ativos ainda não alocados em nenhum treino:{' '}
                      <strong>{unassignedActiveMuscles.join(', ')}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={autoAssignUnassignedMuscles}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 whitespace-nowrap shrink-0"
                  >
                    Alocar automaticamente
                  </button>
                </div>
              )}

              {/* Volume semanal & Prioridades por Músculo */}
              <section className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
                    Séries Semanais &amp; Prioridade por Músculo
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Defina as séries semanais base de cada músculo. Priorizar (★) adiciona +20% de volume e posiciona o músculo no início do treino.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {muscleConfigs.map((mc) => {
                    const assignedSplits = splitLabelsByMuscle.get(mc.muscle) || [];
                    const effectiveSets = mc.prioritized
                      ? Math.max(mc.weeklySets + 2, Math.round(mc.weeklySets * 1.2))
                      : mc.weeklySets;

                    return (
                      <div
                        key={mc.muscle}
                        className={`p-3 rounded-xl border transition-colors flex items-center justify-between gap-2 ${
                          mc.enabled
                            ? mc.prioritized
                              ? 'bg-amber-950/15 border-amber-500/40'
                              : 'bg-slate-900 border-slate-800'
                            : 'bg-slate-950 border-slate-900 opacity-55'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleMuscleEnabled(mc.muscle)}
                            aria-label={`Ativar ou desativar ${mc.muscle}`}
                            className={`w-5 h-5 rounded flex items-center justify-center shrink-0 border transition-colors ${
                              mc.enabled
                                ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                                : 'bg-slate-950 border-slate-700'
                            }`}
                          >
                            {mc.enabled && <Check className="w-3.5 h-3.5" />}
                          </button>

                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-100 truncate">
                              {mc.muscle}
                            </div>
                            <div className="text-[11px] text-slate-400 tabular-nums truncate">
                              {mc.enabled ? (
                                <>
                                  {assignedSplits.length > 0
                                    ? `Treino ${assignedSplits.join(', ')}`
                                    : 'Sem treino'}
                                  {mc.prioritized && (
                                    <span className="text-amber-300">
                                      {' · '}Prioridade (+20% → {effectiveSets})
                                    </span>
                                  )}
                                </>
                              ) : (
                                'Desativado'
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {/* Stepper séries */}
                          <div className="flex items-center rounded-lg bg-slate-950 border border-slate-800">
                            <button
                              type="button"
                              disabled={!mc.enabled || mc.weeklySets <= 2}
                              onClick={() => adjustMuscleSets(mc.muscle, -1)}
                              aria-label={`Diminuir séries de ${mc.muscle}`}
                              className="w-8 h-9 flex items-center justify-center text-slate-300 hover:text-white disabled:opacity-30"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-11 text-center text-xs font-semibold text-slate-100 tabular-nums">
                              {mc.weeklySets}s
                            </span>
                            <button
                              type="button"
                              disabled={!mc.enabled || mc.weeklySets >= 26}
                              onClick={() => adjustMuscleSets(mc.muscle, 1)}
                              aria-label={`Aumentar séries de ${mc.muscle}`}
                              className="w-8 h-9 flex items-center justify-center text-slate-300 hover:text-white disabled:opacity-30"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Priorizar */}
                          <button
                            type="button"
                            disabled={!mc.enabled}
                            onClick={() => toggleMusclePriority(mc.muscle)}
                            title={
                              mc.prioritized
                                ? 'Remover prioridade'
                                : 'Priorizar músculo (+20% volume)'
                            }
                            aria-label={`Priorizar ${mc.muscle}`}
                            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors disabled:opacity-30 ${
                              mc.prioritized
                                ? 'bg-amber-500/20 border-amber-400/70 text-amber-300'
                                : 'bg-slate-950 border-slate-800 text-slate-500 hover:text-amber-300 hover:border-slate-700'
                            }`}
                          >
                            <Star
                              className={`w-4 h-4 ${
                                mc.prioritized ? 'fill-amber-400 text-amber-400' : ''
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Matriz de Divisão: Quais músculos em cada treino */}
              <section className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
                    Músculos por Treino ({splits.length}x na Semana)
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Toque nos músculos para montar exatamente o que entra em cada sessão e defina os dias da semana.
                  </p>
                </div>

                <div className="space-y-3">
                  {splits.map((split, splitIdx) => (
                    <div
                      key={split.id}
                      className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <span className="text-xs font-bold uppercase tracking-wider text-cyan-400 whitespace-nowrap shrink-0">
                            {split.label}
                          </span>
                          <input
                            type="text"
                            value={split.title}
                            onChange={(e) => updateSplitTitle(splitIdx, e.target.value)}
                            placeholder="Descrição do treino (ex: Peitoral e Tríceps)"
                            className="flex-1 min-w-0 bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-1.5 text-sm text-slate-100 outline-none"
                          />
                        </div>
                        <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                          {split.muscles.length} músculos · ~{estimatedSetsPerSplit[splitIdx] || 0} séries
                        </span>
                      </div>

                      {/* Dias da semana */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] text-slate-500 mr-1">Dias:</span>
                        {WEEKDAY_SHORT.map((dayLabel, dayIdx) => {
                          const selected = split.weekDays.includes(dayIdx);
                          return (
                            <button
                              key={dayLabel}
                              type="button"
                              onClick={() => toggleWeekDayInSplit(splitIdx, dayIdx)}
                              className={`min-w-[38px] h-8 px-2 rounded-lg text-xs font-medium border transition-colors ${
                                selected
                                  ? 'bg-cyan-600/25 border-cyan-500/70 text-cyan-200'
                                  : 'bg-slate-950 border-slate-800 text-slate-500 hover:text-slate-300'
                              }`}
                            >
                              {dayLabel}
                            </button>
                          );
                        })}
                      </div>

                      {split.focusSlots && split.focusSlots.length > 0 && (
                        <div className="text-[11px] text-cyan-300/90 leading-snug">
                          Focos anatômicos:{' '}
                          {split.focusSlots.map((slot) => slot.label).join(' · ')}
                        </div>
                      )}

                      {/* Seleção de músculos neste treino */}
                      <div className="flex flex-wrap gap-1.5">
                        {MUSCLE_GROUPS.filter((m) => muscleConfigMap.get(m)?.enabled).map(
                          (muscle) => {
                            const selected = split.muscles.includes(muscle);
                            const isPrio = muscleConfigMap.get(muscle)?.prioritized;
                            return (
                              <button
                                key={muscle}
                                type="button"
                                onClick={() => toggleMuscleInSplit(splitIdx, muscle)}
                                className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1 ${
                                  selected
                                    ? isPrio
                                      ? 'bg-amber-500/20 border-amber-400/70 text-amber-100'
                                      : 'bg-emerald-600/20 border-emerald-500/70 text-emerald-100'
                                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                                }`}
                              >
                                {isPrio && (
                                  <Star className="w-3 h-3 fill-amber-400 text-amber-400 shrink-0" />
                                )}
                                <span>{muscle}</span>
                              </button>
                            );
                          }
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {/* ================= ETAPA 3 ================= */}
          {currentStep === 3 && (
            <>
              {/* Nome do Mesociclo e Data de Início */}
              <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                    Nome Base da Periodização
                  </label>
                  <input
                    type="text"
                    value={baseProgramName}
                    onChange={(e) => {
                      setBaseProgramName(e.target.value);
                      setHasEditedBaseName(true);
                    }}
                    maxLength={80}
                    placeholder="Ex: Hipertrofia 4x — Mesociclo 1"
                    className="w-full min-h-[44px] bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 outline-none"
                  />
                  <p className="text-[11px] text-slate-500">
                    Cada semana será salva como um programa separado com nome e datas automáticas.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                    Início da Semana 1
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[44px] bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 outline-none tabular-nums"
                  />
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Término do ciclo: {formatIsoDateBr(cycleEndDate)}
                  </p>
                </div>
              </section>

              {/* Modelos de Periodização do JSON */}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
                  Modelo de Periodização
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {PERIODIZATION_MODEL_ORDER.map((mKey) => {
                    const model = PERIODIZATION_TEMPLATES.periodization_models[mKey];
                    const active = modelKey === mKey;
                    const cyclesForModel = getAvailableCyclesForModel(mKey);
                    return (
                      <button
                        key={mKey}
                        type="button"
                        onClick={() => handleSelectModel(mKey)}
                        className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
                          active
                            ? 'bg-cyan-950/40 border-cyan-500 text-slate-100'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sm">{model.name}</span>
                            {active && <Check className="w-4 h-4 text-cyan-400 shrink-0" />}
                          </div>
                          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                            {model.logic}
                          </p>
                        </div>
                        <div className="text-[11px] text-slate-500 pt-1">
                          Ciclos: {cyclesForModel.map((c) => CYCLE_LABELS[c]).join(' · ')}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Duração do Ciclo */}
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
                  Duração do Ciclo
                </h3>
                <div className="flex flex-wrap gap-2">
                  {availableCycles.map((cKey) => {
                    const active = cycleKey === cKey;
                    return (
                      <button
                        key={cKey}
                        type="button"
                        onClick={() => setCycleKey(cKey)}
                        className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-emerald-600/20 border-emerald-500 text-emerald-200'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {CYCLE_LABELS[cKey]}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Curva Semanal do JSON aplicada às séries do usuário */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
                    Progressão Semanal Automática ({cycleWeeks.length} Programas)
                  </h3>
                  <span className="text-xs text-slate-400 tabular-nums">
                    Volume escalado proporcionalmente sobre suas {totalWeeklyBaseSets} séries base
                  </span>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
                  <table className="w-full text-left border-collapse min-w-[640px]">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                        <th className="py-2.5 px-3 font-semibold">Semana / Datas</th>
                        <th className="py-2.5 px-3 font-semibold">Fase / Bloco</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Volume</th>
                        <th className="py-2.5 px-3 font-semibold text-center">Compostos</th>
                        <th className="py-2.5 px-3 font-semibold text-center">Isolados</th>
                        <th className="py-2.5 px-3 font-semibold text-center">RIR / PSE</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 text-xs">
                      {cycleWeeks.map((week, idx) => {
                        const mult = calculateWeeklyVolumeMultiplier(cycleWeeks, idx);
                        const deload = isDeloadWeek(week);
                        const wStart = addDaysToIsoDate(startDate, idx * 7);
                        const wEnd = addDaysToIsoDate(startDate, idx * 7 + 6);
                        const estSets = Math.max(
                          enabledMuscles.length,
                          Math.round(totalWeeklyBaseSets * mult)
                        );
                        return (
                          <tr
                            key={week.week}
                            className={deload ? 'bg-cyan-950/20' : 'hover:bg-slate-900'}
                          >
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <div className="font-semibold text-slate-100 tabular-nums">
                                Sem {week.week}
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                {formatIsoDateBr(wStart).slice(0, 5)} –{' '}
                                {formatIsoDateBr(wEnd).slice(0, 5)}
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-slate-200">
                                {getWeekPhaseLabel(week)}
                              </div>
                              {week.emphasis && (
                                <div className="text-[11px] text-slate-400">
                                  {week.emphasis}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                              <div
                                className={`font-semibold ${
                                  deload
                                    ? 'text-cyan-300'
                                    : mult >= 1.1
                                    ? 'text-amber-300'
                                    : 'text-emerald-300'
                                }`}
                              >
                                {Math.round(mult * 100)}%
                              </div>
                              <div className="text-[11px] text-slate-500">
                                ~{estSets} séries
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center text-slate-200 tabular-nums whitespace-nowrap">
                              {formatRangeTuple(week.reps_compound)} reps
                            </td>
                            <td className="py-2.5 px-3 text-center text-slate-300 tabular-nums whitespace-nowrap">
                              {formatRangeTuple(week.reps_isolation)} reps
                            </td>
                            <td className="py-2.5 px-3 text-center text-slate-300 tabular-nums whitespace-nowrap">
                              RIR {formatRangeTuple(week.rir)} · PSE{' '}
                              {formatRangeTuple(week.rpe, 1)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Diretrizes técnicas do JSON */}
                <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2 text-xs text-slate-400">
                  <div className="flex items-center gap-1.5 text-slate-200 font-semibold">
                    <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    Diretrizes do Modelo de Periodização
                  </div>
                  <p>
                    <strong className="text-slate-300">Compostos vs Isolados:</strong>{' '}
                    {PERIODIZATION_TEMPLATES.guidelines.compounds_vs_isolations}
                  </p>
                  <p>
                    <strong className="text-slate-300">Progressão de Carga:</strong>{' '}
                    {PERIODIZATION_TEMPLATES.guidelines.load_progression}
                  </p>
                  <p>
                    <strong className="text-slate-300">Autorregulação:</strong>{' '}
                    {PERIODIZATION_TEMPLATES.guidelines.readiness_autoregulation}
                  </p>
                </div>
              </section>
            </>
          )}

          {/* ================= ETAPA 4 ================= */}
          {currentStep === 4 && activeDraftProgram && (
            <>
              {/* Avisos de fallback de equipamento, se houver */}
              {generationWarnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-950/25 border border-amber-500/40 space-y-1">
                  {generationWarnings.map((w) => (
                    <div
                      key={w.muscle}
                      className="flex items-start gap-2 text-xs text-amber-200"
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>{w.message}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Seletor de Semanas */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">
                    Programas Semanais Gerados ({draftPrograms.length})
                  </h3>
                  <button
                    type="button"
                    onClick={buildDraftPreview}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/60 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Regerar sugestões
                  </button>
                </div>

                <div className="flex gap-2 overflow-x-auto pb-1">
                  {draftPrograms.map((prog, idx) => {
                    const active = idx === activeWeekIdx;
                    const meta = prog.periodization;
                    return (
                      <button
                        key={prog.id}
                        type="button"
                        onClick={() => {
                          setActiveWeekIdx(idx);
                          setPickerTarget(null);
                        }}
                        className={`min-h-[52px] px-3.5 py-2 rounded-xl border text-left transition-colors shrink-0 ${
                          active
                            ? 'bg-cyan-950/60 border-cyan-500 text-cyan-100'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-bold tabular-nums whitespace-nowrap">
                          Semana {meta?.weekNumber ?? idx + 1} ·{' '}
                          {Math.round((meta?.volumeMultiplier ?? 1) * 100)}%
                        </div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[145px]">
                          {meta?.phaseLabel || prog.goal}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Resumo limpo da semana ativa */}
              <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {activeDraftProgram.name}
                  </div>
                  <div className="text-xs text-slate-400 tabular-nums">
                    {formatIsoDateBr(activeDraftProgram.startDate)} a{' '}
                    {formatIsoDateBr(activeDraftProgram.endDate)}
                    {activeDraftProgram.periodization && (
                      <>
                        {' · '}RIR {activeDraftProgram.periodization.targetRir}
                        {' · '}PSE {activeDraftProgram.periodization.targetRpe}
                      </>
                    )}
                    {' · '}
                    <span className="text-emerald-300 font-medium">
                      {activeWeekTotalSets} séries na semana
                    </span>
                  </div>
                </div>

                {/* Toggle de propagar troca para todas as semanas */}
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={propagateSwapAllWeeks}
                    onChange={(e) => setPropagateSwapAllWeeks(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-700 bg-slate-950 accent-cyan-500"
                  />
                  <span>Aplicar troca de exercício em todas as {draftPrograms.length} semanas</span>
                </label>
              </div>

              {/* Abas de Treinos (A..F) */}
              <div className="flex gap-2 overflow-x-auto pb-1">
                {activeDraftProgram.splits.map((sp, sIdx) => {
                  const active = sIdx === activeSplitIdx;
                  const splitSets = sp.exercises.reduce((acc, ex) => acc + ex.sets, 0);
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => {
                        setActiveSplitIdx(sIdx);
                        setPickerTarget(null);
                      }}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-left transition-colors shrink-0 ${
                        active
                          ? 'bg-emerald-600/20 border-emerald-500 text-emerald-100'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-semibold whitespace-nowrap">
                        {sp.name}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {sp.exercises.length} exerc. · {splitSets} séries ·{' '}
                        {sp.weekDays.map((d) => WEEKDAY_SHORT[d]).join(', ')}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Lista de Exercícios do Treino Ativo */}
              {activeDraftSplit && (
                <div className="space-y-2">
                  {activeDraftSplit.exercises.map((ex, eIdx) => {
                    const compound = isCompoundExercise(ex);
                    const isPickerOpenHere =
                      pickerTarget?.splitIdx === activeSplitIdx &&
                      pickerTarget?.exerciseIdx === eIdx;

                    return (
                      <div
                        key={ex.id}
                        className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden"
                      >
                        <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-bold text-slate-400 flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                              {eIdx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-semibold text-slate-100 truncate">
                                  {ex.name}
                                </span>
                                {ex.videoUrl && (
                                  <PlayCircle
                                    className="w-3.5 h-3.5 text-cyan-400 shrink-0"
                                    aria-label="Possui vídeo demonstrativo"
                                  />
                                )}
                              </div>
                              <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                                {ex.muscleGroup}
                                {ex.subgroupLabel && (
                                  <span className="text-cyan-300"> · {ex.subgroupLabel}</span>
                                )}
                                {' · '}
                                {compound ? 'Composto' : 'Isolado'} ·{' '}
                                {formatEquipment(ex.equipment)} · {ex.repZone} reps ·{' '}
                                {ex.restSeconds}s
                              </div>
                              {ex.observations && (
                                <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                                  {ex.observations}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Controles: Séries + Troca Rápida */}
                          <div className="flex items-center justify-end gap-2 shrink-0">
                            <div className="flex items-center rounded-lg bg-slate-950 border border-slate-800">
                              <button
                                type="button"
                                disabled={ex.sets <= 1}
                                onClick={() =>
                                  handleAdjustDraftSets(activeSplitIdx, eIdx, -1)
                                }
                                aria-label="Diminuir séries"
                                className="w-8 h-9 flex items-center justify-center text-slate-300 hover:text-white disabled:opacity-30"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-10 text-center text-xs font-bold text-emerald-300 tabular-nums">
                                {ex.sets}x
                              </span>
                              <button
                                type="button"
                                disabled={ex.sets >= 12}
                                onClick={() =>
                                  handleAdjustDraftSets(activeSplitIdx, eIdx, 1)
                                }
                                aria-label="Aumentar séries"
                                className="w-8 h-9 flex items-center justify-center text-slate-300 hover:text-white disabled:opacity-30"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleShuffleExercise(activeSplitIdx, eIdx)}
                              title="Sortear outro exercício compatível"
                              className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-cyan-500/60 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <Shuffle className="w-3.5 h-3.5 text-cyan-400" />
                              <span className="hidden sm:inline">Sortear</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (isPickerOpenHere) {
                                  setPickerTarget(null);
                                } else {
                                  setPickerTarget({
                                    splitIdx: activeSplitIdx,
                                    exerciseIdx: eIdx,
                                    muscleGroup: ex.muscleGroup,
                                    currentName: ex.name,
                                    subgroupFocus: ex.subgroupFocus as SubgroupFocusKey | undefined,
                                    subgroupLabel: ex.subgroupLabel,
                                  });
                                  setPickerSearch('');
                                  setPickerFilterByEquipment(true);
                                  setPickerFilterBySubgroup(Boolean(ex.subgroupFocus));
                                }
                              }}
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                                isPickerOpenHere
                                  ? 'bg-cyan-600/20 border-cyan-500 text-cyan-200'
                                  : 'bg-slate-950 border-slate-800 hover:border-emerald-500/60 text-slate-200'
                              }`}
                            >
                              <Repeat2 className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Trocar</span>
                            </button>
                          </div>
                        </div>

                        {/* Seletor inline do banco de exercícios */}
                        {isPickerOpenHere && (
                          <div className="border-t border-slate-800 bg-slate-950/90 p-3 space-y-2.5">
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                              <div className="relative flex-1">
                                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                  type="text"
                                  value={pickerSearch}
                                  onChange={(e) => setPickerSearch(e.target.value)}
                                  placeholder={`Buscar exercício de ${ex.muscleGroup}...`}
                                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 focus:border-cyan-500 text-xs text-slate-100 outline-none"
                                />
                              </div>
                              {pickerTarget?.subgroupFocus && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPickerFilterBySubgroup((prev) => !prev)
                                  }
                                  className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                                    pickerFilterBySubgroup
                                      ? 'bg-emerald-950/50 border-emerald-500/60 text-emerald-200'
                                      : 'bg-slate-900 border-slate-800 text-slate-400'
                                  }`}
                                >
                                  {pickerFilterBySubgroup
                                    ? `Foco: ${pickerTarget.subgroupLabel || pickerTarget.subgroupFocus}`
                                    : `Todo ${pickerTarget.muscleGroup}`}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setPickerFilterByEquipment((prev) => !prev)
                                }
                                className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                                  pickerFilterByEquipment
                                    ? 'bg-cyan-950/50 border-cyan-500/60 text-cyan-200'
                                    : 'bg-slate-900 border-slate-800 text-slate-400'
                                }`}
                              >
                                <Sliders className="w-3.5 h-3.5" />
                                {pickerFilterByEquipment
                                  ? 'Meus equipamentos'
                                  : 'Todo o banco'}
                              </button>
                            </div>

                            <div className="max-h-52 overflow-y-auto divide-y divide-slate-800/70 rounded-lg border border-slate-800 bg-slate-900/60">
                              {pickerCandidates.length === 0 ? (
                                <div className="p-4 text-center text-xs text-slate-500">
                                  Nenhum exercício encontrado com este filtro.
                                </div>
                              ) : (
                                pickerCandidates.slice(0, 40).map((cand) => {
                                  const isCurrent =
                                    cand.name.toLowerCase() === ex.name.toLowerCase();
                                  return (
                                    <button
                                      key={cand.id}
                                      type="button"
                                      onClick={() => handlePickReplacement(cand)}
                                      className={`w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 hover:bg-slate-800/70 transition-colors ${
                                        isCurrent ? 'bg-emerald-950/30' : ''
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <div className="text-xs font-medium text-slate-100 truncate flex items-center gap-1.5">
                                          <span>{cand.name}</span>
                                          {cand.videoUrl && (
                                            <PlayCircle className="w-3 h-3 text-cyan-400 shrink-0" />
                                          )}
                                        </div>
                                        <div className="text-[11px] text-slate-400 truncate">
                                          {isCompoundExercise(cand)
                                            ? 'Composto'
                                            : 'Isolado'}{' '}
                                          · {formatEquipment(cand.equipment)} ·{' '}
                                          {formatLevel(cand.level) || 'Geral'}
                                        </div>
                                      </div>
                                      <span className="text-[11px] font-semibold text-emerald-400 whitespace-nowrap shrink-0">
                                        {isCurrent ? 'Atual' : 'Selecionar'}
                                      </span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Bottom Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-800 bg-slate-900/90 flex items-center justify-between gap-3 shrink-0">
          {currentStep > 1 ? (
            <button
              type="button"
              onClick={() =>
                setCurrentStep((prev) => Math.max(1, prev - 1) as 1 | 2 | 3 | 4)
              }
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              Voltar
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-sm font-medium text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0 transition-colors"
            >
              Cancelar
            </button>
          )}

          <div className="flex items-center gap-2">
            {currentStep === 1 && (
              <button
                type="button"
                onClick={() => setCurrentStep(2)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                Avançar
                <ChevronRight className="w-4 h-4" />
              </button>
            )}

            {currentStep === 2 && (
              <button
                type="button"
                disabled={!canProceedFromStep2}
                onClick={() => setCurrentStep(3)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-sm font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                Escolher Periodização
                <ChevronRight className="w-4 h-4" />
              </button>
            )}

            {currentStep === 3 && (
              <button
                type="button"
                onClick={buildDraftPreview}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-sm font-semibold text-white flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <Dumbbell className="w-4 h-4" />
                Gerar Pré-visualização
              </button>
            )}

            {currentStep === 4 && (
              <button
                type="button"
                disabled={draftPrograms.length === 0 || isSaving}
                onClick={handleConfirmSave}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-sm font-semibold text-white flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <Check className="w-4 h-4" />
                {isSaving
                  ? 'Salvando...'
                  : `Salvar ${draftPrograms.length} Programas Semanais`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
