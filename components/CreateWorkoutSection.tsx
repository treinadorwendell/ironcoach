'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  WorkoutProgram,
  WorkoutSplit,
  Client,
  ExerciseItem,
  MuscleGroup,
  MUSCLE_GROUPS,
  ExtraBlock,
  DatabaseExercise,
  WORKOUT_METHODS,
  ExerciseSetDetail,
  ExerciseSubSetDetail,
  CustomWorkoutMethod,
} from '@/types';
import { storage } from '@/lib/storage';
import { cloudSync } from '@/lib/firebase';
import { getLocalDateIso } from '@/lib/utils';
import {
  Plus,
  Trash2,
  BarChart3,
  Dumbbell,
  CheckCircle2,
  X,
  Layers,
  Sparkles,
  Info,
  Calendar,
  User,
  UserPlus,
  Clock,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  FolderPlus,
  Edit3,
  Copy,
  Play,
  Save,
  Check,
  BookOpen,
  Search,
  Filter,
  RotateCcw,
  AlertTriangle,
  Link2,
  Unlink,
  ArrowDown,
  ArrowUp,
  GripVertical,
  ArrowUpDown,
  Move,
  History,
  ListChecks,
  Activity,
  ArrowLeft,
  ArrowLeftRight,
  Film,
} from 'lucide-react';
import {
  PRIMARY_MUSCLE_OPTIONS,
  SECONDARY_MUSCLE_OPTIONS,
  EQUIPMENT_OPTIONS,
  formatAnatomyMuscle,
  formatEquipment,
  findExerciseMetadata,
} from '@/lib/exerciseDatabase';
import {
  ExerciseMediaPlayer,
  ExerciseMediaModal,
  ExerciseMediaModalData,
} from '@/components/ExerciseMediaPlayer';
import { ExerciseInstructionsModal } from '@/components/ExerciseInstructionsModal';
import WorkoutPeriodizationGeneratorModal from '@/components/WorkoutPeriodizationGeneratorModal';
import { formatIsoDateBr } from '@/lib/workoutPeriodizationEngine';

export interface WorkoutChangeLogItem {
  id: string;
  time: string;
  category: 'exercise' | 'set' | 'split' | 'program' | 'method' | 'combine';
  action: 'add' | 'edit' | 'remove' | 'combine' | 'reorder';
  title: string;
  detail: string;
  splitName?: string;
}

interface CreateWorkoutSectionProps {
  clients: Client[];
  workouts: WorkoutProgram[];
  preSelectedClientId?: string;
  onSaveWorkout: (workout: WorkoutProgram) => void;
  onSaveWorkoutsBatch?: (workouts: WorkoutProgram[]) => void;
  onDeleteWorkout?: (workoutId: string) => void;
  onStartExecution: (workout: WorkoutProgram) => void;
  onNavigateToClients?: () => void;
  onBackToClientProfile?: (clientId: string) => void;
}

const WEEKDAYS = [
  { id: 1, label: 'Segunda-feira', short: 'Seg' },
  { id: 2, label: 'Terça-feira', short: 'Ter' },
  { id: 3, label: 'Quarta-feira', short: 'Qua' },
  { id: 4, label: 'Quinta-feira', short: 'Qui' },
  { id: 5, label: 'Sexta-feira', short: 'Sex' },
  { id: 6, label: 'Sábado', short: 'Sáb' },
  { id: 0, label: 'Domingo', short: 'Dom' },
];

const COMMON_EXERCISES: Record<MuscleGroup, string[]> = {
  Peitoral: [
    'Supino Reto com Barra',
    'Supino Inclinado com Halteres',
    'Crucifixo Reto Halteres',
    'Crossover Polia Média',
    'Supino Declinado',
    'Peck Deck / Voador',
  ],
  Dorsal: [
    'Puxada Frontal Aberta',
    'Remada Curvada com Barra',
    'Remada Baixa no Triângulo',
    'Puxada Articulada Unilateral',
    'Pulldown na Polia',
    'Barra Fixa Pronada',
  ],
  'Deltóide Anterior': ['Desenvolvimento com Halteres', 'Desenvolvimento Militar Barra', 'Elevação Frontal'],
  'Deltóide Lateral': ['Elevação Lateral com Halteres', 'Elevação Lateral na Polia', 'Elevação Lateral Inclinado'],
  'Deltóide Posterior': ['Crucifixo Invertido Halteres', 'Face Pull na Corda', 'Peck Deck Invertido'],
  Tríceps: [
    'Tríceps Corda na Polia',
    'Tríceps Testa com Barra W',
    'Tríceps Francês Unilateral',
    'Tríceps Coice na Polia',
    'Tríceps Mergulho Paralelas',
  ],
  Bíceps: [
    'Rosca Direta com Barra W',
    'Rosca Alternada com Halteres',
    'Rosca Martelo Halteres',
    'Rosca Scott com Barra',
    'Rosca Concentrada',
  ],
  Quadríceps: [
    'Agachamento Livre com Barra',
    'Leg Press 45',
    'Cadeira Extensora',
    'Agachamento Búlgaro',
    'Hack Machine',
  ],
  Ísquios: ['Cadeira Flexora', 'Mesa Flexora', 'Stiff com Barra', 'Levantamento Terra RDL'],
  Glúteo: ['Elevação Pélvica com Barra', 'Glúteo Caneleira na Polia', 'Cadeira Abdutora', 'Afundo com Halteres'],
  Panturrilha: ['Gêmeos em Pé no Degrau', 'Gêmeos Sentado na Máquina', 'Panturrilha no Leg Press'],
  Trapézio: ['Encolhimento com Barra', 'Encolhimento com Halteres'],
  Abdômen: ['Abdominal Supra no Solo', 'Abdominal na Polia / Corda', 'Elevação de Pernas na Barra', 'Prancha Isométrica'],
};

// Helper to detect if a method requires automatic subsérie generation
const isMethodWithSubsets = (
  method: string | undefined,
  customMethods?: CustomWorkoutMethod[]
): boolean => {
  if (!method) return false;
  const m = method.trim().toLowerCase();
  if (
    m === '3/7' ||
    m === 'cluster-set' ||
    m === 'cluster set' ||
    m === 'drop-set tradicional' ||
    m === 'drop-set adaptado' ||
    m === 'fst-7' ||
    m === 'parcial'
  ) {
    return true;
  }
  const list = customMethods || storage.getCustomMethods();
  const customMatch = list.find((cm) => cm.name.trim().toLowerCase() === m);
  return !!customMatch?.hasSubSets;
};

// Generates smart default data for a subsérie based on the chosen advanced method
const getDefaultSubSetData = (
  method: string,
  subSetNumber: number,
  mainRepZone?: string,
  mainWeight?: number,
  customMethods?: CustomWorkoutMethod[]
): ExerciseSubSetDetail => {
  const m = method.trim().toLowerCase();
  let repZone = 'Até a falha';
  let suggestedWeightKg: number | undefined = mainWeight;
  let note = '';

  const list = customMethods || storage.getCustomMethods();
  const customMatch = list.find((cm) => cm.name.trim().toLowerCase() === m);

  if (customMatch && customMatch.hasSubSets) {
    const tpl =
      customMatch.subSetsTemplate?.[subSetNumber - 1] ||
      customMatch.subSetsTemplate?.[customMatch.subSetsTemplate.length - 1];
    repZone = tpl?.repZone || mainRepZone || 'Até a falha';
    note = tpl?.note || `Subsérie ${customMatch.name} #${subSetNumber}`;
  } else if (m === '3/7') {
    const stepReps = Math.min(3 + subSetNumber, 7);
    repZone = `${stepReps} reps`;
    suggestedWeightKg = mainWeight;
    note = `Passo ${subSetNumber + 1} (${stepReps} reps) • 15s intervalo`;
  } else if (m === 'cluster-set' || m === 'cluster set') {
    repZone = '3-5 reps';
    suggestedWeightKg = mainWeight;
    note = `Cluster ${subSetNumber} • 10-15s pausa intra-série`;
  } else if (m === 'drop-set tradicional') {
    repZone = 'Até a falha';
    if (mainWeight && mainWeight > 0) {
      const reduction = 0.2 * subSetNumber;
      suggestedWeightKg = Math.max(1, Math.round(mainWeight * (1 - reduction)));
    }
    note = `Drop ${subSetNumber} • Redução ~20-25% sem descanso`;
  } else if (m === 'drop-set adaptado') {
    repZone = 'Até a falha';
    if (mainWeight && mainWeight > 0) {
      const reduction = 0.15 * subSetNumber;
      suggestedWeightKg = Math.max(1, Math.round(mainWeight * (1 - reduction)));
    }
    note = `Drop adaptado ${subSetNumber} • Redução sem descanso`;
  } else if (m === 'fst-7') {
    repZone = '10-12 reps';
    suggestedWeightKg = mainWeight;
    note = `Série FST-7 #${subSetNumber + 1} • 30s descanso + alongamento`;
  } else if (m === 'parcial') {
    repZone = 'Parciais até a falha';
    suggestedWeightKg = mainWeight;
    note = `Repetições parciais imediatas sem descanso`;
  } else {
    repZone = mainRepZone || '8-10';
    note = 'Subsérie complementar';
  }

  return {
    id: `subset-${Date.now()}-${subSetNumber}-${Math.random().toString(36).substring(2, 6)}`,
    subSetNumber,
    repZone,
    suggestedWeightKg,
    note,
  };
};

const getInitialSubSetsForMethod = (
  method: string,
  mainRepZone?: string,
  mainWeight?: number,
  customMethods?: CustomWorkoutMethod[]
): ExerciseSubSetDetail[] => {
  const m = method.trim().toLowerCase();
  const list = customMethods || storage.getCustomMethods();
  const customMatch = list.find((cm) => cm.name.trim().toLowerCase() === m);
  if (
    customMatch &&
    customMatch.hasSubSets &&
    customMatch.subSetsTemplate &&
    customMatch.subSetsTemplate.length > 0
  ) {
    return customMatch.subSetsTemplate.map((tpl, idx) => ({
      id: `subset-${Date.now()}-${idx + 1}-${Math.random().toString(36).substring(2, 6)}`,
      subSetNumber: idx + 1,
      repZone: tpl.repZone || mainRepZone || 'Até a falha',
      suggestedWeightKg: mainWeight,
      note: tpl.note || '',
    }));
  }
  return [getDefaultSubSetData(method, 1, mainRepZone, mainWeight, list)];
};

