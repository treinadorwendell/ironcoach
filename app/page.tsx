'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  MainNavSection,
  Client,
  WorkoutProgram,
  CalendarEvent,
  TrainerProfile,
  AppUserRole,
  StudentNavSection,
  StudentSessionContext,
  CompletedWorkoutRecord,
  AerobicSessionLog,
} from '@/types';
import {
  storage,
  INITIAL_CLIENTS,
  INITIAL_WORKOUTS,
  INITIAL_CALENDAR,
  expandLegacyRecurringEvents,
} from '@/lib/storage';
import { getLocalDateIso } from '@/lib/utils';
import { Header } from '@/components/Header';
import { BottomNav } from '@/components/BottomNav';
import { ClientSection } from '@/components/ClientSection';
import { AgendaSection } from '@/components/AgendaSection';
import { CreateWorkoutSection } from '@/components/CreateWorkoutSection';
import { WorkoutExecutionSection } from '@/components/WorkoutExecutionSection';
import { StudentDietView } from '@/components/StudentDietView';
import { WorkoutHistoryPage } from '@/components/WorkoutHistoryPage';
import { PhysicalAssessmentWorkspace } from '@/components/PhysicalAssessmentWorkspace';
import { AerobicWorkspace } from '@/components/AerobicWorkspace';
import { AuthScreen } from '@/components/AuthScreen';
import { TrainerProfileModal } from '@/components/TrainerProfileModal';
import { StudentSettingsModal } from '@/components/StudentSettingsModal';
import {
  testConnection,
  cloudSync,
  auth,
  logoutUser,
  checkIsLinkedStudentAccount,
} from '@/lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { RefreshCw, GraduationCap, ShieldCheck } from 'lucide-react';
import { useInactivitySync } from '@/hooks/useInactivitySync';
import { motion, AnimatePresence } from 'motion/react';

