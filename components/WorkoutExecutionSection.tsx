'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import confetti from 'canvas-confetti';
import {
  WorkoutProgram,
  WorkoutSplit,
  Client,
  ActiveWorkoutSession,
  ExecutionExerciseState,
  ExecutionSet,
  ExecutionSubSet,
  CompletedWorkoutRecord,
  CompletedExerciseRecord,
  WorkoutFeedbackReport,
} from '@/types';
import { storage } from '@/lib/storage';
import { sounds } from '@/lib/sound';
import { vibration } from '@/lib/vibration';
import { cloudSync } from '@/lib/firebase';
import { getLocalDateIso } from '@/lib/utils';
import { notificationService } from '@/lib/notification';
import { useActiveWorkoutPersistence } from '@/hooks/useActiveWorkoutPersistence';
import { SeriesHistoryModal } from './ExerciseHistoryChart';
import { RestCountdownTimer } from './RestCountdownTimer';
import {
  Flame,
  Check,
  TrendingUp,
  Clock,
  Play,
  Bell,
  BellRing,
  BellOff,
  Pause,
  CheckCircle2,
  Trophy,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  ArrowRight,
  Maximize2,
  Minimize2,
  ExternalLink,
  LayoutList,
  Info,
  History,
  BookOpen,
  Target,
  User,
  Dumbbell,
  FilePlus,
  Sparkles,
  Weight,
  Ruler,
  Activity,
  Layers,
  Link2,
  FileText,
  X,
  Gauge,
  Calendar as CalendarIcon,
  PenLine,
  UserPlus,
  ArrowLeftRight,
  AlertTriangle,
  BarChart3,
  Percent,
  Flag,
  Film,
} from 'lucide-react';
import { PsePickerModal, getPseInfo } from './PsePickerModal';
import { RepsPickerModal, WeightPickerModal } from './SetExecutionModals';
import { ExerciseDedicatedPageView } from './ExerciseDedicatedPageView';
import { CalendarEvent, DatabaseExercise } from '@/types';
import { findExerciseMetadata } from '@/lib/exerciseDatabase';
import {
  ExerciseMediaPlayer,
  ExerciseMediaModal,
  ExerciseMediaModalData,
} from './ExerciseMediaPlayer';
import { ExerciseInstructionsModal } from './ExerciseInstructionsModal';
import WorkoutPeriodizationGeneratorModal from './WorkoutPeriodizationGeneratorModal';

interface WorkoutExecutionSectionProps {
  clients: Client[];
  workouts: WorkoutProgram[];
  activeWorkout: WorkoutProgram | null;
  calendarEvents?: CalendarEvent[];
  onSelectWorkout: (workout: WorkoutProgram) => void;
  onSaveWorkoutsBatch?: (workouts: WorkoutProgram[]) => void;
  onNavigateToClients?: () => void;
  onNavigateToCreateWorkout?: (clientId: string) => void;
  onFinishWorkout?: () => void;
  onRegisterWorkoutInAgenda?: (
    clientId: string,
    clientName: string,
    workoutName: string,
    dateStr: string
  ) => void;
  onConfirmWorkoutCompletedInAgenda?: (
    clientId: string,
    clientName: string,
    workoutName: string,
    dateIso: string,
    startTimeStr?: string,
    trainerNotes?: string
  ) => void;
  lockedClientId?: string;
  isStudentView?: boolean;
}

interface ExecutionIconButtonWithTooltipProps {
  icon: React.ReactNode;
  tooltipText: string;
  onClick: () => void;
  ariaLabel: string;
  active?: boolean;
  disabled?: boolean;
  variant?: 'cyan' | 'emerald' | 'slate';
  tooltipAlign?: 'right' | 'center' | 'left';
  tooltipPosition?: 'top' | 'bottom';
}