export const CreateWorkoutSection: React.FC<CreateWorkoutSectionProps> = ({
  clients,
  workouts,
  preSelectedClientId,
  onSaveWorkout,
  onSaveWorkoutsBatch,
  onDeleteWorkout,
  onStartExecution,
  onNavigateToClients,
  onBackToClientProfile,
}) => {
  // 1. CLIENT SELECTION
  const [clientId, setClientId] = useState<string>(
    preSelectedClientId || clients[0]?.id || ''
  );

  const selectedClient = clients.find((c) => c.id === clientId) || clients[0];
  const clientPrograms = workouts.filter((w) => w.clientId === clientId);

  // 2. PROGRAM SELECTION & ACCORDION EXPANSION STATE
  const [selectedProgramId, setSelectedProgramId] = useState<string>(() => {
    const progs = workouts.filter(
      (w) => w.clientId === (preSelectedClientId || clients[0]?.id)
    );
    return progs[0]?.id || '';
  });

  // Controls which program is expanded (accordion expansion effect: starts completely collapsed)
  const [expandedProgramId, setExpandedProgramId] = useState<string | null>(null);
  const [programGridCols, setProgramGridCols] = useState<number>(1);
  const expandedProgramContainerRef = useRef<HTMLDivElement | null>(null);
  const shouldScrollToExpandedRef = useRef(false);

  // Sync program grid column count with Tailwind breakpoints (md: 2, lg: 3, xl: 4)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateCols = () => {
      const width = window.innerWidth;
      if (width >= 1280) setProgramGridCols(4);
      else if (width >= 1024) setProgramGridCols(3);
      else if (width >= 768) setProgramGridCols(2);
      else setProgramGridCols(1);
    };
    updateCols();
    window.addEventListener('resize', updateCols);
    return () => window.removeEventListener('resize', updateCols);
  }, []);

  // Smoothly scroll to the expanded program editor only on intentional open/switch
  useEffect(() => {
    if (!expandedProgramId || !shouldScrollToExpandedRef.current) return;
    shouldScrollToExpandedRef.current = false;
    const timer = setTimeout(() => {
      expandedProgramContainerRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 260);
    return () => clearTimeout(timer);
  }, [expandedProgramId]);

  const [isCreatingNewProgram, setIsCreatingNewProgram] = useState(false);
  const [isGeneratorModalOpen, setIsGeneratorModalOpen] = useState(false);
  const [generatedCycleNotice, setGeneratedCycleNotice] = useState<string | null>(null);

  // Form fields for new program
  const [newProgName, setNewProgName] = useState('');
  const [newProgGoal, setNewProgGoal] = useState('Hipertrofia Máxima');
  const [newProgStartDate, setNewProgStartDate] = useState(
    () => getLocalDateIso()
  );
  const [newProgEndDate, setNewProgEndDate] = useState(() => `${new Date().getFullYear()}-12-31`);

  // Edit Program Info Modal State
  const [isEditProgramModalOpen, setIsEditProgramModalOpen] = useState(false);
  const [editProgId, setEditProgId] = useState<string>('');
  const [editProgName, setEditProgName] = useState<string>('');
  const [editProgGoal, setEditProgGoal] = useState<string>('');
  const [editProgStartDate, setEditProgStartDate] = useState<string>('');
  const [editProgEndDate, setEditProgEndDate] = useState<string>('');

  // Delete Program Modal State
  const [programToDelete, setProgramToDelete] = useState<WorkoutProgram | null>(null);

  // Currently loaded program in editor
  const [editingProgram, setEditingProgram] = useState<WorkoutProgram | null>(() => {
    const progs = workouts.filter(
      (w) => w.clientId === (preSelectedClientId || clients[0]?.id)
    );
    return progs[0] ? JSON.parse(JSON.stringify(progs[0])) : null;
  });

  // 3. SPLIT SELECTION (TREINOS DA SEMANA DENTRO DO PROGRAMA)
  const [selectedSplitId, setSelectedSplitId] = useState<string>(() => {
    const progs = workouts.filter(
      (w) => w.clientId === (preSelectedClientId || clients[0]?.id)
    );
    return progs[0]?.splits?.[0]?.id || '';
  });

  // Split selector Dropdown for Mobile & Tablet
  const [isSplitDropdownOpen, setIsSplitDropdownOpen] = useState(false);
  const splitDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (
        splitDropdownRef.current &&
        !splitDropdownRef.current.contains(event.target as Node)
      ) {
        setIsSplitDropdownOpen(false);
      }
    };
    if (isSplitDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isSplitDropdownOpen]);

  // Volume Drawer
  const [isVolumeDrawerOpen, setIsVolumeDrawerOpen] = useState(false);
  const [savedSuccessMsg, setSavedSuccessMsg] = useState(false);

  // RIGHT-SIDE EXPANDABLE CHANGES DRAWER STATE
  const [isChangesDrawerOpen, setIsChangesDrawerOpen] = useState(false);
  const [changesDrawerTab, setChangesDrawerTab] = useState<'log' | 'summary' | 'volume'>('log');
  const [changesLogFilter, setChangesLogFilter] = useState<'all' | 'exercise' | 'set' | 'split'>('all');
  const [changesLog, setChangesLog] = useState<WorkoutChangeLogItem[]>([]);

  // EXERCISE DATABASE & CUSTOM METHODS STATE
  const [exerciseDatabase, setExerciseDatabase] = useState<DatabaseExercise[]>(() =>
    storage.getExerciseDatabase()
  );
  const [customMethods, setCustomMethods] = useState<CustomWorkoutMethod[]>(() =>
    storage.getCustomMethods()
  );
  const [mediaModalExercise, setMediaModalExercise] =
    useState<ExerciseMediaModalData | null>(null);

  useEffect(() => {
    const handleDbUpdated = () => {
      setExerciseDatabase(storage.getExerciseDatabase());
    };
    const handleMethodsUpdated = () => {
      setCustomMethods(storage.getCustomMethods());
    };
    window.addEventListener('ironcoach:exercise-db-updated', handleDbUpdated);
    window.addEventListener('ironcoach:custom-methods-updated', handleMethodsUpdated);
    return () => {
      window.removeEventListener('ironcoach:exercise-db-updated', handleDbUpdated);
      window.removeEventListener('ironcoach:custom-methods-updated', handleMethodsUpdated);
    };
  }, []);

  const [isExerciseDbModalOpen, setIsExerciseDbModalOpen] = useState(false);
  const [targetExerciseIndexForDb, setTargetExerciseIndexForDb] = useState<number | null>(null);
  const [isSelectingSubstituteForDb, setIsSelectingSubstituteForDb] = useState(false);
  const [dbSearchQuery, setDbSearchQuery] = useState('');
  const [dbSelectedMuscleFilter, setDbSelectedMuscleFilter] = useState<'Todos' | MuscleGroup>('Todos');
  const [isDbFilterPanelOpen, setIsDbFilterPanelOpen] = useState(false);
  const [dbPrimaryMuscleFilter, setDbPrimaryMuscleFilter] = useState<string>('Todos');
  const [dbSecondaryMuscleFilter, setDbSecondaryMuscleFilter] = useState<string>('Todos');
  const [dbEquipmentFilter, setDbEquipmentFilter] = useState<string>('Todos');
  const [expandedDbMediaIds, setExpandedDbMediaIds] = useState<Record<string, boolean>>({});
  const [activeDbTab, setActiveDbTab] = useState<'catalog' | 'create_new'>('catalog');

  // Form for creating a new exercise in DB
  const [newExName, setNewExName] = useState('');
  const [newExMuscleGroup, setNewExMuscleGroup] = useState<MuscleGroup>('Peitoral');
  const [exerciseToDeleteFromDb, setExerciseToDeleteFromDb] = useState<DatabaseExercise | null>(null);

  // EXERCISES EXPANSION STATE (DEFAULT: COLLAPSED)
  const [expandedExerciseIds, setExpandedExerciseIds] = useState<Record<string, boolean>>({});
  // EXERCISE MEDIA EXPANSION STATE INSIDE OPEN CARD (DEFAULT: COLLAPSED)
  const [expandedCardMediaIds, setExpandedCardMediaIds] = useState<Record<string, boolean>>({});
  // INLINE SEARCH & FILTER INSIDE EXERCISE CARD
  const [activeInlineSearchCardId, setActiveInlineSearchCardId] = useState<string | null>(null);
  const [openInlineFilterCardId, setOpenInlineFilterCardId] = useState<string | null>(null);
  const [inlineCardPrimaryFilter, setInlineCardPrimaryFilter] = useState<string>('Todos');
  const [inlineCardSecondaryFilter, setInlineCardSecondaryFilter] = useState<string>('Todos');
  const [inlineCardEquipmentFilter, setInlineCardEquipmentFilter] = useState<string>('Todos');
  const [instructionsModalExercise, setInstructionsModalExercise] = useState<
    (Partial<DatabaseExercise> & { name: string }) | null
  >(null);

  // COMBINE EXERCISES MODAL STATE
  const [isCombineModalOpen, setIsCombineModalOpen] = useState(false);
  const [selectedExerciseIdsToCombine, setSelectedExerciseIdsToCombine] = useState<string[]>([]);
  const [combinationLabel, setCombinationLabel] = useState<string>('Bi-Set');

  // REORDER / MOVE EXERCISE STATE (PRESS & HOLD 2 SECONDS TO SLIDE AND MOVE)
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [activeMovingExerciseId, setActiveMovingExerciseId] = useState<string | null>(null);
  const [holdingExerciseId, setHoldingExerciseId] = useState<string | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dragHoverIndex, setDragHoverIndex] = useState<number | null>(null);

  const holdTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const holdIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const holdStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const preventClickDueToHoldRef = useRef(false);

  // Handle client change via user selection: all programs start collapsed
  const handleClientChange = (newClientId: string) => {
    setClientId(newClientId);
    setIsCreatingNewProgram(false);
    setExpandedProgramId(null);
    const progs = workouts.filter((w) => w.clientId === newClientId);
    if (progs.length > 0) {
      const chosen = progs[0];
      setSelectedProgramId(chosen.id);
      setEditingProgram(JSON.parse(JSON.stringify(chosen)));
      setSelectedSplitId(chosen.splits?.[0]?.id || '');
    } else {
      setSelectedProgramId('');
      setEditingProgram(null);
      setSelectedSplitId('');
    }
  };

  // Sync if preSelectedClientId arrives from outside navigation: all programs start collapsed
  useEffect(() => {
    if (preSelectedClientId && preSelectedClientId !== clientId) {
      const timer = setTimeout(() => {
        setClientId(preSelectedClientId);
        setIsCreatingNewProgram(false);
        setExpandedProgramId(null);
        const progs = workouts.filter((w) => w.clientId === preSelectedClientId);
        if (progs.length > 0) {
          const chosen = progs[0];
          setSelectedProgramId(chosen.id);
          setEditingProgram(JSON.parse(JSON.stringify(chosen)));
          setSelectedSplitId(chosen.splits?.[0]?.id || '');
        } else {
          setSelectedProgramId('');
          setEditingProgram(null);
          setSelectedSplitId('');
        }
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [preSelectedClientId, clientId, workouts]);

  // Handle choosing / expanding an existing program
  const handleSelectProgram = (programId: string) => {
    if (selectedProgramId === programId && expandedProgramId === programId) {
      // Toggle collapse if user clicks the already expanded program
      setExpandedProgramId(null);
      return;
    }

    shouldScrollToExpandedRef.current = true;
    setSelectedProgramId(programId);
    setExpandedProgramId(programId);
    setIsCreatingNewProgram(false);
    const prog = workouts.find((w) => w.id === programId);
    if (prog) {
      const copy: WorkoutProgram = JSON.parse(JSON.stringify(prog));
      setEditingProgram(copy);
      if (copy.splits && copy.splits.length > 0) {
        setSelectedSplitId(copy.splits[0].id);
      } else {
        setSelectedSplitId('');
      }
    }
  };

  // Open Edit Program Info Modal
  const handleOpenEditProgramModal = (prog: WorkoutProgram, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditProgId(prog.id);
    setEditProgName(prog.name);
    setEditProgGoal(prog.goal || '');
    setEditProgStartDate(prog.startDate || getLocalDateIso());
    setEditProgEndDate(prog.endDate || `${new Date().getFullYear()}-12-31`);
    setIsEditProgramModalOpen(true);
  };

  // Save edited program info
  const handleSaveProgramInfo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editProgId || !editProgName.trim()) return;

    const target = workouts.find((w) => w.id === editProgId);
    if (!target) return;

    const updated: WorkoutProgram = {
      ...target,
      name: editProgName.trim(),
      goal: editProgGoal.trim(),
      startDate: editProgStartDate,
      endDate: editProgEndDate,
    };

    onSaveWorkout(updated);

    if (editingProgram?.id === editProgId) {
      setEditingProgram((prev) =>
        prev
          ? {
              ...prev,
              name: updated.name,
              goal: updated.goal,
              startDate: updated.startDate,
              endDate: updated.endDate,
            }
          : null
      );
    }

    setIsEditProgramModalOpen(false);
    setSavedSuccessMsg(true);
    setTimeout(() => setSavedSuccessMsg(false), 3000);
  };

  // Delete workout program
  const handleConfirmDeleteProgram = () => {
    if (!programToDelete) return;
    const deletedId = programToDelete.id;

    if (onDeleteWorkout) {
      onDeleteWorkout(deletedId);
    } else {
      storage.deleteWorkout(deletedId);
    }

    const remaining = workouts.filter(
      (w) => w.clientId === clientId && w.id !== deletedId
    );

    if (selectedProgramId === deletedId) {
      if (remaining.length > 0) {
        const nextProg = remaining[0];
        setSelectedProgramId(nextProg.id);
        setExpandedProgramId(nextProg.id);
        setEditingProgram(JSON.parse(JSON.stringify(nextProg)));
        setSelectedSplitId(nextProg.splits?.[0]?.id || '');
      } else {
        setSelectedProgramId('');
        setExpandedProgramId(null);
        setEditingProgram(null);
        setSelectedSplitId('');
      }
    } else if (expandedProgramId === deletedId) {
      setExpandedProgramId(null);
    }

    setProgramToDelete(null);
    setSavedSuccessMsg(true);
    setTimeout(() => setSavedSuccessMsg(false), 3000);
  };

  // Create a new Program for this client (completely blank: no splits, exercises, sets, reps, methods or weekdays automatically generated)
  const handleConfirmCreateProgram = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProgName.trim()) return;

    const newId = `prog-${Date.now()}`;

    const newProgram: WorkoutProgram = {
      id: newId,
      clientId,
      name: newProgName.trim(),
      goal: newProgGoal.trim(),
      startDate: newProgStartDate,
      endDate: newProgEndDate,
      splits: [],
      weekDays: [],
      exercises: [],
      createdAt: getLocalDateIso(),
    };

    onSaveWorkout(newProgram);
    shouldScrollToExpandedRef.current = true;
    setSelectedProgramId(newId);
    setExpandedProgramId(newId);
    setEditingProgram(newProgram);
    setSelectedSplitId('');
    setIsCreatingNewProgram(false);
    setNewProgName('');
  };

  // Active split currently displayed in editor
  const activeSplit = editingProgram?.splits?.find((s) => s.id === selectedSplitId) || editingProgram?.splits?.[0];

  // Persist in-progress workout edits locally in localStorage (Local-First) without writing to Firestore until user clicks "Salvar"
  useEffect(() => {
    if (!editingProgram) return;
    const allDays = Array.from(
      new Set((editingProgram.splits || []).flatMap((s) => s.weekDays || []))
    ).sort();
    const localDraft: WorkoutProgram = {
      ...editingProgram,
      weekDays: allDays,
      exercises: editingProgram.splits?.[0]?.exercises || [],
    };
    const currentLocal = storage.getWorkouts();
    const existsIdx = currentLocal.findIndex((w) => w.id === localDraft.id);
    if (existsIdx >= 0) {
      const nextList = [...currentLocal];
      nextList[existsIdx] = localDraft;
      storage.saveWorkouts(nextList);
    }
  }, [editingProgram]);

  // Helper to log all alterations made while building/editing workout in real time
  const logWorkoutChange = useCallback(
    (
      category: 'exercise' | 'set' | 'split' | 'program' | 'method' | 'combine',
      action: 'add' | 'edit' | 'remove' | 'combine' | 'reorder',
      title: string,
      detail: string,
      customSplitName?: string
    ) => {
      const now = new Date();
      const timeStr = now.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      const newEntry: WorkoutChangeLogItem = {
        id: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        time: timeStr,
        category,
        action,
        title,
        detail,
        splitName: customSplitName || activeSplit?.name || 'Geral',
      };
      setChangesLog((prev) => [newEntry, ...prev.slice(0, 99)]);
    },
    [activeSplit?.name]
  );

  // Toggle weekday for current split (allows multiple days or single day, without forcing days)
  const handleToggleSplitWeekDay = (dayId: number) => {
    if (!editingProgram || !activeSplit) return;

    const currentDays = activeSplit.weekDays || [];
    let updatedDays: number[];

    if (currentDays.includes(dayId)) {
      updatedDays = currentDays.filter((d) => d !== dayId);
    } else {
      updatedDays = [...currentDays, dayId].sort((a, b) => a - b);
    }

    const updatedSplits = (editingProgram.splits || []).map((s) =>
      s.id === activeSplit.id ? { ...s, weekDays: updatedDays } : s
    );

    setEditingProgram({
      ...editingProgram,
      splits: updatedSplits,
    });

    const dayName = WEEKDAYS.find((w) => w.id === dayId)?.label || `Dia ${dayId}`;
    const actionLabel = currentDays.includes(dayId) ? 'desmarcado' : 'adicionado';
    logWorkoutChange('split', 'edit', 'Dias da Semana Atualizados', `${dayName} ${actionLabel} em ${activeSplit.name}`);
  };

  // Add a new split (Treino A, Treino B, Treino C, etc.) completely blank without automatic exercises or presets
  const handleAddSplit = () => {
    if (!editingProgram) return;

    const currentSplits = editingProgram.splits || [];
    const nextLetter = String.fromCharCode(65 + currentSplits.length); // A, B, C, D...
    const newSplit: WorkoutSplit = {
      id: `split-${Date.now()}`,
      name: `Treino ${nextLetter}`,
      weekDays: [],
      exercises: [],
    };

    const updatedSplits = [...currentSplits, newSplit];
    setEditingProgram({
      ...editingProgram,
      splits: updatedSplits,
    });
    setSelectedSplitId(newSplit.id);
    logWorkoutChange('split', 'add', 'Nova Divisão Criada', `Divisão "${newSplit.name}" adicionada em branco`);
  };

  // Presets: Generate 1 Workout for each Weekday (Segunda a Sexta) with blank exercises
  const handleGenerateDailyWorkouts = () => {
    if (!editingProgram) return;

    const dailySplits: WorkoutSplit[] = [
      {
        id: `split-seg-${Date.now()}`,
        name: 'Treino de Segunda',
        weekDays: [1],
        exercises: [],
      },
      {
        id: `split-ter-${Date.now()}`,
        name: 'Treino de Terça',
        weekDays: [2],
        exercises: [],
      },
      {
        id: `split-qua-${Date.now()}`,
        name: 'Treino de Quarta',
        weekDays: [3],
        exercises: [],
      },
      {
        id: `split-qui-${Date.now()}`,
        name: 'Treino de Quinta',
        weekDays: [4],
        exercises: [],
      },
      {
        id: `split-sex-${Date.now()}`,
        name: 'Treino de Sexta',
        weekDays: [5],
        exercises: [],
      },
    ];

    setEditingProgram({
      ...editingProgram,
      splits: dailySplits,
    });
    setSelectedSplitId(dailySplits[0].id);
    logWorkoutChange('split', 'add', 'Treinos Diários Gerados', '5 divisões criadas para os dias da semana (Seg a Sex)');
  };

  // Remove a split
  const handleRemoveSplit = (splitId: string) => {
    if (!editingProgram) return;
    const removedSplit = (editingProgram.splits || []).find((s) => s.id === splitId);
    const remaining = (editingProgram.splits || []).filter((s) => s.id !== splitId);
    setEditingProgram({
      ...editingProgram,
      splits: remaining,
    });
    setSelectedSplitId(remaining.length > 0 ? remaining[0].id : '');
    logWorkoutChange('split', 'remove', 'Divisão Removida', `Divisão "${removedSplit?.name || 'Treino'}" foi excluída`);
  };

  // Update Split Name
  const handleUpdateSplitName = (newName: string) => {
    if (!editingProgram || !activeSplit) return;
    const oldName = activeSplit.name;
    const updated = editingProgram.splits.map((s) =>
      s.id === activeSplit.id ? { ...s, name: newName } : s
    );
    setEditingProgram({ ...editingProgram, splits: updated });
    logWorkoutChange('split', 'edit', 'Nome da Divisão Alterado', `"${oldName}" renomeada para "${newName}"`);
  };

  // EXERCISE DATABASE HANDLERS
  const openExerciseDbModal = (
    targetIndex: number | null = null,
    defaultMuscle?: MuscleGroup,
    isSubstitute: boolean = false
  ) => {
    setTargetExerciseIndexForDb(targetIndex);
    setIsSelectingSubstituteForDb(isSubstitute);
    if (defaultMuscle) {
      setDbSelectedMuscleFilter(defaultMuscle);
      setNewExMuscleGroup(defaultMuscle);
    } else if (targetIndex !== null && activeSplit?.exercises[targetIndex]) {
      setDbSelectedMuscleFilter(activeSplit.exercises[targetIndex].muscleGroup);
      setNewExMuscleGroup(activeSplit.exercises[targetIndex].muscleGroup);
    } else {
      setDbSelectedMuscleFilter('Todos');
    }
    setDbSearchQuery('');
    setDbPrimaryMuscleFilter('Todos');
    setDbSecondaryMuscleFilter('Todos');
    setDbEquipmentFilter('Todos');
    setActiveDbTab('catalog');
    setIsExerciseDbModalOpen(true);
  };

  const handleSelectExerciseFromDb = (dbExercise: DatabaseExercise) => {
    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === selectedSplitId) || prev.splits[0];
      if (!currentSplit) return prev;

      if (targetExerciseIndexForDb !== null && isSelectingSubstituteForDb) {
        const oldEx = currentSplit.exercises[targetExerciseIndexForDb];
        const updatedExercises = currentSplit.exercises.map((ex, i) =>
          i === targetExerciseIndexForDb
            ? {
                ...ex,
                substituteExerciseName: dbExercise.name,
                substituteMuscleGroup: dbExercise.muscleGroup,
              }
            : ex
        );
        const updatedSplits = prev.splits.map((s) =>
          s.id === currentSplit.id ? { ...s, exercises: updatedExercises } : s
        );
        logWorkoutChange(
          'exercise',
          'edit',
          'Exercício Substituto Definido',
          `"${dbExercise.name}" definido como substituto para "${oldEx?.name || 'Exercício'}"`,
          currentSplit.name
        );
        return { ...prev, splits: updatedSplits };
      } else if (targetExerciseIndexForDb !== null) {
        const oldEx = currentSplit.exercises[targetExerciseIndexForDb];
        const updatedExercises = currentSplit.exercises.map((ex, i) =>
          i === targetExerciseIndexForDb
            ? {
                ...ex,
                name: dbExercise.name,
                muscleGroup: dbExercise.muscleGroup,
                primaryMuscles: dbExercise.primaryMuscles,
                secondaryMuscles: dbExercise.secondaryMuscles,
                equipment: dbExercise.equipment,
                level: dbExercise.level,
                mechanic: dbExercise.mechanic,
                force: dbExercise.force,
                category: dbExercise.category,
                instructions: dbExercise.instructions,
                images: dbExercise.images,
                videoUrl: dbExercise.videoUrl,
                gifUrl: dbExercise.gifUrl,
                mediaType: dbExercise.mediaType,
              }
            : ex
        );
        const updatedSplits = prev.splits.map((s) =>
          s.id === currentSplit.id ? { ...s, exercises: updatedExercises } : s
        );
        logWorkoutChange('exercise', 'edit', 'Exercício Substituído', `"${oldEx?.name || 'Exercício'}" substituído por "${dbExercise.name}" (${dbExercise.muscleGroup})`, currentSplit.name);
        return { ...prev, splits: updatedSplits };
      } else {
        const newExId = `ex-${dbExercise.id}-${Date.now()}-${currentSplit.exercises.length + 1}`;
        const newExItem: ExerciseItem = {
          id: newExId,
          name: dbExercise.name,
          muscleGroup: dbExercise.muscleGroup,
          sets: 4,
          repZone: '8-12',
          restSeconds: 60,
          method: 'Normal',
          observations: '',
          extraBlocks: [],
          primaryMuscles: dbExercise.primaryMuscles,
          secondaryMuscles: dbExercise.secondaryMuscles,
          equipment: dbExercise.equipment,
          level: dbExercise.level,
          mechanic: dbExercise.mechanic,
          force: dbExercise.force,
          category: dbExercise.category,
          instructions: dbExercise.instructions,
          images: dbExercise.images,
          videoUrl: dbExercise.videoUrl,
          gifUrl: dbExercise.gifUrl,
          mediaType: dbExercise.mediaType,
          setDetails: [
            { id: `s-${newExId}-1`, setNumber: 1, repZone: '8-12', method: 'Normal' },
            { id: `s-${newExId}-2`, setNumber: 2, repZone: '8-12', method: 'Normal' },
            { id: `s-${newExId}-3`, setNumber: 3, repZone: '8-12', method: 'Normal' },
            { id: `s-${newExId}-4`, setNumber: 4, repZone: '8-12', method: 'Normal' },
          ],
        };
        setExpandedExerciseIds((exp) => ({ ...exp, [newExId]: true }));
        const updatedSplits = prev.splits.map((s) =>
          s.id === currentSplit.id ? { ...s, exercises: [...s.exercises, newExItem] } : s
        );
        logWorkoutChange('exercise', 'add', 'Exercício Adicionado', `"${dbExercise.name}" (${dbExercise.muscleGroup}) adicionado`, currentSplit.name);
        return { ...prev, splits: updatedSplits };
      }
    });

    setIsSelectingSubstituteForDb(false);
    setIsExerciseDbModalOpen(false);
  };

  const handleCreateAndAddExercise = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExName.trim()) return;

    const created = storage.addExerciseToDatabase(newExName, newExMuscleGroup);
    cloudSync.syncExerciseDatabase(created);
    const updatedDb = storage.getExerciseDatabase();
    setExerciseDatabase(updatedDb);

    handleSelectExerciseFromDb(created);
    setNewExName('');
  };

  const handleConfirmDeleteFromDb = () => {
    if (!exerciseToDeleteFromDb) return;
    const updatedDb = storage.deleteExerciseFromDatabase(exerciseToDeleteFromDb.id);
    cloudSync.removeExerciseFromDatabase(exerciseToDeleteFromDb.id);
    setExerciseDatabase(updatedDb);
    setExerciseToDeleteFromDb(null);
  };

  // Filtered exercises for the database modal
  const targetSubstituteMuscle =
    isSelectingSubstituteForDb &&
    targetExerciseIndexForDb !== null &&
    activeSplit?.exercises[targetExerciseIndexForDb]
      ? activeSplit.exercises[targetExerciseIndexForDb].muscleGroup
      : null;

  const targetMainExerciseName =
    isSelectingSubstituteForDb &&
    targetExerciseIndexForDb !== null &&
    activeSplit?.exercises[targetExerciseIndexForDb]
      ? activeSplit.exercises[targetExerciseIndexForDb].name.trim().toLowerCase()
      : null;

  const activeDbFilterCount =
    (dbPrimaryMuscleFilter !== 'Todos' ? 1 : 0) +
    (dbSecondaryMuscleFilter !== 'Todos' ? 1 : 0) +
    (dbEquipmentFilter !== 'Todos' ? 1 : 0);

  const filteredDbExercises = exerciseDatabase.filter((ex) => {
    const matchesMuscle = targetSubstituteMuscle
      ? ex.muscleGroup === targetSubstituteMuscle
      : dbSelectedMuscleFilter === 'Todos' || ex.muscleGroup === dbSelectedMuscleFilter;
    const isNotSameMain = targetMainExerciseName
      ? ex.name.trim().toLowerCase() !== targetMainExerciseName
      : true;
    const matchesPrimary =
      dbPrimaryMuscleFilter === 'Todos' ||
      (ex.primaryMuscles || []).includes(dbPrimaryMuscleFilter);
    const matchesSecondary =
      dbSecondaryMuscleFilter === 'Todos' ||
      (ex.secondaryMuscles || []).includes(dbSecondaryMuscleFilter);
    const matchesEquipment =
      dbEquipmentFilter === 'Todos' ||
      (ex.equipment || 'peso do corpo').toLowerCase() === dbEquipmentFilter.toLowerCase();
    const query = dbSearchQuery.toLowerCase().trim();
    const matchesSearch =
      !query ||
      ex.name.toLowerCase().includes(query) ||
      ex.muscleGroup.toLowerCase().includes(query) ||
      (ex.equipment || '').toLowerCase().includes(query) ||
      (ex.primaryMuscles || []).some((m) => m.toLowerCase().includes(query));
    return (
      matchesMuscle &&
      isNotSameMain &&
      matchesPrimary &&
      matchesSecondary &&
      matchesEquipment &&
      matchesSearch
    );
  });

  // EXERCISE CRUD INSIDE ACTIVE SPLIT
  const addExercise = () => {
    openExerciseDbModal(null);
  };

  // Polymorphic updateExercise: supports single field or multi-field partial updates
  function updateExercise(index: number, updates: Partial<ExerciseItem>): void;
  function updateExercise<K extends keyof ExerciseItem>(
    index: number,
    fieldOrUpdates: K,
    value?: ExerciseItem[K]
  ): void;
  function updateExercise<K extends keyof ExerciseItem>(
    index: number,
    fieldOrUpdates: K | Partial<ExerciseItem>,
    value?: ExerciseItem[K]
  ) {
    const patch: Partial<ExerciseItem> =
      typeof fieldOrUpdates === 'string'
        ? { [fieldOrUpdates]: value }
        : fieldOrUpdates;

    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === selectedSplitId) || prev.splits[0];
      if (!currentSplit || !currentSplit.exercises[index]) return prev;

      const target = currentSplit.exercises[index];
      const updatedExercises = currentSplit.exercises.map((ex, i) =>
        i === index ? { ...ex, ...patch } : ex
      );

      const updatedSplits = prev.splits.map((s) =>
        s.id === currentSplit.id ? { ...s, exercises: updatedExercises } : s
      );

      if (patch.name && patch.name !== target.name) {
        logWorkoutChange('exercise', 'edit', 'Nome do Exercício Alterado', `"${target.name}" renomeado para "${patch.name}"`, currentSplit.name);
      } else if (patch.muscleGroup && patch.muscleGroup !== target.muscleGroup) {
        logWorkoutChange('exercise', 'edit', 'Grupo Muscular Alterado', `"${target.name}": grupo ${patch.muscleGroup}`, currentSplit.name);
      }

      return { ...prev, splits: updatedSplits };
    });
  }

  const removeExercise = (index: number) => {
    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === selectedSplitId) || prev.splits[0];
      if (!currentSplit) return prev;

      const target = currentSplit.exercises[index];
      if (target) {
        setExpandedExerciseIds((exp) => {
          const next = { ...exp };
          delete next[target.id];
          return next;
        });
        logWorkoutChange('exercise', 'remove', 'Exercício Removido', `"${target.name}" excluído de ${currentSplit.name}`, currentSplit.name);
      }

      const updatedExercises = currentSplit.exercises.filter((_, i) => i !== index);
      const updatedSplits = prev.splits.map((s) =>
        s.id === currentSplit.id ? { ...s, exercises: updatedExercises } : s
      );

      return { ...prev, splits: updatedSplits };
    });
  };

  // Helper to guarantee setDetails exists for an exercise
  const getExerciseSetDetails = (ex: ExerciseItem): ExerciseSetDetail[] => {
    if (ex.setDetails && ex.setDetails.length > 0) {
      return ex.setDetails;
    }
    const count = Math.max(1, ex.sets || 3);
    return Array.from({ length: count }).map((_, i) => ({
      id: `s-${ex.id}-${i + 1}`,
      setNumber: i + 1,
      repZone: ex.repZone || '8-12',
      method: ex.method || 'Normal',
    }));
  };

  const handleToggleExerciseExpand = (exId: string) => {
    if (preventClickDueToHoldRef.current) {
      preventClickDueToHoldRef.current = false;
      return;
    }
    setExpandedExerciseIds((prev) => ({
      ...prev,
      [exId]: !prev[exId],
    }));
  };

  // Reorder exercises: move an exercise from one index to another in activeSplit
  const reorderExercises = useCallback((fromIndex: number, toIndex: number) => {
    if (!activeSplit || fromIndex === toIndex) return;
    if (fromIndex < 0 || toIndex < 0) return;
    if (fromIndex >= activeSplit.exercises.length || toIndex >= activeSplit.exercises.length) return;

    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === activeSplit.id) || prev.splits[0];
      if (!currentSplit) return prev;

      const list = [...currentSplit.exercises];
      const [movedItem] = list.splice(fromIndex, 1);
      list.splice(toIndex, 0, movedItem);

      const updatedSplits = prev.splits.map((s) =>
        s.id === currentSplit.id ? { ...s, exercises: list } : s
      );

      return { ...prev, splits: updatedSplits };
    });

    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(35);
      } catch {}
    }
  }, [activeSplit]);

  const moveExerciseUp = useCallback((exIndex: number) => {
    if (exIndex > 0) {
      reorderExercises(exIndex, exIndex - 1);
    }
  }, [reorderExercises]);

  const moveExerciseDown = useCallback((exIndex: number) => {
    if (activeSplit && exIndex < activeSplit.exercises.length - 1) {
      reorderExercises(exIndex, exIndex + 1);
    }
  }, [activeSplit, reorderExercises]);

  const cancelHold = useCallback(() => {
    if (holdTimeoutRef.current) {
      clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    setHoldingExerciseId(null);
    setHoldProgress(0);
  }, []);

  // Long press handler & direct slide in reorder mode
  const handleExercisePointerDown = useCallback((
    e: React.PointerEvent,
    exId: string,
    exIndex: number
  ) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a, [data-no-hold]')) {
      return;
    }

    // Se já estiver no Modo de Reordenação, seleciona e inicia o deslize imediatamente
    if (isReorderMode) {
      setActiveMovingExerciseId(exId);
      setDraggingIndex(exIndex);
      setDragHoverIndex(exIndex);
      preventClickDueToHoldRef.current = true;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {}
      return;
    }

    cancelHold();
    holdStartPosRef.current = { x: e.clientX, y: e.clientY };
    preventClickDueToHoldRef.current = false;
    setHoldingExerciseId(exId);
    setHoldProgress(0);

    const targetElement = e.currentTarget as HTMLElement;
    const pointerId = e.pointerId;

    const startTime = Date.now();
    holdIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(100, (elapsed / 2000) * 100);
      setHoldProgress(progress);
    }, 30);

    holdTimeoutRef.current = setTimeout(() => {
      if (holdIntervalRef.current) {
        clearInterval(holdIntervalRef.current);
        holdIntervalRef.current = null;
      }
      preventClickDueToHoldRef.current = true;
      setHoldingExerciseId(null);
      setHoldProgress(0);
      setIsReorderMode(true);
      setActiveMovingExerciseId(exId);
      setDraggingIndex(exIndex);
      setDragHoverIndex(exIndex);

      if (typeof window !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([70, 40, 70]);
        } catch {}
      }

      try {
        targetElement.setPointerCapture(pointerId);
      } catch {}
    }, 2000);
  }, [cancelHold, isReorderMode]);

  const handleExercisePointerMove = useCallback((
    e: React.PointerEvent,
    exId: string
  ) => {
    if (holdingExerciseId === exId && holdStartPosRef.current) {
      const dist = Math.hypot(
        e.clientX - holdStartPosRef.current.x,
        e.clientY - holdStartPosRef.current.y
      );
      if (dist > 12) {
        cancelHold();
      }
    }

    // Deslize tátil direto: ao passar o dedo/mouse sobre outro exercício, alterna a ordem diretamente
    if (isReorderMode && draggingIndex !== null) {
      const elem = document.elementFromPoint(e.clientX, e.clientY);
      const card = elem?.closest('[data-exercise-idx]');
      if (card) {
        const targetIdx = Number(card.getAttribute('data-exercise-idx'));
        if (!isNaN(targetIdx) && targetIdx !== draggingIndex) {
          reorderExercises(draggingIndex, targetIdx);
          setDraggingIndex(targetIdx);
          setDragHoverIndex(targetIdx);

          if (typeof window !== 'undefined' && 'vibrate' in navigator) {
            try {
              navigator.vibrate(25);
            } catch {}
          }
        }
      }
    }
  }, [cancelHold, holdingExerciseId, isReorderMode, draggingIndex, reorderExercises]);

  const handleExercisePointerUp = useCallback((
    e: React.PointerEvent,
    _exId: string,
    _exIndex: number
  ) => {
    cancelHold();
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}

    setDraggingIndex(null);
    setDragHoverIndex(null);

    setTimeout(() => {
      preventClickDueToHoldRef.current = false;
    }, 250);
  }, [cancelHold]);

  const handleExercisePointerCancel = useCallback((e: React.PointerEvent) => {
    cancelHold();
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    setDraggingIndex(null);
    setDragHoverIndex(null);
    preventClickDueToHoldRef.current = false;
  }, [cancelHold]);

  useEffect(() => {
    return () => {
      if (holdTimeoutRef.current) clearTimeout(holdTimeoutRef.current);
      if (holdIntervalRef.current) clearInterval(holdIntervalRef.current);
    };
  }, []);

  const handleExpandAllExercises = () => {
    if (!activeSplit) return;
    const allExpanded: Record<string, boolean> = {};
    activeSplit.exercises.forEach((ex) => {
      allExpanded[ex.id] = true;
    });
    setExpandedExerciseIds(allExpanded);
  };

  const handleCollapseAllExercises = () => {
    setExpandedExerciseIds({});
  };

  // Add individual set to exercise
  const handleAddSetToExercise = (exIndex: number) => {
    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === selectedSplitId) || prev.splits[0];
      if (!currentSplit || !currentSplit.exercises[exIndex]) return prev;

      const targetEx = currentSplit.exercises[exIndex];
      const currentSets = getExerciseSetDetails(targetEx);
      const lastSet = currentSets[currentSets.length - 1];
      const newSetNumber = currentSets.length + 1;
      const newSet: ExerciseSetDetail = {
        id: `s-${targetEx.id}-${Date.now()}-${newSetNumber}`,
        setNumber: newSetNumber,
        repZone: lastSet?.repZone || targetEx.repZone || '8-12',
        suggestedWeightKg: lastSet?.suggestedWeightKg,
        method: lastSet?.method || targetEx.method || 'Normal',
      };

      const updatedSets = [...currentSets, newSet];
      const updatedExercises = currentSplit.exercises.map((ex, i) =>
        i === exIndex
          ? {
              ...ex,
              sets: updatedSets.length,
              setDetails: updatedSets,
            }
          : ex
      );

      const updatedSplits = prev.splits.map((s) =>
        s.id === currentSplit.id ? { ...s, exercises: updatedExercises } : s
      );

      logWorkoutChange('set', 'add', 'Série Adicionada', `Série ${newSetNumber} adicionada em "${targetEx.name}"`, currentSplit.name);
      return { ...prev, splits: updatedSplits };
    });
  };

  // Remove individual set from exercise
  const handleRemoveSetFromExercise = (exIndex: number, setIndex: number) => {
    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === selectedSplitId) || prev.splits[0];
      if (!currentSplit || !currentSplit.exercises[exIndex]) return prev;

      const targetEx = currentSplit.exercises[exIndex];
      const currentSets = getExerciseSetDetails(targetEx);
      if (currentSets.length <= 1) return prev; // Keep at least 1 set

      const filtered = currentSets.filter((_, idx) => idx !== setIndex);
      const renumbered = filtered.map((s, idx) => ({ ...s, setNumber: idx + 1 }));

      const updatedExercises = currentSplit.exercises.map((ex, i) =>
        i === exIndex
          ? {
              ...ex,
              sets: renumbered.length,
              setDetails: renumbered,
            }
          : ex
      );

      const updatedSplits = prev.splits.map((s) =>
        s.id === currentSplit.id ? { ...s, exercises: updatedExercises } : s
      );

      logWorkoutChange('set', 'remove', 'Série Removida', `Série ${setIndex + 1} removida de "${targetEx.name}"`, currentSplit.name);
      return { ...prev, splits: updatedSplits };
    });
  };

  // Update detail of an individual set (repZone, suggestedWeightKg, method, notes)
  const handleUpdateSetDetail = <K extends keyof ExerciseSetDetail>(
    exIndex: number,
    setIndex: number,
    field: K,
    value: ExerciseSetDetail[K]
  ) => {
    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === selectedSplitId) || prev.splits[0];
      if (!currentSplit || !currentSplit.exercises[exIndex]) return prev;

      const targetEx = currentSplit.exercises[exIndex];
      const currentSets = getExerciseSetDetails(targetEx);
      const updatedSets = currentSets.map((s, idx) => {
        if (idx !== setIndex) return s;

        const updatedSet: ExerciseSetDetail = { ...s, [field]: value };
        if (field === 'method') {
          const newMethod = value as string;
          if (isMethodWithSubsets(newMethod, customMethods)) {
            const isCustomMatch = customMethods.some(
              (cm) =>
                cm.name.trim().toLowerCase() === newMethod.trim().toLowerCase() &&
                cm.hasSubSets
            );
            if (isCustomMatch || !updatedSet.subSets || updatedSet.subSets.length === 0) {
              updatedSet.subSets = getInitialSubSetsForMethod(
                newMethod,
                updatedSet.repZone,
                updatedSet.suggestedWeightKg,
                customMethods
              );
            }
          }
        }
        return updatedSet;
      });

      const updatedExercises = currentSplit.exercises.map((ex, i) => {
        if (i === exIndex) {
          const updatedEx = {
            ...ex,
            setDetails: updatedSets,
          };
          if (field === 'repZone' && setIndex === 0) {
            updatedEx.repZone = value as string;
          }
          if (field === 'method') {
            const firstSpecial = updatedSets.find((st) => st.method && st.method !== 'Normal');
            updatedEx.method = firstSpecial ? firstSpecial.method : 'Normal';
          }
          return updatedEx;
        }
        return ex;
      });

      const updatedSplits = prev.splits.map((s) =>
        s.id === currentSplit.id ? { ...s, exercises: updatedExercises } : s
      );

      if (field === 'suggestedWeightKg') {
        const numericVal = value as ExerciseSetDetail['suggestedWeightKg'];
        logWorkoutChange('set', 'edit', 'Carga Sugerida Alterada', `"${targetEx.name}" Série ${setIndex + 1}: carga ${numericVal != null ? `${numericVal} kg` : 'sem numeração'}`, currentSplit.name);
      } else if (field === 'repZone') {
        logWorkoutChange('set', 'edit', 'Repetições Alteradas', `"${targetEx.name}" Série ${setIndex + 1}: ${value} reps`, currentSplit.name);
      } else if (field === 'method') {
        logWorkoutChange('method', 'edit', 'Método Alterado', `"${targetEx.name}" Série ${setIndex + 1}: método ${value}`, currentSplit.name);
      }

      return { ...prev, splits: updatedSplits };
    });
  };

  // Add a subsérie to a specific set
  const handleAddSubSetToSet = (exIndex: number, setIndex: number) => {
    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === selectedSplitId) || prev.splits[0];
      if (!currentSplit || !currentSplit.exercises[exIndex]) return prev;

      const targetEx = currentSplit.exercises[exIndex];
      const currentSets = getExerciseSetDetails(targetEx);
      const targetSet = currentSets[setIndex];
      if (!targetSet) return prev;

      const currentSubSets = targetSet.subSets || [];
      const nextSubNumber = currentSubSets.length + 1;
      const lastSub = currentSubSets[currentSubSets.length - 1];
      const baseWeight = lastSub?.suggestedWeightKg ?? targetSet.suggestedWeightKg;

      const newSubSet = getDefaultSubSetData(
        targetSet.method || 'Drop-Set Tradicional',
        nextSubNumber,
        targetSet.repZone,
        baseWeight
      );

      const updatedSets = currentSets.map((s, idx) =>
        idx === setIndex
          ? {
              ...s,
              subSets: [...currentSubSets, newSubSet],
            }
          : s
      );

      const updatedExercises = currentSplit.exercises.map((ex, i) =>
        i === exIndex ? { ...ex, setDetails: updatedSets } : ex
      );

      const updatedSplits = prev.splits.map((s) =>
        s.id === currentSplit.id ? { ...s, exercises: updatedExercises } : s
      );

      return { ...prev, splits: updatedSplits };
    });
  };

  // Remove a subsérie from a specific set
  const handleRemoveSubSetFromSet = (
    exIndex: number,
    setIndex: number,
    subSetIndex: number
  ) => {
    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === selectedSplitId) || prev.splits[0];
      if (!currentSplit || !currentSplit.exercises[exIndex]) return prev;

      const targetEx = currentSplit.exercises[exIndex];
      const currentSets = getExerciseSetDetails(targetEx);
      const targetSet = currentSets[setIndex];
      if (!targetSet || !targetSet.subSets) return prev;

      const filteredSubSets = targetSet.subSets.filter((_, i) => i !== subSetIndex);
      const renumberedSubSets = filteredSubSets.map((sub, i) => ({
        ...sub,
        subSetNumber: i + 1,
      }));

      const updatedSets = currentSets.map((s, idx) =>
        idx === setIndex
          ? {
              ...s,
              subSets: renumberedSubSets,
            }
          : s
      );

      const updatedExercises = currentSplit.exercises.map((ex, i) =>
        i === exIndex ? { ...ex, setDetails: updatedSets } : ex
      );

      const updatedSplits = prev.splits.map((s) =>
        s.id === currentSplit.id ? { ...s, exercises: updatedExercises } : s
      );

      return { ...prev, splits: updatedSplits };
    });
  };

  // Update a field inside a subsérie
  const handleUpdateSubSetDetail = <K extends keyof ExerciseSubSetDetail>(
    exIndex: number,
    setIndex: number,
    subSetIndex: number,
    field: K,
    value: ExerciseSubSetDetail[K]
  ) => {
    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === selectedSplitId) || prev.splits[0];
      if (!currentSplit || !currentSplit.exercises[exIndex]) return prev;

      const targetEx = currentSplit.exercises[exIndex];
      const currentSets = getExerciseSetDetails(targetEx);
      const targetSet = currentSets[setIndex];
      if (!targetSet || !targetSet.subSets) return prev;

      const updatedSubSets = targetSet.subSets.map((sub, i) =>
        i === subSetIndex ? { ...sub, [field]: value } : sub
      );

      const updatedSets = currentSets.map((s, idx) =>
        idx === setIndex
          ? {
              ...s,
              subSets: updatedSubSets,
            }
          : s
      );

      const updatedExercises = currentSplit.exercises.map((ex, i) =>
        i === exIndex ? { ...ex, setDetails: updatedSets } : ex
      );

      const updatedSplits = prev.splits.map((s) =>
        s.id === currentSplit.id ? { ...s, exercises: updatedExercises } : s
      );

      return { ...prev, splits: updatedSplits };
    });
  };

  // Apply method to all sets of an exercise
  const handleApplyMethodToAllSets = (exIndex: number, method: string) => {
    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === selectedSplitId) || prev.splits[0];
      if (!currentSplit || !currentSplit.exercises[exIndex]) return prev;

      const targetEx = currentSplit.exercises[exIndex];
      const currentSets = getExerciseSetDetails(targetEx);
      const firstSetSubSets = currentSets[0]?.subSets;

      const updatedSets = currentSets.map((s, idx) => {
        const updated: ExerciseSetDetail = { ...s, method };
        if (isMethodWithSubsets(method, customMethods)) {
          if (idx === 0 && firstSetSubSets && firstSetSubSets.length > 0) {
            updated.subSets = firstSetSubSets;
          } else if (firstSetSubSets && firstSetSubSets.length > 0) {
            // Clone template from set 1
            updated.subSets = firstSetSubSets.map((sub, subIdx) => ({
              ...sub,
              id: `subset-${s.id}-${Date.now()}-${subIdx + 1}`,
              suggestedWeightKg: sub.suggestedWeightKg ?? s.suggestedWeightKg,
            }));
          } else {
            updated.subSets = getInitialSubSetsForMethod(
              method,
              s.repZone,
              s.suggestedWeightKg,
              customMethods
            );
          }
        }
        return updated;
      });

      const updatedExercises = currentSplit.exercises.map((ex, i) =>
        i === exIndex
          ? {
              ...ex,
              method,
              setDetails: updatedSets,
            }
          : ex
      );

      const updatedSplits = prev.splits.map((s) =>
        s.id === currentSplit.id ? { ...s, exercises: updatedExercises } : s
      );

      return { ...prev, splits: updatedSplits };
    });
  };

  // COMBINATION HANDLERS
  const handleOpenCombineModal = () => {
    setSelectedExerciseIdsToCombine([]);
    setCombinationLabel('Bi-Set');
    setIsCombineModalOpen(true);
  };

  const handleToggleSelectExerciseForCombine = (exId: string) => {
    setSelectedExerciseIdsToCombine((prev) => {
      const isSelected = prev.includes(exId);
      const updated = isSelected ? prev.filter((id) => id !== exId) : [...prev, exId];
      if (updated.length === 2) setCombinationLabel('Bi-Set');
      else if (updated.length === 3) setCombinationLabel('Tri-Set');
      else if (updated.length > 3) setCombinationLabel('Super-Série');
      return updated;
    });
  };

  const handleConfirmCombineExercises = () => {
    if (!editingProgram || !activeSplit || selectedExerciseIdsToCombine.length < 2) return;

    const comboId = `combo-${Date.now()}`;
    const label =
      combinationLabel ||
      (selectedExerciseIdsToCombine.length === 2
        ? 'Bi-Set'
        : selectedExerciseIdsToCombine.length === 3
        ? 'Tri-Set'
        : 'Super-Série');

    const selectedExs: ExerciseItem[] = [];
    selectedExerciseIdsToCombine.forEach((id, idx) => {
      const found = activeSplit.exercises.find((e) => e.id === id);
      if (found) {
        selectedExs.push({
          ...found,
          combinationGroupId: comboId,
          combinationLabel: label,
          combinationOrder: idx + 1,
        });
      }
    });

    const firstIndex = activeSplit.exercises.findIndex((e) =>
      selectedExerciseIdsToCombine.includes(e.id)
    );
    const remaining = activeSplit.exercises.filter(
      (e) => !selectedExerciseIdsToCombine.includes(e.id)
    );

    const insertAt = Math.max(0, firstIndex);
    const newExercises = [
      ...remaining.slice(0, insertAt),
      ...selectedExs,
      ...remaining.slice(insertAt),
    ];

    const updatedSplits = editingProgram.splits.map((s) =>
      s.id === activeSplit.id ? { ...s, exercises: newExercises } : s
    );

    setEditingProgram({
      ...editingProgram,
      splits: updatedSplits,
    });

    setIsCombineModalOpen(false);
    setSelectedExerciseIdsToCombine([]);
    logWorkoutChange(
      'combine',
      'combine',
      'Combinação de Exercícios',
      `${selectedExs.length} exercícios combinados em ${label} (${selectedExs.map((e) => e.name).join(' + ')})`,
      activeSplit.name
    );
  };

  const handleUncombineGroup = (groupId: string) => {
    if (!editingProgram || !activeSplit) return;

    const updatedExercises = activeSplit.exercises.map((ex) =>
      ex.combinationGroupId === groupId
        ? {
            ...ex,
            combinationGroupId: undefined,
            combinationLabel: undefined,
            combinationOrder: undefined,
          }
        : ex
    );

    const updatedSplits = editingProgram.splits.map((s) =>
      s.id === activeSplit.id ? { ...s, exercises: updatedExercises } : s
    );

    setEditingProgram({
      ...editingProgram,
      splits: updatedSplits,
    });
    logWorkoutChange('combine', 'edit', 'Combinação Desfeita', 'Exercícios retornados para séries individuais', activeSplit.name);
  };

  const handleQuickCombineWithNext = (exIndex: number) => {
    if (!editingProgram || !activeSplit) return;
    if (exIndex >= activeSplit.exercises.length - 1) return;

    const comboId = `combo-${Date.now()}`;
    const updatedExercises = activeSplit.exercises.map((ex, idx) => {
      if (idx === exIndex) {
        return {
          ...ex,
          combinationGroupId: comboId,
          combinationLabel: 'Bi-Set',
          combinationOrder: 1,
        };
      }
      if (idx === exIndex + 1) {
        return {
          ...ex,
          combinationGroupId: comboId,
          combinationLabel: 'Bi-Set',
          combinationOrder: 2,
        };
      }
      return ex;
    });

    const updatedSplits = editingProgram.splits.map((s) =>
      s.id === activeSplit.id ? { ...s, exercises: updatedExercises } : s
    );

    setEditingProgram({
      ...editingProgram,
      splits: updatedSplits,
    });
    logWorkoutChange('combine', 'combine', 'Bi-Set Rápido Criado', `Exercício combinado com o próximo em Bi-Set`, activeSplit.name);
  };

  const handleAddQuickBlankExercise = () => {
    setEditingProgram((prev) => {
      if (!prev) return null;
      const currentSplit =
        prev.splits.find((s) => s.id === selectedSplitId) || prev.splits[0];
      if (!currentSplit) return prev;

      const newExId = `ex-custom-${Date.now()}-${currentSplit.exercises.length + 1}`;
      const newExItem: ExerciseItem = {
        id: newExId,
        name: `Novo Exercício ${currentSplit.exercises.length + 1}`,
        muscleGroup: 'Peitoral',
        sets: 3,
        repZone: '10-12',
        restSeconds: 60,
        method: 'Normal',
        observations: '',
        extraBlocks: [],
        setDetails: [
          { id: `s-${newExId}-1`, setNumber: 1, repZone: '10-12', method: 'Normal' },
          { id: `s-${newExId}-2`, setNumber: 2, repZone: '10-12', method: 'Normal' },
          { id: `s-${newExId}-3`, setNumber: 3, repZone: '10-12', method: 'Normal' },
        ],
      };

      setExpandedExerciseIds((exp) => ({ ...exp, [newExId]: true }));

      const updatedSplits = prev.splits.map((s) =>
        s.id === currentSplit.id ? { ...s, exercises: [...s.exercises, newExItem] } : s
      );
      logWorkoutChange('exercise', 'add', 'Exercício Manual Adicionado', `"${newExItem.name}" adicionado à divisão ${currentSplit.name}`, currentSplit.name);
      return { ...prev, splits: updatedSplits };
    });
  };

  // SAVE WHOLE PROGRAM
  const handleSaveAll = () => {
    if (!editingProgram) return;

    // Collect all unique weekDays across all splits
    const allDays = Array.from(
      new Set(editingProgram.splits.flatMap((s) => s.weekDays))
    ).sort();

    const programToSave: WorkoutProgram = {
      ...editingProgram,
      weekDays: allDays,
      exercises: editingProgram.splits[0]?.exercises || [],
    };

    onSaveWorkout(programToSave);
    setSavedSuccessMsg(true);
    setTimeout(() => setSavedSuccessMsg(false), 3000);
    logWorkoutChange('program', 'edit', 'Treino Salvo com Sucesso', `Programa "${editingProgram.name}" salvo com ${allDays.length} dias configurados`);
  };

  // START EXECUTION FOR CURRENT SPLIT
  const handleExecuteCurrentSplit = () => {
    if (!editingProgram || !activeSplit) return;

    const executionProgram: WorkoutProgram = {
      id: `${editingProgram.id}-${activeSplit.id}`,
      clientId: editingProgram.clientId,
      name: `${editingProgram.name} • ${activeSplit.name}`,
      goal: editingProgram.goal,
      startDate: editingProgram.startDate,
      endDate: editingProgram.endDate,
      splits: [activeSplit],
      weekDays: activeSplit.weekDays,
      exercises: activeSplit.exercises,
      createdAt: editingProgram.createdAt,
    };

    handleSaveAll();
    onStartExecution(executionProgram);
  };

  // Calculate volume distribution for current split
  const volumeByMuscle = (activeSplit?.exercises || []).reduce(
    (acc, ex) => {
      const setsNum = Number(ex.sets) || 0;
      const group = ex.muscleGroup || 'Peitoral';
      acc[group] = (acc[group] || 0) + setsNum;
      return acc;
    },
    {} as Record<string, number>
  );

  const totalSplitSets = Object.values(volumeByMuscle).reduce((a, b) => a + b, 0);

  const totalExercisesInProgram = (editingProgram?.splits || []).reduce(
    (acc, s) => acc + (s.exercises?.length || 0),
    0
  );
  const totalSetsInProgram = (editingProgram?.splits || []).reduce(
    (acc, s) =>
      acc +
      (s.exercises || []).reduce((subAcc, ex) => subAcc + (Number(ex.sets) || 0), 0),
    0
  );

  // Render individual exercise card with collapsed view and expanded per-set editor
  const renderExerciseCard = (
    ex: ExerciseItem,
    exIndex: number,
    comboInfo?: {
      isCombined: boolean;
      comboLabel: string;
      comboOrder: number;
      comboTotal: number;
      comboGroupId: string;
    }
  ) => {
    const isExpanded = !!expandedExerciseIds[ex.id];
    const setDetails = getExerciseSetDetails(ex);
    const isHoldingThis = holdingExerciseId === ex.id;
    const isMovingThis = activeMovingExerciseId === ex.id;
    const isDragOver = dragHoverIndex === exIndex && draggingIndex !== exIndex;
    const isCurrentlyDragging = draggingIndex === exIndex;

    // Collect distinct non-normal methods across sets
    const specialMethods = Array.from(
      new Set(
        setDetails
          .map((s) => s.method)
          .filter((m): m is string => !!m && m !== 'Normal')
      )
    );
    const displayMethod =
      specialMethods.length > 0
        ? specialMethods.join(' • ')
        : ex.method && ex.method !== 'Normal'
        ? ex.method
        : 'Normal';

    return (
      <div
        key={ex.id}
        data-exercise-idx={exIndex}
        draggable={isReorderMode}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', String(exIndex));
          setDraggingIndex(exIndex);
          setActiveMovingExerciseId(ex.id);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (dragHoverIndex !== exIndex) {
            setDragHoverIndex(exIndex);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          const from = Number(e.dataTransfer.getData('text/plain'));
          if (!isNaN(from) && from !== exIndex) {
            reorderExercises(from, exIndex);
          }
          setDraggingIndex(null);
          setDragHoverIndex(null);
        }}
        onDragEnd={() => {
          setDraggingIndex(null);
          setDragHoverIndex(null);
        }}
        onPointerDown={(e) => handleExercisePointerDown(e, ex.id, exIndex)}
        onPointerMove={(e) => handleExercisePointerMove(e, ex.id)}
        onPointerUp={(e) => handleExercisePointerUp(e, ex.id, exIndex)}
        onPointerCancel={handleExercisePointerCancel}
        style={{ touchAction: isReorderMode || isHoldingThis ? 'none' : 'pan-y' }}
        className={`relative rounded-2xl border transition-all duration-200  ${
          isDragOver
            ? 'border-2 border-dashed border-slate-800   bg-cyan-950/40 scale-[1.01]'
            : isMovingThis
            ? 'bg-slate-950 border-2 border-slate-800       scale-[1.01]'
            : isHoldingThis
            ? 'bg-slate-950 border-2 border-slate-800   '
            : isExpanded
            ? 'bg-slate-950 border-slate-800  '
            : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
        } ${isCurrentlyDragging ? 'opacity-90' : ''}`}
      >
        {/* HOLD PROGRESS BAR AT TOP (FILLS SMOOTHLY ACROSS 2 SECONDS) */}
        {isHoldingThis && (
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-slate-800 rounded-t-2xl overflow-hidden z-30">
            <div
              className="h-full bg-cyan-400 transition-all duration-75"
              style={{ width: `${holdProgress}%` }}
            />
          </div>
        )}

        {/* FLOATING BADGE WHILE HOLDING */}
        {isHoldingThis && (
          <div className="absolute -top-3.5 right-4 z-40 bg-slate-900 border border-slate-800 text-cyan-300 px-3 py-1 rounded-full text-[11px] font-black  flex items-center gap-1.5 animate-pulse">
            <Clock className="w-3.5 h-3.5 text-cyan-400" />
            <span>Segure 2s para mover ({Math.round(holdProgress)}%)</span>
          </div>
        )}

        {/* ACTIVE MOVE BADGE - DESTAQUE VISUAL COM ANEL E BORDA CIANO VIBRANTE E BADGE INDICATIVO */}
        {isMovingThis && (
          <div className="px-3.5 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs font-bold text-cyan-300 rounded-t-2xl">
            <div className="flex items-center gap-2">
              <span className="flex h-2.5 w-2.5 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-400"></span>
              </span>
              <span className="font-extrabold text-cyan-200">Exercício Selecionado para Mover</span>
              <span className="px-2.5 py-0.5 rounded-full bg-cyan-400 text-slate-950 font-black text-[10px] ">
                Posição #{exIndex + 1}
              </span>
            </div>
            <span className="text-[11px] text-cyan-300/90 font-medium hidden sm:inline">
              Deslize sobre outro exercício para alternar a ordem diretamente
            </span>
          </div>
        )}

        {/* RECOLHIDO: BARRA DE RESUMO COMPACTA (CARD RECOLHIDO) */}
        {!isExpanded ? (
          <div
            onClick={() => handleToggleExerciseExpand(ex.id)}
            className="p-3 sm:p-3.5 flex items-center justify-between gap-2.5 cursor-pointer hover:bg-slate-900/40 rounded-2xl transition select-none"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {/* GRIP HANDLE */}
              <div
                className={`p-1.5 rounded-lg cursor-grab active:cursor-grabbing transition flex-shrink-0 touch-none ${
                  isMovingThis
                    ? 'text-cyan-300 bg-cyan-500/20  '
                    : 'text-slate-500 hover:text-cyan-400 hover:bg-slate-800'
                }`}
                title="Pressione e segure por 2s para mover ou arraste"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setIsReorderMode(true);
                  setActiveMovingExerciseId(ex.id);
                  setDraggingIndex(exIndex);
                  setDragHoverIndex(exIndex);
                  try {
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  } catch {}
                }}
              >
                <GripVertical className="w-4 h-4" />
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-sm text-white truncate">
                    {ex.name}
                  </span>
                  {comboInfo && (
                    <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 font-extrabold text-[10px] border border-slate-800 flex items-center gap-1">
                      <Link2 className="w-3 h-3" />
                      <span>
                        {comboInfo.comboLabel} ({comboInfo.comboOrder}/{comboInfo.comboTotal})
                      </span>
                    </span>
                  )}
                  {ex.substituteExerciseName && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 font-bold text-[10px] border border-slate-800 flex items-center gap-1">
                      <ArrowLeftRight className="w-3 h-3 text-amber-400" />
                      <span>Substituto: {ex.substituteExerciseName}</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap">
                  <span className="font-mono font-bold text-slate-300">
                    {setDetails.length} série{setDetails.length > 1 ? 's' : ''}
                  </span>
                  <span>•</span>
                  <span className="font-mono text-cyan-300 font-semibold">
                    Zona: {ex.repZone || '8-12'} reps
                  </span>
                  <span>•</span>
                  {specialMethods.length > 0 || (ex.method && ex.method !== 'Normal') ? (
                    <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-slate-800 text-amber-300 font-extrabold text-[11px] truncate max-w-[240px]">
                      {displayMethod}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 font-semibold text-[10px]">
                      Método Normal
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              {/* REORDER UP/DOWN BUTTONS */}
              {(isReorderMode || isMovingThis) && (
                <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800 mr-1">
                  <button
                    type="button"
                    disabled={exIndex === 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveExerciseUp(exIndex);
                    }}
                    className={`p-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 ${
                      exIndex === 0
                        ? 'text-slate-600 cursor-not-allowed opacity-30'
                        : 'text-cyan-300 hover:text-white hover:bg-slate-800 active:scale-90'
                    }`}
                    title="Mover para cima (Subir)"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline text-[10px]">Subir</span>
                  </button>

                  <button
                    type="button"
                    disabled={exIndex === (activeSplit?.exercises.length || 0) - 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveExerciseDown(exIndex);
                    }}
                    className={`p-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 ${
                      exIndex === (activeSplit?.exercises.length || 0) - 1
                        ? 'text-slate-600 cursor-not-allowed opacity-30'
                        : 'text-cyan-300 hover:text-white hover:bg-slate-800 active:scale-90'
                    }`}
                    title="Mover para baixo (Descer)"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline text-[10px]">Descer</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleExerciseExpand(ex.id);
                }}
                className="w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 flex items-center justify-center transition active:scale-95 shrink-0"
                title="Expandir detalhes deste exercício"
                aria-label="Expandir detalhes deste exercício"
              >
                <ChevronDown className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-cyan-400" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeExercise(exIndex);
                }}
                className="w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl text-slate-500 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition shrink-0"
                title="Remover exercício deste treino"
              >
                <Trash2 className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </button>
            </div>
          </div>
        ) : (
          /* EXPANDIDO: VISUALIZAÇÃO DETALHADA E EDIÇÃO COMPLETA */
          <div className="p-3.5 sm:p-4 space-y-3.5">
            {/* Row 1: Exercise Name, Muscle, Reorder Controls, Remove & Collapse Button */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-900 pb-3">
              <div className="flex items-center gap-2 flex-1">
                {/* GRIP HANDLE */}
                <div
                  className={`p-1.5 rounded-lg cursor-grab active:cursor-grabbing transition flex-shrink-0 touch-none ${
                    isMovingThis
                      ? 'text-cyan-300 bg-cyan-500/20  '
                      : 'text-slate-500 hover:text-cyan-400 hover:bg-slate-800'
                  }`}
                  title="Pressione e segure por 2s para mover ou arraste"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setIsReorderMode(true);
                    setActiveMovingExerciseId(ex.id);
                    setDraggingIndex(exIndex);
                    setDragHoverIndex(exIndex);
                    try {
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    } catch {}
                  }}
                >
                  <GripVertical className="w-4 h-4" />
                </div>

                <div className="relative flex-1 flex items-center gap-1.5 min-w-0">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={ex.name}
                      onFocus={() => setActiveInlineSearchCardId(ex.id)}
                      onBlur={() => {
                        setTimeout(() => {
                          setActiveInlineSearchCardId((curr) => (curr === ex.id ? null : curr));
                        }, 200);
                      }}
                      onChange={(e) => {
                        const newName = e.target.value;
                        setActiveInlineSearchCardId(ex.id);
                        const matched = exerciseDatabase.find(
                          (d) => d.name.toLowerCase() === newName.trim().toLowerCase()
                        );
                        if (matched) {
                          updateExercise(exIndex, {
                            name: matched.name,
                            muscleGroup: matched.muscleGroup,
                            primaryMuscles: matched.primaryMuscles,
                            secondaryMuscles: matched.secondaryMuscles,
                            equipment: matched.equipment,
                            level: matched.level,
                            mechanic: matched.mechanic,
                            force: matched.force,
                            category: matched.category,
                            instructions: matched.instructions,
                            images: matched.images,
                          });
                        } else {
                          updateExercise(exIndex, 'name', newName);
                        }
                      }}
                      placeholder="Digite o nome do exercício para buscar..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-slate-700"
                    />

                    {/* Live Search Autocomplete Dropdown when typing or filtering */}
                    {(activeInlineSearchCardId === ex.id || openInlineFilterCardId === ex.id) && (() => {
                      const q = ex.name.trim().toLowerCase();
                      const inlineMatches = exerciseDatabase
                        .filter((d) => {
                          const matchQ =
                            !q ||
                            d.name.toLowerCase().includes(q) ||
                            (d.primaryMuscles || []).some((m) => m.toLowerCase().includes(q)) ||
                            (d.equipment || '').toLowerCase().includes(q);
                          const matchPrim =
                            inlineCardPrimaryFilter === 'Todos' ||
                            (d.primaryMuscles || []).includes(inlineCardPrimaryFilter);
                          const matchSec =
                            inlineCardSecondaryFilter === 'Todos' ||
                            (d.secondaryMuscles || []).includes(inlineCardSecondaryFilter);
                          const matchEq =
                            inlineCardEquipmentFilter === 'Todos' ||
                            (d.equipment || 'peso do corpo').toLowerCase() ===
                              inlineCardEquipmentFilter.toLowerCase();
                          return matchQ && matchPrim && matchSec && matchEq;
                        })
                        .slice(0, 12);

                      if (inlineMatches.length === 0) return null;
                      if (
                        inlineMatches.length === 1 &&
                        inlineMatches[0].name.toLowerCase() === q &&
                        openInlineFilterCardId !== ex.id
                      ) {
                        return null;
                      }

                      return (
                        <div className="absolute left-0 right-0 top-full mt-1.5 z-40 max-h-60 overflow-y-auto rounded-2xl bg-slate-950 border border-slate-800  divide-y divide-slate-800/80">
                          <div className="px-3 py-1.5 bg-slate-900/90 flex items-center justify-between text-[10px] text-slate-400 font-bold">
                            <span>Sugestões do Banco ({inlineMatches.length}+ opções)</span>
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setActiveInlineSearchCardId(null);
                                setOpenInlineFilterCardId(null);
                              }}
                              className="text-slate-400 hover:text-white"
                            >
                              Fechar
                            </button>
                          </div>
                          {inlineMatches.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                updateExercise(exIndex, {
                                  name: item.name,
                                  muscleGroup: item.muscleGroup,
                                  primaryMuscles: item.primaryMuscles,
                                  secondaryMuscles: item.secondaryMuscles,
                                  equipment: item.equipment,
                                  level: item.level,
                                  mechanic: item.mechanic,
                                  force: item.force,
                                  category: item.category,
                                  instructions: item.instructions,
                                  images: item.images,
                                });
                                setActiveInlineSearchCardId(null);
                              }}
                              className="w-full text-left px-3 py-2 hover:bg-cyan-500/15 transition flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-white truncate">{item.name}</p>
                                <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                  <span className="text-[10px] font-semibold text-emerald-400">
                                    {item.muscleGroup}
                                  </span>
                                  {item.primaryMuscles && item.primaryMuscles.length > 0 && (
                                    <span className="text-[10px] text-cyan-300">
                                      • {item.primaryMuscles.map(formatAnatomyMuscle).join(', ')}
                                    </span>
                                  )}
                                  {item.equipment && (
                                    <span className="text-[10px] text-slate-400">
                                      • {formatEquipment(item.equipment)}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {item.images && item.images.length > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-slate-800 text-[9px] font-bold shrink-0">
                                  Mídia
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Botão de Filtro de Busca (Músculo Primário, Secundário e Equipamento) */}
                  <button
                    type="button"
                    onClick={() =>
                      setOpenInlineFilterCardId((curr) => (curr === ex.id ? null : ex.id))
                    }
                    className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1 transition shrink-0 ${
                      openInlineFilterCardId === ex.id ||
                      inlineCardPrimaryFilter !== 'Todos' ||
                      inlineCardSecondaryFilter !== 'Todos' ||
                      inlineCardEquipmentFilter !== 'Todos'
                        ? 'bg-cyan-500/20 text-cyan-300 border-slate-800'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                    title="Filtrar busca por anatomia (músculo primário/secundário) e equipamento"
                  >
                    <Filter className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="hidden md:inline">Filtros</span>
                  </button>
                </div>

                <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-300 font-bold text-xs border border-slate-800 whitespace-nowrap">
                  {ex.muscleGroup}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {/* REORDER UP/DOWN BUTTONS IN EXPANDED VIEW */}
                {(isReorderMode || isMovingThis) && (
                  <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800 mr-1">
                    <button
                      type="button"
                      disabled={exIndex === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        moveExerciseUp(exIndex);
                      }}
                      className={`p-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 ${
                        exIndex === 0
                          ? 'text-slate-600 cursor-not-allowed opacity-30'
                          : 'text-cyan-300 hover:text-white hover:bg-slate-800 active:scale-90'
                      }`}
                      title="Mover para cima (Subir)"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline text-[10px]">Subir</span>
                    </button>

                    <button
                      type="button"
                      disabled={exIndex === (activeSplit?.exercises.length || 0) - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        moveExerciseDown(exIndex);
                      }}
                      className={`p-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 ${
                        exIndex === (activeSplit?.exercises.length || 0) - 1
                          ? 'text-slate-600 cursor-not-allowed opacity-30'
                          : 'text-cyan-300 hover:text-white hover:bg-slate-800 active:scale-90'
                      }`}
                      title="Mover para baixo (Descer)"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline text-[10px]">Descer</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleToggleExerciseExpand(ex.id)}
                  className="w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 flex items-center justify-center transition active:scale-95 shrink-0"
                  title="Recolher detalhes deste exercício"
                  aria-label="Recolher detalhes deste exercício"
                >
                  <ChevronUp className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-cyan-400" />
                </button>

                <button
                  type="button"
                  onClick={() => removeExercise(exIndex)}
                  className="w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl text-slate-500 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition shrink-0"
                  title="Remover exercício"
                >
                  <Trash2 className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                </button>
              </div>
            </div>

            {/* Inline Filter Panel inside Exercise Card when Filter button is clicked */}
            {openInlineFilterCardId === ex.id && (
              <div className="p-3 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5" />
                    Filtros de Busca do Exercício
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setInlineCardPrimaryFilter('Todos');
                      setInlineCardSecondaryFilter('Todos');
                      setInlineCardEquipmentFilter('Todos');
                    }}
                    className="text-[10px] font-bold text-slate-400 hover:text-white underline"
                  >
                    Limpar filtros
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                      Músculo Primário
                    </label>
                    <select
                      value={inlineCardPrimaryFilter}
                      onChange={(e) => setInlineCardPrimaryFilter(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-emerald-300 focus:outline-none focus:border-slate-700"
                    >
                      <option value="Todos">Todos os Músculos Primários</option>
                      {PRIMARY_MUSCLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                      Músculo Secundário
                    </label>
                    <select
                      value={inlineCardSecondaryFilter}
                      onChange={(e) => setInlineCardSecondaryFilter(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-cyan-300 focus:outline-none focus:border-slate-700"
                    >
                      <option value="Todos">Todos os Músculos Secundários</option>
                      {SECONDARY_MUSCLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                      Equipamento
                    </label>
                    <select
                      value={inlineCardEquipmentFilter}
                      onChange={(e) => setInlineCardEquipmentFilter(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-purple-300 focus:outline-none focus:border-slate-700"
                    >
                      <option value="Todos">Todos os Equipamentos</option>
                      {EQUIPMENT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.count})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Row 2: Muscle Group selection & Database Catalog Picker */}
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <label className="text-[10px] font-bold text-slate-400 uppercase">
                Músculo:
              </label>
              <select
                value={ex.muscleGroup}
                onChange={(e) => {
                  const mg = e.target.value as MuscleGroup;
                  const firstDbForMuscle = exerciseDatabase.find((item) => item.muscleGroup === mg);
                  updateExercise(exIndex, {
                    muscleGroup: mg,
                    name: firstDbForMuscle ? firstDbForMuscle.name : ex.name,
                    primaryMuscles: firstDbForMuscle?.primaryMuscles,
                    secondaryMuscles: firstDbForMuscle?.secondaryMuscles,
                    equipment: firstDbForMuscle?.equipment,
                    level: firstDbForMuscle?.level,
                    mechanic: firstDbForMuscle?.mechanic,
                    force: firstDbForMuscle?.force,
                    category: firstDbForMuscle?.category,
                    instructions: firstDbForMuscle?.instructions,
                    images: firstDbForMuscle?.images,
                    substituteExerciseName:
                      ex.substituteMuscleGroup && ex.substituteMuscleGroup !== mg
                        ? undefined
                        : ex.substituteExerciseName,
                    substituteMuscleGroup:
                      ex.substituteMuscleGroup && ex.substituteMuscleGroup !== mg
                        ? undefined
                        : ex.substituteMuscleGroup,
                  });
                }}
                className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-emerald-400 focus:outline-none focus:border-slate-700"
              >
                {MUSCLE_GROUPS.map((mg) => (
                  <option key={mg} value={mg}>
                    {mg}
                  </option>
                ))}
              </select>

              <select
                onChange={(e) => {
                  const selectedName = e.target.value;
                  if (selectedName) {
                    const found = exerciseDatabase.find((d) => d.name === selectedName);
                    if (found) {
                      updateExercise(exIndex, {
                        name: found.name,
                        muscleGroup: found.muscleGroup,
                        primaryMuscles: found.primaryMuscles,
                        secondaryMuscles: found.secondaryMuscles,
                        equipment: found.equipment,
                        level: found.level,
                        mechanic: found.mechanic,
                        force: found.force,
                        category: found.category,
                        instructions: found.instructions,
                        images: found.images,
                      });
                    } else {
                      updateExercise(exIndex, 'name', selectedName);
                    }
                  }
                }}
                value=""
                className="px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-300 max-w-[210px] truncate"
              >
                <option value="">
                  Catálogo ({exerciseDatabase.filter((d) => d.muscleGroup === ex.muscleGroup).length} opções)...
                </option>
                {exerciseDatabase
                  .filter((d) => d.muscleGroup === ex.muscleGroup)
                  .map((item) => (
                    <option key={item.id} value={item.name}>
                      {item.name} {item.isCustom ? '★' : ''}
                    </option>
                  ))}
              </select>

              <div className="inline-flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openExerciseDbModal(exIndex, ex.muscleGroup, false)}
                  className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-slate-800 transition active:scale-95 cursor-pointer shrink-0"
                  title="Buscar no Banco"
                  aria-label="Buscar no Banco"
                >
                  <BookOpen className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-purple-400" />
                </button>

                {/* Botão Exercício Substituto (Somente Ícone) */}
                <button
                  type="button"
                  onClick={() => openExerciseDbModal(exIndex, ex.muscleGroup, true)}
                  className={`flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl transition active:scale-95 cursor-pointer border shrink-0 ${
                    ex.substituteExerciseName
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-slate-800'
                      : 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border-slate-800'
                  }`}
                  title={
                    ex.substituteExerciseName
                      ? `Exercício substituto: ${ex.substituteExerciseName} (Clique para alterar)`
                      : 'Exercício substituto (mesmo grupo muscular)'
                  }
                  aria-label="Exercício substituto"
                >
                  <ArrowLeftRight
                    className={`w-4 h-4 sm:w-4.5 sm:h-4.5 shrink-0 ${
                      ex.substituteExerciseName ? 'text-amber-400' : 'text-cyan-400'
                    }`}
                  />
                </button>

                {/* Ações de Combinação Rápida (Somente Ícone) */}
                {comboInfo ? (
                  <button
                    type="button"
                    onClick={() => handleUncombineGroup(comboInfo.comboGroupId)}
                    className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl bg-purple-900/30 hover:bg-purple-900/50 text-purple-300 border border-slate-800 transition active:scale-95 cursor-pointer shrink-0"
                    title="Descombinar deste grupo"
                    aria-label="Descombinar deste grupo"
                  >
                    <Unlink className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </button>
                ) : exIndex < (activeSplit?.exercises.length || 0) - 1 ? (
                  <button
                    type="button"
                    onClick={() => handleQuickCombineWithNext(exIndex)}
                    className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-slate-800 transition active:scale-95 cursor-pointer shrink-0"
                    title="Combinar este exercício com o próximo em sequência (Bi-Set)"
                    aria-label="Combinar com o próximo (Bi-Set)"
                  >
                    <Link2 className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-purple-400" />
                  </button>
                ) : null}
              </div>
            </div>

            {/* Row 2.5: Anatomical Badges, Execution Modal Button & Collapsible Exercise Media (Collapsed by Default inside open card) */}
            {(() => {
              const resolvedMeta = findExerciseMetadata(ex.name, exerciseDatabase);
              const primaryMuscles = ex.primaryMuscles?.length
                ? ex.primaryMuscles
                : resolvedMeta?.primaryMuscles || [];
              const secondaryMuscles = ex.secondaryMuscles?.length
                ? ex.secondaryMuscles
                : resolvedMeta?.secondaryMuscles || [];
              const equipment = ex.equipment || resolvedMeta?.equipment;
              const instructions = ex.instructions?.length
                ? ex.instructions
                : resolvedMeta?.instructions || [];
              const images = ex.images?.length ? ex.images : resolvedMeta?.images || [];
              const videoUrl = ex.videoUrl || resolvedMeta?.videoUrl;
              const gifUrl = ex.gifUrl || resolvedMeta?.gifUrl;
              const hasAnyMedia = images.length > 0 || !!videoUrl || !!gifUrl;

              if (
                primaryMuscles.length === 0 &&
                secondaryMuscles.length === 0 &&
                !equipment &&
                !hasAnyMedia &&
                instructions.length === 0
              ) {
                return null;
              }

              return (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2 rounded-2xl bg-slate-900/70 border border-slate-800">
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                      {primaryMuscles.map((m) => (
                        <span
                          key={`prim-${m}`}
                          className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-slate-800 font-bold"
                        >
                          Primário: {formatAnatomyMuscle(m)}
                        </span>
                      ))}
                      {secondaryMuscles.slice(0, 3).map((m) => (
                        <span
                          key={`sec-${m}`}
                          className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 border border-slate-700 font-semibold"
                        >
                          Sec: {formatAnatomyMuscle(m)}
                        </span>
                      ))}
                      {equipment && (
                        <span className="px-2 py-0.5 rounded-lg bg-purple-500/15 text-purple-300 border border-slate-800 font-semibold">
                          Equip.: {formatEquipment(equipment)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 ml-auto">
                      {instructions.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setInstructionsModalExercise({
                              name: ex.name,
                              muscleGroup: ex.muscleGroup,
                              primaryMuscles,
                              secondaryMuscles,
                              equipment,
                              level: ex.level || resolvedMeta?.level,
                              mechanic: ex.mechanic || resolvedMeta?.mechanic,
                              force: ex.force || resolvedMeta?.force,
                              category: ex.category || resolvedMeta?.category,
                              instructions,
                              images,
                            })
                          }
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold transition cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Execução</span>
                        </button>
                      )}

                      {hasAnyMedia && (
                        <button
                          type="button"
                          onClick={() =>
                            setMediaModalExercise({
                              name: ex.name,
                              muscleGroup: ex.muscleGroup,
                              images,
                              videoUrl,
                              gifUrl,
                            })
                          }
                          className="flex items-center gap-1.5 px-3 py-1 rounded-xl text-[11px] font-extrabold border bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border-slate-800 transition cursor-pointer"
                          title="Abrir vídeo ou mídia do exercício em janela separada"
                        >
                          <Film className="w-3.5 h-3.5" />
                          <span>Ver Vídeo</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Indicador do Exercício Substituto Selecionado */}
            {ex.substituteExerciseName && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-950/30 border border-slate-800 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="text-slate-300 truncate">
                    Exercício substituto:{' '}
                    <strong className="text-amber-300 font-bold">
                      {ex.substituteExerciseName}
                    </strong>{' '}
                    <span className="text-slate-400 text-[10px]">
                      ({ex.substituteMuscleGroup || ex.muscleGroup})
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openExerciseDbModal(exIndex, ex.muscleGroup, true)}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-[10px] font-bold border border-slate-700 transition cursor-pointer"
                  >
                    Trocar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateExercise(exIndex, {
                        substituteExerciseName: undefined,
                        substituteMuscleGroup: undefined,
                      })
                    }
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                    title="Remover exercício substituto"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* SEÇÃO DE SÉRIES INDIVIDUAIS: EDITAR E ADICIONAR UMA DE CADA VEZ COM MÉTODO POR SÉRIE */}
            <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2.5">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-cyan-400" />
                  <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                    Séries do Exercício ({setDetails.length})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    • Edite repetições, carga sugerida e método avançado por série
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAddSetToExercise(exIndex)}
                    className="flex items-center gap-1.5 h-8 sm:h-9 lg:h-10 px-3 sm:px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs  active:scale-95 transition whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span>Adicionar Série</span>
                  </button>
                </div>
              </div>

              {/* Tabela / Lista de Séries */}
              <div className="space-y-2">
                <div className="grid grid-cols-12 gap-1.5 sm:gap-2.5 lg:gap-3 text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider px-1 sm:px-2">
                  <span className="col-span-1 lg:col-span-2 text-left lg:text-center">Série</span>
                  <span className="col-span-3 text-center">Zona de Reps</span>
                  <span className="col-span-2 text-center">Carga (kg)</span>
                  <span className="col-span-5 lg:col-span-4 text-center">Método Avançado da Série</span>
                  <span className="col-span-1 text-center">Excluir</span>
                </div>

                {setDetails.map((set, sIdx) => {
                  const hasSubsets = isMethodWithSubsets(set.method, customMethods);

                  return (
                    <div
                      key={set.id || sIdx}
                      className={`p-2.5 sm:p-3 lg:p-3.5 rounded-xl bg-slate-950 border transition-all ${
                        hasSubsets
                          ? 'border-slate-800   space-y-2'
                          : 'border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {/* Linha Principal da Série */}
                      <div className="grid grid-cols-12 gap-1.5 sm:gap-2.5 lg:gap-3 items-center">
                        {/* Col 1: Set Number */}
                        <div className="col-span-1 lg:col-span-2 flex items-center justify-start lg:justify-center pl-0.5 lg:pl-0">
                          <span
                            className={`w-5 h-5 sm:w-6 sm:h-6 lg:w-8 lg:h-8 rounded-lg lg:rounded-xl font-black text-[11px] sm:text-xs lg:text-sm tabular-nums flex items-center justify-center border shrink-0 ${
                              hasSubsets
                                ? 'bg-purple-600/30 text-purple-200 border-slate-800'
                                : 'bg-slate-800 text-white border-slate-700'
                            }`}
                          >
                            {sIdx + 1}
                          </span>
                        </div>

                        {/* Col 2: Zona de Repetições */}
                        <div className="col-span-3">
                          <input
                            type="text"
                            value={set.repZone}
                            onChange={(e) =>
                              handleUpdateSetDetail(exIndex, sIdx, 'repZone', e.target.value)
                            }
                            placeholder="8-12"
                            className="w-full h-9 sm:h-10 lg:h-[42px] px-2 sm:px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm font-mono tabular-nums font-bold text-white text-center focus:outline-none focus:border-slate-700"
                          />
                        </div>

                        {/* Col 3: Carga Sugerida (kg) */}
                        <div className="col-span-2">
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={set.suggestedWeightKg ?? ''}
                            onChange={(e) => {
                              const parsed = parseFloat(e.target.value);
                              handleUpdateSetDetail(
                                exIndex,
                                sIdx,
                                'suggestedWeightKg',
                                e.target.value && Number.isFinite(parsed) && parsed >= 0
                                  ? parsed
                                  : undefined
                              );
                            }}
                            placeholder="kg"
                            className="w-full h-9 sm:h-10 lg:h-[42px] px-2 sm:px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm font-mono tabular-nums font-bold text-white text-center focus:outline-none focus:border-slate-700"
                          />
                        </div>

                        {/* Col 4: Método Avançado da Série (Dropdown com todos os métodos + personalizados) */}
                        <div className="col-span-5 lg:col-span-4">
                          <select
                            value={set.method || 'Normal'}
                            onChange={(e) =>
                              handleUpdateSetDetail(exIndex, sIdx, 'method', e.target.value)
                            }
                            className={`w-full h-9 sm:h-10 lg:h-[42px] px-2 sm:px-3 rounded-lg bg-slate-900 border text-xs sm:text-sm font-bold transition focus:outline-none ${
                              hasSubsets
                                ? 'border-slate-800 text-purple-200   bg-purple-950/40 font-extrabold'
                                : set.method && set.method !== 'Normal'
                                ? 'border-slate-800 text-amber-300  '
                                : 'border-slate-700 text-slate-300'
                            }`}
                          >
                            {WORKOUT_METHODS.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                            {customMethods.length > 0 && (
                              <optgroup label="Métodos Personalizados do Treinador">
                                {customMethods.map((cm) => (
                                  <option key={cm.id} value={cm.name}>
                                    {cm.name}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        </div>

                        {/* Col 5: Excluir Série Principal */}
                        <div className="col-span-1 flex items-center justify-center">
                          <button
                            type="button"
                            disabled={setDetails.length <= 1}
                            onClick={() => handleRemoveSetFromExercise(exIndex, sIdx)}
                            className="w-8 h-8 sm:w-9 sm:h-9 lg:w-10 lg:h-10 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition shrink-0"
                            title={
                              setDetails.length <= 1
                                ? 'O exercício deve ter pelo menos 1 série'
                                : 'Excluir esta série'
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                          </button>
                        </div>
                      </div>

                      {/* SUBSÉRIES ABAIXO DA SÉRIE PRINCIPAL (3/7, CLUSTER-SET, DROP-SET TRADICIONAL/ADAPTADO, FST-7, PARCIAL) */}
                      {hasSubsets && (
                        <div className="mt-2 pt-2 border-t border-slate-800 pl-2 sm:pl-4 space-y-2 bg-purple-950/15 p-2 sm:p-2.5 rounded-lg">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              <Layers className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                              <span className="text-[11px] font-bold text-purple-300">
                                Subséries do {set.method} (Série {sIdx + 1}):
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleAddSubSetToSet(exIndex, sIdx)}
                              className="h-7 sm:h-8 px-2.5 sm:px-3 rounded-lg bg-purple-600/40 hover:bg-purple-600/60 border border-slate-800 text-purple-200 text-[11px] font-bold flex items-center gap-1 active:scale-95 transition whitespace-nowrap shrink-0"
                            >
                              <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                              <span>Adicionar Subsérie</span>
                            </button>
                          </div>

                          {/* Lista de Subséries */}
                          <div className="space-y-1.5 sm:space-y-2">
                            {(set.subSets || []).map((sub, subIdx) => (
                              <div
                                key={sub.id || subIdx}
                                className="p-2 sm:p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 grid grid-cols-12 gap-1.5 sm:gap-2.5 items-center text-xs"
                              >
                                {/* Subsérie Badge */}
                                <div className="col-span-2 flex items-center justify-start gap-1">
                                  <span className="text-purple-400 font-bold font-mono text-[10px]">↳</span>
                                  <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-200 font-extrabold text-[10px] sm:text-xs tabular-nums border border-slate-800 whitespace-nowrap">
                                    Sub {sub.subSetNumber || subIdx + 1}
                                  </span>
                                </div>

                                {/* Reps */}
                                <div className="col-span-4 sm:col-span-3">
                                  <input
                                    type="text"
                                    value={sub.repZone}
                                    onChange={(e) =>
                                      handleUpdateSubSetDetail(
                                        exIndex,
                                        sIdx,
                                        subIdx,
                                        'repZone',
                                        e.target.value
                                      )
                                    }
                                    placeholder="Reps"
                                    className="w-full h-8 sm:h-9 px-2 rounded bg-slate-950 border border-slate-700 text-xs font-mono tabular-nums font-bold text-white text-center focus:outline-none focus:border-slate-700"
                                  />
                                </div>

                                {/* Carga Sugerida (kg) */}
                                <div className="col-span-3 sm:col-span-2">
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.5"
                                    value={sub.suggestedWeightKg ?? ''}
                                    onChange={(e) => {
                                      const parsed = parseFloat(e.target.value);
                                      handleUpdateSubSetDetail(
                                        exIndex,
                                        sIdx,
                                        subIdx,
                                        'suggestedWeightKg',
                                        e.target.value && Number.isFinite(parsed) && parsed >= 0
                                          ? parsed
                                          : undefined
                                      );
                                    }}
                                    placeholder="kg"
                                    className="w-full h-8 sm:h-9 px-2 rounded bg-slate-950 border border-slate-700 text-xs font-mono tabular-nums font-bold text-white text-center focus:outline-none focus:border-slate-700"
                                  />
                                </div>

                                {/* Observação / Instrução */}
                                <div className="col-span-10 sm:col-span-4 mt-1 sm:mt-0">
                                  <input
                                    type="text"
                                    value={sub.note || ''}
                                    onChange={(e) =>
                                      handleUpdateSubSetDetail(
                                        exIndex,
                                        sIdx,
                                        subIdx,
                                        'note',
                                        e.target.value
                                      )
                                    }
                                    placeholder="Ex: -20% carga / 15s descanso"
                                    className="w-full h-8 sm:h-9 px-2 rounded bg-slate-950 border border-slate-700 text-[11px] sm:text-xs text-slate-300 placeholder-slate-600 focus:outline-none focus:border-slate-700"
                                  />
                                </div>

                                {/* Excluir subsérie */}
                                <div className="col-span-2 sm:col-span-1 flex items-center justify-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRemoveSubSetFromSet(exIndex, sIdx, subIdx)
                                    }
                                    className="w-7 h-7 sm:w-8 sm:h-8 rounded text-slate-500 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition shrink-0"
                                    title="Excluir subsérie"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Ações Rápidas de Série */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1 border-t border-slate-800">
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="text-[11px] text-slate-400 font-semibold">
                    Replicar método da Série 1 para todas:
                  </label>
                  <button
                    type="button"
                    onClick={() => handleApplyMethodToAllSets(exIndex, setDetails[0]?.method || 'Normal')}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-cyan-300 font-bold border border-slate-700 active:scale-95 transition"
                  >
                    Copiar &ldquo;{setDetails[0]?.method || 'Normal'}&rdquo; para todas
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleAddSetToExercise(exIndex)}
                  className="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 active:scale-95 self-end sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar Outra Série</span>
                </button>
              </div>
            </div>

            {/* Descanso e Observações */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] text-slate-400 font-semibold block mb-0.5">
                  Descanso entre séries
                </label>
                <select
                  value={ex.restSeconds}
                  onChange={(e) =>
                    updateExercise(exIndex, 'restSeconds', parseInt(e.target.value))
                  }
                  className="w-full py-1.5 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono font-bold text-white text-center focus:outline-none focus:border-slate-700"
                >
                  <option value={30}>30s</option>
                  <option value={45}>45s</option>
                  <option value={60}>60s</option>
                  <option value={75}>75s</option>
                  <option value={90}>90s</option>
                  <option value={120}>120s</option>
                  <option value={180}>180s</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[10px] text-slate-400 font-semibold block mb-0.5">
                  Observações biomecânicas / execução
                </label>
                <input
                  type="text"
                  value={ex.observations}
                  onChange={(e) =>
                    updateExercise(exIndex, 'observations', e.target.value)
                  }
                  placeholder="Ex: cadência controlada 3010, foco no pico de contração, pegada neutra"
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-slate-700"
                />
              </div>
            </div>

            <div className="flex items-center justify-end pt-1 border-t border-slate-900">
              <button
                type="button"
                onClick={() => handleToggleExerciseExpand(ex.id)}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 flex items-center justify-center active:scale-95 transition"
                title="Recolher detalhes deste exercício"
                aria-label="Recolher detalhes deste exercício"
              >
                <ChevronUp className="w-4 h-4 text-cyan-400" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  if (clients.length === 0) {
    return (
      <div className="space-y-5 pb-24">
        <div className="p-8 sm:p-12 text-center rounded-3xl bg-slate-900 border border-slate-800 space-y-4 my-4 ">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 text-amber-400 flex items-center justify-center mx-auto border border-slate-800">
            <User className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-black text-white">
              Nenhum aluno cadastrado para prescrever treinos
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Cada ficha de treino e periodização é vinculada diretamente a um aluno. Cadastre seu primeiro aluno para começar a prescrever.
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
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-24">
      {onBackToClientProfile && selectedClient && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onBackToClientProfile(selectedClient.id)}
            className="inline-flex items-center gap-2 h-9 sm:h-10 lg:h-11 px-3.5 sm:px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-800 text-xs sm:text-sm font-bold transition active:scale-95 cursor-pointer touch-manipulation whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Voltar ao Perfil do Aluno</span>
          </button>

          <span className="text-xs font-bold text-slate-400 truncate">
            {selectedClient.name}
          </span>
        </div>
      )}

      {/* 1. SELEÇÃO DE ALUNO DESTACADA */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 border border-slate-800  space-y-2">
        <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5 px-1">
          <User className="w-4 h-4 text-emerald-400" />
          <span>Aluno Selecionado</span>
        </label>
        <select
          value={clientId}
          onChange={(e) => handleClientChange(e.target.value)}
          className="w-full px-4 py-3 rounded-xl bg-slate-950 border-2 border-slate-700 hover:border-slate-700 focus:border-slate-700 text-sm font-bold text-white  focus:outline-none transition touch-manipulation cursor-pointer"
        >
          {clients.map((c) => {
            const count = workouts.filter((w) => w.clientId === c.id).length;
            return (
              <option key={c.id} value={c.id}>
                {c.name} — Plano {c.contractType} ({count} programa{count === 1 ? '' : 's'})
              </option>
            );
          })}
        </select>
      </div>

      {/* 2. PROGRAMAS DE TREINO VINCULADOS AO ALUNO */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 border border-slate-800  space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <FolderPlus className="w-5 h-5 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider truncate">
                Programas de Treino de {selectedClient?.name}
              </h2>
              <p className="text-xs text-slate-400">
                Selecione um programa existente, crie manualmente ou gere uma periodização semanal automática.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setIsCreatingNewProgram(false);
                setIsGeneratorModalOpen(true);
              }}
              className="flex items-center gap-1.5 h-9 sm:h-10 lg:h-11 px-3.5 sm:px-4 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/60 text-cyan-200 font-bold text-xs sm:text-sm active:scale-95 transition whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4 shrink-0 text-cyan-400" />
              <span>Gerador &amp; Periodização</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsCreatingNewProgram(!isCreatingNewProgram);
                setNewProgName(`Periodização de ${selectedClient?.name || 'Treino'}`);
              }}
              className="flex items-center gap-1.5 h-9 sm:h-10 lg:h-11 px-3.5 sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm  active:scale-95 transition whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Novo Programa</span>
            </button>
          </div>
        </div>

        {generatedCycleNotice && (
          <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 flex items-center justify-between gap-2 text-xs text-emerald-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{generatedCycleNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setGeneratedCycleNotice(null)}
              className="text-emerald-300 hover:text-white p-1"
              aria-label="Fechar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Modal/Form to Create New Program */}
        {isCreatingNewProgram && (
          <form
            onSubmit={handleConfirmCreateProgram}
            className="p-4 rounded-xl bg-slate-950 border border-slate-800  space-y-3 animate-in fade-in duration-200"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Criar Novo Programa de Treino
              </span>
              <button
                type="button"
                onClick={() => setIsCreatingNewProgram(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Nome do Programa
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Mesociclo 2 - Força e Hipertrofia"
                  value={newProgName}
                  onChange={(e) => setNewProgName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-slate-700"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Objetivo Geral
                </label>
                <input
                  type="text"
                  placeholder="Ex: Hipertrofia Máxima, Densidade, Força"
                  value={newProgGoal}
                  onChange={(e) => setNewProgGoal(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-slate-700"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Data de Início
                </label>
                <input
                  type="date"
                  value={newProgStartDate}
                  onChange={(e) => setNewProgStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-slate-700"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Data de Término
                </label>
                <input
                  type="date"
                  value={newProgEndDate}
                  onChange={(e) => setNewProgEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-slate-700"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsCreatingNewProgram(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs "
              >
                Salvar e Começar Prescrição
              </button>
            </div>
          </form>
        )}

        {/* Existing Programs Cards Grouped by Row with Inline Full-Width Expansion */}
        {clientPrograms.length > 0 ? (
          <div className="space-y-3">
            {Array.from(
              { length: Math.ceil(clientPrograms.length / programGridCols) },
              (_, rowIndex) =>
                clientPrograms.slice(
                  rowIndex * programGridCols,
                  (rowIndex + 1) * programGridCols
                )
            ).map((row, rowIndex) => {
              const rowContainsExpanded = Boolean(
                expandedProgramId &&
                  editingProgram &&
                  editingProgram.id === expandedProgramId &&
                  row.some((p) => p.id === expandedProgramId)
              );

              return (
                <div key={`prog-row-${rowIndex}`} className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                    {row.map((prog) => {
                      const isSelected = prog.id === selectedProgramId;
                      const isExpanded = prog.id === expandedProgramId;
                      const splitsCount = prog.splits?.length || 0;
                      const totalExercises = (prog.splits || []).reduce(
                        (acc, s) => acc + (s.exercises?.length || 0),
                        0
                      );

                      return (
                        <div
                          key={prog.id}
                          onClick={() => handleSelectProgram(prog.id)}
                          className={`p-3.5 rounded-2xl border text-left cursor-pointer transition-all duration-200 ${
                            isExpanded
                              ? 'bg-slate-950 border-cyan-500/70'
                              : isSelected
                              ? 'bg-slate-900/70 border-slate-700'
                              : 'bg-slate-950/80 border-slate-800 hover:border-slate-700 hover:bg-slate-900/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <span
                                className={`font-extrabold text-xs sm:text-sm block truncate ${
                                  isExpanded ? 'text-cyan-300' : 'text-white'
                                }`}
                              >
                                {prog.name}
                              </span>
                            </div>
                          </div>

                          {prog.periodization && (
                            <div className="mt-1.5 text-[11px] text-cyan-300/90 tabular-nums truncate">
                              Sem {prog.periodization.weekNumber}/{prog.periodization.totalWeeks} ·{' '}
                              {prog.periodization.phaseLabel} · RIR {prog.periodization.targetRir} · PSE{' '}
                              {prog.periodization.targetRpe}
                            </div>
                          )}

                          {prog.startDate && prog.endDate && (
                            <div className="mt-0.5 text-[10px] text-slate-500 tabular-nums">
                              {formatIsoDateBr(prog.startDate)} – {formatIsoDateBr(prog.endDate)}
                            </div>
                          )}

                          <div className="flex items-center justify-between text-[10px] text-slate-400 mt-2.5 pt-2 border-t border-slate-800">
                            <span className="tabular-nums">
                              {splitsCount} treino{splitsCount === 1 ? '' : 's'} · {totalExercises} ex.
                            </span>
                            <div
                              className={`p-1.5 rounded-lg border flex items-center justify-center transition ${
                                isExpanded
                                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                                  : 'bg-slate-900/90 border-slate-800 text-cyan-400'
                              }`}
                              title={isExpanded ? 'Recolher' : 'Expandir Treino'}
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* 3 & 4. TREINOS E EXERCÍCIOS EXPANDIDOS EM LARGURA TOTAL ABAIXO DA LINHA */}
                  <AnimatePresence initial={false}>
                    {rowContainsExpanded && editingProgram && (
                      <motion.div
                        ref={expandedProgramContainerRef}
                        key={editingProgram.id}
                        initial={{ opacity: 0, height: 0, y: -6 }}
                        animate={{ opacity: 1, height: 'auto', y: 0 }}
                        exit={{ opacity: 0, height: 0, y: -6 }}
                        transition={{ duration: 0.25, ease: 'easeInOut' }}
                        className="scroll-mt-4 pt-3 border-t-2 border-cyan-500/50 space-y-3 overflow-hidden"
                      >
                        {/* Header com ações do programa ativo */}
                        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                          <span className="text-xs font-bold text-cyan-300 truncate">
                            {editingProgram.name}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => handleOpenEditProgramModal(editingProgram, e)}
                              className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 active:scale-95 transition bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-800"
                              title="Editar informações gerais deste programa"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Editar Informações</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setProgramToDelete(editingProgram);
                              }}
                              className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 active:scale-95 transition bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-800"
                              title="Excluir este programa de treino"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Excluir Programa</span>
                            </button>
                          </div>
                        </div>

                        <div className="p-3.5 sm:p-5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-4">
            {/* Header: Splits Management */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-cyan-400" />
                  <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
                    Treinos Vinculados aos Dias da Semana ({editingProgram.splits?.length || 0})
                  </h3>
                </div>
                <p className="text-xs text-slate-400">
                  Defina os treinos da semana. Um treino pode ser realizado em múltiplos dias ou em um dia específico.
                </p>
              </div>

              {/* Quick Actions Buttons */}
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap shrink-0">
                <button
                  type="button"
                  onClick={handleAddSplit}
                  className="flex items-center gap-1.5 h-9 sm:h-10 px-3 sm:px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs active:scale-95  transition whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>Adicionar Treino</span>
                </button>

                <button
                  type="button"
                  onClick={handleGenerateDailyWorkouts}
                  className="flex items-center gap-1.5 h-9 sm:h-10 px-3 sm:px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs active:scale-95 transition whitespace-nowrap shrink-0"
                  title="Cria 5 treinos independentes de Segunda a Sexta"
                >
                  <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 shrink-0" />
                  <span>1 Treino por Dia (Seg-Sex)</span>
                </button>
              </div>
            </div>

            {/* Split Selector Tabs and Split Editor */}
            {(!editingProgram.splits || editingProgram.splits.length === 0 || !activeSplit) ? (
              <div className="p-8 text-center rounded-2xl bg-slate-950/80 border border-dashed border-slate-800 space-y-3 my-2">
                <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-slate-800 flex items-center justify-center mx-auto text-cyan-400">
                  <Layers className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Nenhuma divisão ou treino gerado automaticamente</h4>
                  <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                    Este programa foi criado totalmente em branco, sem divisões, exercícios, séries, repetições ou métodos pré-gerados. Adicione sua primeira divisão para prescrever.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddSplit}
                  className="mt-2 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs   active:scale-95 transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>Adicionar Primeira Divisão (Treino A)</span>
                </button>
              </div>
            ) : (
              <>
                {/* Versão Tablet e Mobile: Dropdown Vertical de Seleção de Treinos */}
                <div className="relative w-full lg:hidden" ref={splitDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setIsSplitDropdownOpen(!isSplitDropdownOpen)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-slate-950 border-2 border-slate-800 hover:border-slate-700 text-white font-bold text-xs sm:text-sm   transition active:scale-[0.99] cursor-pointer touch-manipulation"
                    aria-expanded={isSplitDropdownOpen}
                    aria-haspopup="listbox"
                    aria-label="Selecionar treino da divisão"
                  >
                    <div className="flex items-center gap-2.5 truncate min-w-0">
                      <div className="truncate text-left min-w-0">
                        <span className="block font-bold text-white text-xs sm:text-sm truncate">
                          {activeSplit.name}
                        </span>
                        <span className="block text-[11px] text-cyan-300 font-mono truncate">
                          {(activeSplit.weekDays || [])
                            .map((d) => WEEKDAYS.find((w) => w.id === d)?.short)
                            .filter(Boolean)
                            .join(', ') || 'Sem dias definidos'}{' '}
                          • {activeSplit.exercises?.length || 0} exercício{(activeSplit.exercises?.length || 0) === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-cyan-950/80 text-cyan-300 border border-slate-800">
                        {editingProgram.splits.findIndex((s) => s.id === activeSplit.id) + 1} de {editingProgram.splits.length}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-cyan-400 transition-transform duration-200 ${
                          isSplitDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  <AnimatePresence>
                    {isSplitDropdownOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.98 }}
                        transition={{ duration: 0.15 }}
                        className="absolute left-0 right-0 top-full mt-2 z-40 p-2 rounded-2xl bg-slate-900 border border-slate-800   space-y-1.5 backdrop-blur-xl max-h-80 overflow-y-auto"
                      >
                        <div className="px-2 py-1 flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-800 pb-1.5">
                          <span>Selecione a Divisão de Treino</span>
                          <span className="text-cyan-400">{editingProgram.splits.length} treinos</span>
                        </div>

                        {editingProgram.splits.map((split, sIndex) => {
                          const isCurrent = split.id === activeSplit.id;
                          const daysLabels = (split.weekDays || [])
                            .map((d) => WEEKDAYS.find((w) => w.id === d)?.short)
                            .filter(Boolean)
                            .join(', ');
                          const exCount = split.exercises?.length || 0;

                          return (
                            <div
                              key={split.id}
                              onClick={() => {
                                setSelectedSplitId(split.id);
                                setIsSplitDropdownOpen(false);
                              }}
                              className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl text-xs font-semibold transition text-left cursor-pointer touch-manipulation ${
                                isCurrent
                                  ? 'bg-cyan-600/25 text-cyan-200 border border-slate-800   '
                                  : 'hover:bg-slate-800/80 text-slate-300 hover:text-white border border-transparent'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 truncate min-w-0">
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                    isCurrent ? 'bg-cyan-400' : 'bg-slate-600'
                                  }`}
                                />
                                <div className="truncate min-w-0">
                                  <div className="font-bold text-white text-xs truncate">
                                    {split.name}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono mt-0.5 truncate">
                                    {daysLabels ? `Dias: ${daysLabels}` : 'Sem dias definidos'} • {exCount} {exCount === 1 ? 'exercício' : 'exercícios'}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {isCurrent && (
                                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-slate-800">
                                    <Check className="w-3.5 h-3.5 text-cyan-400" />
                                    <span>Ativo</span>
                                  </span>
                                )}
                                {editingProgram.splits.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRemoveSplit(split.id);
                                    }}
                                    className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition"
                                    title="Excluir este treino"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        <div className="pt-1.5 border-t border-slate-800">
                          <button
                            type="button"
                            onClick={() => {
                              handleAddSplit();
                              setIsSplitDropdownOpen(false);
                            }}
                            className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-slate-800 font-bold text-xs transition active:scale-98 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Adicionar Novo Treino</span>
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Versão Desktop (lg+): Tabs Horizontais */}
                <div className="hidden lg:flex items-center gap-2 overflow-x-auto pb-1">
                  {editingProgram.splits.map((split, sIndex) => {
                    const isCurrent = split.id === activeSplit.id;
                    const daysLabels = (split.weekDays || [])
                      .map((d) => WEEKDAYS.find((w) => w.id === d)?.short)
                      .filter(Boolean)
                      .join(', ');

                    return (
                      <div
                        key={split.id}
                        onClick={() => setSelectedSplitId(split.id)}
                        className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs cursor-pointer font-bold transition-all active:scale-95 whitespace-nowrap ${
                          isCurrent
                            ? 'bg-cyan-600 text-white border-slate-800   '
                            : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <span>{split.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                            isCurrent
                              ? 'bg-cyan-900/60 text-cyan-200'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {daysLabels || 'Sem dias'}
                        </span>
                        {editingProgram.splits.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveSplit(split.id);
                            }}
                            className="p-0.5 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition"
                            title="Excluir este treino"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

            {/* Current Split Configuration Card */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-300 block mb-1">
                    Nome da Divisão / Treino
                  </label>
                  <input
                    type="text"
                    value={activeSplit.name}
                    onChange={(e) => handleUpdateSplitName(e.target.value)}
                    placeholder="Ex: Treino A - Peitoral e Tríceps"
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-slate-700"
                  />
                </div>

                {/* Dias da Semana para este Treino (Múltiplos ou Único) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Dias da Semana (Pode marcar mais de um dia)</span>
                    </label>
                    <span className="text-[10px] text-cyan-400 font-semibold">
                      {activeSplit.weekDays.length} dia(s) selecionado(s)
                    </span>
                  </div>

                  <div className="grid grid-cols-7 gap-1.5">
                    {WEEKDAYS.map((day) => {
                      const isSelected = activeSplit.weekDays.includes(day.id);
                      return (
                        <button
                          key={day.id}
                          type="button"
                          onClick={() => handleToggleSplitWeekDay(day.id)}
                          className={`h-9 sm:h-10 lg:h-[42px] rounded-xl text-xs font-extrabold transition-all active:scale-90 flex items-center justify-center ${
                            isSelected
                              ? 'bg-emerald-500 text-slate-950   '
                              : 'bg-slate-900 text-slate-400 hover:bg-slate-800 border border-slate-800'
                          }`}
                          title={`Realizar treino na ${day.label}`}
                        >
                          {day.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* EXERCISE BUILDER FOR THIS SPLIT */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-end gap-1.5 sm:gap-2 flex-wrap">
                {/* Botões de Expandir/Recolher Todos */}
                <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                    <button
                      type="button"
                      onClick={handleExpandAllExercises}
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer flex items-center justify-center shrink-0"
                      title="Expandir todos os exercícios para ver e editar detalhes"
                      aria-label="Expandir todos os exercícios"
                    >
                      <ChevronDown className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-cyan-400" />
                    </button>
                    <span className="text-slate-700">|</span>
                    <button
                      type="button"
                      onClick={handleCollapseAllExercises}
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer flex items-center justify-center shrink-0"
                      title="Recolher todos os exercícios para visão limpa e compacta"
                      aria-label="Recolher todos os exercícios"
                    >
                      <ChevronUp className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-cyan-400" />
                    </button>
                  </div>

                  {/* Botão de Combinação de Exercícios (Bi-Set / Tri-Set) */}
                  <button
                    type="button"
                    onClick={handleOpenCombineModal}
                    className="w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-slate-800  active:scale-95 transition flex items-center justify-center cursor-pointer shrink-0"
                    title="Combinar Exercícios (Bi-Set / Tri-Set)"
                    aria-label="Combinar Exercícios (Bi-Set / Tri-Set)"
                  >
                    <Link2 className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-purple-400" />
                  </button>

                  {/* Botão Acompanhar Alterações */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsChangesDrawerOpen(true);
                      setChangesDrawerTab('log');
                    }}
                    className="relative w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl bg-slate-900 hover:bg-slate-800 text-cyan-200 border border-slate-800  active:scale-95 transition flex items-center justify-center cursor-pointer shrink-0"
                    title="Acompanhar Alterações"
                    aria-label="Acompanhar Alterações"
                  >
                    <History className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-cyan-400" />
                    {changesLog.length > 0 && (
                      <span className="absolute -top-1 -right-1 px-1 min-w-[16px] h-4 rounded-full bg-cyan-500 text-slate-950 text-[9px] font-mono tabular-nums font-black flex items-center justify-center ">
                        {changesLog.length}
                      </span>
                    )}
                  </button>

                  {/* Botão Banco de Exercícios */}
                  <button
                    type="button"
                    onClick={() => openExerciseDbModal(null)}
                    className="w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700  active:scale-95 transition flex items-center justify-center cursor-pointer shrink-0"
                    title={`Banco de Exercícios (${exerciseDatabase.length})`}
                    aria-label={`Banco de Exercícios (${exerciseDatabase.length})`}
                  >
                    <BookOpen className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-purple-400" />
                  </button>

                  {/* Botão Mover / Reordenar Ordem */}
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isReorderMode;
                      setIsReorderMode(next);
                      if (!next) {
                        setActiveMovingExerciseId(null);
                        setDraggingIndex(null);
                        setDragHoverIndex(null);
                      } else if (activeSplit.exercises.length > 0 && !activeMovingExerciseId) {
                        setActiveMovingExerciseId(activeSplit.exercises[0].id);
                        setDraggingIndex(0);
                      }
                    }}
                    className={`w-9 h-9 sm:w-10 sm:h-10 lg:w-[42px] lg:h-[42px] rounded-xl border  active:scale-95 transition flex items-center justify-center cursor-pointer shrink-0 ${
                      isReorderMode
                        ? 'bg-cyan-400 text-slate-950 border-slate-800   font-black  '
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                    }`}
                    title={isReorderMode ? 'Concluir Ordem' : 'Mover / Reordenar'}
                    aria-label={isReorderMode ? 'Concluir Ordem' : 'Mover / Reordenar'}
                  >
                    <ArrowUpDown className={`w-4 h-4 sm:w-4.5 sm:h-4.5 ${isReorderMode ? 'text-slate-950 font-black' : 'text-cyan-400'}`} />
                  </button>
                </div>

              {/* LIVE SÉRIES POR GRUPAMENTO MUSCULAR SUMMARY */}
              <div className="p-3.5 rounded-2xl bg-slate-950/95 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-slate-200">
                    <BarChart3 className="w-4 h-4 text-cyan-400" />
                    <span>Séries por Grupamento Muscular ({activeSplit.name}):</span>
                  </div>
                  <span className="font-mono font-bold text-emerald-400">
                    Total: {totalSplitSets} séries
                  </span>
                </div>

                {Object.keys(volumeByMuscle).length === 0 ? (
                  <p className="text-[11px] text-slate-500 italic">
                    Nenhum exercício adicionado a este treino.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {Object.entries(volumeByMuscle).map(([muscle, count]) => (
                      <div
                        key={muscle}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-900 border border-slate-700 text-xs  hover:border-slate-700 transition"
                      >
                        <span className="w-2 h-2 rounded-full bg-cyan-400" />
                        <span className="text-slate-300 font-semibold">{muscle}:</span>
                        <span className="font-mono font-black text-emerald-400">{count} séries</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Grouped Exercise Cards (Single or Combined in Sequence) */}
              <div className="space-y-3">
                {activeSplit.exercises.length === 0 && (
                  <div className="p-8 text-center rounded-2xl bg-slate-950/60 border border-dashed border-slate-800 space-y-2.5 my-2">
                    <Dumbbell className="w-8 h-8 text-slate-600 mx-auto" />
                    <h4 className="text-xs font-bold text-slate-300">Nenhum exercício prescrito nesta divisão</h4>
                    <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
                      Esta divisão está limpa. Adicione exercícios do catálogo ou crie um em branco para prescrever séries, repetições e métodos.
                    </p>
                  </div>
                )}
                {(() => {
                  type ExerciseGroup =
                    | { type: 'single'; exercise: ExerciseItem; originalIndex: number }
                    | {
                        type: 'combined';
                        groupId: string;
                        label: string;
                        items: { exercise: ExerciseItem; originalIndex: number }[];
                      };

                  const groups: ExerciseGroup[] = [];
                  let currentCombo: {
                    groupId: string;
                    label: string;
                    items: { exercise: ExerciseItem; originalIndex: number }[];
                  } | null = null;

                  activeSplit.exercises.forEach((ex, idx) => {
                    if (ex.combinationGroupId) {
                      if (currentCombo && currentCombo.groupId === ex.combinationGroupId) {
                        currentCombo.items.push({ exercise: ex, originalIndex: idx });
                      } else {
                        if (currentCombo) {
                          groups.push({
                            type: 'combined',
                            groupId: currentCombo.groupId,
                            label: currentCombo.label,
                            items: currentCombo.items,
                          });
                        }
                        currentCombo = {
                          groupId: ex.combinationGroupId,
                          label: ex.combinationLabel || 'Bi-Set',
                          items: [{ exercise: ex, originalIndex: idx }],
                        };
                      }
                    } else {
                      if (currentCombo) {
                        groups.push({
                          type: 'combined',
                          groupId: currentCombo.groupId,
                          label: currentCombo.label,
                          items: currentCombo.items,
                        });
                        currentCombo = null;
                      }
                      groups.push({ type: 'single', exercise: ex, originalIndex: idx });
                    }
                  });

                  if (currentCombo) {
                    const finishedCombo: {
                      groupId: string;
                      label: string;
                      items: { exercise: ExerciseItem; originalIndex: number }[];
                    } = currentCombo;
                    groups.push({
                      type: 'combined',
                      groupId: finishedCombo.groupId,
                      label: finishedCombo.label,
                      items: finishedCombo.items,
                    });
                  }

                  if (groups.length === 0) {
                    return (
                      <div className="p-8 text-center rounded-2xl bg-slate-950/60 border border-dashed border-slate-800 space-y-2">
                        <Dumbbell className="w-8 h-8 text-slate-600 mx-auto" />
                        <p className="text-xs text-slate-400">
                          Nenhum exercício adicionado a este treino ainda.
                        </p>
                        <button
                          type="button"
                          onClick={() => openExerciseDbModal(null)}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs active:scale-95 transition inline-flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Adicionar Primeiro Exercício</span>
                        </button>
                      </div>
                    );
                  }

                  return groups.map((group) => {
                    if (group.type === 'single') {
                      return renderExerciseCard(group.exercise, group.originalIndex);
                    }

                    // Combined Exercise Group
                    return (
                      <div
                        key={group.groupId}
                        className="p-3.5 sm:p-4 rounded-2xl bg-purple-950/20 border-2 border-slate-800  space-y-3"
                      >
                        {/* Header da Combinação */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                          <div className="flex items-center gap-2">
                            <span className="p-1.5 rounded-lg bg-purple-500/20 text-purple-300">
                              <Link2 className="w-4 h-4" />
                            </span>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-black text-purple-200 uppercase tracking-wider">
                                  {group.label} • Exercício Combinado em Sequência ({group.items.length})
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-purple-500/30 text-purple-200 text-[10px] font-bold">
                                  Sem pausa entre eles
                                </span>
                              </div>
                              <p className="text-[11px] text-purple-300/80">
                                Estes exercícios devem ser realizados em sequência contínua, formando um só bloco de estímulo.
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleUncombineGroup(group.groupId)}
                            className="text-[11px] font-bold text-purple-300 hover:text-white flex items-center gap-1 bg-purple-900/40 hover:bg-purple-900/60 px-2.5 py-1 rounded-lg border border-slate-800 active:scale-95 transition self-end sm:self-auto"
                            title="Desfazer combinação e separar em exercícios independentes"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                            <span>Descombinar Exercícios</span>
                          </button>
                        </div>

                        {/* Exercícios da Combinação em Sequência */}
                        <div className="space-y-2.5">
                          {group.items.map((item, itemIdx) => (
                            <React.Fragment key={item.exercise.id}>
                              {itemIdx > 0 && (
                                <div className="flex items-center justify-center gap-2 py-1 text-purple-400">
                                  <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
                                  <span className="text-[10px] font-extrabold uppercase tracking-widest bg-purple-900/50 px-2.5 py-0.5 rounded-full border border-slate-800">
                                    Seguido imediatamente sem descanso por:
                                  </span>
                                  <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
                                </div>
                              )}
                              {renderExerciseCard(item.exercise, item.originalIndex, {
                                isCombined: true,
                                comboLabel: group.label,
                                comboOrder: itemIdx + 1,
                                comboTotal: group.items.length,
                                comboGroupId: group.groupId,
                              })}
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>

              {/* BOTÃO DE ADICIONAR EXERCÍCIO NA PARTE INFERIOR (SEMPRE ABAIXO DO ÚLTIMO EXERCÍCIO) */}
              <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => openExerciseDbModal(null)}
                  className="w-full sm:w-auto h-11 sm:h-12 px-6 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm   flex items-center justify-center gap-2 active:scale-95 transition whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4 sm:w-4.5 sm:h-4.5 shrink-0" />
                  <span>Adicionar Exercício</span>
                </button>

                <button
                  type="button"
                  onClick={handleAddQuickBlankExercise}
                  className="w-full sm:w-auto h-11 sm:h-12 px-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 active:scale-95 transition whitespace-nowrap shrink-0"
                  title="Adiciona um novo exercício em branco para você preencher rapidamente"
                >
                  <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400 shrink-0" />
                  <span>Exercício Rápido em Branco</span>
                </button>
              </div>
            </div>
          </>
        )}

            {/* SAVE & EXECUTE BOTTOM BAR */}
            <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              {savedSuccessMsg ? (
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 animate-in fade-in">
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Programa de Treino salvo com sucesso!</span>
                </div>
              ) : (
                <span className="text-xs text-slate-400">
                  {editingProgram.splits?.length || 0} treino(s) configurados para a semana.
                </span>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveAll}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-2 h-10 sm:h-11 px-4 sm:px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs sm:text-sm border border-slate-700  active:scale-95 transition whitespace-nowrap shrink-0"
                >
                  <Save className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Salvar Programa Completo</span>
                </button>

                <button
                  type="button"
                  disabled={!activeSplit || (activeSplit.exercises?.length || 0) === 0}
                  onClick={handleExecuteCurrentSplit}
                  className={`flex-1 sm:flex-none flex items-center justify-center gap-2 h-10 sm:h-11 px-5 sm:px-6 rounded-xl font-extrabold text-xs sm:text-sm  transition whitespace-nowrap shrink-0 ${
                    !activeSplit || (activeSplit.exercises?.length || 0) === 0
                      ? 'bg-slate-800 text-slate-500 cursor-not-allowed opacity-60'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white  active:scale-95'
                  }`}
                  title={
                    !activeSplit || (activeSplit.exercises?.length || 0) === 0
                      ? 'Adicione exercícios a este treino para iniciar na sala'
                      : 'Iniciar execução deste treino'
                  }
                >
                  <Play className="w-4 h-4 fill-white shrink-0" />
                  <span>Iniciar Treino na Sala Agora</span>
                </button>
              </div>
            </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        ) : (
          !isCreatingNewProgram && (
            <div className="p-6 text-center rounded-xl bg-slate-950/50 border border-dashed border-slate-800">
              <Dumbbell className="w-8 h-8 text-slate-600 mx-auto mb-2" />
              <p className="text-xs text-slate-400">
                Este aluno ainda não possui programas de treino cadastrados.
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsGeneratorModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/60 text-cyan-200 font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Gerar Periodização Automática</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsCreatingNewProgram(true);
                    setNewProgName(`Periodização de ${selectedClient?.name || 'Treino'}`);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Criar Primeiro Programa</span>
                </button>
              </div>
            </div>
          )
        )}
      </div>

      {/* RIGHT-SIDE EXPANDABLE CHANGES DRAWER ("Acompanhar Alterações") */}
      {isChangesDrawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setIsChangesDrawerOpen(false)}
        />
      )}

      {/* Slide-in panel from the right edge */}
      <div
        className={`fixed top-0 right-0 bottom-0 z-50 w-full sm:w-[490px] md:w-[540px] max-w-full bg-slate-900 border-l border-slate-800 flex flex-col transform transition-transform duration-300 ease-out ${
          isChangesDrawerOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Painel de Acompanhamento de Alterações"
      >
        {/* Drawer Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-cyan-500/10 text-cyan-400 border border-slate-800 flex items-center justify-center ">
              <History className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-white">
                  Acompanhar Alterações
                </h3>
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-slate-800">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Tempo Real
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate max-w-[240px] sm:max-w-[320px]">
                {selectedClient?.name || 'Aluno'} • {editingProgram?.name || 'Programa de Treino'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsChangesDrawerOpen(false)}
            className="w-9 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition active:scale-95"
            title="Fechar painel lateral"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Stats Grid */}
        <div className="grid grid-cols-4 gap-2 p-3 sm:px-4 bg-slate-950/60 border-b border-slate-800 shrink-0 text-center">
          <div className="p-2 rounded-xl bg-slate-900/90 border border-slate-800">
            <span className="text-[10px] text-slate-400 uppercase font-bold block">Ações</span>
            <span className="text-sm font-black text-cyan-400 font-mono">{changesLog.length}</span>
          </div>
          <div className="p-2 rounded-xl bg-slate-900/90 border border-slate-800">
            <span className="text-[10px] text-slate-400 uppercase font-bold block">Divisões</span>
            <span className="text-sm font-black text-emerald-400 font-mono">{editingProgram?.splits?.length || 0}</span>
          </div>
          <div className="p-2 rounded-xl bg-slate-900/90 border border-slate-800">
            <span className="text-[10px] text-slate-400 uppercase font-bold block">Exercícios</span>
            <span className="text-sm font-black text-white font-mono">{totalExercisesInProgram}</span>
          </div>
          <div className="p-2 rounded-xl bg-slate-900/90 border border-slate-800">
            <span className="text-[10px] text-slate-400 uppercase font-bold block">Séries</span>
            <span className="text-sm font-black text-purple-400 font-mono">{totalSetsInProgram}</span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 px-4 pt-3 pb-2 border-b border-slate-800 bg-slate-900 shrink-0">
          <button
            type="button"
            onClick={() => setChangesDrawerTab('log')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold transition active:scale-95 ${
              changesDrawerTab === 'log'
                ? 'bg-cyan-600/25 text-cyan-300 border border-slate-800 '
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Histórico ({changesLog.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setChangesDrawerTab('summary')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold transition active:scale-95 ${
              changesDrawerTab === 'summary'
                ? 'bg-cyan-600/25 text-cyan-300 border border-slate-800 '
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Resumo</span>
          </button>

          <button
            type="button"
            onClick={() => setChangesDrawerTab('volume')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold transition active:scale-95 ${
              changesDrawerTab === 'volume'
                ? 'bg-cyan-600/25 text-cyan-300 border border-slate-800 '
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Volume Muscular</span>
          </button>
        </div>

        {/* Drawer Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* TAB 1: HISTÓRICO DE ALTERAÇÕES */}
          {changesDrawerTab === 'log' && (
            <div className="space-y-3">
              {/* Filter Pills & Clear Button */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1 flex-wrap">
                  {(
                    [
                      { id: 'all', label: 'Todas' },
                      { id: 'exercise', label: 'Exercícios' },
                      { id: 'set', label: 'Séries / Cargas' },
                      { id: 'split', label: 'Divisões' },
                    ] as const
                  ).map((filter) => (
                    <button
                      key={filter.id}
                      type="button"
                      onClick={() => setChangesLogFilter(filter.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                        changesLogFilter === filter.id
                          ? 'bg-slate-800 text-cyan-300 border border-slate-800'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                      }`}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>

                {changesLog.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setChangesLog([])}
                    className="text-[11px] text-slate-400 hover:text-rose-400 transition"
                    title="Limpar histórico desta sessão"
                  >
                    Limpar
                  </button>
                )}
              </div>

              {/* Feed List */}
              {changesLog.length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-slate-950/60 border border-dashed border-slate-800 space-y-3 my-4">
                  <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-slate-800 text-cyan-400 flex items-center justify-center mx-auto">
                    <History className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-white">Nenhuma alteração registrada ainda</h4>
                    <p className="text-xs text-slate-400 max-w-xs mx-auto">
                      Conforme você adicionar exercícios, ajustar cargas sugeridas, alterar repetições ou combinar séries no treino, todas as modificações aparecerão aqui em tempo real.
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-left text-xs space-y-1 text-slate-300">
                    <span className="font-bold text-cyan-400 block text-[11px] uppercase tracking-wider">
                      O que é monitorado:
                    </span>
                    <p>• Inclusão e exclusão de exercícios e divisões</p>
                    <p>• Alteração de cargas sugeridas e repetições</p>
                    <p>• Combinações de Bi-Set / Tri-Set e métodos</p>
                    <p>• Dias da semana e salvamentos de programa</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {changesLog
                    .filter((item) => {
                      if (changesLogFilter === 'all') return true;
                      if (changesLogFilter === 'exercise') return item.category === 'exercise';
                      if (changesLogFilter === 'set') return item.category === 'set';
                      if (changesLogFilter === 'split')
                        return item.category === 'split' || item.category === 'program' || item.category === 'method' || item.category === 'combine';
                      return true;
                    })
                    .map((item) => {
                      const badgeStyle =
                        item.action === 'add'
                          ? 'bg-emerald-500/20 text-emerald-300 border-slate-800'
                          : item.action === 'remove'
                          ? 'bg-rose-500/20 text-rose-300 border-slate-800'
                          : item.action === 'combine'
                          ? 'bg-purple-500/20 text-purple-300 border-slate-800'
                          : 'bg-cyan-500/20 text-cyan-300 border-slate-800';

                      const actionLabel =
                        item.action === 'add'
                          ? 'Adicionado'
                          : item.action === 'remove'
                          ? 'Removido'
                          : item.action === 'combine'
                          ? 'Combinado'
                          : 'Alterado';

                      return (
                        <div
                          key={item.id}
                          className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800 hover:border-slate-700 transition space-y-1.5 "
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${badgeStyle}`}
                              >
                                {actionLabel}
                              </span>
                              {item.splitName && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800 font-mono">
                                  {item.splitName}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-400" />
                              {item.time}
                            </span>
                          </div>

                          <div>
                            <span className="text-xs font-bold text-white block">
                              {item.title}
                            </span>
                            <p className="text-[11px] text-slate-300 leading-relaxed">
                              {item.detail}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: RESUMO DO TREINO */}
          {changesDrawerTab === 'summary' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200">
                    {editingProgram?.name || 'Programa de Treino'}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">
                    {editingProgram?.goal}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Aluno: <strong className="text-white">{selectedClient?.name}</strong> • Período:{' '}
                  {editingProgram?.startDate || '—'} a {editingProgram?.endDate || '—'}
                </p>
              </div>

              {/* Splits Breakdown */}
              <div className="space-y-3">
                <span className="text-xs font-extrabold text-slate-300 uppercase tracking-wider block">
                  Divisões Cadastradas ({editingProgram?.splits?.length || 0})
                </span>

                {(!editingProgram?.splits || editingProgram.splits.length === 0) ? (
                  <p className="text-xs text-slate-400 text-center py-4">
                    Nenhuma divisão cadastrada ainda.
                  </p>
                ) : (
                  editingProgram.splits.map((split, sIdx) => {
                    const daysLabels = (split.weekDays || [])
                      .map((d) => WEEKDAYS.find((w) => w.id === d)?.short)
                      .filter(Boolean)
                      .join(', ');

                    return (
                      <div
                        key={split.id}
                        className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-cyan-400" />
                            <span className="text-xs font-bold text-white">
                              {split.name}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-cyan-300 px-2 py-0.5 rounded bg-cyan-950/60 border border-slate-800">
                            {daysLabels ? `Dias: ${daysLabels}` : 'Sem dias fixos'}
                          </span>
                        </div>

                        {split.exercises && split.exercises.length > 0 ? (
                          <div className="space-y-1.5 pl-2 border-l border-slate-800">
                            {split.exercises.map((ex, exIdx) => (
                              <div
                                key={ex.id || exIdx}
                                className="flex items-center justify-between text-xs py-0.5"
                              >
                                <span className="text-slate-300 truncate max-w-[220px]">
                                  {exIdx + 1}. {ex.name}
                                </span>
                                <div className="flex items-center gap-1.5 font-mono text-[11px]">
                                  <span className="text-emerald-400 font-bold">{ex.sets} séries</span>
                                  <span className="text-slate-400">•</span>
                                  <span className="text-slate-400">{ex.repZone}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-400 italic">
                            Nenhum exercício adicionado a esta divisão ainda.
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 3: VOLUME POR MÚSCULO */}
          {changesDrawerTab === 'volume' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-cyan-400" />
                    Volume da Divisão Ativa ({activeSplit?.name})
                  </span>
                  <span className="text-xs font-mono font-bold text-emerald-400">
                    {totalSplitSets} séries totais
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Distribuição de séries prescritas para cada grupamento muscular nesta divisão.
                </p>
              </div>

              <div className="space-y-2.5">
                {Object.keys(volumeByMuscle).length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">
                    Nenhum exercício com séries adicionado a este treino ainda.
                  </p>
                ) : (
                  Object.entries(volumeByMuscle).map(([muscle, setsCount]) => (
                    <div key={muscle} className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-1.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="text-slate-200">{muscle}</span>
                        <span className="text-emerald-400 font-mono font-bold">{setsCount} séries</span>
                      </div>
                      <div className="h-2.5 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, (setsCount / 20) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Drawer Footer Actions */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/90 flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleSaveAll}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs   active:scale-95 transition"
          >
            {savedSuccessMsg ? (
              <>
                <Check className="w-4 h-4" />
                <span>Treino Salvo com Sucesso!</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Salvar Treino Agora</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsChangesDrawerOpen(false)}
            className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs active:scale-95 transition"
          >
            Fechar
          </button>
        </div>
      </div>

      {/* EXERCISE DATABASE MODAL */}
      {isExerciseDbModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-4 pt-[max(0.75rem,var(--sat))] pb-[max(0.75rem,var(--sab))] animate-in fade-in duration-200">
          <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-3xl bg-slate-900 border border-slate-800 overflow-hidden animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/80">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-purple-500/10 text-purple-400 border border-slate-800 flex items-center justify-center ">
                  {isSelectingSubstituteForDb ? (
                    <ArrowLeftRight className="w-5 h-5 text-amber-400" />
                  ) : (
                    <BookOpen className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                    <span>
                      {isSelectingSubstituteForDb
                        ? 'Selecionar Exercício Substituto'
                        : 'Banco de Dados de Exercícios'}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 font-mono font-bold">
                      {filteredDbExercises.length} opções
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    {isSelectingSubstituteForDb && targetSubstituteMuscle
                      ? `Escolha um exercício substituto do mesmo grupo muscular (${targetSubstituteMuscle})`
                      : targetExerciseIndexForDb !== null
                      ? 'Selecione um exercício do banco para substituir no treino'
                      : 'Escolha do banco ou cadastre um novo exercício'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsSelectingSubstituteForDb(false);
                  setIsExerciseDbModalOpen(false);
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Tab Switcher */}
            <div className="flex border-b border-slate-800 bg-slate-950/40 p-2 gap-2">
              <button
                type="button"
                onClick={() => setActiveDbTab('catalog')}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-bold text-xs transition ${
                  activeDbTab === 'catalog'
                    ? 'bg-purple-600 text-white '
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>Escolher do Banco ({filteredDbExercises.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveDbTab('create_new')}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-bold text-xs transition ${
                  activeDbTab === 'create_new'
                    ? 'bg-emerald-600 text-white '
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>Cadastrar Novo Exercício</span>
              </button>
            </div>

            {/* Modal Body */}
            {activeDbTab === 'catalog' ? (
              <div className="flex-1 flex flex-col min-h-0 p-4 space-y-3 overflow-hidden">
                {/* Search Bar + Filter Button */}
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={dbSearchQuery}
                      onChange={(e) => setDbSearchQuery(e.target.value)}
                      placeholder="Buscar exercício pelo nome (ex: Supino, Agachamento, Rosca, Puxada...)"
                      className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-semibold text-white placeholder-slate-500 focus:outline-none focus:border-slate-700 "
                    />
                    {dbSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setDbSearchQuery('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsDbFilterPanelOpen((prev) => !prev)}
                    className={`px-3.5 py-2.5 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 transition shrink-0 cursor-pointer ${
                      isDbFilterPanelOpen || activeDbFilterCount > 0
                        ? 'bg-purple-600 text-white border-slate-800 '
                        : 'bg-slate-950 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    <Filter className="w-4 h-4" />
                    <span>Filtros</span>
                    {activeDbFilterCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-white text-purple-900 text-[10px] font-black">
                        {activeDbFilterCount}
                      </span>
                    )}
                  </button>
                </div>

                {/* Collapsible Filter Panel: Músculo Primário, Músculo Secundário, Equipamento */}
                {isDbFilterPanelOpen && (
                  <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black text-purple-300 uppercase tracking-wider flex items-center gap-1.5">
                        <Filter className="w-3.5 h-3.5" />
                        Filtrar por Anatomia e Equipamento
                      </span>
                      {activeDbFilterCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setDbPrimaryMuscleFilter('Todos');
                            setDbSecondaryMuscleFilter('Todos');
                            setDbEquipmentFilter('Todos');
                          }}
                          className="text-[11px] font-bold text-rose-400 hover:text-rose-300 underline"
                        >
                          Limpar filtros ({activeDbFilterCount})
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                          Músculo Primário
                        </label>
                        <select
                          value={dbPrimaryMuscleFilter}
                          onChange={(e) => setDbPrimaryMuscleFilter(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-emerald-300 focus:outline-none focus:border-slate-700"
                        >
                          <option value="Todos">Todos ({PRIMARY_MUSCLE_OPTIONS.length})</option>
                          {PRIMARY_MUSCLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label} ({opt.count})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                          Músculo Secundário
                        </label>
                        <select
                          value={dbSecondaryMuscleFilter}
                          onChange={(e) => setDbSecondaryMuscleFilter(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-cyan-300 focus:outline-none focus:border-slate-700"
                        >
                          <option value="Todos">Todos ({SECONDARY_MUSCLE_OPTIONS.length})</option>
                          {SECONDARY_MUSCLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label} ({opt.count})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                          Tipo de Equipamento
                        </label>
                        <select
                          value={dbEquipmentFilter}
                          onChange={(e) => setDbEquipmentFilter(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-purple-300 focus:outline-none focus:border-slate-700"
                        >
                          <option value="Todos">Todos ({EQUIPMENT_OPTIONS.length})</option>
                          {EQUIPMENT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label} ({opt.count})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Muscle Group Horizontal Filter Pills (locked to same muscle group when picking substitute) */}
                {isSelectingSubstituteForDb && targetSubstituteMuscle ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-slate-800 text-xs">
                    <div className="flex items-center gap-2">
                      <Dumbbell className="w-3.5 h-3.5 text-amber-400" />
                      <span className="text-slate-300 font-semibold">
                        Grupo muscular filtrado:{' '}
                        <strong className="text-amber-300 font-black">
                          {targetSubstituteMuscle}
                        </strong>
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400 font-mono">
                      {filteredDbExercises.length} exercício(s) disponível(is)
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setDbSelectedMuscleFilter('Todos')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition active:scale-95 ${
                        dbSelectedMuscleFilter === 'Todos'
                          ? 'bg-purple-600 text-white '
                          : 'bg-slate-950 text-slate-400 hover:bg-slate-800 border border-slate-800'
                      }`}
                    >
                      Todos ({exerciseDatabase.length})
                    </button>

                    {MUSCLE_GROUPS.map((mg) => {
                      const count = exerciseDatabase.filter((e) => e.muscleGroup === mg).length;
                      const isSelected = dbSelectedMuscleFilter === mg;
                      return (
                        <button
                          key={mg}
                          type="button"
                          onClick={() => setDbSelectedMuscleFilter(mg)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition active:scale-95 ${
                            isSelected
                              ? 'bg-purple-600 text-white   '
                              : 'bg-slate-950 text-slate-400 hover:bg-slate-800 border border-slate-800'
                          }`}
                        >
                          {mg} ({count})
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Exercises List */}
                <div className="flex-1 overflow-y-auto pr-1 space-y-2 max-h-[46vh]">
                  {filteredDbExercises.length === 0 ? (
                    <div className="text-center py-10 space-y-2 bg-slate-950/40 rounded-2xl border border-slate-800">
                      <Dumbbell className="w-8 h-8 text-slate-600 mx-auto" />
                      <p className="text-sm font-bold text-slate-300">
                        Nenhum exercício encontrado
                      </p>
                      <p className="text-xs text-slate-500">
                        Não encontramos exercícios com os filtros ou termo selecionado.
                      </p>
                      {dbSearchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setNewExName(dbSearchQuery);
                            setActiveDbTab('create_new');
                          }}
                          className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold  hover:bg-emerald-500"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Cadastrar &ldquo;{dbSearchQuery}&rdquo; no Banco</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    filteredDbExercises.slice(0, 120).map((dbEx) => {
                      const hasImages =
                        (dbEx.images && dbEx.images.length > 0) ||
                        !!dbEx.videoUrl ||
                        !!dbEx.gifUrl;
                      return (
                        <div
                          key={dbEx.id}
                          className="p-3 rounded-2xl bg-slate-950/90 border border-slate-800 hover:border-slate-700 hover:bg-slate-950 transition group space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 flex-1 min-w-0">
                              <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-400 border border-slate-800 flex items-center justify-center flex-shrink-0">
                                <Dumbbell className="w-4 h-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <h4 className="text-xs sm:text-sm font-bold text-white truncate group-hover:text-purple-300 transition">
                                  {dbEx.name}
                                </h4>
                                <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                  <span className="text-[10px] font-semibold text-emerald-400">
                                    {dbEx.muscleGroup}
                                  </span>
                                  {dbEx.primaryMuscles && dbEx.primaryMuscles.length > 0 && (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-cyan-500/10 text-cyan-300 border border-slate-800 font-semibold">
                                      Prim: {dbEx.primaryMuscles.map(formatAnatomyMuscle).join(', ')}
                                    </span>
                                  )}
                                  {dbEx.secondaryMuscles && dbEx.secondaryMuscles.length > 0 && (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-900 text-slate-400 border border-slate-800">
                                      Sec: {dbEx.secondaryMuscles.slice(0, 2).map(formatAnatomyMuscle).join(', ')}
                                    </span>
                                  )}
                                  {dbEx.equipment && (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-300 border border-slate-800">
                                      {formatEquipment(dbEx.equipment)}
                                    </span>
                                  )}
                                  {dbEx.isCustom && (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-bold border border-slate-800">
                                      Personalizado
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {hasImages && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMediaModalExercise({
                                      name: dbEx.name,
                                      muscleGroup: dbEx.muscleGroup,
                                      images: dbEx.images,
                                      videoUrl: dbEx.videoUrl,
                                      gifUrl: dbEx.gifUrl,
                                    })
                                  }
                                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border bg-slate-900 hover:bg-slate-800 text-cyan-300 border-slate-700 transition cursor-pointer"
                                  title="Ver vídeo ou mídia do exercício em janela separada"
                                >
                                  <Film className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">Ver Vídeo</span>
                                </button>
                              )}

                              {dbEx.instructions && dbEx.instructions.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setInstructionsModalExercise(dbEx)}
                                  className="p-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 transition cursor-pointer"
                                  title="Ver instruções de execução"
                                >
                                  <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                                </button>
                              )}

                              {/* Add to workout button */}
                              <button
                                type="button"
                                onClick={() => handleSelectExerciseFromDb(dbEx)}
                                className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-white text-xs font-extrabold  active:scale-95 transition cursor-pointer ${
                                  isSelectingSubstituteForDb
                                    ? 'bg-amber-600 hover:bg-amber-500'
                                    : 'bg-emerald-600 hover:bg-emerald-500'
                                }`}
                              >
                                {isSelectingSubstituteForDb ? (
                                  <ArrowLeftRight className="w-3.5 h-3.5" />
                                ) : (
                                  <Plus className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {isSelectingSubstituteForDb
                                    ? 'Escolher Substituto'
                                    : targetExerciseIndexForDb !== null
                                    ? 'Substituir'
                                    : 'Adicionar'}
                                </span>
                              </button>

                              {/* Delete from DB button */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setExerciseToDeleteFromDb(dbEx);
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                                title="Excluir este exercício do banco de dados"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              /* TAB 2: CREATE NEW EXERCISE */
              <form
                onSubmit={handleCreateAndAddExercise}
                className="flex-1 p-5 space-y-4 overflow-y-auto"
              >
                <div className="space-y-1">
                  <h4 className="text-sm font-black text-white">
                    Cadastrar Novo Exercício no Banco
                  </h4>
                  <p className="text-xs text-slate-400">
                    Ao cadastrar, o exercício ficará salvo permanentemente no banco de dados e será inserido no treino.
                  </p>
                </div>

                <div className="space-y-3 bg-slate-950 p-4 rounded-2xl border border-slate-800">
                  <div>
                    <label className="text-xs font-bold text-slate-200 block mb-1">
                      Nome do Exercício *
                    </label>
                    <input
                      type="text"
                      required
                      value={newExName}
                      onChange={(e) => setNewExName(e.target.value)}
                      placeholder="Ex: Supino Inclinado com Halteres - Pegada Neutra"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-slate-700 placeholder-slate-500"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-200 block mb-1">
                      Grupamento Muscular *
                    </label>
                    <select
                      value={targetSubstituteMuscle || newExMuscleGroup}
                      disabled={!!targetSubstituteMuscle}
                      onChange={(e) => setNewExMuscleGroup(e.target.value as MuscleGroup)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white focus:outline-none focus:border-slate-700 disabled:opacity-60"
                    >
                      {MUSCLE_GROUPS.map((mg) => (
                        <option key={mg} value={mg}>
                          {mg}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Preview Card */}
                {newExName.trim() && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-slate-800 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-emerald-400 font-bold uppercase block">
                        Pré-visualização do Exercício:
                      </span>
                      <span className="text-xs font-black text-white">{newExName}</span>
                      <span className="text-[11px] text-emerald-400 block mt-0.5">
                        Músculo: {targetSubstituteMuscle || newExMuscleGroup}
                      </span>
                    </div>
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  </div>
                )}

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveDbTab('catalog')}
                    className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs active:scale-95 transition"
                  >
                    Voltar ao Catálogo
                  </button>

                  <button
                    type="submit"
                    disabled={!newExName.trim()}
                    className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-xs   active:scale-95 transition flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {isSelectingSubstituteForDb
                        ? 'Salvar no Banco & Definir Substituto'
                        : 'Salvar no Banco & Adicionar'}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* Modal Footer */}
            <div className="p-3 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs text-slate-400">
              <span>{filteredDbExercises.length} exercícios disponíveis</span>
              <button
                type="button"
                onClick={() => {
                  setIsSelectingSubstituteForDb(false);
                  setIsExerciseDbModalOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE FROM DATABASE MODAL */}
      {exerciseToDeleteFromDb && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-800 p-6  space-y-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-400 flex items-center justify-center mx-auto border border-slate-800">
              <Trash2 className="w-7 h-7" />
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-black text-white">Excluir do Banco de Dados?</h3>
              <p className="text-xs text-slate-300">
                Tem certeza que deseja remover o exercício{' '}
                <strong className="text-rose-400 font-bold">{exerciseToDeleteFromDb.name}</strong>?
              </p>
              <p className="text-[11px] text-slate-400">
                Grupamento: {exerciseToDeleteFromDb.muscleGroup}
              </p>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setExerciseToDeleteFromDb(null)}
                className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs active:scale-95 transition"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={handleConfirmDeleteFromDb}
                className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs   active:scale-95 transition"
              >
                Sim, Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT PROGRAM INFO MODAL */}
      {isEditProgramModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-6  space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-cyan-400" />
                <h3 className="text-base font-bold text-white">
                  Editar Informações do Programa
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsEditProgramModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProgramInfo} className="space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  Nome do Programa de Treino *
                </label>
                <input
                  type="text"
                  required
                  value={editProgName}
                  onChange={(e) => setEditProgName(e.target.value)}
                  placeholder="Ex: Mesociclo 2 - Hipertrofia e Força"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm font-semibold text-white focus:outline-none focus:border-slate-700"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  Objetivo Geral
                </label>
                <input
                  type="text"
                  value={editProgGoal}
                  onChange={(e) => setEditProgGoal(e.target.value)}
                  placeholder="Ex: Hipertrofia Máxima, Densidade, Força"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm font-semibold text-white focus:outline-none focus:border-slate-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Data de Início
                  </label>
                  <input
                    type="date"
                    value={editProgStartDate}
                    onChange={(e) => setEditProgStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-slate-700"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Data de Término
                  </label>
                  <input
                    type="date"
                    value={editProgEndDate}
                    onChange={(e) => setEditProgEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-slate-700"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditProgramModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs   active:scale-95 transition"
                >
                  Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE WORKOUT PROGRAM MODAL */}
      {programToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-800 p-6  space-y-4 text-center">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-400 flex items-center justify-center mx-auto border border-slate-800">
              <Trash2 className="w-7 h-7" />
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-black text-white">Excluir Programa de Treino?</h3>
              <p className="text-xs text-slate-300">
                Tem certeza que deseja excluir o programa{' '}
                <strong className="text-rose-400 font-bold">{programToDelete.name}</strong> de{' '}
                <strong className="text-white">{selectedClient?.name || 'este aluno'}</strong>?
              </p>
              <p className="text-[11px] text-slate-400">
                Todos os treinos, divisões e exercícios vinculados a este programa serão permanentemente excluídos.
              </p>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setProgramToDelete(null)}
                className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs active:scale-95 transition"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={handleConfirmDeleteProgram}
                className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs   active:scale-95 transition"
              >
                Sim, Excluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE COMBINAÇÃO DE EXERCÍCIOS (BI-SET / TRI-SET) */}
      {isCombineModalOpen && activeSplit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-4 pt-[max(0.75rem,var(--sat))] pb-[max(0.75rem,var(--sab))] animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-3xl bg-slate-900 border border-slate-800 p-4 sm:p-6 space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-purple-500/20 text-purple-300">
                  <Link2 className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-black text-white">
                    Combinar Exercícios em Sequência
                  </h3>
                  <p className="text-xs text-slate-400">
                    Selecione 2 ou mais exercícios para criar um Bi-Set, Tri-Set ou Super-Série.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCombineModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tipo de Combinação */}
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1.5 uppercase tracking-wider">
                Tipo da Combinação:
              </label>
              <div className="grid grid-cols-3 gap-2">
                {['Bi-Set', 'Tri-Set', 'Super-Série'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setCombinationLabel(type)}
                    className={`py-2 px-3 rounded-xl text-xs font-extrabold border transition ${
                      combinationLabel === type
                        ? 'bg-purple-600 border-slate-800 text-white '
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            {/* Checklist dos Exercícios */}
            <div className="space-y-2">
              <label className="text-[11px] font-bold text-slate-300 block uppercase tracking-wider">
                Selecione os Exercícios de {activeSplit.name}:
              </label>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {activeSplit.exercises.map((ex, idx) => {
                  const isChecked = selectedExerciseIdsToCombine.includes(ex.id);
                  const isAlreadyCombined = !!ex.combinationGroupId;

                  return (
                    <div
                      key={ex.id}
                      onClick={() => handleToggleSelectExerciseForCombine(ex.id)}
                      className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition ${
                        isChecked
                          ? 'bg-purple-950/40 border-slate-800   '
                          : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                            isChecked
                              ? 'bg-purple-600 border-slate-800 text-white'
                              : 'bg-slate-900 border-slate-700 text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-white block">
                            #{idx + 1} {ex.name}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {ex.muscleGroup} • {ex.sets} séries ({ex.repZone})
                          </span>
                        </div>
                      </div>

                      {isAlreadyCombined && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-300 border border-slate-800">
                          Já combinado ({ex.combinationLabel || 'Combo'})
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <span className="text-xs text-slate-400">
                {selectedExerciseIdsToCombine.length} exercício(s) selecionado(s)
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsCombineModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold hover:bg-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={selectedExerciseIdsToCombine.length < 2}
                  onClick={handleConfirmCombineExercises}
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-extrabold text-xs  disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 transition flex items-center gap-1.5"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Confirmar Combinação ({selectedExerciseIdsToCombine.length})</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EXERCISE EXECUTION INSTRUCTIONS MODAL */}
      <ExerciseInstructionsModal
        isOpen={!!instructionsModalExercise}
        onClose={() => setInstructionsModalExercise(null)}
        exercise={instructionsModalExercise}
      />

      {/* EXERCISE VIDEO / GIF / MEDIA SEPARATE WINDOW MODAL */}
      <ExerciseMediaModal
        isOpen={!!mediaModalExercise}
        exercise={mediaModalExercise}
        onClose={() => setMediaModalExercise(null)}
      />

      {/* GERADOR DE TREINO E PERIODIZAÇÃO PERSONALIZÁVEL */}
      {isGeneratorModalOpen && selectedClient && (
        <WorkoutPeriodizationGeneratorModal
          client={selectedClient}
          exerciseDatabase={exerciseDatabase}
          onClose={() => setIsGeneratorModalOpen(false)}
          onSavePrograms={(generatedPrograms) => {
            if (generatedPrograms.length === 0) return;
            if (onSaveWorkoutsBatch) {
              onSaveWorkoutsBatch(generatedPrograms);
            } else {
              generatedPrograms.forEach((prog) => onSaveWorkout(prog));
            }
            const firstWeek = generatedPrograms[0];
            shouldScrollToExpandedRef.current = true;
            setSelectedProgramId(firstWeek.id);
            setExpandedProgramId(firstWeek.id);
            setEditingProgram(JSON.parse(JSON.stringify(firstWeek)));
            setSelectedSplitId(firstWeek.splits?.[0]?.id || '');
            setGeneratedCycleNotice(
              `${generatedPrograms.length} programas semanais criados e sincronizados para ${selectedClient.name}.`
            );
          }}
        />
      )}
    </div>
  );
};