export default function Home() {
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const [currentSection, setCurrentSection] = useState<MainNavSection>('agenda');

  // Role & Student Portal states
  const [appRole, setAppRole] = useState<AppUserRole>('trainer');
  const [studentSession, setStudentSession] = useState<StudentSessionContext | null>(null);
  const [studentSection, setStudentSection] = useState<StudentNavSection>('meu-treino');
  const [activeStudentId, setActiveStudentId] = useState<string>('');

  // Initialize with empty clean slate state matching SSR server HTML
  const [clients, setClients] = useState<Client[]>(INITIAL_CLIENTS);
  const [workouts, setWorkouts] = useState<WorkoutProgram[]>(INITIAL_WORKOUTS);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>(INITIAL_CALENDAR);
  const [completedWorkouts, setCompletedWorkouts] = useState<CompletedWorkoutRecord[]>([]);
  const [aerobicLogs, setAerobicLogs] = useState<AerobicSessionLog[]>([]);

  // Cross-navigation context
  const [preSelectedClientId, setPreSelectedClientId] = useState<string | undefined>(undefined);
  const [returnToProfileClientId, setReturnToProfileClientId] = useState<string | null>(null);
  const [activeWorkoutForExecution, setActiveWorkoutForExecution] =
    useState<WorkoutProgram | null>(null);
  const [hasActiveRunningSession, setHasActiveRunningSession] = useState(false);
  const [executionNavTrigger, setExecutionNavTrigger] = useState(0);

  // Auth Screen & User state
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthInitializing, setIsAuthInitializing] = useState(true);

  // Trainer Profile state & modal
  const [trainerProfile, setTrainerProfile] = useState<TrainerProfile | null>(null);
  const [isTrainerProfileModalOpen, setIsTrainerProfileModalOpen] = useState(false);
  const [isStudentSettingsModalOpen, setIsStudentSettingsModalOpen] = useState(false);

  // Hook de sincronização forçada com o Firestore ao retornar ao app após inatividade
  const { isSyncing: isResumingSync, syncNotice } = useInactivitySync({
    inactivityThresholdMs: 15000,
    showToast: true,
  });

  // Safely hydrate data from client storage and cloud on mount
  useEffect(() => {
    // 1. Mandatory connection test probe
    testConnection();

    // 2. Hydrate local storage first
    const timer = setTimeout(() => {
      const loadedClients = storage.getClients();
      const loadedWorkouts = storage.getWorkouts();
      const loadedCalendar = storage.getCalendarEvents();
      const loadedCompletedWorkouts = storage.getCompletedWorkouts();
      const loadedAerobicLogs = storage.getAerobicLogs();
      const savedRole = storage.getAppRole();
      const savedStudentId = storage.getActiveStudentId();
      const savedStudentSession = storage.getStudentSession();

      setClients(loadedClients);
      setWorkouts(loadedWorkouts);
      setCalendarEvents(loadedCalendar);
      setCompletedWorkouts(loadedCompletedWorkouts);
      setAerobicLogs(loadedAerobicLogs);

      if (savedStudentSession) {
        setStudentSession(savedStudentSession);
        setAppRole('student');
        setActiveStudentId(savedStudentSession.clientId);
      } else {
        setAppRole(savedRole);
        if (savedStudentId && loadedClients.some((c) => c.id === savedStudentId)) {
          setActiveStudentId(savedStudentId);
        } else if (loadedClients.length > 0) {
          setActiveStudentId(loadedClients[0].id);
        }
      }

      if (loadedWorkouts.length > 0) {
        const savedSession = storage.getActiveSession();
        if (savedSession && savedSession.isStarted) {
          const matchingWorkout = loadedWorkouts.find((w) => w.id === savedSession.programId);
          if (matchingWorkout) {
            setActiveWorkoutForExecution(matchingWorkout);
            return;
          }
        }
      } else {
        setActiveWorkoutForExecution(null);
      }
    }, 0);

    // 3. Listen to Firebase Auth & Subscribe to real-time Cloud Sync
    let authSequenceId = 0;
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      clearTimeout(timer);
      const currentSeq = ++authSequenceId;

      if (!user) {
        setCurrentUser(null);
        setTrainerProfile(null);
        setStudentSession(null);
        setIsTrainerProfileModalOpen(false);
        cloudSync.unsubscribe();
        storage.setActiveAccountScope(null);
        setClients([]);
        setWorkouts([]);
        setCalendarEvents([]);
        setCompletedWorkouts([]);
        setAerobicLogs([]);
        setActiveWorkoutForExecution(null);
        setIsAuthInitializing(false);
        return;
      }

      const resolveAndSubscribe = async () => {
        const isPendingTrainerGoogleCheck =
          typeof window !== 'undefined' &&
          sessionStorage.getItem('ironcoach_pending_trainer_google_check') === '1';

        const localStudSession = storage.getStudentSession();
        let resolvedStudentSession: StudentSessionContext | null = null;

        if (
          localStudSession &&
          (!user.email ||
            user.email.trim().toLowerCase() === localStudSession.email.trim().toLowerCase()) &&
          localStudSession.trainerUid !== user.uid
        ) {
          resolvedStudentSession = localStudSession;
        } else if (user.email) {
          // Caso o cache local tenha sido limpo ou o aluno abra em outro navegador,
          // recupera o vínculo do aluno diretamente da nuvem antes de assumir papel de treinador
          const linkedAccount = await checkIsLinkedStudentAccount(user.email, user.uid);
          if (currentSeq !== authSequenceId) return;
          if (linkedAccount && linkedAccount.trainerUid && linkedAccount.trainerUid !== user.uid) {
            // Se o aluno tentou entrar via Google na aba "Sou Treinador", mantém AuthScreen montada
            // para exibir a orientação e o botão "Ir para Sou Aluno" enquanto o logout ocorre
            if (isPendingTrainerGoogleCheck) {
              setIsAuthInitializing(false);
              return;
            }
            resolvedStudentSession = {
              clientId: linkedAccount.clientId,
              trainerUid: linkedAccount.trainerUid,
              email: linkedAccount.email,
              name: linkedAccount.name,
              birthDate: linkedAccount.birthDate,
              phone: linkedAccount.phone,
            };
          }
        }

        if (currentSeq !== authSequenceId) return;

        const isLockedStudent = Boolean(resolvedStudentSession);

        if (isLockedStudent && resolvedStudentSession) {
          const studentScope = `student:${resolvedStudentSession.trainerUid}:${resolvedStudentSession.clientId}`;
          storage.setActiveAccountScope(studentScope, { isTrainer: false });
          storage.saveStudentSession(resolvedStudentSession);
          storage.saveAppRole('student');
          storage.saveActiveStudentId(resolvedStudentSession.clientId);

          setStudentSession(resolvedStudentSession);
          setAppRole('student');
          setActiveStudentId(resolvedStudentSession.clientId);
          setIsTrainerProfileModalOpen(false);
        } else {
          storage.saveStudentSession(null);
          storage.setActiveAccountScope(`trainer:${user.uid}`, {
            isTrainer: true,
            trainerUid: user.uid,
          });
          setStudentSession(null);
        }

        // Reidrata imediatamente o estado com o cache isolado desta conta
        const scopedClients = storage.getClients();
        const scopedWorkouts = storage.getWorkouts();
        const scopedCalendar = storage.getCalendarEvents();
        const scopedCompletedWorkouts = storage.getCompletedWorkouts();
        const scopedAerobicLogs = storage.getAerobicLogs();
        setClients(scopedClients);
        setWorkouts(scopedWorkouts);
        setCalendarEvents(scopedCalendar);
        setCompletedWorkouts(scopedCompletedWorkouts);
        setAerobicLogs(scopedAerobicLogs);

        if (!isLockedStudent) {
          const savedStudentId = storage.getActiveStudentId();
          if (savedStudentId && scopedClients.some((c) => c.id === savedStudentId)) {
            setActiveStudentId(savedStudentId);
          } else if (scopedClients.length > 0) {
            setActiveStudentId(scopedClients[0].id);
          } else {
            setActiveStudentId('');
          }
        }

        const targetSyncUid =
          isLockedStudent &&
          resolvedStudentSession?.trainerUid &&
          resolvedStudentSession.trainerUid !== 'local-trainer'
            ? resolvedStudentSession.trainerUid
            : user.uid;

        // Hydrate local profile immediately if available for this trainer
        const localProfile = storage.getTrainerProfile(targetSyncUid);
        setTrainerProfile(localProfile);

        if (!isLockedStudent) {
          setCurrentSection('agenda');
        }

        setCurrentUser(user);
        setIsAuthInitializing(false);

        cloudSync.subscribe(targetSyncUid, {
          onClientsChange: (cloudClients) => {
            setClients(cloudClients);
          },
          onWorkoutsChange: (cloudWorkouts) => {
            setWorkouts(cloudWorkouts);
          },
          onCalendarChange: (cloudEvents) => {
            const { events: normalized, changedEvents } = expandLegacyRecurringEvents(cloudEvents);
            if (changedEvents.length > 0) {
              storage.saveCalendarEvents(normalized);
            }
            setCalendarEvents(normalized);
          },
          onCompletedWorkoutsChange: (cloudCompletedWorkouts) => {
            setCompletedWorkouts(cloudCompletedWorkouts);
          },
          onAerobicLogsChange: (cloudAerobicLogs) => {
            setAerobicLogs(cloudAerobicLogs);
          },
          onActiveSessionChange: (cloudSession) => {
            if (cloudSession && cloudSession.isStarted) {
              setHasActiveRunningSession(true);
              const latestWorkouts = storage.getWorkouts();
              const matchingWorkout = latestWorkouts.find((w) => w.id === cloudSession.programId);
              if (matchingWorkout) {
                setActiveWorkoutForExecution(matchingWorkout);
              }
            } else {
              setHasActiveRunningSession(false);
            }
          },
          onTrainerProfileChange: (cloudProfile) => {
            const currentStudSession = storage.getStudentSession();
            if (cloudProfile && cloudProfile.name?.trim() && cloudProfile.isProfileCompleted) {
              setTrainerProfile(cloudProfile);
            } else {
              const fallback = storage.getTrainerProfile(targetSyncUid);
              if (fallback && fallback.name?.trim() && fallback.isProfileCompleted) {
                setTrainerProfile(fallback);
              } else {
                setTrainerProfile(cloudProfile || fallback || null);
                if (!currentStudSession && !isLockedStudent) {
                  setIsTrainerProfileModalOpen(true);
                }
              }
            }
          },
        });
      };

      resolveAndSubscribe();
    });

    // 4. Listener para reidratação de estado imediata ao concluir forceSync
    const handleDataSynced = () => {
      setClients(storage.getClients());
      setWorkouts(storage.getWorkouts());
      setCalendarEvents(storage.getCalendarEvents());
      setCompletedWorkouts(storage.getCompletedWorkouts());
      setAerobicLogs(storage.getAerobicLogs());
    };
    window.addEventListener('ironcoach:data-synced', handleDataSynced);

    // 5. Listener para atualização de status na agenda em tempo real
    const handleCalendarUpdated = () => {
      setCalendarEvents(storage.getCalendarEvents());
    };
    window.addEventListener('ironcoach:calendar-updated', handleCalendarUpdated);

    // 6. Listener para atualização imediata de treinos finalizados (musculação e aeróbico)
    const handleCompletionsUpdated = () => {
      setCompletedWorkouts(storage.getCompletedWorkouts());
      setAerobicLogs(storage.getAerobicLogs());
    };
    window.addEventListener('ironcoach:completions-updated', handleCompletionsUpdated);

    return () => {
      clearTimeout(timer);
      unsubAuth();
      cloudSync.unsubscribe();
      window.removeEventListener('ironcoach:data-synced', handleDataSynced);
      window.removeEventListener('ironcoach:calendar-updated', handleCalendarUpdated);
      window.removeEventListener('ironcoach:completions-updated', handleCompletionsUpdated);
    };
  }, []);

  // Monitora continuamente se há sessão ativa iniciada para refletir no badge do BottomNav
  useEffect(() => {
    const updateActiveRunningSession = () => {
      const sess = storage.getActiveSession();
      setHasActiveRunningSession(Boolean(sess && sess.isStarted));
    };
    updateActiveRunningSession();
    window.addEventListener('ironcoach:active-session-updated', updateActiveRunningSession);
    window.addEventListener('storage', updateActiveRunningSession);
    return () => {
      window.removeEventListener('ironcoach:active-session-updated', updateActiveRunningSession);
      window.removeEventListener('storage', updateActiveRunningSession);
    };
  }, []);

  // TRAINER PROFILE HANDLER
  const handleSaveTrainerProfile = (updatedProfile: TrainerProfile) => {
    setTrainerProfile(updatedProfile);
    storage.saveTrainerProfile(updatedProfile, currentUser?.uid);
    cloudSync.syncTrainerProfile(updatedProfile);
    setIsTrainerProfileModalOpen(false);
  };

  // CLIENT HANDLERS
  const handleAddClient = (newClient: Client) => {
    const withTrainer: Client = {
      ...newClient,
      trainerUid: currentUser?.uid || newClient.trainerUid,
    };
    const updated = [withTrainer, ...clients];
    setClients(updated);
    storage.saveClients(updated);
    cloudSync.syncClient(withTrainer);
  };

  const handleUpdateClient = (updatedClient: Client, previousEmail?: string) => {
    const resolvedTrainerUid =
      studentSession?.trainerUid || updatedClient.trainerUid || currentUser?.uid;
    const withTrainer: Client = {
      ...updatedClient,
      trainerUid: resolvedTrainerUid,
    };
    const exists = clients.some((c) => c.id === withTrainer.id);
    const updated = exists
      ? clients.map((c) => (c.id === withTrainer.id ? withTrainer : c))
      : [withTrainer, ...clients];
    setClients(updated);
    storage.saveClients(updated);
    cloudSync.syncClient(withTrainer, previousEmail);

    if (studentSession && studentSession.clientId === withTrainer.id) {
      const updatedSession: StudentSessionContext = {
        ...studentSession,
        name: withTrainer.name,
        birthDate: withTrainer.birthDate,
        email: withTrainer.email,
        phone: withTrainer.phone || studentSession.phone,
      };
      setStudentSession(updatedSession);
      storage.saveStudentSession(updatedSession);
    }
  };

  const handleDeleteClient = (clientId: string) => {
    const clientToRemove = clients.find((c) => c.id === clientId);
    const updatedClients = clients.filter((c) => c.id !== clientId);
    setClients(updatedClients);
    storage.saveClients(updatedClients);
    cloudSync.removeClient(clientId, clientToRemove?.email);

    // Cascade clean up workouts
    const toDeleteWorkouts = workouts.filter((w) => w.clientId === clientId);
    const updatedWorkouts = workouts.filter((w) => w.clientId !== clientId);
    setWorkouts(updatedWorkouts);
    storage.saveWorkouts(updatedWorkouts);
    toDeleteWorkouts.forEach((w) => cloudSync.removeWorkout(w.id));

    // Cascade clean up calendar events
    const toDeleteEvents = calendarEvents.filter((e) => e.clientId === clientId);
    const updatedEvents = calendarEvents.filter((e) => e.clientId !== clientId);
    setCalendarEvents(updatedEvents);
    storage.saveCalendarEvents(updatedEvents);
    toDeleteEvents.forEach((e) => cloudSync.removeCalendarEvent(e.id));

    // Cascade clean up physical assessments
    const toDeleteAssessments = storage.getClientPhysicalAssessments(clientId);
    toDeleteAssessments.forEach((a) => {
      storage.deletePhysicalAssessment(a.id);
      cloudSync.removePhysicalAssessment(a.id);
    });

    // Cascade clean up aerobic plans and logs
    const removedAerobicPlanIds = storage.deleteAerobicPlansByClient(clientId);
    removedAerobicPlanIds.forEach((planId) => cloudSync.removeAerobicPlan(planId));
    const removedAerobicLogIds = storage.deleteAerobicLogsByClient(clientId);
    removedAerobicLogIds.forEach((logId) => cloudSync.removeAerobicLog(logId));
    setAerobicLogs(storage.getAerobicLogs());

    // Cascade clean up client diet plan
    const clientDietPlan = storage.getClientDietPlan(clientId);
    if (clientDietPlan) {
      storage.deleteClientDietPlan(clientId);
      cloudSync.removeDietPlan(clientDietPlan.id);
    }

    // Cascade clean up completed workouts
    const removedCompletedIds = storage.deleteCompletedWorkoutsByClient(clientId);
    removedCompletedIds.forEach((cwId) => cloudSync.removeCompletedWorkout(cwId));
    setCompletedWorkouts(storage.getCompletedWorkouts());

    // Clear active session if it belongs to the deleted client
    const runningSession = storage.getActiveSession();
    if (runningSession?.clientId === clientId) {
      storage.saveActiveSession(null, clientId, runningSession.programId);
      cloudSync.syncActiveSession(null);
    }

    if (activeWorkoutForExecution?.clientId === clientId) {
      setActiveWorkoutForExecution(null);
    }
    if (preSelectedClientId === clientId) {
      setPreSelectedClientId(undefined);
    }
    if (returnToProfileClientId === clientId) {
      setReturnToProfileClientId(null);
    }
    if (activeStudentId === clientId) {
      const nextStudentId = updatedClients[0]?.id || '';
      setActiveStudentId(nextStudentId);
      storage.saveActiveStudentId(nextStudentId);
    }
  };

  // WORKOUT HANDLERS
  const handleSaveWorkout = (newWorkout: WorkoutProgram) => {
    const existingIndex = workouts.findIndex((w) => w.id === newWorkout.id);
    let updated: WorkoutProgram[];
    if (existingIndex >= 0) {
      updated = [...workouts];
      updated[existingIndex] = newWorkout;
    } else {
      updated = [newWorkout, ...workouts];
    }
    setWorkouts(updated);
    storage.saveWorkouts(updated);
    cloudSync.syncWorkout(newWorkout);
    const savedSession = storage.getActiveSession();
    if (savedSession && savedSession.isStarted && savedSession.programId === newWorkout.id) {
      setActiveWorkoutForExecution(newWorkout);
    }
  };

  const handleSaveWorkoutsBatch = (newWorkouts: WorkoutProgram[]) => {
    if (!newWorkouts || newWorkouts.length === 0) return;
    setWorkouts((prevWorkouts) => {
      const byId = new Map<string, WorkoutProgram>();
      prevWorkouts.forEach((w) => byId.set(w.id, w));
      newWorkouts.forEach((w) => byId.set(w.id, w));

      const newIds = new Set(newWorkouts.map((w) => w.id));
      const existingOthers = prevWorkouts.filter((w) => !newIds.has(w.id));
      const updated = [...newWorkouts, ...existingOthers];
      storage.saveWorkouts(updated);
      return updated;
    });
    cloudSync.syncWorkoutsBatch(newWorkouts);
  };

  const handleDeleteWorkout = (workoutId: string) => {
    const deletedWorkout = workouts.find((w) => w.id === workoutId);
    const updated = workouts.filter((w) => w.id !== workoutId);
    setWorkouts(updated);
    storage.saveWorkouts(updated);
    cloudSync.removeWorkout(workoutId);

    const runningSession = storage.getActiveSession();
    if (runningSession?.programId === workoutId) {
      storage.saveActiveSession(null, runningSession.clientId, workoutId);
      cloudSync.syncActiveSession(null);
    }

    if (activeWorkoutForExecution?.id === workoutId) {
      const sameClientNext = deletedWorkout
        ? updated.find((w) => w.clientId === deletedWorkout.clientId) || null
        : null;
      setActiveWorkoutForExecution(sameClientNext);
    }
  };

  // CALENDAR HANDLERS (Sincroniza com o Firestore qualquer criação ou alteração relevante do agendamento)
  const hasCalendarEventChanged = (prev: CalendarEvent | undefined, next: CalendarEvent): boolean => {
    if (!prev) return true;
    const prevRecDays = (prev.recurringDays || []).join(',');
    const nextRecDays = (next.recurringDays || []).join(',');
    const prevRecExc = (prev.recurringExceptions || []).join(',');
    const nextRecExc = (next.recurringExceptions || []).join(',');
    return (
      prev.clientId !== next.clientId ||
      prev.clientName !== next.clientName ||
      prev.title !== next.title ||
      prev.date !== next.date ||
      prev.startTime !== next.startTime ||
      prev.endTime !== next.endTime ||
      prev.status !== next.status ||
      (prev.notes || '') !== (next.notes || '') ||
      (prev.rescheduledDate || '') !== (next.rescheduledDate || '') ||
      (prev.rescheduledTime || '') !== (next.rescheduledTime || '') ||
      prevRecDays !== nextRecDays ||
      (prev.recurringEndDate || '') !== (next.recurringEndDate || '') ||
      prevRecExc !== nextRecExc ||
      (prev.recurringParentId || '') !== (next.recurringParentId || '')
    );
  };

  const handleAddCalendarEvent = (newEvent: CalendarEvent) => {
    const existingIndex = calendarEvents.findIndex(
      (e) =>
        e.id === newEvent.id ||
        (e.clientId === newEvent.clientId &&
          e.date === newEvent.date &&
          (!e.recurringDays || e.recurringDays.length === 0))
    );
    let updated: CalendarEvent[];
    if (existingIndex >= 0) {
      const prevEvt = calendarEvents[existingIndex];
      const mergedEvt: CalendarEvent = {
        ...prevEvt,
        ...newEvent,
        id: prevEvt.id,
      };
      updated = [...calendarEvents];
      updated[existingIndex] = mergedEvt;
      if (hasCalendarEventChanged(prevEvt, mergedEvt)) {
        cloudSync.syncCalendarEvent(mergedEvt);
      }
    } else {
      updated = [newEvent, ...calendarEvents];
      if (hasCalendarEventChanged(undefined, newEvent)) {
        cloudSync.syncCalendarEvent(newEvent);
      }
    }
    setCalendarEvents(updated);
    storage.saveCalendarEvents(updated);
  };

  const handleAddCalendarEvents = (newEvents: CalendarEvent[]) => {
    if (!newEvents || newEvents.length === 0) return;
    const updated = [...calendarEvents];
    const toSync: CalendarEvent[] = [];

    newEvents.forEach((newEvent) => {
      const existingIndex = updated.findIndex(
        (e) =>
          e.id === newEvent.id ||
          (e.clientId === newEvent.clientId &&
            e.date === newEvent.date &&
            (!e.recurringDays || e.recurringDays.length === 0))
      );
      if (existingIndex >= 0) {
        const prevEvt = updated[existingIndex];
        const mergedEvt: CalendarEvent = {
          ...prevEvt,
          ...newEvent,
          id: prevEvt.id,
        };
        updated[existingIndex] = mergedEvt;
        if (hasCalendarEventChanged(prevEvt, mergedEvt)) {
          toSync.push(mergedEvt);
        }
      } else {
        updated.unshift(newEvent);
        if (hasCalendarEventChanged(undefined, newEvent)) {
          toSync.push(newEvent);
        }
      }
    });

    setCalendarEvents(updated);
    storage.saveCalendarEvents(updated);
    if (toSync.length > 0) {
      cloudSync.syncCalendarEventsBatch(toSync);
    }
  };

  const handleUpdateCalendarEvent = (updatedEvent: CalendarEvent) => {
    const existing = calendarEvents.find((e) => e.id === updatedEvent.id);
    const hasChanged = hasCalendarEventChanged(existing, updatedEvent);
    const updated = calendarEvents.map((e) =>
      e.id === updatedEvent.id ? updatedEvent : e
    );
    setCalendarEvents(updated);
    storage.saveCalendarEvents(updated);
    if (hasChanged) {
      cloudSync.syncCalendarEvent(updatedEvent);
    }
  };

  const handleDeleteCalendarEvent = (eventId: string) => {
    const updated = calendarEvents.filter((e) => e.id !== eventId);
    setCalendarEvents(updated);
    storage.saveCalendarEvents(updated);
    cloudSync.removeCalendarEvent(eventId);
  };

  // Confirmação de treino realizado disparado a partir da aba Execução de Treino
  const handleConfirmWorkoutCompletedInAgenda = (
    clientId: string,
    clientName: string,
    workoutName: string,
    dateIso: string,
    startTimeStr?: string,
    trainerNotes?: string
  ) => {
    // 1. Procurar se já existe agendamento deste aluno nesta data específica
    const existingIndex = calendarEvents.findIndex(
      (e) => e.clientId === clientId && e.date === dateIso
    );

    let updated: CalendarEvent[];
    if (existingIndex >= 0) {
      const existing = calendarEvents[existingIndex];
      const updatedEvt: CalendarEvent = {
        ...existing,
        status: 'realizado',
        title: existing.title || workoutName || 'Treino Realizado',
        notes: trainerNotes
          ? `${existing.notes ? existing.notes + ' • ' : ''}${trainerNotes}`
          : existing.notes,
      };
      updated = [...calendarEvents];
      updated[existingIndex] = updatedEvt;
      if (hasCalendarEventChanged(existing, updatedEvt)) {
        cloudSync.syncCalendarEvent(updatedEvt);
      }
    } else {
      // 2. Se não houver evento na data direta, verificar se há template de dia recorrente
      const [y, m, d] = dateIso.split('-').map(Number);
      const dayOfWeek = new Date(y, m - 1, d).getDay();
      const recurringEvt = calendarEvents.find(
        (e) => e.clientId === clientId && e.recurringDays?.includes(dayOfWeek)
      );

      const now = new Date();
      const startH =
        startTimeStr ||
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const endHourNum = (parseInt(startH.split(':')[0], 10) + 1) % 24;
      const endH = `${String(endHourNum).padStart(2, '0')}:${startH.split(':')[1] || '00'}`;

      const newEvt: CalendarEvent = {
        id: `evt-${Date.now()}`,
        clientId,
        clientName,
        title: recurringEvt?.title || workoutName || 'Treino Realizado',
        date: dateIso,
        startTime: recurringEvt?.startTime || startH,
        endTime: recurringEvt?.endTime || endH,
        status: 'realizado',
        notes: trainerNotes || 'Treino finalizado na Execução de Treino',
      };
      updated = [newEvt, ...calendarEvents];
      cloudSync.syncCalendarEvent(newEvt);
    }

    setCalendarEvents(updated);
    storage.saveCalendarEvents(updated);
  };

  // CROSS-TAB ACTIONS
  const handleStartWorkoutForClient = (client: Client) => {
    const clientWorkout = workouts.find((w) => w.clientId === client.id) || null;
    setActiveWorkoutForExecution(clientWorkout);
    setExecutionNavTrigger((prev) => prev + 1);
    setCurrentSection('execucao');
    mainScrollRef.current?.scrollTo({ top: 0 });
  };

  const handleCreateWorkoutForClient = (client: Client) => {
    setPreSelectedClientId(client.id);
    setCurrentSection('criar-treino');
    mainScrollRef.current?.scrollTo({ top: 0 });
  };

  const handleStartExecutionFromBuilder = (workout: WorkoutProgram) => {
    setActiveWorkoutForExecution(workout);
    setExecutionNavTrigger((prev) => prev + 1);
    setCurrentSection('execucao');
    mainScrollRef.current?.scrollTo({ top: 0 });
  };

  // Active student name in execution
  const activeClient = clients.find(
    (c) => c.id === activeWorkoutForExecution?.clientId
  );

  const isStudentAccountLocked = Boolean(studentSession);

  // Student resolved for Student Portal view
  const effectiveStudent: Client | null = isStudentAccountLocked && studentSession
    ? clients.find((c) => c.id === studentSession.clientId) || {
        id: studentSession.clientId,
        name: studentSession.name,
        birthDate: studentSession.birthDate,
        gender: 'Masculino',
        weight: 75,
        height: 175,
        email: studentSession.email,
        phone: studentSession.phone,
        contractType: 'Presencial - Mensal',
        contractValue: 750,
        createdAt: getLocalDateIso(),
      }
    : clients.find((c) => c.id === activeStudentId) || clients[0] || null;

  const handleChangeRole = (nextRole: AppUserRole) => {
    if (isStudentAccountLocked) return;
    setAppRole(nextRole);
    storage.saveAppRole(nextRole);
    if (nextRole === 'student') {
      if (!activeStudentId && clients.length > 0) {
        setActiveStudentId(clients[0].id);
        storage.saveActiveStudentId(clients[0].id);
      }
      setExecutionNavTrigger((prev) => prev + 1);
    }
  };

  const handleSelectStudentId = (studentId: string) => {
    if (isStudentAccountLocked) return;
    setActiveStudentId(studentId);
    storage.saveActiveStudentId(studentId);
    setActiveWorkoutForExecution(null);
    setExecutionNavTrigger((prev) => prev + 1);
  };

  if (isAuthInitializing) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-3">
        <RefreshCw className="w-6 h-6 text-emerald-400 animate-spin" />
        <span className="text-xs font-semibold text-slate-400">
          Verificando sessão...
        </span>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex flex-col items-center justify-center pl-[max(0.75rem,var(--sal))] pr-[max(0.75rem,var(--sar))] sm:px-6 pt-[calc(var(--sat)+0.75rem)] pb-[calc(var(--sab)+0.75rem)]">
        <AuthScreen
          mode="fullscreen"
          isOpen={true}
          initialRole={appRole}
          onSuccess={(user, chosenRole, loggedStudentSession) => {
            setCurrentUser(user);
            if (chosenRole === 'student' && loggedStudentSession) {
              setStudentSession(loggedStudentSession);
              setAppRole('student');
              setActiveStudentId(loggedStudentSession.clientId);
              setStudentSection('meu-treino');
            } else {
              setStudentSession(null);
              storage.saveStudentSession(null);
              setAppRole('trainer');
              storage.saveAppRole('trainer');
              setCurrentSection('agenda');
            }
          }}
        />
      </div>
    );
  }

  return (
    <div
      data-app-shell="true"
      className="fixed inset-0 w-full bg-slate-950 text-slate-100 flex flex-col overflow-hidden"
    >
      {/* Global Header */}
      <Header
        activeClientName={
          currentSection === 'execucao' ? activeClient?.name : undefined
        }
        currentUser={currentUser}
        trainerProfile={trainerProfile}
        onOpenTrainerProfile={() => {
          if (!isStudentAccountLocked) {
            setIsTrainerProfileModalOpen(true);
          }
        }}
        onOpenStudentSettings={() => {
          setIsStudentSettingsModalOpen(true);
        }}
        appRole={isStudentAccountLocked ? 'student' : appRole}
        onChangeRole={isStudentAccountLocked ? undefined : handleChangeRole}
        isStudentAccountLocked={isStudentAccountLocked}
        clients={clients}
        activeStudentId={effectiveStudent?.id}
        onSelectStudentId={isStudentAccountLocked ? undefined : handleSelectStudentId}
        scrollContainerRef={mainScrollRef}
        completedWorkouts={completedWorkouts}
        aerobicLogs={aerobicLogs}
        notificationScopeKey={currentUser?.uid ? `trainer:${currentUser.uid}` : 'local'}
        onLogout={async () => {
          try {
            setIsStudentSettingsModalOpen(false);
            cloudSync.unsubscribe();
            storage.saveStudentSession(null);
            storage.setActiveAccountScope(null);
            setStudentSession(null);
            setCompletedWorkouts([]);
            setAerobicLogs([]);
            await logoutUser();
            setCurrentUser(null);
          } catch (e) {
            console.error('Logout error:', e);
          }
        }}
      />

      {/* Main Section Content with Safe-Area Clearance */}
      <main
        ref={mainScrollRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain pt-3 sm:pt-5 lg:pt-6 pl-[max(0.75rem,var(--sal))] pr-[max(0.75rem,var(--sar))] sm:px-5 lg:px-6 pb-20 sm:pb-24 w-full min-w-0"
      >
          {(isStudentAccountLocked || appRole === 'student') ? (
            /* VISÃO DO ALUNO (PORTAL DE RECEBIMENTO E EXECUÇÃO) */
            !effectiveStudent ? (
              <div className="max-w-xl mx-auto my-8 p-6 sm:p-8 rounded-3xl bg-slate-900 border border-slate-800 text-center space-y-4 ">
                <div className="w-14 h-14 rounded-2xl bg-cyan-500/15 border border-slate-800 text-cyan-400 flex items-center justify-center mx-auto">
                  <GraduationCap className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg sm:text-xl font-black text-white">
                    Nenhum Aluno Cadastrado para Simular o Perfil
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                    Para visualizar o portal do aluno (Meu Treino, Minha Dieta, Avaliação Física e Progresso), cadastre pelo menos um aluno no Perfil do Treinador.
                  </p>
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleChangeRole('trainer');
                      setCurrentSection('cliente');
                    }}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs   transition active:scale-95 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Ir para Perfil Treinador e Cadastrar Aluno</span>
                  </button>
                </div>
              </div>
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                {studentSection === 'meu-treino' && (
                  <motion.div
                    key={`student-treino-${effectiveStudent.id}`}
                    initial={{ opacity: 0, y: 10, scale: 0.995 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.995 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full"
                  >
                    <WorkoutExecutionSection
                      key={`student-exec-${effectiveStudent.id}-${executionNavTrigger}`}
                      clients={[effectiveStudent]}
                      workouts={workouts.filter((w) => w.clientId === effectiveStudent.id)}
                      activeWorkout={
                        activeWorkoutForExecution?.clientId === effectiveStudent.id
                          ? activeWorkoutForExecution
                          : null
                      }
                      calendarEvents={calendarEvents.filter(
                        (e) => e.clientId === effectiveStudent.id
                      )}
                      lockedClientId={effectiveStudent.id}
                      isStudentView={true}
                      onSelectWorkout={(w) => setActiveWorkoutForExecution(w)}
                      onConfirmWorkoutCompletedInAgenda={handleConfirmWorkoutCompletedInAgenda}
                      onFinishWorkout={() => {
                        setHasActiveRunningSession(false);
                        setActiveWorkoutForExecution(null);
                      }}
                    />
                  </motion.div>
                )}

                {studentSection === 'meu-aerobico' && (
                  <motion.div
                    key={`student-aerobico-${effectiveStudent.id}`}
                    initial={{ opacity: 0, y: 10, scale: 0.995 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.995 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full"
                  >
                    <AerobicWorkspace
                      client={effectiveStudent}
                      readOnly={true}
                      hideBackButton={true}
                    />
                  </motion.div>
                )}

                {studentSection === 'minha-dieta' && (
                  <motion.div
                    key={`student-dieta-${effectiveStudent.id}`}
                    initial={{ opacity: 0, y: 10, scale: 0.995 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.995 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full"
                  >
                    <StudentDietView client={effectiveStudent} />
                  </motion.div>
                )}

                {studentSection === 'minha-avaliacao' && (
                  <motion.div
                    key={`student-avaliacao-${effectiveStudent.id}`}
                    initial={{ opacity: 0, y: 10, scale: 0.995 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.995 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full"
                  >
                    <PhysicalAssessmentWorkspace
                      client={effectiveStudent}
                      readOnly={true}
                      hideBackButton={true}
                    />
                  </motion.div>
                )}

                {studentSection === 'meu-progresso' && (
                  <motion.div
                    key={`student-progresso-${effectiveStudent.id}`}
                    initial={{ opacity: 0, y: 10, scale: 0.995 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.995 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="w-full"
                  >
                    <WorkoutHistoryPage
                      clients={[effectiveStudent]}
                      initialClientId={effectiveStudent.id}
                      readOnly={true}
                      hideBackButton={true}
                      onBack={() => setStudentSection('meu-treino')}
                      onStartWorkoutForClient={() => {
                        setStudentSection('meu-treino');
                        setExecutionNavTrigger((prev) => prev + 1);
                      }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            )
          ) : (
            /* VISÃO DO TREINADOR (GESTÃO COMPLETA) */
            <AnimatePresence mode="wait" initial={false}>
              {currentSection === 'cliente' && (
                <motion.div
                  key="section-cliente"
                  initial={{ opacity: 0, y: 10, scale: 0.995 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.995 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full"
                >
                  <ClientSection
                    clients={clients}
                    trainerProfile={trainerProfile}
                    initialProfileClientId={returnToProfileClientId}
                    onConsumeInitialProfileClient={() => setReturnToProfileClientId(null)}
                    onOpenTrainerProfile={() => setIsTrainerProfileModalOpen(true)}
                    onAddClient={handleAddClient}
                    onUpdateClient={handleUpdateClient}
                    onDeleteClient={handleDeleteClient}
                    onStartWorkoutForClient={handleStartWorkoutForClient}
                    onCreateWorkoutForClient={handleCreateWorkoutForClient}
                  />
                </motion.div>
              )}

              {currentSection === 'agenda' && (
                <motion.div
                  key="section-agenda"
                  initial={{ opacity: 0, y: 10, scale: 0.995 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.995 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full"
                >
                  <AgendaSection
                    events={calendarEvents}
                    clients={clients}
                    onAddEvent={handleAddCalendarEvent}
                    onAddEvents={handleAddCalendarEvents}
                    onUpdateEvent={handleUpdateCalendarEvent}
                    onDeleteEvent={handleDeleteCalendarEvent}
                    onStartWorkoutForClient={handleStartWorkoutForClient}
                  />
                </motion.div>
              )}

              {currentSection === 'criar-treino' && (
                <motion.div
                  key="section-criar-treino"
                  initial={{ opacity: 0, y: 10, scale: 0.995 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.995 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full"
                >
                  <CreateWorkoutSection
                    clients={clients}
                    workouts={workouts}
                    preSelectedClientId={preSelectedClientId}
                    onSaveWorkout={handleSaveWorkout}
                    onSaveWorkoutsBatch={handleSaveWorkoutsBatch}
                    onDeleteWorkout={handleDeleteWorkout}
                    onStartExecution={handleStartExecutionFromBuilder}
                    onNavigateToClients={() => {
                      setReturnToProfileClientId(null);
                      setCurrentSection('cliente');
                      mainScrollRef.current?.scrollTo({ top: 0 });
                    }}
                    onBackToClientProfile={(clientId) => {
                      setReturnToProfileClientId(clientId);
                      setCurrentSection('cliente');
                      mainScrollRef.current?.scrollTo({ top: 0 });
                    }}
                  />
                </motion.div>
              )}

              {currentSection === 'execucao' && (
                <motion.div
                  key="section-execucao"
                  initial={{ opacity: 0, y: 10, scale: 0.995 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.995 }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full"
                >
                  <WorkoutExecutionSection
                    key={`execucao-${executionNavTrigger}`}
                    clients={clients}
                    workouts={workouts}
                    activeWorkout={activeWorkoutForExecution}
                    calendarEvents={calendarEvents}
                    onSelectWorkout={(w) => setActiveWorkoutForExecution(w)}
                    onSaveWorkoutsBatch={handleSaveWorkoutsBatch}
                    onNavigateToClients={() => {
                      setReturnToProfileClientId(null);
                      setCurrentSection('cliente');
                      mainScrollRef.current?.scrollTo({ top: 0 });
                    }}
                    onConfirmWorkoutCompletedInAgenda={handleConfirmWorkoutCompletedInAgenda}
                    onFinishWorkout={() => {
                      setHasActiveRunningSession(false);
                      setActiveWorkoutForExecution(null);
                    }}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </main>

        {/* Toast Notificação de Sincronização após Inatividade com o Firestore */}
        {syncNotice && (
          <div className="fixed top-[calc(var(--sat)+4.25rem)] left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-slate-900 lg:bg-slate-900/95 border border-slate-800 lg:backdrop-blur-md text-emerald-300 text-xs font-bold animate-in fade-in slide-in-from-top-3 duration-200 pointer-events-none max-w-[92vw]">
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 shrink-0 ${isResumingSync ? 'animate-spin' : ''}`} />
            <span className="truncate">{syncNotice}</span>
          </div>
        )}

        {/* Viewport-Pinned Touch-Friendly Bottom Navigation Bar */}
        <BottomNav
          appRole={isStudentAccountLocked ? 'student' : appRole}
          studentSection={studentSection}
          onSelectStudentSection={(sec) => {
            if (sec === 'meu-treino') {
              setExecutionNavTrigger((prev) => prev + 1);
            }
            setStudentSection(sec);
            mainScrollRef.current?.scrollTo({ top: 0 });
          }}
          currentSection={currentSection}
          onSelectSection={(sec) => {
            if (isStudentAccountLocked) return;
            if (sec === 'execucao') {
              const savedSession = storage.getActiveSession();
              if (savedSession && savedSession.isStarted) {
                const matchingWorkout = workouts.find((w) => w.id === savedSession.programId);
                if (matchingWorkout) {
                  setActiveWorkoutForExecution(matchingWorkout);
                }
              } else {
                // Sem treino iniciado: limpa qualquer sessão não iniciada e vai direto para escolher aluno
                storage.saveActiveSession(null);
                cloudSync.syncActiveSession(null);
                setActiveWorkoutForExecution(null);
              }
              setExecutionNavTrigger((prev) => prev + 1);
            }
            setReturnToProfileClientId(null);
            setCurrentSection(sec);
            mainScrollRef.current?.scrollTo({ top: 0 });
          }}
          hasActiveSession={hasActiveRunningSession}
        />

        {/* Modal de Perfil do Treinador (Obrigatório no 1º acesso no Perfil Treinador) */}
        {isTrainerProfileModalOpen && !isStudentAccountLocked && appRole === 'trainer' && (
          <TrainerProfileModal
            key={trainerProfile?.updatedAt || currentUser?.uid || 'trainer-profile'}
            isOpen={isTrainerProfileModalOpen}
            isFirstLoginMandatory={
              !trainerProfile || !trainerProfile.name?.trim() || !trainerProfile.isProfileCompleted
            }
            initialProfile={trainerProfile}
            currentUser={currentUser}
            onClose={() => setIsTrainerProfileModalOpen(false)}
            onSaveProfile={handleSaveTrainerProfile}
            onLogout={async () => {
              try {
                setIsTrainerProfileModalOpen(false);
                cloudSync.unsubscribe();
                storage.saveStudentSession(null);
                storage.setActiveAccountScope(null);
                setStudentSession(null);
                await logoutUser();
                setCurrentUser(null);
              } catch (e) {
                console.error('Logout error:', e);
              }
            }}
          />
        )}

        {/* Modal de Configurações do Aluno ao clicar na logo IronCoach */}
        {isStudentSettingsModalOpen && (isStudentAccountLocked || appRole === 'student') && (
          <StudentSettingsModal
            isOpen={isStudentSettingsModalOpen}
            student={effectiveStudent}
            trainerProfile={trainerProfile}
            currentUser={currentUser}
            isStudentAccountLocked={isStudentAccountLocked}
            onClose={() => setIsStudentSettingsModalOpen(false)}
            onSaveStudent={handleUpdateClient}
            onLogout={async () => {
              try {
                setIsStudentSettingsModalOpen(false);
                cloudSync.unsubscribe();
                storage.saveStudentSession(null);
                storage.setActiveAccountScope(null);
                setStudentSession(null);
                await logoutUser();
                setCurrentUser(null);
              } catch (e) {
                console.error('Logout error:', e);
              }
            }}
          />
        )}
    </div>
  );
}