const ExecutionIconButtonWithTooltip: React.FC<ExecutionIconButtonWithTooltipProps> = ({
  icon,
  tooltipText,
  onClick,
  ariaLabel,
  active = false,
  disabled = false,
  variant = 'slate',
  tooltipAlign = 'right',
}) => {
  const [showTooltip, setShowTooltip] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const isLongPressRef = useRef<boolean>(false);
  const pointerStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    isLongPressRef.current = false;
    pointerStartPosRef.current = { x: e.clientX, y: e.clientY };
    clearTimer();
    timerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      setShowTooltip(true);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(30);
        } catch {
          // ignore
        }
      }
    }, 1000);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!pointerStartPosRef.current) return;
    const dx = Math.abs(e.clientX - pointerStartPosRef.current.x);
    const dy = Math.abs(e.clientY - pointerStartPosRef.current.y);
    if (dx > 8 || dy > 8) {
      clearTimer();
      if (showTooltip) {
        setShowTooltip(false);
      }
    }
  };

  const handlePointerUp = () => {
    clearTimer();
    if (isLongPressRef.current) {
      // Soltar após 1 segundo de toque contínuo: fecha o tooltip imediatamente sem disparar o clique
      setShowTooltip(false);
      isLongPressRef.current = false;
    } else {
      // Toque / clique rápido inferior a 1 segundo: aciona a ação normalmente
      if (!disabled) {
        onClick();
      }
    }
    pointerStartPosRef.current = null;
  };

  const handlePointerCancel = () => {
    clearTimer();
    setShowTooltip(false);
    isLongPressRef.current = false;
    pointerStartPosRef.current = null;
  };

  const handlePointerLeave = () => {
    clearTimer();
    setShowTooltip(false);
    isLongPressRef.current = false;
    pointerStartPosRef.current = null;
  };

  // Cores e destaques dos botões
  let colorClasses =
    'bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 border-slate-700';
  if (active) {
    if (variant === 'cyan') {
      colorClasses =
        'bg-cyan-500 text-slate-950 border-slate-800   font-bold';
    } else if (variant === 'emerald') {
      colorClasses =
        'bg-emerald-500 text-slate-950 border-slate-800   font-bold';
    } else {
      colorClasses = 'bg-slate-700 text-white border-slate-600';
    }
  } else {
    if (variant === 'cyan') {
      colorClasses =
        'bg-slate-800/90 hover:bg-slate-700 text-cyan-400 hover:text-cyan-300 border-slate-700 hover:border-slate-700';
    } else if (variant === 'emerald') {
      colorClasses =
        'bg-slate-800/90 hover:bg-slate-700 text-emerald-400 hover:text-emerald-300 border-slate-700 hover:border-slate-700';
    }
  }

  if (disabled) {
    colorClasses =
      'bg-slate-800/40 text-slate-600 border-slate-800 cursor-not-allowed opacity-50';
  }

  const alignClass =
    tooltipAlign === 'right'
      ? 'right-0'
      : tooltipAlign === 'left'
      ? 'left-0'
      : 'left-1/2 -translate-x-1/2';

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        disabled={disabled}
        aria-label={ariaLabel}
        className={`w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] p-2 sm:p-2.5 lg:p-3 rounded-xl border transition-all active:scale-95 cursor-pointer flex items-center justify-center select-none touch-manipulation shrink-0 ${colorClasses}`}
      >
        {icon}
      </button>

      {/* Tooltip flutuante com fechamento automático ao soltar */}
      <AnimatePresence>
        {showTooltip && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 3, scale: 0.96 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className={`absolute top-full mt-2 ${alignClass} z-50 pointer-events-none whitespace-nowrap`}
          >
            <div className="relative bg-slate-950 lg:bg-slate-950/95 text-slate-100 text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-800 lg:backdrop-blur-md flex items-center gap-1.5">
              <div
                className={`absolute -top-1 w-2 h-2 bg-slate-950 border-t border-l border-slate-800 rotate-45 ${
                  tooltipAlign === 'right'
                    ? 'right-3'
                    : tooltipAlign === 'left'
                    ? 'left-3'
                    : 'left-1/2 -translate-x-1/2'
                }`}
              />
              <span className="relative z-10">{tooltipText}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const WorkoutExecutionSection: React.FC<WorkoutExecutionSectionProps> = ({
  clients,
  workouts,
  activeWorkout,
  calendarEvents,
  onSelectWorkout,
  onSaveWorkoutsBatch,
  onNavigateToClients,
  onNavigateToCreateWorkout,
  onFinishWorkout,
  onRegisterWorkoutInAgenda,
  onConfirmWorkoutCompletedInAgenda,
  lockedClientId,
  isStudentView = false,
}) => {
  // Helper to build a session from a program (with split support)
  const buildSession = useCallback(
    (prog: WorkoutProgram, specificSplit?: WorkoutSplit): ActiveWorkoutSession => {
      const client = clients.find((c) => c.id === prog.clientId);
      const clientName = client ? client.name : 'Aluno';

      const targetSplit =
        specificSplit ||
        (prog.splits && prog.splits.length > 0 ? prog.splits[0] : null);

      const exercisesToUse = targetSplit
        ? targetSplit.exercises
        : prog.exercises || [];

      const displayName = targetSplit
        ? targetSplit.name
        : prog.name;
      const fullProgramDisplay = targetSplit
        ? `${prog.name} • ${targetSplit.name}`
        : prog.name;

      const exercisesState: ExecutionExerciseState[] = exercisesToUse.map((ex) => {
        const lastRecordedWeight = storage.getLastPerformedWeight(
          ex.name,
          prog.clientId,
          undefined,
          prog.id,
          displayName,
          targetSplit?.id
        );
        const lastRecordedReps = storage.getLastPerformedReps(
          ex.name,
          prog.clientId,
          undefined,
          undefined,
          prog.id,
          displayName,
          targetSplit?.id
        );

        const setsCount =
          ex.setDetails && ex.setDetails.length > 0 ? ex.setDetails.length : ex.sets;

        const sets: ExecutionSet[] = Array.from({ length: setsCount }).map((_, idx) => {
          const setDetail = ex.setDetails?.[idx];
          const activeRepZone = setDetail?.repZone || ex.repZone || '10';
          const parsedReps = parseInt(activeRepZone.split('-')[0], 10) || 10;
          const setHistoryWeight = storage.getLastPerformedWeight(
            ex.name,
            prog.clientId,
            idx,
            prog.id,
            displayName,
            targetSplit?.id
          );
          const setWeight = setHistoryWeight ?? lastRecordedWeight ?? null;
          const setHistoryReps = storage.getLastPerformedReps(
            ex.name,
            prog.clientId,
            idx,
            undefined,
            prog.id,
            displayName,
            targetSplit?.id
          );
          const initialCompletedReps = setHistoryReps ?? lastRecordedReps ?? parsedReps;
          const setMethod =
            setDetail?.method && setDetail.method !== 'Normal'
              ? setDetail.method
              : undefined;

          const subSets: ExecutionSubSet[] = (setDetail?.subSets || []).map((sub, subIdx) => {
            const subParsedReps = parseInt(sub.repZone.split('-')[0], 10) || 8;
            const subHistoryReps = storage.getLastPerformedReps(
              ex.name,
              prog.clientId,
              idx,
              subIdx,
              prog.id,
              displayName,
              targetSplit?.id
            );
            return {
              id: sub.id || `subset-${idx}-${subIdx}`,
              subSetNumber: sub.subSetNumber || subIdx + 1,
              repZone: sub.repZone,
              targetReps: subParsedReps,
              completedReps: subHistoryReps ?? subParsedReps,
              weightKg: setWeight,
              completed: false,
              note: sub.note,
            };
          });

          return {
            setNumber: idx + 1,
            repZone: activeRepZone,
            targetReps: parsedReps,
            completedReps: initialCompletedReps,
            weightKg: setWeight,
            completed: false,
            extraVariation: setMethod,
            method: setDetail?.method || ex.method,
            subSets,
          };
        });

        const meta = findExerciseMetadata(ex.name);

        return {
          exerciseId: ex.id,
          exerciseName: ex.name,
          muscleGroup: ex.muscleGroup,
          method: ex.method,
          observations: ex.observations,
          restSeconds: ex.restSeconds || 60,
          sets,
          combinationGroupId: ex.combinationGroupId,
          combinationLabel: ex.combinationLabel,
          combinationOrder: ex.combinationOrder,
          substituteExerciseName: ex.substituteExerciseName,
          substituteMuscleGroup: ex.substituteMuscleGroup || ex.muscleGroup,
          isUsingSubstitute: false,
          originalExerciseName: ex.name,
          primaryMuscles: ex.primaryMuscles?.length ? ex.primaryMuscles : meta?.primaryMuscles,
          secondaryMuscles: ex.secondaryMuscles?.length
            ? ex.secondaryMuscles
            : meta?.secondaryMuscles,
          equipment: ex.equipment || meta?.equipment,
          level: ex.level || meta?.level,
          mechanic: ex.mechanic || meta?.mechanic,
          force: ex.force || meta?.force,
          category: ex.category || meta?.category,
          instructions: ex.instructions?.length ? ex.instructions : meta?.instructions,
          images: ex.images?.length ? ex.images : meta?.images,
          videoUrl: ex.videoUrl || meta?.videoUrl,
          gifUrl: ex.gifUrl || meta?.gifUrl,
          mediaType: ex.mediaType || meta?.mediaType,
        };
      });

      return {
        programId: prog.id,
        clientId: prog.clientId,
        clientName,
        programName: fullProgramDisplay,
        splitId: targetSplit?.id,
        splitName: displayName,
        startTime: new Date().toISOString(),
        elapsedSeconds: 0,
        isPaused: false,
        isStarted: false,
        exercises: exercisesState,
        trainerNotes: '',
      };
    },
    [clients]
  );

  type ExecutionStep = 'selecao-aluno' | 'programas' | 'selecao-treino' | 'execucao';

  // Dedicated hook that automatically persists active workout progress to localStorage and protects against data loss on refresh
  const {
    session,
    setSession,
    startNewSession: persistStartNewSession,
    clearActiveSession,
  } = useActiveWorkoutPersistence({
    activeWorkout,
    buildSession,
    onClientSync: (clientId) => {
      setSelectedClientId(clientId);
    },
  });

  // Selected student state for explicit selection
  const [selectedClientId, setSelectedClientId] = useState<string>(() => {
    return lockedClientId || session?.clientId || activeWorkout?.clientId || '';
  });

  // Sequential navigation steps:
  // 0. 'selecao-aluno': Choose student first
  // 1. 'programas': Vertical list of training programs for the selected student
  // 2. 'selecao-treino': Choose which workout/split to execute from the chosen program
  // 3. 'execucao': Hidden execution page rendered ready with timer waiting to start
  const [currentStep, setCurrentStep] = useState<ExecutionStep>(() => {
    if (session && session.isStarted && (!lockedClientId || session.clientId === lockedClientId)) {
      return 'execucao';
    }
    if (activeWorkout && (!lockedClientId || activeWorkout.clientId === lockedClientId)) {
      return 'execucao';
    }
    if (lockedClientId) return 'programas';
    return 'selecao-aluno';
  });

  // Keep lockedClientId synced when switching student in Dev switcher
  useEffect(() => {
    if (lockedClientId && selectedClientId !== lockedClientId) {
      setSelectedClientId(lockedClientId);
      if (currentStep === 'selecao-aluno') {
        setCurrentStep('programas');
      }
    }
  }, [lockedClientId, selectedClientId, currentStep]);

  const [selectedProgram, setSelectedProgram] = useState<WorkoutProgram | null>(() => {
    if (activeWorkout) return activeWorkout;
    const initialClientWorkouts = workouts.filter(
      (w) => w.clientId === (lockedClientId || session?.clientId || clients[0]?.id || '')
    );
    return initialClientWorkouts[0] || null;
  });

  // Helpers to format program dates (Vigência) and days of week
  const formatVigencia = (start?: string, end?: string) => {
    if (!start && !end) return 'Vigência contínua';
    const formatSingle = (s?: string) => {
      if (!s) return '';
      try {
        const parts = s.split('-');
        if (parts.length === 3) {
          return `${parts[2]}/${parts[1]}/${parts[0]}`;
        }
        return s;
      } catch {
        return s;
      }
    };
    if (start && end) {
      return `${formatSingle(start)} até ${formatSingle(end)}`;
    }
    if (start) {
      return `A partir de ${formatSingle(start)}`;
    }
    return `Até ${formatSingle(end)}`;
  };

  const formatProgramDays = (program: WorkoutProgram) => {
    const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const allDays: number[] = [];

    if (program.splits && program.splits.length > 0) {
      program.splits.forEach((s) => {
        if (s.weekDays && Array.isArray(s.weekDays)) {
          allDays.push(...s.weekDays);
        }
      });
    } else if (program.weekDays && Array.isArray(program.weekDays)) {
      allDays.push(...program.weekDays);
    }

    const uniqueDays = Array.from(new Set(allDays)).sort((a, b) => a - b);
    if (uniqueDays.length === 0) return 'Dias flexíveis';
    return uniqueDays.map((d) => dayNames[d]).join(', ');
  };

  // Helper to ensure only the workout name is shown
  const getWorkoutDisplayName = (fullName?: string) => {
    if (!fullName) return 'Treino';
    if (fullName.includes(' • ')) {
      return fullName.split(' • ').slice(1).join(' • ');
    }
    return fullName;
  };

  // 1 - Estado para a Página/Modal de Evolução por Série (Requisitos 1, 1.1, 1.2, 1.3, 1.4)
  const [seriesHistoryModal, setSeriesHistoryModal] = useState<{
    isOpen: boolean;
    exerciseName: string;
    setNumber: number;
    totalSets: number;
  } | null>(null);

  // Toast feedback ao clicar em "Concluir e Recolher"
  const [exerciseFinishedToast, setExerciseFinishedToast] = useState<string | null>(null);

  // Expansion state for the active workout to be performed
  const [isWorkoutExpanded, setIsWorkoutExpanded] = useState<boolean>(true);

  // Individual exercise expansion states (default: collapsed on workout selection)
  const [expandedExerciseIds, setExpandedExerciseIds] = useState<Record<string, boolean>>({});
  // Exercise media/video modal state (separate window)
  const [executionMediaModalEx, setExecutionMediaModalEx] =
    useState<ExerciseMediaModalData | null>(null);
  // Exercise execution instructions modal state
  const [executionInstructionsModalEx, setExecutionInstructionsModalEx] = useState<
    (Partial<DatabaseExercise> & { name: string }) | null
  >(null);
  const [isAutoGeneratorModalOpen, setIsAutoGeneratorModalOpen] = useState(false);

  // ID do exercício atualmente focado na página dedicada
  const [focusedExerciseId, setFocusedExerciseId] = useState<string | null>(null);

  const handleSelectExercise = (exId: string) => {
    setFocusedExerciseId(exId);
  };

  // Active Rest Timer state
  const [timerOpen, setTimerOpen] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(60);
  const [timerExerciseName, setTimerExerciseName] = useState('');
  const [timerSetNumber, setTimerSetNumber] = useState(1);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    return notificationService.getPermission();
  });

  const handleRequestWorkoutNotificationPermission = async () => {
    vibration.lightTap();
    const perm = await notificationService.requestPermission();
    setNotificationPermission(perm);
    if (perm === 'granted') {
      notificationService.triggerRestNotificationNow('IronCoach Alertas', 1);
    }
  };

  // Workout Completion Modal State
  const [isFinishedModalOpen, setIsFinishedModalOpen] = useState(false);
  const [workoutSummary, setWorkoutSummary] = useState<{
    totalVolumeKg: number;
    completedSets: number;
    totalSets: number;
    durationStr: string;
    trainerNotes?: string;
    clientId: string;
    clientName: string;
    programName?: string;
    workoutName: string;
    dateFormatted: string;
    dateIso: string;
    timeFormatted?: string;
    completedRecord?: CompletedWorkoutRecord;
    canGenerateReport: boolean;
    feedbackReport: WorkoutFeedbackReport | null;
    previousRecordDate?: string;
    previousRecordName?: string;
  } | null>(null);
  const [registerInAgendaConfirmed, setRegisterInAgendaConfirmed] = useState<boolean>(true);
  const [isReportViewOpen, setIsReportViewOpen] = useState<boolean>(false);
  const [nextWorkoutGoalText, setNextWorkoutGoalText] = useState<string>('');
  const [preWorkoutHistoryModal, setPreWorkoutHistoryModal] = useState<{
    isOpen: boolean;
    clientId: string;
    splitId?: string;
    splitName?: string;
    programName?: string;
    selectedRecordId?: string;
  } | null>(null);

  // Estado para o Modal Explicativo do Modo Visualização
  const [isViewModeModalOpen, setIsViewModeModalOpen] = useState<boolean>(false);

  // Estado para a Página/Modal de Seleção de PSE (0 a 10)
  const [pseModalConfig, setPseModalConfig] = useState<{
    isOpen: boolean;
    exerciseIndex: number;
    setIndex: number;
    initialValue?: number | null;
    exerciseName: string;
    setNumber: number;
  } | null>(null);

  // Estado para o Modal de Repetições (+ e - com Zona Alvo e Último Treino Concluído)
  const [repsModalConfig, setRepsModalConfig] = useState<{
    isOpen: boolean;
    exerciseIndex: number;
    setIndex: number;
    subSetIndex?: number;
  } | null>(null);

  // Estado para o Modal de Carga (kg)
  const [weightModalConfig, setWeightModalConfig] = useState<{
    isOpen: boolean;
    exerciseIndex: number;
    setIndex: number;
    subSetIndex?: number;
  } | null>(null);

  // Sincroniza automaticamente a última repetição do último treino concluído caso a sessão atual ainda não tenha iniciado
  const sessionProgramId = session?.programId;
  const sessionProgramName = session?.programName;
  const sessionSplitId = session?.splitId;
  const sessionSplitName = session?.splitName;
  const sessionClientId = session?.clientId;
  const sessionIsStarted = session?.isStarted;

  useEffect(() => {
    if (!session || sessionIsStarted) return;
    const resolvedSplitForSync =
      sessionSplitName ||
      (sessionProgramName?.includes('•')
        ? sessionProgramName.split('•').slice(1).join('•').trim()
        : sessionProgramName);
    let hasChanges = false;
    const syncedExercises = session.exercises.map((ex) => {
      let exChanged = false;
      const syncedSets = ex.sets.map((s, sIdx) => {
        if (s.completed) return s;
        const lastReps = storage.getLastPerformedReps(
          ex.exerciseName,
          sessionClientId,
          sIdx,
          undefined,
          sessionProgramId,
          resolvedSplitForSync,
          sessionSplitId
        );
        let updatedSet = s;
        if (lastReps != null && s.completedReps === s.targetReps && s.completedReps !== lastReps) {
          updatedSet = { ...updatedSet, completedReps: lastReps };
          exChanged = true;
        }
        if (s.subSets && s.subSets.length > 0) {
          let subChanged = false;
          const syncedSubs = s.subSets.map((sub, subIdx) => {
            if (sub.completed) return sub;
            const lastSubReps = storage.getLastPerformedReps(
              ex.exerciseName,
              sessionClientId,
              sIdx,
              subIdx,
              sessionProgramId,
              resolvedSplitForSync,
              sessionSplitId
            );
            if (
              lastSubReps != null &&
              sub.completedReps === sub.targetReps &&
              sub.completedReps !== lastSubReps
            ) {
              subChanged = true;
              return { ...sub, completedReps: lastSubReps };
            }
            return sub;
          });
          if (subChanged) {
            updatedSet = { ...updatedSet, subSets: syncedSubs };
            exChanged = true;
          }
        }
        return updatedSet;
      });
      if (exChanged) {
        hasChanges = true;
        return { ...ex, sets: syncedSets };
      }
      return ex;
    });

    if (hasChanges) {
      const nextSession = { ...session, exercises: syncedExercises };
      setSession(nextSession);
      storage.saveActiveSession(nextSession);
    }
  }, [
    session,
    sessionIsStarted,
    sessionClientId,
    sessionProgramId,
    sessionProgramName,
    sessionSplitId,
    sessionSplitName,
    setSession,
  ]);

  const requireWorkoutStarted = useCallback((): boolean => {
    if (!session || !session.isStarted) {
      sounds.playTickSound();
      vibration.lightTap();
      setExerciseFinishedToast(
        'Modo Visualização: Clique em "Iniciar Treino" para liberar alterações e iniciar o cronômetro.'
      );
      setTimeout(() => {
        setExerciseFinishedToast(null);
      }, 3500);
      return false;
    }
    return true;
  }, [session]);

  const handleOpenRepsModal = (
    exerciseIndex: number,
    setIndex: number,
    subSetIndex?: number
  ) => {
    if (!requireWorkoutStarted()) return;
    sounds.playTickSound();
    setRepsModalConfig({
      isOpen: true,
      exerciseIndex,
      setIndex,
      subSetIndex,
    });
  };

  const handleOpenWeightModal = (
    exerciseIndex: number,
    setIndex: number,
    subSetIndex?: number
  ) => {
    if (!requireWorkoutStarted()) return;
    sounds.playTickSound();
    setWeightModalConfig({
      isOpen: true,
      exerciseIndex,
      setIndex,
      subSetIndex,
    });
  };

  const handleUpdateRepsFromModal = (newReps: number, applyToSubsequent = false) => {
    if (!repsModalConfig || !session) return;
    if (!requireWorkoutStarted()) return;
    const { exerciseIndex, setIndex, subSetIndex } = repsModalConfig;
    const safeReps = Math.max(1, Math.round(newReps));

    const updatedExercises = [...session.exercises];
    const currentEx = { ...updatedExercises[exerciseIndex] };
    const updatedSets = [...currentEx.sets];

    if (subSetIndex !== undefined) {
      const targetSet = { ...updatedSets[setIndex] };
      const updatedSubs = (targetSet.subSets || []).map((sub, idx) =>
        idx === subSetIndex ? { ...sub, completedReps: safeReps } : sub
      );
      targetSet.subSets = updatedSubs;
      updatedSets[setIndex] = targetSet;
    } else {
      updatedSets[setIndex] = {
        ...updatedSets[setIndex],
        completedReps: safeReps,
      };
      if (applyToSubsequent) {
        for (let i = setIndex + 1; i < updatedSets.length; i++) {
          if (!updatedSets[i].completed) {
            updatedSets[i] = {
              ...updatedSets[i],
              completedReps: safeReps,
            };
          }
        }
      }
    }

    currentEx.sets = updatedSets;
    updatedExercises[exerciseIndex] = currentEx;

    const updatedSession = {
      ...session,
      exercises: updatedExercises,
    };
    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
  };

  const handleUpdateWeightFromModal = (newWeight: number | null, applyToSubsequent = false) => {
    if (!weightModalConfig || !session) return;
    if (!requireWorkoutStarted()) return;
    const { exerciseIndex, setIndex, subSetIndex } = weightModalConfig;
    const safeWeight = newWeight != null && !isNaN(newWeight) ? Math.max(0, newWeight) : null;

    const updatedExercises = [...session.exercises];
    const currentEx = { ...updatedExercises[exerciseIndex] };
    const updatedSets = [...currentEx.sets];

    if (subSetIndex !== undefined) {
      const targetSet = { ...updatedSets[setIndex] };
      const updatedSubs = (targetSet.subSets || []).map((sub, idx) =>
        idx === subSetIndex ? { ...sub, weightKg: safeWeight } : sub
      );
      targetSet.subSets = updatedSubs;
      updatedSets[setIndex] = targetSet;
    } else {
      updatedSets[setIndex] = {
        ...updatedSets[setIndex],
        weightKg: safeWeight,
      };
      if (applyToSubsequent) {
        for (let i = setIndex + 1; i < updatedSets.length; i++) {
          if (!updatedSets[i].completed) {
            updatedSets[i] = {
              ...updatedSets[i],
              weightKg: safeWeight,
            };
          }
        }
      }
    }

    currentEx.sets = updatedSets;
    updatedExercises[exerciseIndex] = currentEx;

    const updatedSession = {
      ...session,
      exercises: updatedExercises,
    };
    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
  };

  const handleOpenPseModal = (
    exerciseIndex: number,
    setIndex: number,
    currentPse: number | null | undefined,
    exerciseName: string,
    setNumber: number
  ) => {
    if (!requireWorkoutStarted()) return;
    setPseModalConfig({
      isOpen: true,
      exerciseIndex,
      setIndex,
      initialValue: currentPse ?? null,
      exerciseName,
      setNumber,
    });
  };

  const handleSelectPse = (pseValue: number | null) => {
    if (!pseModalConfig || !session) return;
    if (!requireWorkoutStarted()) return;
    const { exerciseIndex, setIndex } = pseModalConfig;
    const updatedExercises = [...session.exercises];
    const targetEx = { ...updatedExercises[exerciseIndex] };
    const targetSets = [...targetEx.sets];
    targetSets[setIndex] = {
      ...targetSets[setIndex],
      pse: pseValue,
    };
    targetEx.sets = targetSets;
    updatedExercises[exerciseIndex] = targetEx;

    const updatedSession = {
      ...session,
      exercises: updatedExercises,
    };
    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
    setPseModalConfig(null);
  };

  const handleOpenSeriesHistory = (
    exerciseName: string,
    setNumber: number,
    totalSets: number
  ) => {
    setSeriesHistoryModal({
      isOpen: true,
      exerciseName,
      setNumber,
      totalSets,
    });
  };

  // Estado para o Modal de Confirmação de Troca pelo Exercício Substituto
  const [swapConfirmModal, setSwapConfirmModal] = useState<{
    isOpen: boolean;
    exerciseIndex: number;
    currentExerciseName: string;
    substituteExerciseName: string;
  } | null>(null);

  const handleRequestSwapSubstitute = (exIndex: number) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    const ex = session.exercises[exIndex];
    if (!ex || !ex.substituteExerciseName) return;
    setSwapConfirmModal({
      isOpen: true,
      exerciseIndex: exIndex,
      currentExerciseName: ex.exerciseName,
      substituteExerciseName: ex.substituteExerciseName,
    });
  };

  const handleConfirmSwapSubstitute = () => {
    if (!swapConfirmModal || !session) return;
    if (!requireWorkoutStarted()) return;
    const { exerciseIndex } = swapConfirmModal;
    const currentEx = session.exercises[exerciseIndex];
    if (!currentEx || !currentEx.substituteExerciseName) {
      setSwapConfirmModal(null);
      return;
    }

    const newExerciseName = currentEx.substituteExerciseName;
    const newSubstituteName = currentEx.exerciseName;
    const newIsUsingSubstitute = !currentEx.isUsingSubstitute;

    // Apaga os registros contidos da execução atual e carrega o histórico exclusivo do novo exercício
    const currentSplitForLookup =
      session.splitName ||
      (session.programName?.includes('•')
        ? session.programName.split('•').slice(1).join('•').trim()
        : session.programName);
    const lastRecordedWeight = storage.getLastPerformedWeight(
      newExerciseName,
      session.clientId,
      undefined,
      session.programId,
      currentSplitForLookup,
      session.splitId
    );
    const lastRecordedReps = storage.getLastPerformedReps(
      newExerciseName,
      session.clientId,
      undefined,
      undefined,
      session.programId,
      currentSplitForLookup,
      session.splitId
    );

    const resetSets: ExecutionSet[] = currentEx.sets.map((s, idx) => {
      const setHistoryWeight = storage.getLastPerformedWeight(
        newExerciseName,
        session.clientId,
        idx,
        session.programId,
        currentSplitForLookup,
        session.splitId
      );
      const setWeight = setHistoryWeight ?? lastRecordedWeight ?? null;
      const setHistoryReps = storage.getLastPerformedReps(
        newExerciseName,
        session.clientId,
        idx,
        undefined,
        session.programId,
        currentSplitForLookup,
        session.splitId
      );
      const setReps = setHistoryReps ?? lastRecordedReps ?? s.targetReps;

      const resetSubSets: ExecutionSubSet[] = (s.subSets || []).map((sub, subIdx) => {
        const subHistoryReps = storage.getLastPerformedReps(
          newExerciseName,
          session.clientId,
          idx,
          subIdx,
          session.programId,
          currentSplitForLookup,
          session.splitId
        );
        return {
          ...sub,
          completedReps: subHistoryReps ?? sub.targetReps,
          weightKg: setWeight,
          completed: false,
        };
      });

      return {
        ...s,
        completedReps: setReps,
        weightKg: setWeight,
        pse: null,
        completed: false,
        completedAt: undefined,
        subSets: resetSubSets,
      };
    });

    const newMeta = findExerciseMetadata(newExerciseName);
    const updatedExercises = [...session.exercises];
    updatedExercises[exerciseIndex] = {
      ...currentEx,
      exerciseName: newExerciseName,
      substituteExerciseName: newSubstituteName,
      originalExerciseName: currentEx.originalExerciseName || currentEx.exerciseName,
      isUsingSubstitute: newIsUsingSubstitute,
      exerciseComment: '',
      sets: resetSets,
      primaryMuscles: newMeta?.primaryMuscles,
      secondaryMuscles: newMeta?.secondaryMuscles,
      equipment: newMeta?.equipment,
      level: newMeta?.level,
      mechanic: newMeta?.mechanic,
      force: newMeta?.force,
      category: newMeta?.category,
      instructions: newMeta?.instructions,
      images: newMeta?.images,
    };

    const updatedSession = {
      ...session,
      exercises: updatedExercises,
    };

    setSession(updatedSession);
    sounds.playTickSound();
    vibration.mediumPulse();
    setSwapConfirmModal(null);
  };

  const handleToggleExerciseExpand = (exId: string) => {
    setExpandedExerciseIds((prev) => ({
      ...prev,
      [exId]: !prev[exId],
    }));
  };

  // 1.3: Concluir e Recolher - Salva snapshot das séries do exercício e recolhe
  const handleFinishAndCollapseExercise = (exIndex: number) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    const ex = session.exercises[exIndex];
    if (!ex) return;

    if (ex.exerciseComment && ex.exerciseComment.trim()) {
      storage.saveExerciseComment(session.clientId, ex.exerciseName, ex.exerciseComment);
    }

    // Marca todas as séries como concluídas se ainda não estavam
    const updatedSets = ex.sets.map((s) => ({
      ...s,
      completed: true,
    }));

    const updatedExercises = [...session.exercises];
    updatedExercises[exIndex] = {
      ...ex,
      sets: updatedSets,
    };

    const updatedSession = {
      ...session,
      exercises: updatedExercises,
    };

    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);

    // Grava localmente o snapshot para o histórico de evolução de cada série (sincronização com Firestore ocorre ao concluir o treino)
    storage.recordExerciseFinishedOnCollapse(
      session.clientId,
      ex.exerciseName,
      updatedSets
    );

    // Recolhe o exercício
    setExpandedExerciseIds((prev) => ({
      ...prev,
      [ex.exerciseId]: false,
    }));

    // Toast de confirmação para o treinador
    setExerciseFinishedToast(
      `Exercício "${ex.exerciseName}" concluído! Séries salvas no histórico de evolução.`
    );
    setTimeout(() => {
      setExerciseFinishedToast(null);
    }, 3500);
  };

  const handleUpdateExerciseComment = (exIndex: number, comment: string) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    const updatedExercises = [...session.exercises];
    updatedExercises[exIndex] = {
      ...updatedExercises[exIndex],
      exerciseComment: comment,
    };
    const updatedSession = {
      ...session,
      exercises: updatedExercises,
    };
    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
  };

  // Conclui o exercício atual, salva o snapshot e avança para o próximo exercício na página dedicada
  const handleFinishAndAdvanceExercise = (exIndex: number) => {
    if (!requireWorkoutStarted()) return;
    setTimerOpen(false);
    handleFinishAndCollapseExercise(exIndex);
    if (session && exIndex < session.exercises.length - 1) {
      setFocusedExerciseId(session.exercises[exIndex + 1].exerciseId);
    } else {
      setFocusedExerciseId(null);
    }
  };

  const handleExpandAllExercises = () => {
    if (!session) return;
    const allExp: Record<string, boolean> = {};
    session.exercises.forEach((ex) => {
      allExp[ex.exerciseId] = true;
    });
    setExpandedExerciseIds(allExp);
  };

  const handleCollapseAllExercises = () => {
    setExpandedExerciseIds({});
  };

  const startNewSession = useCallback(
    (prog: WorkoutProgram, split?: WorkoutSplit) => {
      persistStartNewSession(prog, split);
      setIsWorkoutExpanded(true);
      setExpandedExerciseIds({}); // Initially collapsed when new session starts
    },
    [persistStartNewSession]
  );

  // Switch student handler: Always stays on Step 1 ('programas') to display vertical program cards
  const handleSelectClient = (clientId: string) => {
    setSelectedClientId(clientId);
    const clientWorkouts = workouts.filter((w) => w.clientId === clientId);
    if (clientWorkouts.length > 0) {
      setSelectedProgram(clientWorkouts[0]);
    } else {
      setSelectedProgram(null);
    }
    // Return to programs list when switching student
    setCurrentStep('programas');
  };

  // Switch workout program handler / Open splits (Etapa 1 -> Etapa 2)
  const handleOpenProgramSplits = (prog: WorkoutProgram) => {
    setSelectedProgram(prog);
    onSelectWorkout(prog);
    setCurrentStep('selecao-treino');
  };

  // Switch specific split/treino da semana and load execution page (Etapa 2 -> Etapa 3)
  const handleStartSplitExecution = (prog: WorkoutProgram, split: WorkoutSplit) => {
    setSelectedProgram(prog);
    const newSession = buildSession(prog, split);
    // Explicitly guarantee timer starts at 00:00 awaiting tap on Iniciar Treino
    newSession.isStarted = false;
    newSession.isPaused = false;
    newSession.elapsedSeconds = 0;

    setSession(newSession);
    setIsWorkoutExpanded(true);
    setExpandedExerciseIds({});
    setCurrentStep('execucao');
  };

  const isSessionStarted = !!session?.isStarted;
  const isSessionPaused = false; // O cronômetro corre continuamente até concluir e finalizar o treino
  const hasActiveSession = !!session;

  // Session elapsed timer ticker - usa timestamp real (startTime) para continuar contando mesmo com app minimizado ou fechado no mobile/tablet
  useEffect(() => {
    if (!hasActiveSession || !isSessionStarted || isFinishedModalOpen) return;

    const syncElapsedFromClock = () => {
      setSession((prev) => {
        if (!prev || !prev.isStarted) return prev;
        const startMs = prev.startTime ? Date.parse(prev.startTime) : NaN;
        let nextElapsed = prev.elapsedSeconds + 1;

        if (!isNaN(startMs)) {
          const diffSeconds = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
          nextElapsed = Math.max(prev.elapsedSeconds || 0, diffSeconds);
        }

        if (nextElapsed === prev.elapsedSeconds && !prev.isPaused) {
          return prev;
        }

        const updated: ActiveWorkoutSession = {
          ...prev,
          isPaused: false,
          elapsedSeconds: nextElapsed,
        };
        return updated;
      });
    };

    // Sincroniza imediatamente ao montar ou retomar
    syncElapsedFromClock();

    const interval = setInterval(syncElapsedFromClock, 1000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncElapsedFromClock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', syncElapsedFromClock);
    window.addEventListener('pageshow', syncElapsedFromClock);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', syncElapsedFromClock);
      window.removeEventListener('pageshow', syncElapsedFromClock);
    };
  }, [hasActiveSession, isSessionStarted, isFinishedModalOpen, setSession]);

  // Toggle set check status
  const handleToggleSetCheck = (exIndex: number, setIndex: number) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;

    const currentEx = session.exercises[exIndex];
    const currentSet = currentEx.sets[setIndex];
    const willBeCompleted = !currentSet.completed;

    const updatedExercises = [...session.exercises];
    const updatedSets = [...currentEx.sets];

    updatedSets[setIndex] = {
      ...currentSet,
      completed: willBeCompleted,
      completedAt: willBeCompleted ? new Date().toISOString() : undefined,
    };

    updatedExercises[exIndex] = {
      ...currentEx,
      sets: updatedSets,
    };

    const updatedSession = {
      ...session,
      exercises: updatedExercises,
    };

    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);

    if (willBeCompleted) {
      sounds.playSetCompletedSound();
      vibration.setCompleted();

      // Automatically trigger integrated countdown timer
      const restTime = currentEx.restSeconds || 60;
      setTimerSeconds(restTime);
      setTimerExerciseName(currentEx.exerciseName);
      setTimerSetNumber(currentSet.setNumber);
      setTimerOpen(true);

      // Record exercise history immediately to LocalStorage se houver carga válida
      if (currentSet.weightKg != null && currentSet.weightKg > 0) {
        storage.recordExerciseHistory(
          currentEx.exerciseName,
          currentSet.weightKg,
          currentSet.completedReps,
          updatedSets.filter((s) => s.completed).length,
          session.clientId
        );
      }
    } else {
      sounds.playTickSound();
      vibration.setUnmarked();
    }
  };

  // Weight adjustment (+ and - with huge touch buttons for gym floor)
  const adjustWeight = (
    exIndex: number,
    setIndex: number,
    delta: number,
    applyToSubsequent = false
  ) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    sounds.playTickSound();

    const currentEx = session.exercises[exIndex];
    const updatedSets = [...currentEx.sets];
    const currentWeight = updatedSets[setIndex].weightKg ?? 0;
    const newWeight = Math.max(0, parseFloat((currentWeight + delta).toFixed(1)));

    updatedSets[setIndex] = {
      ...updatedSets[setIndex],
      weightKg: newWeight,
    };

    if (applyToSubsequent) {
      for (let i = setIndex + 1; i < updatedSets.length; i++) {
        if (!updatedSets[i].completed) {
          updatedSets[i].weightKg = newWeight;
        }
      }
    }

    const updatedExercises = [...session.exercises];
    updatedExercises[exIndex] = {
      ...currentEx,
      sets: updatedSets,
    };

    const updatedSession = {
      ...session,
      exercises: updatedExercises,
    };

    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
  };

  // Direct weight input change (allows null for empty / sem numeração)
  const setWeightDirect = (exIndex: number, setIndex: number, value: number | null) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    const currentEx = session.exercises[exIndex];
    const updatedSets = [...currentEx.sets];
    updatedSets[setIndex] = {
      ...updatedSets[setIndex],
      weightKg: value != null ? Math.max(0, value) : null,
    };

    const updatedExercises = [...session.exercises];
    updatedExercises[exIndex] = {
      ...currentEx,
      sets: updatedSets,
    };

    const updatedSession = {
      ...session,
      exercises: updatedExercises,
    };

    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
  };

  // Helper to copy weight of set 1 to all subsequent sets of the exercise
  const handleCopyFirstSetWeightToAll = (exIndex: number) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    const ex = session.exercises[exIndex];
    if (!ex || ex.sets.length <= 1) return;
    const firstWeight = ex.sets[0].weightKg;
    if (firstWeight == null) return;

    sounds.playTickSound();
    const updatedSets = ex.sets.map((s, idx) =>
      idx === 0 ? s : { ...s, weightKg: firstWeight }
    );
    const updatedExercises = [...session.exercises];
    updatedExercises[exIndex] = { ...ex, sets: updatedSets };
    const updatedSession = { ...session, exercises: updatedExercises };
    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
  };

  // Reps adjustment (+ and - touch)
  const adjustReps = (exIndex: number, setIndex: number, delta: number) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    sounds.playTickSound();

    const currentEx = session.exercises[exIndex];
    const updatedSets = [...currentEx.sets];
    const newReps = Math.max(1, updatedSets[setIndex].completedReps + delta);

    updatedSets[setIndex] = {
      ...updatedSets[setIndex],
      completedReps: newReps,
    };

    const updatedExercises = [...session.exercises];
    updatedExercises[exIndex] = {
      ...currentEx,
      sets: updatedSets,
    };

    const updatedSession = {
      ...session,
      exercises: updatedExercises,
    };

    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
  };

  // Toggle subsérie check status
  const handleToggleSubSetCheck = (
    exIndex: number,
    setIndex: number,
    subIndex: number
  ) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    const currentEx = session.exercises[exIndex];
    const currentSet = currentEx?.sets[setIndex];
    if (!currentSet || !currentSet.subSets || !currentSet.subSets[subIndex]) return;

    const sub = currentSet.subSets[subIndex];
    const willBeCompleted = !sub.completed;

    if (willBeCompleted) {
      sounds.playSetCompletedSound();
      vibration.setCompleted();
    } else {
      sounds.playTickSound();
      vibration.setUnmarked();
    }

    const updatedSubSets = currentSet.subSets.map((s, idx) =>
      idx === subIndex ? { ...s, completed: willBeCompleted } : s
    );

    const updatedSets = currentEx.sets.map((s, idx) =>
      idx === setIndex ? { ...s, subSets: updatedSubSets } : s
    );

    const updatedExercises = session.exercises.map((ex, idx) =>
      idx === exIndex ? { ...ex, sets: updatedSets } : ex
    );

    const updatedSession = { ...session, exercises: updatedExercises };
    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
  };

  // Adjust subsérie reps
  const handleAdjustSubSetReps = (
    exIndex: number,
    setIndex: number,
    subIndex: number,
    delta: number
  ) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    sounds.playTickSound();

    const currentEx = session.exercises[exIndex];
    const currentSet = currentEx?.sets[setIndex];
    if (!currentSet || !currentSet.subSets || !currentSet.subSets[subIndex]) return;

    const updatedSubSets = currentSet.subSets.map((s, idx) =>
      idx === subIndex
        ? { ...s, completedReps: Math.max(1, s.completedReps + delta) }
        : s
    );

    const updatedSets = currentEx.sets.map((s, idx) =>
      idx === setIndex ? { ...s, subSets: updatedSubSets } : s
    );

    const updatedExercises = session.exercises.map((ex, idx) =>
      idx === exIndex ? { ...ex, sets: updatedSets } : ex
    );

    const updatedSession = { ...session, exercises: updatedExercises };
    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
  };

  // Adjust subsérie weight
  const handleAdjustSubSetWeight = (
    exIndex: number,
    setIndex: number,
    subIndex: number,
    delta: number
  ) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    sounds.playTickSound();

    const currentEx = session.exercises[exIndex];
    const currentSet = currentEx?.sets[setIndex];
    if (!currentSet || !currentSet.subSets || !currentSet.subSets[subIndex]) return;

    const updatedSubSets = currentSet.subSets.map((s, idx) =>
      idx === subIndex
        ? { ...s, weightKg: Math.max(0, parseFloat(((s.weightKg || 0) + delta).toFixed(1))) }
        : s
    );

    const updatedSets = currentEx.sets.map((s, idx) =>
      idx === setIndex ? { ...s, subSets: updatedSubSets } : s
    );

    const updatedExercises = session.exercises.map((ex, idx) =>
      idx === exIndex ? { ...ex, sets: updatedSets } : ex
    );

    const updatedSession = { ...session, exercises: updatedExercises };
    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
  };

  // Direct subsérie weight change (allows null for empty / sem numeração)
  const handleSetSubSetWeightDirect = (
    exIndex: number,
    setIndex: number,
    subIndex: number,
    val: number | null
  ) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    const currentEx = session.exercises[exIndex];
    const currentSet = currentEx?.sets[setIndex];
    if (!currentSet || !currentSet.subSets || !currentSet.subSets[subIndex]) return;

    const updatedSubSets = currentSet.subSets.map((s, idx) =>
      idx === subIndex
        ? { ...s, weightKg: val != null ? Math.max(0, val) : null }
        : s
    );

    const updatedSets = currentEx.sets.map((s, idx) =>
      idx === setIndex ? { ...s, subSets: updatedSubSets } : s
    );

    const updatedExercises = session.exercises.map((ex, idx) =>
      idx === exIndex ? { ...ex, sets: updatedSets } : ex
    );

    const updatedSession = { ...session, exercises: updatedExercises };
    setSession(updatedSession);
    storage.saveActiveSession(updatedSession);
  };

  // Workout Notes & Feedback Handler
  const handleUpdateTrainerNotes = (notes: string) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;
    const updated: ActiveWorkoutSession = {
      ...session,
      trainerNotes: notes,
    };
    setSession(updated);
    storage.saveActiveSession(updated);
  };

  // Start Workout Session (starts continuous timer and unlocks editing)
  const handleStartWorkout = () => {
    if (!session) return;
    sounds.playTickSound();
    vibration.mediumPulse();
    const baseStartTime =
      session.elapsedSeconds && session.elapsedSeconds > 0
        ? new Date(Date.now() - session.elapsedSeconds * 1000).toISOString()
        : new Date().toISOString();
    const updated: ActiveWorkoutSession = {
      ...session,
      isStarted: true,
      isPaused: false,
      startTime: baseStartTime,
    };
    setSession(updated);
  };

  // Finish Workout Session (stops timer immediately and saves completed workout)
  const handleFinishWorkout = (finalExerciseIndex?: number) => {
    if (!session) return;
    if (!requireWorkoutStarted()) return;

    // 1. Interrompe imediatamente o cronômetro de descanso e fecha qualquer visualização focada
    setTimerOpen(false);
    setFocusedExerciseId(null);

    // 2. Congela o tempo exato do treino no instante do clique
    const startMs = session.startTime ? Date.parse(session.startTime) : NaN;
    const nowMs = new Date().getTime();
    const finalElapsedSeconds =
      session.isStarted && !isNaN(startMs)
        ? Math.max(session.elapsedSeconds || 0, Math.floor((nowMs - startMs) / 1000))
        : session.elapsedSeconds || 0;

    // 3. Consolida séries e snapshots de evolução sem regravar activeSession com isStarted: true
    const consolidatedExercises = session.exercises.map((ex, idx) => {
      const sets =
        typeof finalExerciseIndex === 'number' && idx === finalExerciseIndex
          ? ex.sets.map((s) => ({ ...s, completed: true }))
          : ex.sets;

      if (ex.exerciseComment && ex.exerciseComment.trim()) {
        storage.saveExerciseComment(session.clientId, ex.exerciseName, ex.exerciseComment);
      }

      if (
        (typeof finalExerciseIndex === 'number' && idx === finalExerciseIndex) ||
        sets.some((s) => s.completed)
      ) {
        storage.recordExerciseFinishedOnCollapse(
          session.clientId,
          ex.exerciseName,
          sets
        );
      }

      return {
        ...ex,
        sets,
      };
    });

    // 4. Encerra imediatamente a sessão ativa na memória, localStorage e Firestore para interromper o cronômetro
    clearActiveSession();

    let totalVolumeKg = 0;
    let completedSetsCount = 0;
    let totalSetsCount = 0;

    consolidatedExercises.forEach((ex) => {
      ex.sets.forEach((s) => {
        totalSetsCount++;
        if (s.completed) {
          completedSetsCount++;
          if (s.weightKg != null && s.weightKg > 0) {
            totalVolumeKg += s.weightKg * s.completedReps;
          }
          if (s.subSets && s.subSets.length > 0) {
            s.subSets.forEach((sub) => {
              if (sub.completed && sub.weightKg != null && sub.weightKg > 0) {
                totalVolumeKg += sub.weightKg * sub.completedReps;
              }
            });
          }
        }
      });
    });

    const mins = Math.floor(finalElapsedSeconds / 60);
    const secs = finalElapsedSeconds % 60;
    const durationStr = `${mins}m ${secs}s`;

    const now = new Date();
    const dateFormatted = `${String(now.getDate()).padStart(2, '0')}/${String(
      now.getMonth() + 1
    ).padStart(2, '0')}/${now.getFullYear()}`;
    const timeFormatted = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    const roundedTotalVolumeKg = Number(totalVolumeKg.toFixed(1));
    const rawSessionName = (session.programName || '').trim();
    const parsedFromSession = rawSessionName.includes('•')
      ? rawSessionName.split('•')
      : null;
    const rawProgramPart = parsedFromSession ? parsedFromSession[0].trim() : rawSessionName;
    const rawSplitPart = parsedFromSession
      ? parsedFromSession.slice(1).join('•').trim()
      : '';

    let cleanProgramName = rawProgramPart || 'Programa de Treino';
    let splitName = (session.splitName || rawSplitPart || '').trim();
    let resolvedSplitId = session.splitId;

    const matchedProg =
      workouts.find((w) => w.id === session.programId) ||
      (activeWorkout?.id === session.programId ? activeWorkout : undefined);

    if (matchedProg) {
      if (matchedProg.splits && matchedProg.splits.length > 0) {
        const candidates = [splitName, rawSplitPart, rawSessionName]
          .map((c) => c.trim().toLowerCase())
          .filter((c) => c && c !== 'treino realizado');

        const matchedSplit =
          (resolvedSplitId
            ? matchedProg.splits.find((sp) => sp.id === resolvedSplitId)
            : undefined) ||
          matchedProg.splits.find((sp) =>
            candidates.includes(sp.name.trim().toLowerCase())
          ) ||
          (matchedProg.splits.length === 1 && !splitName
            ? matchedProg.splits[0]
            : undefined);

        if (matchedSplit) {
          resolvedSplitId = matchedSplit.id;
          splitName = matchedSplit.name.trim();
          cleanProgramName = matchedProg.name.trim();
        } else if (
          matchedProg.name &&
          rawSessionName.toLowerCase() !== matchedProg.name.trim().toLowerCase() &&
          !splitName
        ) {
          splitName = rawSessionName;
          cleanProgramName = matchedProg.name.trim();
        } else if (matchedProg.name && !parsedFromSession) {
          cleanProgramName = matchedProg.name.trim();
        }
      } else if (matchedProg.name) {
        cleanProgramName = matchedProg.name.trim();
      }
    }

    if (!splitName) {
      splitName = 'Treino Realizado';
    }

    const formatRecordLabel = (prog?: string, split?: string) => {
      const p = (prog || '').trim();
      const s = (split || '').trim();
      if (p && s && s.toLowerCase() !== 'treino realizado' && p.toLowerCase() !== s.toLowerCase()) {
        return `${p} • ${s}`;
      }
      return s || p || 'Treino Anterior';
    };

    const completedExercises: CompletedExerciseRecord[] = consolidatedExercises.map((ex) => ({
      exerciseId: ex.exerciseId,
      name: ex.exerciseName,
      muscleGroup: ex.muscleGroup,
      method: ex.method,
      observations: ex.observations,
      sets: ex.sets.map((s) => ({
        setNumber: s.setNumber,
        completedReps: s.completedReps,
        weightKg: s.weightKg,
        repZone: s.repZone,
        completed: s.completed,
        method: s.method,
        pse: s.pse ?? null,
        subSets: (s.subSets || []).map((sub) => ({
          subSetNumber: sub.subSetNumber,
          completedReps: sub.completedReps,
          weightKg: sub.weightKg,
          repZone: sub.repZone,
          completed: sub.completed,
          note: sub.note,
        })),
      })),
    }));

    const newRecord: CompletedWorkoutRecord = {
      id: `hist-${crypto.randomUUID()}`,
      clientId: session.clientId,
      clientName: session.clientName,
      programId: session.programId,
      programName: cleanProgramName,
      splitId: resolvedSplitId,
      splitName: splitName,
      date: dateFormatted,
      time: timeFormatted,
      completedAt: now.toISOString(),
      durationSeconds: finalElapsedSeconds,
      durationFormatted: durationStr,
      totalVolumeKg: roundedTotalVolumeKg,
      exercises: completedExercises,
      trainerNotes: session.trainerNotes || '',
    };

    const feedbackAnalysis = storage.generateWorkoutFeedbackReport(newRecord);

    storage.saveCompletedWorkout(newRecord);
    cloudSync.syncCompletedWorkout(newRecord);

    const dateIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    setWorkoutSummary({
      totalVolumeKg: roundedTotalVolumeKg,
      completedSets: completedSetsCount,
      totalSets: totalSetsCount,
      durationStr,
      trainerNotes: session.trainerNotes || '',
      clientId: session.clientId,
      clientName: session.clientName,
      programName: cleanProgramName,
      workoutName: splitName || cleanProgramName,
      dateFormatted,
      dateIso,
      timeFormatted,
      completedRecord: newRecord,
      canGenerateReport: feedbackAnalysis.canGenerate,
      feedbackReport: feedbackAnalysis.report,
      previousRecordDate: feedbackAnalysis.previousRecord?.date,
      previousRecordName: feedbackAnalysis.previousRecord
        ? formatRecordLabel(
            feedbackAnalysis.previousRecord.programName,
            feedbackAnalysis.previousRecord.splitName
          )
        : undefined,
    });
    setRegisterInAgendaConfirmed(true);
    setIsReportViewOpen(false);
    setNextWorkoutGoalText('');

    // Prepara o estado base para a seleção geral de alunos (ou lista de programas do aluno logado) enquanto o modal de celebração é exibido
    setSelectedProgram(null);
    setSelectedClientId(lockedClientId || '');
    setExpandedExerciseIds({});
    setCurrentStep(lockedClientId ? 'programas' : 'selecao-aluno');
    setIsFinishedModalOpen(true);

    try {
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.6 },
        colors: ['#10b981', '#38bdf8', '#fbbf24', '#ffffff'],
      });
    } catch {}
  };

  const handleGenerateFeedbackReport = () => {
    if (!workoutSummary || !workoutSummary.canGenerateReport || !workoutSummary.feedbackReport) {
      return;
    }
    sounds.playTickSound();
    vibration.lightTap();
    setIsReportViewOpen(true);

    if (workoutSummary.completedRecord) {
      const updatedReport: WorkoutFeedbackReport = {
        ...workoutSummary.feedbackReport,
        nextWorkoutGoal: nextWorkoutGoalText.trim(),
      };
      const updatedRecord: CompletedWorkoutRecord = {
        ...workoutSummary.completedRecord,
        feedbackReport: updatedReport,
        nextWorkoutGoal: nextWorkoutGoalText.trim() || workoutSummary.completedRecord.nextWorkoutGoal,
      };
      storage.updateCompletedWorkout(updatedRecord);
      cloudSync.syncCompletedWorkout(updatedRecord);
      setWorkoutSummary({
        ...workoutSummary,
        completedRecord: updatedRecord,
        feedbackReport: updatedReport,
      });
    }
  };

  // Confirmação final do treino realizado e atualização do status na agenda
  const handleConfirmFinishWorkout = () => {
    if (!workoutSummary) {
      clearActiveSession();
      setFocusedExerciseId(null);
      setSelectedProgram(null);
      setSelectedClientId(lockedClientId || '');
      setExpandedExerciseIds({});
      setIsFinishedModalOpen(false);
      setCurrentStep(lockedClientId ? 'programas' : 'selecao-aluno');
      if (onFinishWorkout) onFinishWorkout();
      return;
    }

    // Salva o relatório (se gerado) e a descrição da próxima meta do treino no histórico apenas se houve adição/alteração
    if (workoutSummary.completedRecord) {
      const cleanGoal = nextWorkoutGoalText.trim();
      const hasGoalOrReportUpdate = Boolean(cleanGoal) || isReportViewOpen;
      if (hasGoalOrReportUpdate) {
        const updatedReport =
          isReportViewOpen && workoutSummary.feedbackReport
            ? {
                ...workoutSummary.feedbackReport,
                nextWorkoutGoal: cleanGoal,
              }
            : workoutSummary.completedRecord.feedbackReport;

        const updatedRecord: CompletedWorkoutRecord = {
          ...workoutSummary.completedRecord,
          nextWorkoutGoal: cleanGoal || workoutSummary.completedRecord.nextWorkoutGoal,
          feedbackReport: updatedReport,
        };

        storage.updateCompletedWorkout(updatedRecord);
        cloudSync.syncCompletedWorkout(updatedRecord);
      }
    }

    if (registerInAgendaConfirmed) {
      // 1. Invocar callback fornecido pelo container principal (app/page.tsx), que já atualiza o estado, localStorage e sincroniza o status 'realizado' no Firestore
      if (onConfirmWorkoutCompletedInAgenda) {
        onConfirmWorkoutCompletedInAgenda(
          workoutSummary.clientId,
          workoutSummary.clientName,
          workoutSummary.workoutName,
          workoutSummary.dateIso,
          workoutSummary.timeFormatted,
          workoutSummary.trainerNotes
        );
      } else {
        if (onRegisterWorkoutInAgenda) {
          onRegisterWorkoutInAgenda(
            workoutSummary.clientId,
            workoutSummary.clientName,
            workoutSummary.workoutName,
            workoutSummary.dateIso
          );
        }

        // 2. Fallback caso onConfirmWorkoutCompletedInAgenda não tenha sido passado
        try {
          const currentEvents = storage.getCalendarEvents();
          const existingIdx = currentEvents.findIndex(
            (e) => e.clientId === workoutSummary.clientId && e.date === workoutSummary.dateIso
          );

          let updatedEvents: CalendarEvent[];
          if (existingIdx >= 0) {
            const ex = currentEvents[existingIdx];
            const updated: CalendarEvent = {
              ...ex,
              status: 'realizado',
              title: ex.title || workoutSummary.workoutName,
              notes: workoutSummary.trainerNotes
                ? `${ex.notes ? ex.notes + ' • ' : ''}${workoutSummary.trainerNotes}`
                : ex.notes,
            };
            updatedEvents = [...currentEvents];
            updatedEvents[existingIdx] = updated;
            if (ex.status !== 'realizado') {
              cloudSync.syncCalendarEvent(updated);
            }
          } else {
            const [y, m, d] = workoutSummary.dateIso.split('-').map(Number);
            const dayOfWeek = new Date(y, m - 1, d).getDay();
            const recEvt = currentEvents.find(
              (e) =>
                e.clientId === workoutSummary.clientId &&
                e.recurringDays?.includes(dayOfWeek) &&
                workoutSummary.dateIso >= e.date &&
                (!e.recurringEndDate || workoutSummary.dateIso <= e.recurringEndDate)
            );

            const startH = workoutSummary.timeFormatted || '07:00';
            const endHourNum = (parseInt(startH.split(':')[0], 10) + 1) % 24;
            const endH = `${String(endHourNum).padStart(2, '0')}:${startH.split(':')[1] || '00'}`;

            const newEvt: CalendarEvent = {
              id: `evt-${crypto.randomUUID()}`,
              clientId: workoutSummary.clientId,
              clientName: workoutSummary.clientName,
              title: recEvt?.title || workoutSummary.workoutName || 'Treino Realizado',
              date: workoutSummary.dateIso,
              startTime: recEvt?.startTime || startH,
              endTime: recEvt?.endTime || endH,
              status: 'realizado',
              notes: workoutSummary.trainerNotes || 'Treino finalizado na Execução',
            };
            updatedEvents = [newEvt, ...currentEvents];
            cloudSync.syncCalendarEvent(newEvt);
          }

          storage.saveCalendarEvents(updatedEvents);

          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('ironcoach:calendar-updated', {
                detail: { clientId: workoutSummary.clientId, date: workoutSummary.dateIso },
              })
            );
          }
        } catch (err) {
          console.error('Erro ao atualizar status na agenda:', err);
        }
      }
    }

    clearActiveSession();
    setFocusedExerciseId(null);
    setSelectedProgram(null);
    setSelectedClientId(lockedClientId || '');
    setExpandedExerciseIds({});
    setIsFinishedModalOpen(false);
    setCurrentStep(lockedClientId ? 'programas' : 'selecao-aluno');
    if (onFinishWorkout) onFinishWorkout();
  };

  // Current selected client details
  const selectedClient = clients.find((c) => c.id === selectedClientId) || clients[0];
  const studentWorkouts = workouts.filter((w) => w.clientId === selectedClientId);

  const calculateIMC = (w: number, h: number) => {
    if (!w || !h) return null;
    const hM = h / 100;
    return (w / (hM * hM)).toFixed(1);
  };

  const studentIMC = selectedClient ? calculateIMC(selectedClient.weight, selectedClient.height) : null;

  const formatElapsed = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const remainder = sec % 60;
    return `${mins < 10 ? '0' : ''}${mins}:${remainder < 10 ? '0' : ''}${remainder}`;
  };

  const focusedExerciseIndex = session
    ? session.exercises.findIndex((e) => e.exerciseId === focusedExerciseId)
    : -1;
  const focusedExercise =
    session && focusedExerciseIndex >= 0 ? session.exercises[focusedExerciseIndex] : null;

  return (
    <div className={`space-y-4 ${timerOpen ? 'pb-64' : 'pb-36'}`}>
      <AnimatePresence mode="wait">
        {/* ETAPA 0: SELEÇÃO DE ALUNO (OBRIGATÓRIA AO ENTRAR NA ABA SE SEM TREINO ATIVO) */}
        {currentStep === 'selecao-aluno' && (
          <motion.div
            key="step-selecao-aluno"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            {/* Banner se houver treino ativo */}
            {session && session.isStarted && (
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 ">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-slate-800">
                    <Flame className="w-5 h-5 animate-pulse" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-emerald-300 block">
                      Treino em Andamento: {session.programName}
                    </span>
                    <span className="text-[11px] text-slate-300 font-mono">
                      Aluno: {session.clientName} • Tempo: {formatElapsed(session.elapsedSeconds)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentStep('execucao')}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs  active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-slate-950" />
                  <span>Retomar Treino Ativo</span>
                </button>
              </div>
            )}

            {/* Cabeçalho da Seleção de Aluno */}
            <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800  space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-slate-800">
                      <User className="w-5 h-5" />
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-white">
                      Selecione um Aluno para Iniciar
                    </h3>
                  </div>
                  <p className="text-xs text-slate-400">
                    Escolha o aluno abaixo para visualizar seus programas de treino e iniciar a sessão.
                  </p>
                </div>

                <span className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 self-start sm:self-auto">
                  {clients.length} aluno{clients.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            {/* Lista de Alunos */}
            {clients.length === 0 ? (
              <div className="p-8 sm:p-12 text-center rounded-3xl bg-slate-900 border border-slate-800 space-y-4 my-2 ">
                <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto border border-slate-800">
                  <User className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-lg font-black text-white">
                    Nenhum aluno cadastrado no momento
                  </h3>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    Para prescrever fichas e executar treinos em tempo real, cadastre seu primeiro aluno no sistema.
                  </p>
                </div>
                {onNavigateToClients && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={onNavigateToClients}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs   active:scale-95 transition cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>Cadastrar Primeiro Aluno</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {clients.map((client) => {
                  const clientWorkouts = workouts.filter((w) => w.clientId === client.id);
                  const imcVal = calculateIMC(client.weight, client.height);

                  return (
                    <div
                      key={client.id}
                      onClick={() => handleSelectClient(client.id)}
                      className="p-4 sm:p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700  cursor-pointer transition-all duration-200 group active:scale-[0.99] space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white font-black text-base flex items-center justify-center  shrink-0">
                            {client.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-sm sm:text-base font-black text-white group-hover:text-emerald-300 transition truncate">
                              {client.name}
                            </h4>
                            <p className="text-xs text-slate-400 truncate">
                              Plano: <strong className="text-slate-200">{client.contractType}</strong>
                            </p>
                          </div>
                        </div>

                        <span className="px-2.5 py-1 rounded-xl bg-slate-800/80 border border-slate-700 text-[11px] font-bold text-emerald-400 shrink-0">
                          {clientWorkouts.length} programa{clientWorkouts.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 pt-1 border-t border-slate-800 text-[11px] text-slate-400 flex-wrap">
                        {client.weight > 0 && (
                          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800">
                            Peso: <strong className="text-white">{client.weight} kg</strong>
                          </span>
                        )}
                        {client.height > 0 && (
                          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800">
                            Altura: <strong className="text-white">{client.height} cm</strong>
                          </span>
                        )}
                        {imcVal && (
                          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800">
                            IMC: <strong className="text-emerald-400">{imcVal}</strong>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-slate-400 group-hover:text-emerald-300 font-semibold transition">
                          Selecionar Aluno ➔
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}

        {/* ETAPA 1: PROGRAMAS DE TREINO (LISTA VERTICAL COMPLETA) */}
        {currentStep === 'programas' && (
          <motion.div
            key="step-programas"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            {/* Top Bar com Botão Trocar Aluno (ou Banner do Aluno quando no Perfil Aluno) */}
            <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-slate-900 border border-slate-800 ">
              {!isStudentView && !lockedClientId ? (
                <button
                  type="button"
                  onClick={() => setCurrentStep('selecao-aluno')}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-2 border border-slate-700 active:scale-95 transition cursor-pointer"
                  title="Voltar para a seleção de alunos"
                >
                  <ArrowLeft className="w-4 h-4 text-emerald-400" />
                  <span>Trocar Aluno</span>
                </button>
              ) : (
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-slate-800 text-emerald-400 flex items-center justify-center shrink-0">
                    <Dumbbell className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-sm sm:text-base font-black text-white block truncate">
                      Meus Treinos Prescritos
                    </span>
                    <span className="text-xs text-slate-400 block truncate">
                      Escolha sua divisão do dia para visualizar ou executar as séries
                    </span>
                  </div>
                </div>
              )}

              <div className="text-right min-w-0 shrink-0">
                <span className="text-[10px] text-slate-400 font-bold tracking-wider block truncate">
                  {isStudentView ? 'Meu Perfil' : 'Aluno Selecionado'}
                </span>
                <span className="text-xs sm:text-sm font-black text-emerald-400 block truncate">
                  {selectedClient?.name || 'Aluno'}
                </span>
              </div>
            </div>

            {/* Banner de Treino em Andamento se houver sessão ativa iniciada */}
            {session && session.isStarted && (
              <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 ">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-slate-800">
                    <Flame className="w-5 h-5 animate-pulse" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-emerald-300 block">
                      Treino em Andamento: {session.programName}
                    </span>
                    <span className="text-[11px] text-slate-300 font-mono">
                      Aluno: {session.clientName} • Tempo: {formatElapsed(session.elapsedSeconds)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentStep('execucao')}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs  active:scale-95 transition flex items-center justify-center gap-2"
                >
                  <Play className="w-3.5 h-3.5 fill-slate-950" />
                  <span>Continuar Treino Ativo</span>
                </button>
              </div>
            )}

            {/* Cabeçalho da Lista Vertical de Programas */}
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Dumbbell className="w-4 h-4 text-emerald-400" />
                <h3 className="text-xs font-black text-slate-200 tracking-wider">
                  {isStudentView
                    ? `Minhas Fichas e Programas (${studentWorkouts.length})`
                    : `Programas de Treino do Aluno (${studentWorkouts.length})`}
                </h3>
              </div>

              {!isStudentView && onNavigateToCreateWorkout && (
                <button
                  type="button"
                  onClick={() => onNavigateToCreateWorkout(selectedClientId)}
                  className="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1.5 active:scale-95 bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-800 transition"
                >
                  <FilePlus className="w-3.5 h-3.5" />
                  <span>Prescrever Novo</span>
                </button>
              )}
            </div>

            {/* Se o aluno não tiver programas prescritos */}
            {studentWorkouts.length === 0 ? (
              <div className="p-8 text-center rounded-3xl bg-slate-900 border border-slate-800 space-y-4 my-2">
                <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-400 flex items-center justify-center mx-auto border border-slate-800">
                  <Dumbbell className="w-7 h-7" />
                </div>

                <div className="space-y-1">
                  <h3 className="text-lg font-black text-white">
                    {isStudentView
                      ? 'Nenhum Programa de Treino Disponível Ainda'
                      : `Nenhum Programa Prescrito para ${selectedClient?.name || 'este Aluno'}`}
                  </h3>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    {isStudentView
                      ? 'Seu treinador ainda não liberou uma ficha de treino para o seu perfil. Assim que o treino for prescrito, ele aparecerá automaticamente aqui.'
                      : 'Use o Gerador de Treino Automático com periodização personalizada ou monte uma ficha completa em “Criar Treino” no perfil do cliente.'}
                  </p>
                </div>

                {!isStudentView && (
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsAutoGeneratorModalOpen(true)}
                      className="w-full sm:w-auto px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs  active:scale-95 transition flex items-center justify-center gap-2"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Gerador de Treino Automático</span>
                    </button>

                    {onNavigateToCreateWorkout && (
                      <button
                        onClick={() => onNavigateToCreateWorkout(selectedClientId)}
                        className="w-full sm:w-auto px-5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs border border-slate-700 active:scale-95 transition flex items-center justify-center gap-2"
                      >
                        <FilePlus className="w-4 h-4 text-cyan-400" />
                        <span>Montar Ficha Completa na Seção &ldquo;Criar Treino&rdquo;</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* CARDS VERTICAIS DOS PROGRAMAS DE TREINO (RESPONSIVO FLUIDO) */
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {studentWorkouts.map((prog) => {
                  const splits =
                    prog.splits && prog.splits.length > 0
                      ? prog.splits
                      : [
                          {
                            id: prog.id,
                            name: prog.name,
                            weekDays: prog.weekDays || [],
                            exercises: prog.exercises || [],
                          },
                        ];
                  const splitsCount = splits.length;

                  return (
                    <div
                      key={prog.id}
                      onClick={() => handleOpenProgramSplits(prog)}
                      className="p-4 sm:p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700   cursor-pointer transition-all duration-200 group active:scale-[0.99] space-y-3.5"
                    >
                      {/* Top Row: Nome do programa e contagem de divisões */}
                      <div className="flex flex-col gap-2 border-b border-slate-800 pb-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                            <h3 className="text-base sm:text-lg font-black text-white group-hover:text-emerald-300 transition">
                              {prog.name}
                            </h3>
                          </div>
                          <p className="text-xs text-slate-400 flex items-center gap-1.5">
                            <Target className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>
                              Objetivo:{' '}
                              <strong className="text-slate-200">
                                {prog.goal || 'Hipertrofia e Condicionamento'}
                              </strong>
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center gap-2 self-start">
                          <span className="px-3 py-1 rounded-xl bg-slate-800/80 border border-slate-700 text-xs font-bold text-slate-200 whitespace-nowrap">
                            {splitsCount} {splitsCount === 1 ? 'Divisão' : 'Divisões'}
                          </span>
                        </div>
                      </div>

                      {/* Informações Obrigatórias: Dias dos Treinos e Vigência */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center shrink-0 border border-slate-800">
                            <CalendarIcon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">
                              Dias dos Treinos
                            </span>
                            <span className="font-bold text-white truncate block">
                              {formatProgramDays(prog)}
                            </span>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center shrink-0 border border-slate-800">
                            <Clock className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">
                              Vigência do Programa
                            </span>
                            <span className="font-bold text-slate-200 truncate block">
                              {formatVigencia(prog.startDate, prog.endDate)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Footer do Card com botão de ação */}
                      <div className="flex items-center justify-end pt-1">
                        <div className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 group-hover:bg-emerald-500 text-white font-bold text-xs shrink-0 transition">
                          <span>Ver Treinos deste Programa</span>
                          <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}

        {/* ETAPA 2: SELEÇÃO DO TREINO A SER EXECUTADO */}
        {currentStep === 'selecao-treino' && (
          <motion.div
            key="step-selecao-treino"
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            {/* Top Bar com Botão Voltar aos Programas */}
            <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-slate-900 border border-slate-800 ">
              <button
                type="button"
                onClick={() => setCurrentStep('programas')}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-2 border border-slate-700 active:scale-95 transition cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-emerald-400" />
                <span>Programas</span>
              </button>

              <div className="text-right min-w-0">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block truncate">
                  Aluno: {selectedClient?.name}
                </span>
                <span className="text-xs sm:text-sm font-black text-white block truncate">
                  {selectedProgram?.name || 'Programa de Treino'}
                </span>
              </div>
            </div>

            {/* Card Resumo do Programa Selecionado */}
            {selectedProgram && (
              <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-slate-300">
                      Objetivo:{' '}
                      <strong className="text-white">
                        {selectedProgram.goal || 'Hipertrofia e Condicionamento'}
                      </strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-400">
                    <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>
                      Vigência:{' '}
                      <strong className="text-slate-200">
                        {formatVigencia(selectedProgram.startDate, selectedProgram.endDate)}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Título da Seleção do Treino */}
            <div className="px-1 space-y-0.5">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                <span>Qual treino será executado hoje?</span>
              </h3>
              <p className="text-xs text-slate-400">
                Selecione a divisão/split para abrir o treino pronto com o cronômetro aguardando o início.
              </p>
            </div>

            {/* Lista de Splits / Treinos Disponíveis */}
            {(() => {
              if (!selectedProgram) {
                return (
                  <div className="p-6 text-center rounded-2xl bg-slate-900 border border-slate-800">
                    <p className="text-xs text-slate-400">Nenhum programa selecionado.</p>
                  </div>
                );
              }

              const splitsToDisplay: WorkoutSplit[] =
                selectedProgram.splits && selectedProgram.splits.length > 0
                  ? selectedProgram.splits
                  : [
                      {
                        id: selectedProgram.id,
                        name: selectedProgram.name,
                        weekDays: selectedProgram.weekDays || [],
                        exercises: selectedProgram.exercises || [],
                      },
                    ];

              return (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {splitsToDisplay.map((split) => {
                    const splitDays = (split.weekDays || [])
                      .map((d) => ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d])
                      .join(', ');
                    const exCount = split.exercises?.length || 0;

                    return (
                      <div
                        key={split.id}
                        onClick={() =>
                          handleStartSplitExecution(selectedProgram, split as WorkoutSplit)
                        }
                        className="p-3.5 sm:p-5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-slate-700  cursor-pointer transition-all duration-200 group active:scale-[0.99] space-y-3 overflow-hidden min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-cyan-400 animate-pulse shrink-0" />
                              <h4 className="text-sm sm:text-base font-black text-white group-hover:text-cyan-300 transition truncate">
                                {split.name}
                              </h4>
                            </div>
                            <p className="text-[11px] sm:text-xs text-cyan-400 font-semibold flex items-center gap-1.5 min-w-0">
                              <CalendarIcon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">
                                Dias recomendados: {splitDays || 'Dias flexíveis'}
                              </span>
                            </p>
                          </div>

                          <span className="px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg sm:rounded-xl bg-slate-800/90 border border-slate-700 text-[10px] sm:text-xs font-bold text-slate-200 shrink-0 whitespace-nowrap self-start leading-tight">
                            {exCount} exercício{exCount === 1 ? '' : 's'}
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between pt-1 gap-2">
                          <span className="text-[11px] text-slate-400 font-medium">
                            Toque para carregar o treino pronto com cronômetro.
                          </span>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStartSplitExecution(selectedProgram, split as WorkoutSplit);
                            }}
                            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs  flex items-center justify-center gap-2 group-hover:scale-105 transition cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-slate-950" />
                            <span>Selecionar este Treino</span>
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Resumo Rápido da Próxima Meta / Último Relatório antes de abrir o Split */}
                        {(() => {
                          if (isStudentView) return null;
                          const preAnalysis = storage.getPreWorkoutHistoryAnalysis(
                            selectedClientId,
                            split.name,
                            selectedProgram.name,
                            split.id
                          );
                          const latest = preAnalysis.latestRecord;
                          if (!latest) return null;

                          const lastGoal =
                            latest.nextWorkoutGoal ||
                            latest.feedbackReport?.nextWorkoutGoal ||
                            '';
                          const report = latest.feedbackReport;

                          if (!lastGoal && !report) return null;

                          return (
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreWorkoutHistoryModal({
                                  isOpen: true,
                                  clientId: selectedClientId,
                                  splitId: split.id,
                                  splitName: split.name,
                                  programName: selectedProgram.name,
                                  selectedRecordId: latest.id,
                                });
                              }}
                              className="mt-2 p-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 transition space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-black uppercase tracking-wider text-cyan-400 flex items-center gap-1">
                                  <Flag className="w-3 h-3" />
                                  <span>Análise Pré-Treino ({latest.date})</span>
                                </span>
                                <span className="text-[10px] font-bold text-cyan-300 underline">
                                  Ver Relatório
                                </span>
                              </div>
                              {lastGoal && (
                                <p className="text-xs text-slate-200 line-clamp-2">
                                  <strong className="text-amber-400">Próxima Meta:</strong>{' '}
                                  {lastGoal}
                                </p>
                              )}
                              {report && (
                                <div className="flex items-center gap-2 flex-wrap text-[10px] text-slate-300">
                                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                                    Carga:{' '}
                                    <strong
                                      className={
                                        report.avgWeightDiffPercent >= 0
                                          ? 'text-emerald-400'
                                          : 'text-amber-400'
                                      }
                                    >
                                      {report.avgWeightDiffPercent >= 0 ? '+' : ''}
                                      {report.avgWeightDiffPercent}%
                                    </strong>
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                                    Volume:{' '}
                                    <strong
                                      className={
                                        report.totalVolumeDiffPercent >= 0
                                          ? 'text-emerald-400'
                                          : 'text-amber-400'
                                      }
                                    >
                                      {report.totalVolumeDiffPercent >= 0 ? '+' : ''}
                                      {report.totalVolumeDiffPercent}%
                                    </strong>
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                                    Melhorias:{' '}
                                    <strong className="text-cyan-300">
                                      {report.exercisesImprovedCount} exerc.
                                    </strong>
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </motion.div>
        )}

        {/* ETAPA 3: TELA DE EXECUÇÃO PRONTA (OCULTA ATÉ ESCOLHA DO TREINO) */}
        {currentStep === 'execucao' && (
          <motion.div
            key="step-execucao"
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            {!session ? (
              <div className="p-8 text-center rounded-3xl bg-slate-900 border border-slate-800 space-y-4">
                <p className="text-xs text-slate-400">Nenhum treino carregado na sessão.</p>
                <button
                  type="button"
                  onClick={() => setCurrentStep('programas')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs cursor-pointer"
                >
                  Ver Programas do Aluno
                </button>
              </div>
            ) : focusedExercise ? (
              <ExerciseDedicatedPageView
                session={session}
                focusedExercise={focusedExercise}
                focusedExerciseIndex={focusedExerciseIndex}
                onSelectExercise={(id) => setFocusedExerciseId(id)}
                onBackToList={() => setFocusedExerciseId(null)}
                onToggleSetCheck={handleToggleSetCheck}
                onAdjustReps={adjustReps}
                onSetWeightDirect={setWeightDirect}
                onAdjustWeight={adjustWeight}
                onOpenPseModal={handleOpenPseModal}
                onOpenRepsModal={handleOpenRepsModal}
                onOpenWeightModal={handleOpenWeightModal}
                onOpenSeriesHistory={handleOpenSeriesHistory}
                onToggleSubSetCheck={handleToggleSubSetCheck}
                onAdjustSubSetReps={handleAdjustSubSetReps}
                onSetSubSetWeightDirect={handleSetSubSetWeightDirect}
                onTriggerRestTimer={(secs, name, setNum) => {
                  vibration.lightTap();
                  setTimerSeconds(secs);
                  setTimerExerciseName(name);
                  setTimerSetNumber(setNum);
                  setTimerOpen(true);
                }}
                onFinishAndAdvance={handleFinishAndAdvanceExercise}
                onFinishWorkout={handleFinishWorkout}
                onCopyFirstSetWeightToAll={handleCopyFirstSetWeightToAll}
                onUpdateExerciseComment={handleUpdateExerciseComment}
                onRequestSwapSubstitute={handleRequestSwapSubstitute}
                isSessionStarted={isSessionStarted}
                isSessionPaused={isSessionPaused}
                onStartWorkout={handleStartWorkout}
                onTogglePause={() => {
                  vibration.mediumPulse();
                  const updated = { ...session, isPaused: !session.isPaused };
                  setSession(updated);
                  storage.saveActiveSession(updated);
                }}
                elapsedSeconds={session.elapsedSeconds}
                formatElapsed={formatElapsed}
              />
            ) : (
              <div className="space-y-4">

                {/* Active Workout Progress Bar (Clean & Focused) */}
                {(() => {
            const totalCompletedSets = session.exercises.reduce(
              (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
              0
            );
            const totalSets = session.exercises.reduce(
              (sum, ex) => sum + ex.sets.length,
              0
            );
            const progressPercent = totalSets > 0 ? Math.round((totalCompletedSets / totalSets) * 100) : 0;

            return (
              <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-900 border border-slate-800  space-y-3">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  {/* Título Limpo do Treino (sem contador de séries) */}
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-slate-800 shrink-0">
                      <Flame className="w-4 h-4 text-emerald-400" />
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-slate-200 uppercase tracking-wider">
                      Progresso do Treino
                    </span>
                  </div>

                  {/* Apenas: Cronômetro de Treino, Botão de Modo Visualização e Botão Iniciar */}
                  <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap self-end sm:self-auto">
                    {/* Cronômetro de Treino */}
                    {!session.isStarted ? (
                      <div
                        className="flex items-center gap-1.5 h-10 sm:h-11 px-3 sm:px-3.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-xs sm:text-sm font-bold text-slate-400  shrink-0"
                        title="Cronômetro do treino (aguardando início)"
                      >
                        <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500" />
                        <span>00:00</span>
                      </div>
                    ) : (
                      <div
                        className="flex items-center gap-1.5 sm:gap-2 h-10 sm:h-11 px-3 sm:px-3.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs sm:text-sm font-bold text-emerald-400  shrink-0"
                        title="Cronômetro em contagem contínua"
                      >
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" />
                        <span>{formatElapsed(session.elapsedSeconds)}</span>
                      </div>
                    )}

                    {/* Botão de Modo Visualização */}
                    <button
                      type="button"
                      onClick={() => setIsViewModeModalOpen(true)}
                      className="h-10 sm:h-11 w-10 sm:w-11 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 active:scale-95 border border-slate-800 text-amber-400 flex items-center justify-center transition cursor-pointer shrink-0 "
                      title="Modo Visualização: Clique para abrir as regras e informações do treino"
                      aria-label="Informações sobre o Modo Visualização"
                    >
                      <Info className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-amber-400" />
                    </button>

                    {/* Botão Iniciar */}
                    {!session.isStarted && (
                      <button
                        type="button"
                        onClick={handleStartWorkout}
                        className="h-10 sm:h-11 px-4 sm:px-5 lg:px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-black text-xs sm:text-sm   transition flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer touch-manipulation whitespace-nowrap shrink-0"
                        title="Clique para iniciar o treino e começar a contagem do tempo"
                      >
                        <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-4.5 lg:h-4.5 fill-slate-950" />
                        <span>Iniciar</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Barra de Progressão Mantida */}
                <div className="h-2 sm:h-2.5 w-full bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            );
          })()}

          {/* PAINEL DE ANÁLISE PRÉ-TREINO: PRÓXIMA META E RELATÓRIO DE EVOLUÇÃO ANTERIOR (ANTES DE INICIAR) */}
          {(() => {
            if (isStudentView) return null;
            const splitPart =
              session.splitName ||
              (session.programName.includes('•')
                ? session.programName.split('•').slice(1).join('•').trim()
                : session.programName);
            const progPart = session.programName.includes('•')
              ? session.programName.split('•')[0].trim()
              : session.programName;

            const preAnalysis = storage.getPreWorkoutHistoryAnalysis(
              session.clientId,
              splitPart,
              progPart,
              session.splitId
            );
            const latestRecord = preAnalysis.latestRecord;
            if (!latestRecord) return null;

            const savedGoal =
              latestRecord.nextWorkoutGoal ||
              latestRecord.feedbackReport?.nextWorkoutGoal ||
              '';
            const savedReport = latestRecord.feedbackReport;

            return (
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800  space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-slate-800 text-cyan-400 flex items-center justify-center shrink-0">
                      <BarChart3 className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-xs sm:text-sm font-black text-white">
                          Análise Pré-Treino &amp; Próxima Meta
                        </h4>
                        <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-slate-800 text-[10px] font-bold text-cyan-300">
                          Último registro: {latestRecord.date}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {!session.isStarted
                          ? 'Revise a meta e as melhorias do treino anterior antes de iniciar o cronômetro.'
                          : 'Meta e parâmetros comparativos do último treino registrado.'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setPreWorkoutHistoryModal({
                        isOpen: true,
                        clientId: session.clientId,
                        splitId: session.splitId,
                        splitName: splitPart,
                        programName: progPart,
                        selectedRecordId: latestRecord.id,
                      })
                    }
                    className="h-9 sm:h-10 px-3.5 sm:px-4 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-slate-800 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <History className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span>
                      Ver Histórico de Relatórios ({preAnalysis.allPreviousRecords.length})
                    </span>
                  </button>
                </div>

                {savedGoal && (
                  <div className="p-3 rounded-xl bg-amber-950/30 border border-slate-800 flex items-start gap-2.5">
                    <Target className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block">
                        Próxima Meta Definida para Hoje:
                      </span>
                      <p className="text-xs sm:text-sm text-white font-semibold leading-relaxed">
                        {savedGoal}
                      </p>
                    </div>
                  </div>
                )}

                {savedReport && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">
                        Evolução de Carga
                      </span>
                      <span
                        className={`text-sm font-black mt-0.5 block ${
                          savedReport.avgWeightDiffPercent > 0
                            ? 'text-emerald-400'
                            : savedReport.avgWeightDiffPercent < 0
                            ? 'text-amber-400'
                            : 'text-slate-200'
                        }`}
                      >
                        {savedReport.avgWeightDiffPercent > 0 ? '+' : ''}
                        {savedReport.avgWeightDiffPercent}%
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">
                        Evolução de Volume
                      </span>
                      <span
                        className={`text-sm font-black mt-0.5 block ${
                          savedReport.totalVolumeDiffKg > 0
                            ? 'text-emerald-400'
                            : savedReport.totalVolumeDiffKg < 0
                            ? 'text-amber-400'
                            : 'text-slate-200'
                        }`}
                      >
                        {savedReport.totalVolumeDiffPercent > 0 ? '+' : ''}
                        {savedReport.totalVolumeDiffPercent}% ({savedReport.totalVolumeDiffKg >= 0 ? '+' : ''}
                        {savedReport.totalVolumeDiffKg} kg)
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">
                        Saldo de Repetições
                      </span>
                      <span
                        className={`text-sm font-black mt-0.5 block ${
                          savedReport.totalRepsDiff > 0
                            ? 'text-emerald-400'
                            : savedReport.totalRepsDiff < 0
                            ? 'text-amber-400'
                            : 'text-slate-200'
                        }`}
                      >
                        {savedReport.totalRepsDiff > 0 ? '+' : ''}
                        {savedReport.totalRepsDiff} reps
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">
                        Exercícios com Melhoria
                      </span>
                      <span className="text-sm font-black text-cyan-400 mt-0.5 block">
                        {savedReport.exercisesImprovedCount} de{' '}
                        {savedReport.exerciseComparisons.length}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* HEADER DA LISTA DE EXERCÍCIOS: INDICAÇÃO E BOTÕES EXPANDIR/RECOLHER */}
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentStep('selecao-treino')}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 active:scale-95 transition cursor-pointer"
                title="Voltar aos Treinos"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-emerald-400" />
              </button>
              <span className="text-xs font-black text-slate-200 uppercase tracking-wider">
                Exercícios do Treino ({session.exercises.length})
              </span>
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                • Toque no exercício para expandir e registrar suas séries
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={handleExpandAllExercises}
                className="w-9 h-9 sm:w-10 sm:h-10 p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition active:scale-95 flex items-center justify-center cursor-pointer shrink-0"
                title="Expandir todos os exercícios"
                aria-label="Expandir todos os exercícios"
              >
                <ChevronDown className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-cyan-400" />
              </button>
              <button
                type="button"
                onClick={handleCollapseAllExercises}
                className="w-9 h-9 sm:w-10 sm:h-10 p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition active:scale-95 flex items-center justify-center cursor-pointer shrink-0"
                title="Recolher todos os exercícios"
                aria-label="Recolher todos os exercícios"
              >
                <ChevronUp className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-cyan-400" />
              </button>
            </div>
          </div>

          {/* EXERCISE LIST - EXPANDABLE CARDS (INICIALMENTE RECOLHIDOS) */}
          <div className="space-y-3">
            {session.exercises.map((ex, exIndex) => {
              const isExpanded = !!expandedExerciseIds[ex.exerciseId];
              const completedInThisEx = ex.sets.filter((s) => s.completed).length;
              const isAllSetsCompleted =
                ex.sets.length > 0 && completedInThisEx === ex.sets.length;

              return (
                <div
                  key={ex.exerciseId}
                  className={`rounded-2xl border transition-all duration-200  overflow-hidden ${
                    isExpanded
                      ? 'bg-slate-900 border-slate-800   '
                      : isAllSetsCompleted
                      ? 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                      : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {/* RECOLHIDO: EXIBE APENAS O NOME DO EXERCÍCIO COM INDICADOR DE EXPANSÃO / ABRIR PÁGINA */}
                  {!isExpanded ? (
                    <div
                      onClick={() => handleToggleExerciseExpand(ex.exerciseId)}
                      className="p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 cursor-pointer hover:bg-slate-800/50 transition group"
                    >
                      <div className="flex items-start sm:items-center gap-2 sm:gap-3 min-w-0 w-full sm:flex-1">
                        <span
                          className={`font-black text-xs sm:text-sm flex items-center justify-center flex-shrink-0 transition mt-0.5 sm:mt-0 ${
                            isAllSetsCompleted
                              ? 'text-emerald-400'
                              : 'text-slate-400 group-hover:text-cyan-300'
                          }`}
                        >
                          {exIndex + 1}
                        </span>

                        <div className="min-w-0 flex-1 space-y-1 w-full">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-extrabold text-sm sm:text-base text-white group-hover:text-cyan-300 transition leading-snug break-words sm:truncate flex-1 min-w-0">
                              {ex.exerciseName}
                            </h4>
                            {ex.substituteExerciseName && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRequestSwapSubstitute(exIndex);
                                }}
                                className={`p-1.5 rounded-lg border transition active:scale-95 cursor-pointer flex items-center justify-center shrink-0 ${
                                  !session.isStarted ? 'opacity-60 ' : ''
                                }${
                                  ex.isUsingSubstitute
                                    ? 'bg-cyan-500/20 border-slate-800 text-cyan-300 hover:bg-cyan-500/30'
                                    : 'bg-slate-800 border-slate-700 text-cyan-400 hover:bg-slate-700 hover:text-cyan-300'
                                }`}
                                title={
                                  session.isStarted
                                    ? `Trocar por exercício substituto: ${ex.substituteExerciseName}`
                                    : `Inicie o treino para trocar pelo substituto (${ex.substituteExerciseName})`
                                }
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {ex.isUsingSubstitute && (
                              <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 font-bold text-[10px] border border-slate-800">
                                Substituto
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-semibold text-[10px] border border-slate-700">
                              {ex.muscleGroup}
                            </span>
                            {ex.combinationGroupId && (
                              <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 font-bold text-[10px] border border-slate-800 flex items-center gap-1">
                                <Link2 className="w-3 h-3 text-purple-400" />
                                <span>
                                  {ex.combinationLabel || 'Combinado'} ({ex.combinationOrder || 1}º)
                                </span>
                              </span>
                            )}
                            {ex.method && ex.method !== 'Normal' && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 font-extrabold text-[10px] border border-slate-800">
                                {ex.method}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t border-slate-800/60 sm:border-t-0 flex-shrink-0 w-full sm:w-auto">
                        <span
                          className={`text-xs font-mono font-bold px-2.5 py-1 rounded-xl flex items-center gap-1 ${
                            isAllSetsCompleted
                              ? 'bg-emerald-500/20 text-emerald-400 border border-slate-800'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {isAllSetsCompleted && (
                            <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[3]" />
                          )}
                          <span>
                            {completedInThisEx}/{ex.sets.length} séries
                          </span>
                        </span>

                        <div className="flex items-center gap-1.5 sm:gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleExerciseExpand(ex.exerciseId);
                            }}
                            className="w-9 h-9 sm:w-10 sm:h-10 p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 active:scale-95 transition flex items-center justify-center cursor-pointer shrink-0"
                            title="Expandir card do exercício"
                          >
                            <ChevronDown className="w-4 h-4 text-cyan-400" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFocusedExerciseId(ex.exerciseId);
                            }}
                            className="h-9 sm:h-10 px-3.5 sm:px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center gap-1.5   active:scale-95 transition cursor-pointer whitespace-nowrap shrink-0"
                            title="Abrir página dedicada com todas as informações deste exercício"
                          >
                            <span>{session.isStarted ? 'Executar' : 'Visualizar'}</span>
                            <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[3]" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* EXPANDIDO: VISUALIZAÇÃO COMPLETA DO EXERCÍCIO E SUAS SÉRIES */
                    <div className="p-3.5 sm:p-4 space-y-3">
                      {/* Card Header: 3 Linhas Elegantes e Compactas para Mobile */}
                      <div className="space-y-2.5 border-b border-slate-800 pb-3">
                        {/* Linha 1: Nome do Exercício completo exibido na horizontal ajustado à tela Mobile */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="min-w-[24px] h-6 px-1.5 rounded-lg bg-emerald-500/15 border border-slate-800 text-emerald-400 font-black text-xs flex items-center justify-center shrink-0">
                              {exIndex + 1}
                            </span>
                            <h3 className="text-sm sm:text-base font-extrabold text-white tracking-tight leading-snug break-words flex-1 min-w-0">
                              {ex.exerciseName}
                            </h3>
                            {ex.substituteExerciseName && (
                              <button
                                type="button"
                                onClick={() => handleRequestSwapSubstitute(exIndex)}
                                className={`p-1.5 rounded-xl border transition active:scale-95 cursor-pointer flex items-center justify-center shrink-0 ${
                                  !session.isStarted ? 'opacity-60 ' : ''
                                }${
                                  ex.isUsingSubstitute
                                    ? 'bg-cyan-500/20 border-slate-800 text-cyan-300 hover:bg-cyan-500/30'
                                    : 'bg-slate-800 border-slate-700 text-cyan-400 hover:bg-slate-700 hover:text-cyan-300'
                                }`}
                                title={
                                  session.isStarted
                                    ? `Trocar por exercício substituto: ${ex.substituteExerciseName}`
                                    : `Inicie o treino para trocar pelo substituto (${ex.substituteExerciseName})`
                                }
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Linha 2: Informações complementares (Grupo Muscular, Método, Combinado, Descanso) */}
                        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap text-xs">
                          {ex.isUsingSubstitute && (
                            <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 font-bold text-[10px] sm:text-[11px] border border-slate-800">
                              Substituto ativo
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 font-semibold text-[10px] sm:text-[11px] border border-slate-700">
                            {ex.muscleGroup}
                          </span>
                          {ex.combinationGroupId && (
                            <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 font-bold text-[10px] sm:text-[11px] border border-slate-800 flex items-center gap-1">
                              <Link2 className="w-3 h-3 text-purple-400" />
                              <span>
                                {ex.combinationLabel || 'Combinado'} ({ex.combinationOrder || 1}º)
                              </span>
                            </span>
                          )}
                          {ex.method && ex.method !== 'Normal' && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 font-bold text-[10px] sm:text-[11px] border border-slate-800">
                              {ex.method}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800/80 text-slate-400 font-mono text-[10px] sm:text-[11px] border border-slate-800">
                            <Clock className="w-3 h-3 text-slate-400" />
                            <span>Descanso: {ex.restSeconds}s</span>
                          </span>
                        </div>

                        {/* Linha 3: Contagem de séries concluídas + 4 Botões somente ícone com Tooltip Long-Press (1s) */}
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/60">
                          {/* Contagem de séries concluídas */}
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-xs font-mono font-bold px-2.5 py-1 rounded-xl flex items-center gap-1.5 transition ${
                                isAllSetsCompleted
                                  ? 'bg-emerald-500/20 text-emerald-400 border border-slate-800'
                                  : 'bg-slate-800 text-slate-300 border border-slate-700'
                              }`}
                            >
                              {isAllSetsCompleted && (
                                <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[3]" />
                              )}
                              <span>
                                {completedInThisEx}/{ex.sets.length} séries
                              </span>
                            </span>
                          </div>

                          {/* 4 Botões Somente Ícone */}
                          <div className="flex items-center gap-1 sm:gap-1.5 flex-shrink-0">
                            {/* 1. Mídia / Vídeo */}
                            {(() => {
                              const resolvedMeta = findExerciseMetadata(ex.exerciseName);
                              const mediaImages =
                                ex.images && ex.images.length > 0
                                  ? ex.images
                                  : resolvedMeta?.images || [];
                              const videoUrl = ex.videoUrl || resolvedMeta?.videoUrl;
                              const gifUrl = ex.gifUrl || resolvedMeta?.gifUrl;
                              const hasMedia =
                                mediaImages.length > 0 || !!videoUrl || !!gifUrl;

                              return (
                                <ExecutionIconButtonWithTooltip
                                  icon={<Film className="w-4 h-4" />}
                                  tooltipText={
                                    !hasMedia
                                      ? 'Nenhuma mídia disponível'
                                      : 'Ver vídeo ou mídia em janela separada'
                                  }
                                  tooltipAlign="left"
                                  tooltipPosition="top"
                                  variant="cyan"
                                  disabled={!hasMedia}
                                  ariaLabel="Ver vídeo ou mídia demonstrativa"
                                  onClick={() => {
                                    if (hasMedia) {
                                      setExecutionMediaModalEx({
                                        name: ex.exerciseName,
                                        muscleGroup: ex.muscleGroup,
                                        images: mediaImages,
                                        videoUrl,
                                        gifUrl,
                                      });
                                    }
                                  }}
                                />
                              );
                            })()}

                            {/* 2. Descrição da Execução */}
                            {(() => {
                              const resolvedMeta = findExerciseMetadata(ex.exerciseName);
                              const instructions =
                                ex.instructions && ex.instructions.length > 0
                                  ? ex.instructions
                                  : resolvedMeta?.instructions || [];
                              const mediaImages =
                                ex.images && ex.images.length > 0
                                  ? ex.images
                                  : resolvedMeta?.images || [];

                              return (
                                <ExecutionIconButtonWithTooltip
                                  icon={<BookOpen className="w-4 h-4" />}
                                  tooltipText="Instruções e postura de execução"
                                  tooltipAlign="center"
                                  tooltipPosition="top"
                                  variant="emerald"
                                  ariaLabel="Instruções de execução"
                                  onClick={() =>
                                    setExecutionInstructionsModalEx({
                                      name: ex.exerciseName,
                                      muscleGroup: ex.muscleGroup,
                                      primaryMuscles:
                                        ex.primaryMuscles?.length
                                          ? ex.primaryMuscles
                                          : resolvedMeta?.primaryMuscles,
                                      secondaryMuscles:
                                        ex.secondaryMuscles?.length
                                          ? ex.secondaryMuscles
                                          : resolvedMeta?.secondaryMuscles,
                                      equipment: ex.equipment || resolvedMeta?.equipment,
                                      level: ex.level || resolvedMeta?.level,
                                      mechanic: ex.mechanic || resolvedMeta?.mechanic,
                                      force: ex.force || resolvedMeta?.force,
                                      category: ex.category || resolvedMeta?.category,
                                      instructions,
                                      images: mediaImages,
                                    })
                                  }
                                />
                              );
                            })()}

                            {/* 2.5 Gráfico de Evolução por Série (Recharts) */}
                            <ExecutionIconButtonWithTooltip
                              icon={<TrendingUp className="w-4 h-4" />}
                              tooltipText="Gráfico de evolução por série"
                              tooltipAlign="center"
                              tooltipPosition="top"
                              variant="cyan"
                              ariaLabel="Gráfico de evolução por série"
                              onClick={() =>
                                handleOpenSeriesHistory(ex.exerciseName, 1, ex.sets.length)
                              }
                            />

                            {/* 3. Página Completa */}
                            <ExecutionIconButtonWithTooltip
                              icon={<Maximize2 className="w-4 h-4" />}
                              tooltipText="Abrir em página completa"
                              tooltipAlign="right"
                              tooltipPosition="top"
                              variant="cyan"
                              ariaLabel="Página completa"
                              onClick={() => setFocusedExerciseId(ex.exerciseId)}
                            />

                            {/* 4. Recolher Card */}
                            <ExecutionIconButtonWithTooltip
                              icon={<ChevronUp className="w-4 h-4" />}
                              tooltipText="Recolher detalhes deste exercício"
                              tooltipAlign="right"
                              tooltipPosition="top"
                              variant="slate"
                              ariaLabel="Recolher exercício"
                              onClick={() => handleToggleExerciseExpand(ex.exerciseId)}
                            />
                          </div>
                        </div>
                      </div>

                      {/* LISTA DE SÉRIES COM COLUNAS NÍTIDAS E BOTÕES PROPORCIONAIS POR TELA */}
                      <div className="space-y-2.5">
                        {/* Cabeçalho da Tabela Alinhado para Mobile e Desktop */}
                        <div className="grid grid-cols-12 gap-1.5 sm:gap-2 text-[10px] sm:text-xs font-bold text-slate-400 px-2 sm:px-3 uppercase tracking-wider items-center text-center">
                          <span className="col-span-2 text-center">Série</span>
                          <span className="col-span-3 text-center">Reps</span>
                          <span className="col-span-3 text-center">Carga (kg)</span>
                          <span className="col-span-2 text-center text-amber-400">PSE</span>
                          <span className="col-span-2 text-center">Check</span>
                        </div>

                        {ex.sets.map((set, setIndex) => {
                          const hasSubsets = set.subSets && set.subSets.length > 0;
                          const pseInfo = getPseInfo(set.pse);

                          return (
                            <div key={set.setNumber} className="space-y-1.5">
                              {/* Linha da Série Principal com Alinhamento Perfeito das Colunas */}
                              <div
                                className={`grid grid-cols-12 gap-1.5 sm:gap-2 items-center w-full min-h-[56px] sm:min-h-[64px] lg:min-h-[68px] p-2 sm:p-2.5 lg:p-3 rounded-xl sm:rounded-2xl transition-all duration-150 ${
                                  set.completed
                                    ? 'bg-emerald-950/30 border border-slate-800 '
                                    : 'bg-slate-950/70 border border-slate-800 hover:border-slate-700'
                                }`}
                              >
                                {/* Col 1: Número da Série (Perfeitamente centralizado) */}
                                <div className="col-span-2 flex flex-col items-center justify-center text-center">
                                  <span
                                    className={`w-7 h-7 sm:w-8 sm:h-8 lg:w-9 lg:h-9 rounded-lg sm:rounded-xl font-black text-xs sm:text-sm lg:text-base tabular-nums flex items-center justify-center shrink-0 ${
                                      set.completed
                                        ? 'bg-emerald-500 text-slate-950 '
                                        : 'bg-slate-800 text-slate-200'
                                    }`}
                                    title={`Série ${set.setNumber}`}
                                  >
                                    {set.setNumber}
                                  </span>
                                </div>

                                {/* Col 2: Reps & Zona Alvo (Abre Modal de Repetições) */}
                                <div className="col-span-3 flex items-center justify-center">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenRepsModal(exIndex, setIndex)}
                                    className={`w-full max-w-[78px] sm:max-w-[92px] h-9 sm:h-10 lg:h-11 px-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-slate-700 flex flex-col items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer  ${
                                      !session.isStarted ? 'opacity-65 cursor-not-allowed' : ''
                                    }`}
                                    title={
                                      session.isStarted
                                        ? `Toque para ajustar repetições (Zona alvo: ${set.repZone})`
                                        : 'Inicie o treino para alterar repetições'
                                    }
                                  >
                                    <span className="text-xs sm:text-sm lg:text-base font-black text-white font-mono tabular-nums leading-none">
                                      {set.completedReps}
                                    </span>
                                    <span className="text-[8px] sm:text-[9px] text-cyan-400/90 font-semibold leading-none mt-1 truncate max-w-full">
                                      {set.repZone}
                                    </span>
                                  </button>
                                </div>

                                {/* Col 3: Carga (KG) (Abre Modal de Carga) */}
                                <div className="col-span-3 flex items-center justify-center">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenWeightModal(exIndex, setIndex)}
                                    className={`w-full max-w-[78px] sm:max-w-[92px] h-9 sm:h-10 lg:h-11 px-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-slate-700 flex flex-col items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer  ${
                                      !session.isStarted ? 'opacity-65 cursor-not-allowed' : ''
                                    }`}
                                    title={
                                      session.isStarted
                                        ? 'Toque para informar a carga (kg)'
                                        : 'Inicie o treino para alterar a carga'
                                    }
                                  >
                                    {set.weightKg != null && !isNaN(Number(set.weightKg)) ? (
                                      <>
                                        <span className="text-xs sm:text-sm lg:text-base font-black text-emerald-400 font-mono tabular-nums leading-none">
                                          {set.weightKg}
                                        </span>
                                        <span className="text-[7px] sm:text-[8px] font-bold text-slate-400 uppercase leading-none mt-1">
                                          kg
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <span className="text-xs sm:text-sm font-black text-slate-500 font-mono leading-none">
                                          —
                                        </span>
                                        <span className="text-[7px] sm:text-[8px] font-bold text-slate-500 uppercase leading-none mt-1">
                                          Carga
                                        </span>
                                      </>
                                    )}
                                  </button>
                                </div>

                                {/* Col 4: PSE (0 a 10) (Centralizado) */}
                                <div className="col-span-2 flex items-center justify-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOpenPseModal(
                                        exIndex,
                                        setIndex,
                                        set.pse,
                                        ex.exerciseName,
                                        set.setNumber
                                      )
                                    }
                                    className={`w-9 sm:w-10 lg:w-11 h-8 sm:h-9 lg:h-10 rounded-xl flex flex-col items-center justify-center transition-all duration-150 active:scale-90 touch-manipulation border  group cursor-pointer shrink-0 ${
                                      !session.isStarted ? 'opacity-60 cursor-not-allowed ' : ''
                                    }${
                                      pseInfo
                                        ? `${pseInfo.bgClass} ${pseInfo.textClass} ${pseInfo.borderClass}  ${pseInfo.ringClass} `
                                        : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700 hover:border-slate-700 text-slate-400 hover:text-amber-400'
                                    }`}
                                    title={
                                      !session.isStarted
                                        ? 'Inicie o treino para definir PSE'
                                        : pseInfo
                                        ? `PSE ${set.pse}: ${pseInfo.label} (${pseInfo.rirNote}) - Clique para alterar`
                                        : 'Definir PSE (0 a 10)'
                                    }
                                  >
                                    {pseInfo ? (
                                      <>
                                        <span className="font-mono tabular-nums font-black text-xs sm:text-sm lg:text-base leading-none">
                                          {set.pse}
                                        </span>
                                        <span className="text-[7px] sm:text-[8px] font-bold uppercase tracking-tighter opacity-80 leading-none mt-0.5">
                                          PSE
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <Gauge className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 group-hover:text-amber-400 transition-colors" />
                                        <span className="text-[7px] sm:text-[8px] font-bold text-slate-500 group-hover:text-amber-400 uppercase leading-none mt-0.5">
                                          PSE
                                        </span>
                                      </>
                                    )}
                                  </button>
                                </div>

                                {/* Col 5: Check Série (Centralizado) */}
                                <div className="col-span-2 flex items-center justify-center">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSetCheck(exIndex, setIndex)}
                                    className={`w-9 sm:w-10 lg:w-11 h-8 sm:h-9 lg:h-10 rounded-xl flex items-center justify-center  transition-all duration-150 active:scale-90 touch-manipulation cursor-pointer shrink-0 ${
                                      !session.isStarted ? 'opacity-60 cursor-not-allowed ' : ''
                                    }${
                                      set.completed
                                        ? 'bg-emerald-500 text-slate-950   '
                                        : 'bg-slate-800 hover:bg-slate-700 text-slate-400 border border-slate-700'
                                    }`}
                                    title={
                                      !session.isStarted
                                        ? 'Inicie o treino para concluir séries'
                                        : set.completed
                                        ? 'Desmarcar série'
                                        : 'Concluir série e iniciar descanso'
                                    }
                                  >
                                    <Check
                                      className={`w-4 h-4 sm:w-4.5 sm:h-4.5 lg:w-5 lg:h-5 stroke-[3] transition-transform ${
                                        set.completed ? 'scale-110' : 'opacity-40'
                                      }`}
                                    />
                                  </button>
                                </div>

                                {/* Linha Inferior do Método da Série (Apenas quando houver método específico) */}
                                {(set.extraVariation || (set.method && set.method !== 'Normal')) && (
                                  <div className="col-span-12 pt-1.5 mt-0.5 border-t border-slate-800 flex items-center justify-center sm:justify-start px-1">
                                    <span
                                      className="text-[10px] sm:text-xs font-bold text-amber-400 truncate max-w-full"
                                      title={set.extraVariation || set.method}
                                    >
                                      Método: {set.extraVariation ? set.extraVariation.split(' • ')[0] : set.method}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Subséries Vinculadas ao Método Avançado */}
                              {hasSubsets && (
                                <div className="ml-3 sm:ml-5 pl-2.5 sm:pl-3 border-l-2 border-slate-800 space-y-1.5 my-1">
                                  {set.subSets!.map((sub, subIdx) => (
                                    <div
                                      key={sub.id || subIdx}
                                      className={`grid grid-cols-12 gap-1.5 sm:gap-2 items-center p-2 sm:p-2.5 lg:p-3 rounded-xl transition-all ${
                                        sub.completed
                                          ? 'bg-purple-950/40 border border-slate-800 '
                                          : 'bg-slate-950/70 border border-slate-800'
                                      }`}
                                    >
                                      {/* Col 1: Subsérie label */}
                                      <div className="col-span-2 flex flex-col items-start lg:items-center justify-center">
                                        <span className="text-[10px] sm:text-xs font-black text-purple-300 tabular-nums">
                                          ↳ Sub {sub.subSetNumber}
                                        </span>
                                      </div>

                                      {/* Col 2: Reps & Zona Alvo (Abre Modal de Repetições) */}
                                      <div className="col-span-3 flex items-center justify-center">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleOpenRepsModal(exIndex, setIndex, subIdx)
                                          }
                                          className={`w-full max-w-[74px] sm:max-w-[88px] h-9 sm:h-10 px-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-slate-700 flex flex-col items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer  ${
                                            !session.isStarted ? 'opacity-65 cursor-not-allowed' : ''
                                          }`}
                                        >
                                          <span className="text-xs sm:text-sm font-black text-white font-mono tabular-nums leading-none">
                                            {sub.completedReps}
                                          </span>
                                          <span className="text-[8px] sm:text-[9px] text-purple-300/90 font-semibold leading-none mt-1 truncate max-w-full">
                                            {sub.repZone}
                                          </span>
                                        </button>
                                      </div>

                                      {/* Col 3: Carga (kg) (Abre Modal de Carga) */}
                                      <div className="col-span-3 flex items-center justify-center">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleOpenWeightModal(exIndex, setIndex, subIdx)
                                          }
                                          className={`w-full max-w-[74px] sm:max-w-[88px] h-9 sm:h-10 px-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-slate-700 flex flex-col items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer  ${
                                            !session.isStarted ? 'opacity-65 cursor-not-allowed' : ''
                                          }`}
                                        >
                                          {sub.weightKg != null && !isNaN(Number(sub.weightKg)) ? (
                                            <>
                                              <span className="text-xs sm:text-sm font-black text-purple-300 font-mono tabular-nums leading-none">
                                                {sub.weightKg}
                                              </span>
                                              <span className="text-[7px] sm:text-[8px] font-bold text-slate-400 uppercase leading-none mt-1">
                                                kg
                                              </span>
                                            </>
                                          ) : (
                                            <>
                                              <span className="text-xs sm:text-sm font-black text-slate-500 font-mono leading-none">
                                                —
                                              </span>
                                              <span className="text-[7px] sm:text-[8px] font-bold text-slate-500 uppercase leading-none mt-1">
                                                Carga
                                              </span>
                                            </>
                                          )}
                                        </button>
                                      </div>

                                      {/* Col 4: PSE Placeholder na subsérie */}
                                      <div className="col-span-2 flex items-center justify-center">
                                        <span className="text-slate-700 text-xs font-mono font-bold">—</span>
                                      </div>

                                      {/* Col 5: Check subsérie */}
                                      <div className="col-span-2 flex justify-center">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleToggleSubSetCheck(exIndex, setIndex, subIdx)
                                          }
                                          className={`w-9 h-9 sm:w-10 sm:h-10 lg:w-11 lg:h-11 rounded-xl flex items-center justify-center  transition-all active:scale-90 cursor-pointer touch-manipulation shrink-0 ${
                                            !session.isStarted ? 'opacity-60 cursor-not-allowed ' : ''
                                          }${
                                            sub.completed
                                              ? 'bg-purple-600 text-white  '
                                              : 'bg-slate-800 hover:bg-slate-700 text-slate-400 border border-slate-700'
                                          }`}
                                          title={
                                            !session.isStarted
                                              ? 'Inicie o treino para concluir subséries'
                                              : sub.completed
                                              ? 'Desmarcar subsérie'
                                              : 'Concluir subsérie'
                                          }
                                        >
                                          <Check
                                            className={`w-5 h-5 stroke-[3] ${
                                              sub.completed ? 'scale-110' : 'opacity-40'
                                            }`}
                                          />
                                        </button>
                                      </div>

                                      {sub.note && (
                                        <div className="col-span-12 pt-1.5 mt-0.5 border-t border-slate-800 flex items-center justify-center sm:justify-start px-1">
                                          <span
                                            className="text-[10px] sm:text-xs font-semibold text-purple-300 truncate max-w-full"
                                            title={sub.note}
                                          >
                                            {sub.note}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* OBSERVAÇÕES BIOMECÂNICAS / EXECUÇÃO (EXIBIDO SOMENTE SE CADASTRADO AO CRIAR O TREINO) */}
                      {ex.observations && ex.observations.trim() && (
                        <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                          <span className="text-[10px] font-black text-amber-400 uppercase tracking-wider block">
                            Observações Biomecânicas / Execução
                          </span>
                          <p className="text-xs text-slate-300 italic">
                            &ldquo;{ex.observations.trim()}&rdquo;
                          </p>
                        </div>
                      )}

                      {/* Footer do Exercício Expandido com botão de recolher */}
                      <div className="flex items-center justify-between pt-2 border-t border-slate-800 gap-2 flex-wrap">
                        <span className="text-[11px] sm:text-xs text-slate-400">
                          {!session.isStarted
                            ? 'Modo Visualização • Clique em "Iniciar Treino" para registrar séries'
                            : isAllSetsCompleted
                            ? '✓ Todas as séries deste exercício concluídas'
                            : `Faltam ${ex.sets.length - completedInThisEx} série(s) para concluir`}
                        </span>
                        {!session.isStarted ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleExerciseExpand(ex.exerciseId)}
                              className="h-9 sm:h-10 lg:h-11 px-3.5 sm:px-4 text-xs sm:text-sm font-bold text-slate-200 flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <ChevronUp className="w-4 h-4 text-cyan-400" />
                              <span>Recolher</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleStartWorkout}
                              className="h-9 sm:h-10 lg:h-11 px-3.5 sm:px-4 text-xs sm:text-sm font-black text-slate-950 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400  transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-slate-950" />
                              <span>Iniciar</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleFinishAndCollapseExercise(exIndex)}
                            className="h-9 sm:h-10 lg:h-11 px-3.5 sm:px-4 lg:px-5 text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-slate-800   transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                            title="Concluir exercício, gravar séries no histórico de evolução e recolher"
                          >
                            <Check className="w-4 h-4 stroke-[3]" />
                            <span>Concluir e Recolher</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* CAMPO DE NOTAS DO TREINO & FEEDBACK TÉCNICO DO TREINADOR */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 border border-slate-800  space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-slate-800 flex items-center justify-center text-amber-400 flex-shrink-0">
                  <PenLine className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-extrabold text-white">
                      Notas do Treino & Feedback Técnico
                    </h4>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-slate-800">
                      Salvo em tempo real
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Registre correções biomecânicas, postura, amplitude e feedbacks específicos para o aluno.
                  </p>
                </div>
              </div>

              {session.trainerNotes && session.isStarted && (
                <button
                  type="button"
                  onClick={() => handleUpdateTrainerNotes('')}
                  className="text-[11px] text-slate-400 hover:text-rose-400 self-start sm:self-center flex items-center gap-1 transition"
                  title="Limpar notas"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Limpar</span>
                </button>
              )}
            </div>

            {/* Textarea de Notas do Treinador */}
            <div className="space-y-1">
              <textarea
                readOnly={!session.isStarted}
                value={session.trainerNotes || ''}
                onClick={() => {
                  if (!session.isStarted) {
                    requireWorkoutStarted();
                  }
                }}
                onChange={(e) => {
                  if (!session.isStarted) return;
                  handleUpdateTrainerNotes(e.target.value);
                }}
                placeholder="Ex: No supino, fechar pegada em 2cm para proteger o ombro. No agachamento, manteve profundidade perfeita. Aluno sentiu bom estímulo no quadríceps..."
                rows={3}
                className={`w-full p-3 text-xs sm:text-sm text-white bg-slate-950 border border-slate-800 rounded-xl focus:outline-none focus:border-slate-700   placeholder:text-slate-500 transition resize-y min-h-[80px] ${
                  !session.isStarted ? 'opacity-65 cursor-not-allowed' : ''
                }`}
              />
              <div className="flex items-center justify-between text-[10px] text-slate-500 px-1">
                <span>Ficará arquivado permanentemente no histórico de treinos do aluno.</span>
                <span>{(session.trainerNotes || '').length} caracteres</span>
              </div>
            </div>
          </div>

          {/* BOTÃO DE FINALIZAR TREINO (APARECE APÓS O ÚLTIMO EXERCÍCIO) */}
          {(() => {
            const totalCompletedSets = session.exercises.reduce(
              (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
              0
            );
            const totalSets = session.exercises.reduce(
              (sum, ex) => sum + ex.sets.length,
              0
            );
            const allCompleted = totalSets > 0 && totalCompletedSets === totalSets;

            return (
              <div className="p-5 sm:p-6 rounded-2xl bg-slate-900 border border-slate-800  space-y-4">
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="space-y-1 text-center sm:text-left">
                    <div className="flex items-center justify-center sm:justify-start gap-2">
                      <span className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center border border-slate-800">
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      </span>
                      <h4 className="text-base font-extrabold text-white">
                        Finalizar Treino
                      </h4>
                    </div>
                    <p className="text-xs text-slate-400">
                      {!session.isStarted
                        ? 'Inicie o treino no topo da tela para começar a contagem do tempo e habilitar o registro.'
                        : allCompleted
                        ? '🎉 Parabéns! Todas as séries programadas foram concluídas. Clique ao lado para parar o cronômetro e finalizar.'
                        : `${totalCompletedSets} de ${totalSets} séries concluídas. O cronômetro continuará rodando até você concluir e finalizar o treino.`}
                    </p>
                  </div>

                  {!session.isStarted ? (
                    <button
                      type="button"
                      onClick={handleStartWorkout}
                      className="w-full sm:w-auto h-11 sm:h-12 px-5 sm:px-6 lg:px-7 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-black text-xs sm:text-sm   transition flex items-center justify-center gap-2 cursor-pointer touch-manipulation whitespace-nowrap shrink-0"
                    >
                      <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-slate-950" />
                      <span>Iniciar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleFinishWorkout()}
                      className={`w-full sm:w-auto h-11 sm:h-12 px-5 sm:px-6 lg:px-7 rounded-xl active:scale-95 font-black text-xs sm:text-sm  transition flex items-center justify-center gap-2 cursor-pointer touch-manipulation whitespace-nowrap shrink-0 animate-in fade-in duration-150 ${
                        allCompleted
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 '
                          : 'bg-emerald-600/90 hover:bg-emerald-500 text-white border border-slate-800 '
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
                      <span>Concluir e Finalizar</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
              </div>
            )}
        </motion.div>
      )}
    </AnimatePresence>

      {/* WORKOUT FINISHED CELEBRATION & FEEDBACK REPORT MODAL */}
      {isFinishedModalOpen && workoutSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md pl-[max(0.75rem,var(--sal))] pr-[max(0.75rem,var(--sar))] sm:px-4 pt-[calc(var(--sat)+0.5rem)] pb-[calc(var(--sab)+0.5rem)] overflow-y-auto animate-in fade-in zoom-in-95 duration-200">
          <div
            className={`w-full ${
              isReportViewOpen ? 'max-w-2xl' : 'max-w-md'
            } my-auto max-h-modal-safe sm:max-h-[90dvh] overflow-y-auto rounded-3xl bg-slate-900 border border-slate-800 p-5 sm:p-6  space-y-4 transition-all duration-200`}
          >
            <div className="text-center space-y-2">
              <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-400 mx-auto flex items-center justify-center border-2 border-slate-800">
                <Trophy className="w-7 h-7" />
              </div>

              <div className="space-y-1">
                <h3 className="text-xl font-black text-white">Treino Concluído!</h3>
                <p className="text-xs text-slate-300">
                  Excelente trabalho com o aluno{' '}
                  <strong className="text-emerald-400">
                    {workoutSummary.clientName || selectedClient?.name}
                  </strong>
                  !
                </p>
                <p className="text-[11px] font-bold text-cyan-300">
                  {workoutSummary.programName &&
                  workoutSummary.workoutName &&
                  workoutSummary.programName.trim().toLowerCase() !==
                    workoutSummary.workoutName.trim().toLowerCase()
                    ? `${workoutSummary.programName} • ${workoutSummary.workoutName}`
                    : workoutSummary.workoutName || workoutSummary.programName}
                </p>
              </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">
                  Tempo Total
                </span>
                <span className="text-base font-black text-white block mt-0.5 font-mono">
                  {workoutSummary.durationStr}
                </span>
              </div>

              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">
                  Séries Cumpridas
                </span>
                <span className="text-base font-black text-emerald-400 block mt-0.5">
                  {workoutSummary.completedSets} / {workoutSummary.totalSets}
                </span>
              </div>

              <div className="col-span-2 p-3 rounded-2xl bg-slate-900 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">
                  Tonelagem Total Levantada
                </span>
                <span className="text-2xl font-black text-white block mt-0.5">
                  {workoutSummary.totalVolumeKg.toLocaleString('pt-BR')}{' '}
                  <span className="text-sm font-bold text-emerald-400">kg</span>
                </span>
              </div>

              {workoutSummary.trainerNotes && (
                <div className="col-span-2 p-3 rounded-2xl bg-amber-950/20 border border-slate-800 text-left space-y-1">
                  <span className="text-[10px] text-amber-400 uppercase font-bold flex items-center gap-1">
                    <PenLine className="w-3 h-3" />
                    Feedback Técnico do Treinador Registrado:
                  </span>
                  <p className="text-xs text-slate-200 italic pl-1">
                    &ldquo;{workoutSummary.trainerNotes}&rdquo;
                  </p>
                </div>
              )}
            </div>

            {/* BOTÃO PARA GERAR RELATÓRIO DE MELHORIAS (EXIBIDO SOMENTE SE HOUVER HISTÓRICO ANTERIOR) */}
            {workoutSummary.canGenerateReport && workoutSummary.feedbackReport ? (
              !isReportViewOpen ? (
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3 text-left">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-slate-800 text-cyan-400 flex items-center justify-center shrink-0">
                      <BarChart3 className="w-5 h-5" />
                    </div>
                    <div className="space-y-0.5">
                      <h4 className="text-xs sm:text-sm font-black text-white">
                        Feedback &amp; Relatório de Evolução Disponível
                      </h4>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        Comparativo pronto em relação ao treino anterior{' '}
                        <strong className="text-cyan-300">
                          {workoutSummary.previousRecordName
                            ? `${workoutSummary.previousRecordName} (${workoutSummary.previousRecordDate || 'Histórico'})`
                            : workoutSummary.previousRecordDate || 'Histórico'}
                        </strong>
                        : verifique ganhos de carga (%), repetições, volume e relação PSE × Carga.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateFeedbackReport}
                    className="w-full py-3 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs sm:text-sm   active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <BarChart3 className="w-4 h-4 stroke-[2.5]" />
                    <span>Gerar Relatório de Evolução</span>
                  </button>
                </div>
              ) : (
                /* RELATÓRIO DE EVOLUÇÃO E MELHORIA EXPANDIDO */
                <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 text-left space-y-4 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-cyan-500/20 border border-slate-800 text-cyan-400 flex items-center justify-center">
                        <TrendingUp className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-white">
                          Relatório Comparativo de Evolução
                        </h4>
                        <span className="text-[10px] text-slate-400 block">
                          Comparado com{' '}
                          <strong className="text-cyan-300">
                            {(() => {
                              const cp = workoutSummary.feedbackReport.comparedProgramName?.trim();
                              const cs = workoutSummary.feedbackReport.comparedSplitName?.trim();
                              const cLabel =
                                cp && cs && cp.toLowerCase() !== cs.toLowerCase()
                                  ? `${cp} • ${cs}`
                                  : cs || cp || workoutSummary.previousRecordName || 'sessão anterior';
                              return `${cLabel}${
                                workoutSummary.feedbackReport.comparedWorkoutDate
                                  ? ` (${workoutSummary.feedbackReport.comparedWorkoutDate})`
                                  : ''
                              }`;
                            })()}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-slate-800 text-[11px] font-black text-emerald-300">
                      {workoutSummary.feedbackReport.exercisesImprovedCount} de{' '}
                      {workoutSummary.feedbackReport.exerciseComparisons.length} exercícios evoluíram
                    </span>
                  </div>

                  {/* Indicadores Globais de Melhoria */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase font-bold flex items-center gap-1">
                        <Percent className="w-3 h-3 text-cyan-400" />
                        Evolução Carga
                      </span>
                      <span
                        className={`text-base font-black block mt-0.5 ${
                          workoutSummary.feedbackReport.avgWeightDiffPercent > 0
                            ? 'text-emerald-400'
                            : workoutSummary.feedbackReport.avgWeightDiffPercent < 0
                            ? 'text-amber-400'
                            : 'text-white'
                        }`}
                      >
                        {workoutSummary.feedbackReport.avgWeightDiffPercent > 0 ? '+' : ''}
                        {workoutSummary.feedbackReport.avgWeightDiffPercent}%
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase font-bold flex items-center gap-1">
                        <Weight className="w-3 h-3 text-emerald-400" />
                        Volume Total
                      </span>
                      <span
                        className={`text-sm font-black block mt-0.5 ${
                          workoutSummary.feedbackReport.totalVolumeDiffKg > 0
                            ? 'text-emerald-400'
                            : workoutSummary.feedbackReport.totalVolumeDiffKg < 0
                            ? 'text-amber-400'
                            : 'text-white'
                        }`}
                      >
                        {workoutSummary.feedbackReport.totalVolumeDiffPercent > 0 ? '+' : ''}
                        {workoutSummary.feedbackReport.totalVolumeDiffPercent}% (
                        {workoutSummary.feedbackReport.totalVolumeDiffKg >= 0 ? '+' : ''}
                        {workoutSummary.feedbackReport.totalVolumeDiffKg} kg)
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase font-bold flex items-center gap-1">
                        <Activity className="w-3 h-3 text-teal-400" />
                        Repetições
                      </span>
                      <span
                        className={`text-sm font-black block mt-0.5 ${
                          workoutSummary.feedbackReport.totalRepsDiff > 0
                            ? 'text-emerald-400'
                            : workoutSummary.feedbackReport.totalRepsDiff < 0
                            ? 'text-amber-400'
                            : 'text-white'
                        }`}
                      >
                        {workoutSummary.feedbackReport.totalRepsDiff > 0 ? '+' : ''}
                        {workoutSummary.feedbackReport.totalRepsDiff} reps (
                        {workoutSummary.feedbackReport.currentTotalReps} total)
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                      <span className="text-[10px] text-slate-400 uppercase font-bold flex items-center gap-1">
                        <Gauge className="w-3 h-3 text-amber-400" />
                        PSE Média
                      </span>
                      <span className="text-sm font-black text-white block mt-0.5">
                        {workoutSummary.feedbackReport.previousAvgPse ?? '—'} ➔{' '}
                        <strong className="text-cyan-400">
                          {workoutSummary.feedbackReport.currentAvgPse ?? '—'}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Detalhamento por Exercício: Carga (%), Reps, Volume e Relação PSE x Carga */}
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                      Análise Individual por Exercício (Carga %, Reps, Volume e PSE × Carga):
                    </span>

                    {workoutSummary.feedbackReport.exerciseComparisons.map((item, idx) => (
                      <div
                        key={`${item.exerciseName}-${idx}`}
                        className={`p-3 rounded-xl border space-y-2 ${
                          item.hasAnyImprovement
                            ? 'bg-emerald-950/20 border-slate-800'
                            : 'bg-slate-900/90 border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h5 className="text-xs sm:text-sm font-black text-white">
                              {item.exerciseName}
                            </h5>
                            {item.previousDate && (
                              <span className="text-[10px] text-slate-400">
                                Último registro: {item.previousDate}
                                {item.previousSplitName &&
                                item.previousSplitName.trim().toLowerCase() !==
                                  (workoutSummary.feedbackReport?.comparedSplitName || '')
                                    .trim()
                                    .toLowerCase()
                                  ? ` • ${item.previousSplitName}`
                                  : ''}
                              </span>
                            )}
                          </div>

                          {item.hasAnyImprovement ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-slate-800 text-[10px] font-black text-emerald-300 shrink-0">
                              ★ Melhoria Detectada
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-400 shrink-0">
                              {item.hasPreviousHistory ? 'Estável' : '1º Registro'}
                            </span>
                          )}
                        </div>

                        {item.hasPreviousHistory && (
                          <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                              <span className="text-[9px] uppercase text-slate-400 font-bold block">
                                Carga (%)
                              </span>
                              <span className="text-slate-300 font-medium block">
                                {item.previousMaxWeightKg}kg ➔{' '}
                                <strong className="text-white">{item.currentMaxWeightKg}kg</strong>
                              </span>
                              <span
                                className={`font-black text-xs block ${
                                  item.weightDiffPercent > 0
                                    ? 'text-emerald-400'
                                    : item.weightDiffPercent < 0
                                    ? 'text-amber-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {item.weightDiffPercent > 0 ? '+' : ''}
                                {item.weightDiffPercent}% ({item.weightDiffKg >= 0 ? '+' : ''}
                                {item.weightDiffKg}kg)
                              </span>
                            </div>

                            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                              <span className="text-[9px] uppercase text-slate-400 font-bold block">
                                Repetições
                              </span>
                              <span className="text-slate-300 font-medium block">
                                {item.previousTotalReps} ➔{' '}
                                <strong className="text-white">{item.currentTotalReps}</strong>
                              </span>
                              <span
                                className={`font-black text-xs block ${
                                  item.repsDiff > 0
                                    ? 'text-emerald-400'
                                    : item.repsDiff < 0
                                    ? 'text-amber-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {item.repsDiff > 0 ? '+' : ''}
                                {item.repsDiff} reps
                              </span>
                            </div>

                            <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                              <span className="text-[9px] uppercase text-slate-400 font-bold block">
                                Volume
                              </span>
                              <span className="text-slate-300 font-medium block">
                                {item.previousVolumeKg}kg ➔{' '}
                                <strong className="text-white">{item.currentVolumeKg}kg</strong>
                              </span>
                              <span
                                className={`font-black text-xs block ${
                                  item.volumeDiffPercent > 0
                                    ? 'text-emerald-400'
                                    : item.volumeDiffPercent < 0
                                    ? 'text-amber-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {item.volumeDiffPercent > 0 ? '+' : ''}
                                {item.volumeDiffPercent}%
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Relação PSE x Carga */}
                        <div
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                            item.pseLoadStatus === 'improved'
                              ? 'bg-cyan-950/40 border-slate-800 text-cyan-200'
                              : item.pseLoadStatus === 'progressed'
                              ? 'bg-emerald-950/30 border-slate-800 text-emerald-200'
                              : item.pseLoadStatus === 'demanding'
                              ? 'bg-amber-950/30 border-slate-800 text-amber-200'
                              : 'bg-slate-950 border-slate-800 text-slate-300'
                          }`}
                        >
                          <span className="font-semibold">
                            <strong className="uppercase text-[10px] tracking-wider mr-1">
                              PSE × Carga:
                            </strong>
                            {item.pseLoadRelationship}
                          </span>
                          {(item.previousAvgPse !== null || item.currentAvgPse !== null) && (
                            <span className="font-mono font-bold text-[10px] shrink-0 px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-700">
                              PSE: {item.previousAvgPse ?? '—'} → {item.currentAvgPse ?? '—'}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            ) : (
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-left flex items-start gap-2.5">
                <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-slate-200 block">
                    1º Histórico Registrado para Comparação Futura
                  </span>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    O botão de <strong className="text-slate-300">Relatório Comparativo</strong> é habilitado automaticamente a partir do segundo treino registrado deste aluno.
                  </p>
                </div>
              </div>
            )}

            {/* CAMPO DE DESCRIÇÃO PARA A PRÓXIMA META DO TREINO (SALVO NO HISTÓRICO PARA ANÁLISE PRÉ-TREINO) */}
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-left space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-black text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-amber-400" />
                  <span>Próxima Meta do Treino</span>
                </label>
                <span className="text-[10px] text-slate-400 font-semibold">
                  Salvo para análise antes do próximo treino
                </span>
              </div>
              <textarea
                value={nextWorkoutGoalText}
                onChange={(e) => setNextWorkoutGoalText(e.target.value)}
                placeholder="Descreva a próxima meta (ex: Aumentar 5% da carga no Supino Reto mantendo PSE ≤ 8; buscar 12 repetições completas no Agachamento)..."
                rows={2}
                className="w-full p-2.5 text-xs sm:text-sm text-white bg-slate-900 border border-slate-800 rounded-xl focus:outline-none focus:border-slate-700 placeholder:text-slate-500 resize-y"
              />
            </div>

            {/* Confirmação de Treino Realizado na Agenda */}
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-left space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-all ${
                      registerInAgendaConfirmed
                        ? 'bg-emerald-500/20 text-emerald-400 border-slate-800 '
                        : 'bg-slate-800 text-slate-500 border-slate-700'
                    }`}
                  >
                    <CalendarIcon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white leading-tight">
                      Confirmação na Agenda
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      Mudar status para{' '}
                      <span className="text-emerald-400 font-bold">&quot;Realizado&quot;</span>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setRegisterInAgendaConfirmed(!registerInAgendaConfirmed)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    registerInAgendaConfirmed ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                  role="switch"
                  aria-checked={registerInAgendaConfirmed}
                  title="Alternar confirmação de status na agenda"
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white   transition duration-200 ease-in-out ${
                      registerInAgendaConfirmed ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {registerInAgendaConfirmed ? (
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-emerald-950/40 border border-slate-800 text-[11px] text-emerald-300 font-semibold animate-in fade-in duration-150">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">
                    Agenda: <strong className="text-white">{workoutSummary.clientName}</strong> em{' '}
                    <strong className="text-white">{workoutSummary.dateFormatted}</strong> ✓
                  </span>
                </div>
              ) : (
                <div className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-[10px] text-slate-400">
                  O status do compromisso não será alterado na agenda.
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleConfirmFinishWorkout}
              className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm   active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Salvar Feedback, Meta e Concluir</span>
            </button>
          </div>
        </div>
      )}

      {/* MODAL DE ANÁLISE PRÉ-TREINO E HISTÓRICO DE RELATÓRIOS / METAS */}
      {preWorkoutHistoryModal && preWorkoutHistoryModal.isOpen && !isStudentView && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/85 backdrop-blur-md pl-[max(0.75rem,var(--sal))] pr-[max(0.75rem,var(--sar))] sm:px-4 pt-[calc(var(--sat)+0.5rem)] pb-[calc(var(--sab)+0.5rem)] overflow-y-auto animate-in fade-in duration-200"
          onClick={() => setPreWorkoutHistoryModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl my-auto max-h-modal-safe sm:max-h-[90dvh] overflow-y-auto rounded-3xl bg-slate-900 border border-slate-800 p-5 sm:p-6  space-y-4"
          >
            {(() => {
              const analysis = storage.getPreWorkoutHistoryAnalysis(
                preWorkoutHistoryModal.clientId,
                preWorkoutHistoryModal.splitName,
                preWorkoutHistoryModal.programName,
                preWorkoutHistoryModal.splitId
              );
              const records = analysis.allPreviousRecords;
              const activeRecord =
                records.find((r) => r.id === preWorkoutHistoryModal.selectedRecordId) ||
                analysis.latestRecord;

              const computedOrSavedReport =
                activeRecord?.feedbackReport ||
                (activeRecord ? storage.generateWorkoutFeedbackReport(activeRecord).report : null);

              const comparedRecordFallback = computedOrSavedReport?.comparedWorkoutId
                ? storage
                    .getCompletedWorkouts()
                    .find((r) => r.id === computedOrSavedReport.comparedWorkoutId)
                : undefined;
              const comparedProgLabel = (
                computedOrSavedReport?.comparedProgramName ||
                comparedRecordFallback?.programName ||
                ''
              ).trim();
              const comparedSplitLabel = (
                computedOrSavedReport?.comparedSplitName ||
                comparedRecordFallback?.splitName ||
                ''
              ).trim();
              const comparedFullLabel =
                comparedProgLabel &&
                comparedSplitLabel &&
                comparedProgLabel.toLowerCase() !== comparedSplitLabel.toLowerCase() &&
                comparedSplitLabel.toLowerCase() !== 'treino realizado'
                  ? `${comparedProgLabel} • ${comparedSplitLabel}`
                  : comparedSplitLabel || comparedProgLabel || 'sessão anterior';

              const goalText =
                activeRecord?.nextWorkoutGoal ||
                activeRecord?.feedbackReport?.nextWorkoutGoal ||
                '';

              return (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-2xl bg-cyan-500/15 border border-slate-800 text-cyan-400 flex items-center justify-center shrink-0">
                        <BarChart3 className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base sm:text-lg font-black text-white">
                          Histórico de Relatórios &amp; Próxima Meta
                        </h3>
                        <p className="text-xs text-slate-400">
                          Análise pré-treino para tomada de decisão antes de iniciar a sessão
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setPreWorkoutHistoryModal(null)}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {records.length === 0 ? (
                    <div className="p-6 text-center rounded-2xl bg-slate-950 border border-slate-800">
                      <p className="text-xs text-slate-400">
                        Nenhum treino anterior registrado para este aluno.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Seletor de Sessões Anteriores */}
                      <div className="space-y-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Selecionar Treino Realizado ({records.length}):
                        </span>
                        <div className="flex items-center gap-2 overflow-x-auto pb-1">
                          {records.slice(0, 10).map((rec) => {
                            const isSelected = activeRecord?.id === rec.id;
                            const hasGoal = !!(
                              rec.nextWorkoutGoal || rec.feedbackReport?.nextWorkoutGoal
                            );
                            return (
                              <button
                                key={rec.id}
                                type="button"
                                onClick={() =>
                                  setPreWorkoutHistoryModal({
                                    ...preWorkoutHistoryModal,
                                    selectedRecordId: rec.id,
                                  })
                                }
                                className={`px-3 py-2 rounded-xl border text-xs font-bold shrink-0 transition cursor-pointer flex items-center gap-1.5 ${
                                  isSelected
                                    ? 'bg-cyan-500 text-slate-950 border-slate-800 '
                                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                                }`}
                              >
                                <span>{rec.date}</span>
                                <span className="text-[10px] opacity-80">
                                  •{' '}
                                  {rec.programName &&
                                  rec.splitName &&
                                  rec.programName.trim().toLowerCase() !==
                                    rec.splitName.trim().toLowerCase() &&
                                  rec.splitName.trim().toLowerCase() !== 'treino realizado'
                                    ? `${rec.programName} (${rec.splitName})`
                                    : rec.splitName || rec.programName}
                                </span>
                                {hasGoal && (
                                  <Target
                                    className={`w-3 h-3 ${
                                      isSelected ? 'text-slate-950' : 'text-amber-400'
                                    }`}
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {activeRecord && (
                        <div className="space-y-4">
                          {/* Meta deixada naquele treino */}
                          <div className="p-3.5 rounded-2xl bg-amber-950/25 border border-slate-800 space-y-1">
                            <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                              <Target className="w-3.5 h-3.5" />
                              <span>Próxima Meta Registrada em {activeRecord.date}:</span>
                            </span>
                            <p className="text-xs sm:text-sm font-semibold text-white">
                              {goalText || 'Nenhuma meta específica descrita nesta sessão.'}
                            </p>
                          </div>

                          {activeRecord.trainerNotes && (
                            <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-1">
                              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                Observações do Treinador na Sessão:
                              </span>
                              <p className="text-xs text-slate-200 italic">
                                &ldquo;{activeRecord.trainerNotes}&rdquo;
                              </p>
                            </div>
                          )}

                          {/* Relatório de Evolução daquela Sessão */}
                          {computedOrSavedReport ? (
                            <div className="space-y-3">
                              <div className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-300">
                                Comparado com:{' '}
                                <strong className="text-cyan-300">
                                  {comparedFullLabel}
                                  {computedOrSavedReport.comparedWorkoutDate
                                    ? ` (${computedOrSavedReport.comparedWorkoutDate})`
                                    : ''}
                                </strong>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                                  <span className="text-[10px] text-slate-400 uppercase font-bold block">
                                    Evolução Carga (%)
                                  </span>
                                  <span
                                    className={`text-sm font-black block mt-0.5 ${
                                      computedOrSavedReport.avgWeightDiffPercent > 0
                                        ? 'text-emerald-400'
                                        : computedOrSavedReport.avgWeightDiffPercent < 0
                                        ? 'text-amber-400'
                                        : 'text-white'
                                    }`}
                                  >
                                    {computedOrSavedReport.avgWeightDiffPercent > 0 ? '+' : ''}
                                    {computedOrSavedReport.avgWeightDiffPercent}%
                                  </span>
                                </div>

                                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                                  <span className="text-[10px] text-slate-400 uppercase font-bold block">
                                    Volume Total
                                  </span>
                                  <span className="text-sm font-black text-emerald-400 block mt-0.5">
                                    {computedOrSavedReport.totalVolumeDiffPercent > 0 ? '+' : ''}
                                    {computedOrSavedReport.totalVolumeDiffPercent}% (
                                    {computedOrSavedReport.currentTotalVolumeKg} kg)
                                  </span>
                                </div>

                                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                                  <span className="text-[10px] text-slate-400 uppercase font-bold block">
                                    Repetições
                                  </span>
                                  <span className="text-sm font-black text-white block mt-0.5">
                                    {computedOrSavedReport.totalRepsDiff > 0 ? '+' : ''}
                                    {computedOrSavedReport.totalRepsDiff} reps
                                  </span>
                                </div>

                                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                                  <span className="text-[10px] text-slate-400 uppercase font-bold block">
                                    PSE Média
                                  </span>
                                  <span className="text-sm font-black text-cyan-400 block mt-0.5">
                                    {computedOrSavedReport.previousAvgPse ?? '—'} →{' '}
                                    {computedOrSavedReport.currentAvgPse ?? '—'}
                                  </span>
                                </div>
                              </div>

                              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                {computedOrSavedReport.exerciseComparisons.map((item, i) => (
                                  <div
                                    key={`${item.exerciseName}-${i}`}
                                    className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="min-w-0">
                                        <span className="text-xs font-black text-white block truncate">
                                          {item.exerciseName}
                                        </span>
                                        {item.previousDate && (
                                          <span className="text-[10px] text-slate-400 block">
                                            Último registro: {item.previousDate}
                                            {item.previousSplitName &&
                                            item.previousSplitName.trim().toLowerCase() !==
                                              comparedSplitLabel.toLowerCase()
                                              ? ` • ${item.previousSplitName}`
                                              : ''}
                                          </span>
                                        )}
                                      </div>
                                      <span
                                        className={`text-[11px] font-black shrink-0 ${
                                          item.weightDiffPercent > 0
                                            ? 'text-emerald-400'
                                            : 'text-slate-300'
                                        }`}
                                      >
                                        Carga: {item.currentMaxWeightKg}kg (
                                        {item.weightDiffPercent >= 0 ? '+' : ''}
                                        {item.weightDiffPercent}%)
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                                      <span>
                                        Reps: <strong className="text-slate-200">{item.currentTotalReps}</strong> (
                                        {item.repsDiff >= 0 ? '+' : ''}
                                        {item.repsDiff}) • Volume:{' '}
                                        <strong className="text-slate-200">{item.currentVolumeKg}kg</strong> (
                                        {item.volumeDiffPercent >= 0 ? '+' : ''}
                                        {item.volumeDiffPercent}%)
                                      </span>
                                      <span className="text-cyan-300 font-semibold">
                                        {item.pseLoadRelationship}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
                              Este foi o 1º treino registrado do aluno (base inicial de carga e séries).
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setPreWorkoutHistoryModal(null)}
                    className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs cursor-pointer"
                  >
                    Fechar Análise Pré-Treino
                  </button>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* 1 - PÁGINA / MODAL DE EVOLUÇÃO POR SÉRIE (Requisitos 1, 1.1, 1.2, 1.3, 1.4) */}
      {seriesHistoryModal && seriesHistoryModal.isOpen && (
        <SeriesHistoryModal
          isOpen={seriesHistoryModal.isOpen}
          onClose={() => setSeriesHistoryModal(null)}
          exerciseName={seriesHistoryModal.exerciseName}
          setNumber={seriesHistoryModal.setNumber}
          totalSets={seriesHistoryModal.totalSets}
          clientId={session?.clientId}
          onSelectSetNumber={(newNum) => {
            setSeriesHistoryModal((prev) =>
              prev ? { ...prev, setNumber: newNum } : null
            );
          }}
        />
      )}

      {/* 2 - PÁGINA / MODAL DE SELEÇÃO DE PSE (0 a 10) */}
      {pseModalConfig && pseModalConfig.isOpen && (
        <PsePickerModal
          isOpen={pseModalConfig.isOpen}
          onClose={() => setPseModalConfig(null)}
          initialValue={pseModalConfig.initialValue}
          exerciseName={pseModalConfig.exerciseName}
          setNumber={pseModalConfig.setNumber}
          onSelect={handleSelectPse}
        />
      )}

      {/* 2.1 - MODAL DE SELEÇÃO DE REPETIÇÕES (+ e -, Zona Alvo e Último Treino Concluído) */}
      {repsModalConfig &&
        repsModalConfig.isOpen &&
        session &&
        (() => {
          const targetEx = session.exercises[repsModalConfig.exerciseIndex];
          const targetSet = targetEx?.sets[repsModalConfig.setIndex];
          if (!targetEx || !targetSet) return null;
          const isSub = repsModalConfig.subSetIndex !== undefined;
          const targetSub = isSub
            ? targetSet.subSets?.[repsModalConfig.subSetIndex!]
            : undefined;
          const activeRepZone = isSub && targetSub ? targetSub.repZone : targetSet.repZone;
          const activeCurrentReps =
            isSub && targetSub ? targetSub.completedReps : targetSet.completedReps;
          const lastWorkoutReps = storage.getLastPerformedReps(
            targetEx.exerciseName,
            session.clientId,
            repsModalConfig.setIndex,
            repsModalConfig.subSetIndex,
            session.programId,
            session.splitName ||
              (session.programName?.includes('•')
                ? session.programName.split('•').slice(1).join('•').trim()
                : session.programName),
            session.splitId
          );

          return (
            <RepsPickerModal
              isOpen={repsModalConfig.isOpen}
              onClose={() => setRepsModalConfig(null)}
              exerciseName={targetEx.exerciseName}
              setNumber={targetSet.setNumber}
              subSetNumber={targetSub?.subSetNumber}
              repZone={activeRepZone}
              currentReps={activeCurrentReps}
              lastWorkoutReps={lastWorkoutReps}
              onChangeReps={handleUpdateRepsFromModal}
            />
          );
        })()}

      {/* 2.2 - MODAL DE SELEÇÃO DE CARGA (KG) */}
      {weightModalConfig &&
        weightModalConfig.isOpen &&
        session &&
        (() => {
          const targetEx = session.exercises[weightModalConfig.exerciseIndex];
          const targetSet = targetEx?.sets[weightModalConfig.setIndex];
          if (!targetEx || !targetSet) return null;
          const isSub = weightModalConfig.subSetIndex !== undefined;
          const targetSub = isSub
            ? targetSet.subSets?.[weightModalConfig.subSetIndex!]
            : undefined;
          const activeCurrentWeight =
            isSub && targetSub ? targetSub.weightKg : targetSet.weightKg;
          const lastWorkoutWeight = storage.getLastPerformedWeight(
            targetEx.exerciseName,
            session.clientId,
            weightModalConfig.setIndex,
            session.programId,
            session.splitName ||
              (session.programName?.includes('•')
                ? session.programName.split('•').slice(1).join('•').trim()
                : session.programName),
            session.splitId
          );

          return (
            <WeightPickerModal
              isOpen={weightModalConfig.isOpen}
              onClose={() => setWeightModalConfig(null)}
              exerciseName={targetEx.exerciseName}
              setNumber={targetSet.setNumber}
              subSetNumber={targetSub?.subSetNumber}
              currentWeight={activeCurrentWeight ?? null}
              lastWorkoutWeight={lastWorkoutWeight}
              onChangeWeight={handleUpdateWeightFromModal}
            />
          );
        })()}

      {/* 3 - MODAL DE CONFIRMAÇÃO DE TROCA PELO EXERCÍCIO SUBSTITUTO */}
      <AnimatePresence>
        {swapConfirmModal && swapConfirmModal.isOpen && (
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/85 backdrop-blur-md pl-[max(0.75rem,var(--sal))] pr-[max(0.75rem,var(--sar))] sm:px-4 pt-[calc(var(--sat)+0.5rem)] pb-[calc(var(--sab)+0.5rem)]"
            onClick={() => setSwapConfirmModal(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-modal-safe overflow-y-auto rounded-3xl bg-slate-900 border border-slate-800  p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-slate-800 flex items-center justify-center shrink-0 text-amber-400">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-black text-white leading-snug">
                    Trocar Exercício
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-medium">
                    Deseja realmente trocar o exercício atual pelo substituto? (todos os registros contidos serão apagados)
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400 font-semibold">Atual:</span>
                  <span className="font-bold text-slate-200 truncate">
                    {swapConfirmModal.currentExerciseName}
                  </span>
                </div>
                <div className="flex items-center justify-center">
                  <div className="p-1 rounded-lg bg-cyan-500/10 border border-slate-800 text-cyan-400">
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-cyan-400 font-semibold">Substituto:</span>
                  <span className="font-extrabold text-cyan-300 truncate">
                    {swapConfirmModal.substituteExerciseName}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSwapConfirmModal(null)}
                  className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition active:scale-95 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSwapSubstitute}
                  className="flex-1 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs   transition active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Confirmar Troca</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Toast Feedback ao clicar em Concluir e Recolher */}
      {exerciseFinishedToast && (
        <div className="fixed bottom-[calc(5rem+var(--sab))] sm:bottom-[calc(5.25rem+var(--sab))] left-1/2 -translate-x-1/2 z-50 bg-emerald-950 lg:bg-emerald-950/95 border border-slate-800 text-emerald-200 px-4 py-3 rounded-2xl lg:backdrop-blur-md flex items-center gap-2.5 text-xs font-bold animate-in fade-in slide-in-from-bottom-4 duration-200 max-w-[92vw]">
          <div className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-slate-800">
            <Check className="w-3.5 h-3.5 stroke-[3]" />
          </div>
          <span>{exerciseFinishedToast}</span>
        </div>
      )}

      {/* CRONÔMETRO DE DESCANSO INTEGRADO ENTRE SÉRIES COM NOTIFICAÇÕES EM SEGUNDO PLANO */}
      <RestCountdownTimer
        isOpen={timerOpen}
        initialSeconds={timerSeconds}
        exerciseName={timerExerciseName}
        setNumber={timerSetNumber}
        onClose={() => setTimerOpen(false)}
      />

      {/* MODAL DE DESCRIÇÃO DA EXECUÇÃO DO EXERCÍCIO */}
      <ExerciseInstructionsModal
        isOpen={!!executionInstructionsModalEx}
        onClose={() => setExecutionInstructionsModalEx(null)}
        exercise={executionInstructionsModalEx}
      />

      {/* JANELA SEPARADA DE REPRODUÇÃO DE VÍDEO / GIF / MÍDIA */}
      <ExerciseMediaModal
        isOpen={!!executionMediaModalEx}
        exercise={executionMediaModalEx}
        onClose={() => setExecutionMediaModalEx(null)}
      />

      {/* MODAL EXPLICATIVO: MODO VISUALIZAÇÃO DO TREINO */}
      {isViewModeModalOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center pl-[max(0.75rem,var(--sal))] pr-[max(0.75rem,var(--sar))] sm:px-4 pt-[calc(var(--sat)+0.5rem)] pb-[calc(var(--sab)+0.5rem)] bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setIsViewModeModalOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-modal-safe overflow-y-auto rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-6  space-y-4 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center border border-slate-800 shrink-0">
                  <Info className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">
                    Modo Visualização
                  </h3>
                  <span className="text-[11px] text-amber-300 font-medium">
                    Treino aguardando início
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsViewModeModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm text-slate-300 leading-relaxed">
              <p>
                Você está no <strong>Modo de Consulta Pré-Treino</strong>. Pode expandir, recolher e abrir qualquer exercício para revisar as instruções biomecânicas, histórico de cargas, número de séries, repetições alvo e observações cadastradas.
              </p>
              <div className="p-3 rounded-xl bg-amber-950/30 border border-slate-800 text-amber-200 text-xs flex items-start gap-2.5">
                <Play className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 fill-amber-400" />
                <span>
                  O cronômetro e a edição de repetições, cargas, PSE e marcação de séries serão liberados imediatamente ao clicar em <strong>Iniciar</strong>.
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setIsViewModeModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs active:scale-95 transition cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsViewModeModalOpen(false);
                  handleStartWorkout();
                }}
                className="px-4 sm:px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm  active:scale-95 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-slate-950" />
                <span>Iniciar Treino Agora</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GERADOR DE TREINO AUTOMÁTICO COM PERIODIZAÇÃO */}
      {isAutoGeneratorModalOpen && selectedClient && (
        <WorkoutPeriodizationGeneratorModal
          client={selectedClient}
          exerciseDatabase={storage.getExerciseDatabase()}
          onClose={() => setIsAutoGeneratorModalOpen(false)}
          onSavePrograms={(generatedPrograms) => {
            if (generatedPrograms.length === 0) return;
            if (onSaveWorkoutsBatch) {
              onSaveWorkoutsBatch(generatedPrograms);
            } else {
              const allWorkouts = storage.getWorkouts();
              const updated = [...generatedPrograms, ...allWorkouts];
              storage.saveWorkouts(updated);
              cloudSync.syncWorkoutsBatch(generatedPrograms);
            }
            const firstWeek = generatedPrograms[0];
            onSelectWorkout(firstWeek);
            setSelectedProgram(firstWeek);
          }}
        />
      )}
    </div>
  );
};
