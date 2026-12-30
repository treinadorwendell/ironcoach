import {
  Client,
  WorkoutProgram,
  WorkoutSplit,
  CalendarEvent,
  ExerciseHistoricalEntry,
  ActiveWorkoutSession,
  DatabaseExercise,
  MuscleGroup,
  CompletedWorkoutRecord,
  CompletedExerciseRecord,
  CompletedSetRecord,
  CompletedSubSetRecord,
  ExecutionSet,
  ExerciseFinishedSnapshot,
  ExerciseFinishedSnapshotSet,
  ExerciseCommentRecord,
  WorkoutFeedbackReport,
  ExerciseImprovementItem,
  TrainerProfile,
  CustomWorkoutMethod,
  ClientDietPlan,
  NutritionProfessionalLibrary,
  AppUserRole,
  StudentSessionContext,
  PendingSyncOperation,
  PendingSyncOperationType,
  StudentIndependentProgressPersist,
  PhysicalAssessment,
  AerobicPlan,
  AerobicSessionLog,
} from '@/types';
import { INITIAL_EXERCISE_DATABASE } from './exerciseDatabase';
import { getInitialProfessionalLibrary } from './nutritionEngine';

const ACTIVE_ACCOUNT_SCOPE_KEY = 'ironcoach_active_account_scope_v1';
const LEGACY_SCOPE_MIGRATED_KEY = 'ironcoach_legacy_scope_migrated_v1';

const BASE_STORAGE_KEYS = {
  CLIENTS: 'ironcoach_clients_v1',
  WORKOUTS: 'ironcoach_workouts_v2',
  CALENDAR: 'ironcoach_calendar_v1',
  HISTORY: 'ironcoach_history_v1',
  ACTIVE_SESSION: 'ironcoach_active_session_v2',
  COMPLETED_WORKOUTS: 'ironcoach_completed_workouts_v1',
  EXERCISE_DATABASE: 'ironcoach_exercise_db_v3_json',
  LEGACY_EXERCISE_DATABASE: 'ironcoach_exercise_db_v2',
  EXERCISE_FINISHED_SNAPSHOTS: 'ironcoach_exercise_finished_snapshots_v1',
  EXERCISE_COMMENTS: 'ironcoach_exercise_comments_v1',
  TRAINER_PROFILE: 'ironcoach_trainer_profile_v1',
  CUSTOM_METHODS: 'ironcoach_custom_methods_v1',
  DIET_PLANS: 'ironcoach_diet_plans_v1',
  PHYSICAL_ASSESSMENTS: 'ironcoach_physical_assessments_v1',
  AEROBIC_PLANS: 'ironcoach_aerobic_plans_v1',
  AEROBIC_LOGS: 'ironcoach_aerobic_logs_v1',
  NUTRITION_LIBRARY: 'ironcoach_nutrition_library_v1',
  APP_ROLE: 'ironcoach_app_role_v1',
  ACTIVE_STUDENT_ID: 'ironcoach_active_student_id_v1',
  STUDENT_SESSION: 'ironcoach_student_session_v1',
  PENDING_SYNC_QUEUE: 'ironcoach_pending_sync_queue_v1',
  STUDENT_SESSIONS_PERSIST: 'ironcoach_student_sessions_persist_v1',
  STUDENT_PROGRESS_PERSIST: 'ironcoach_student_progress_persist_v1',
} as const;

const ACCOUNT_SCOPED_BASE_KEYS: readonly string[] = [
  BASE_STORAGE_KEYS.CLIENTS,
  BASE_STORAGE_KEYS.WORKOUTS,
  BASE_STORAGE_KEYS.CALENDAR,
  BASE_STORAGE_KEYS.HISTORY,
  BASE_STORAGE_KEYS.ACTIVE_SESSION,
  BASE_STORAGE_KEYS.COMPLETED_WORKOUTS,
  BASE_STORAGE_KEYS.EXERCISE_DATABASE,
  BASE_STORAGE_KEYS.EXERCISE_FINISHED_SNAPSHOTS,
  BASE_STORAGE_KEYS.EXERCISE_COMMENTS,
  BASE_STORAGE_KEYS.CUSTOM_METHODS,
  BASE_STORAGE_KEYS.DIET_PLANS,
  BASE_STORAGE_KEYS.PHYSICAL_ASSESSMENTS,
  BASE_STORAGE_KEYS.AEROBIC_PLANS,
  BASE_STORAGE_KEYS.AEROBIC_LOGS,
  BASE_STORAGE_KEYS.NUTRITION_LIBRARY,
  BASE_STORAGE_KEYS.ACTIVE_STUDENT_ID,
  BASE_STORAGE_KEYS.PENDING_SYNC_QUEUE,
  BASE_STORAGE_KEYS.STUDENT_SESSIONS_PERSIST,
  BASE_STORAGE_KEYS.STUDENT_PROGRESS_PERSIST,
];

let cachedAccountScope: string | null | undefined = undefined;

function getCurrentAccountScope(): string | null {
  if (typeof window === 'undefined') return null;
  if (cachedAccountScope !== undefined) {
    return cachedAccountScope;
  }
  try {
    const saved = localStorage.getItem(ACTIVE_ACCOUNT_SCOPE_KEY);
    cachedAccountScope = saved && saved.trim() ? saved.trim() : null;
  } catch {
    cachedAccountScope = null;
  }
  return cachedAccountScope;
}

function resolveScopedKey(baseKey: string): string {
  const scope = getCurrentAccountScope();
  return scope ? `${baseKey}::${scope}` : baseKey;
}

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const domErr = err as { name?: string; code?: number; message?: string };
  return (
    domErr.name === 'QuotaExceededError' ||
    domErr.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    domErr.code === 22 ||
    domErr.code === 1014 ||
    Boolean(domErr.message && domErr.message.toLowerCase().includes('quota'))
  );
}

function cleanupMigratedLegacyKeys(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(BASE_STORAGE_KEYS.LEGACY_EXERCISE_DATABASE);
    if (!localStorage.getItem(LEGACY_SCOPE_MIGRATED_KEY)) return;

    ACCOUNT_SCOPED_BASE_KEYS.forEach((baseKey) => {
      try {
        localStorage.removeItem(baseKey);
      } catch {
        // ignore individual removal errors
      }
    });

    // Remove legacy unscoped trainer profile if a scoped one already exists
    const hasScopedTrainerProfile = Object.keys(localStorage).some((k) =>
      k.startsWith(`${BASE_STORAGE_KEYS.TRAINER_PROFILE}_`)
    );
    if (hasScopedTrainerProfile) {
      localStorage.removeItem(BASE_STORAGE_KEYS.TRAINER_PROFILE);
    }
  } catch {
    // ignore cleanup errors
  }
}

function evictStorageTier(tier: 1 | 2 | 3 | 4, protectedKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    const activeScope = getCurrentAccountScope();

    if (tier === 1) {
      // Tier 1: Remove migrated legacy unscoped duplicates + obsolete legacy exercise DB
      cleanupMigratedLegacyKeys();
      localStorage.removeItem(BASE_STORAGE_KEYS.LEGACY_EXERCISE_DATABASE);
      return;
    }

    if (tier === 2) {
      // Tier 2: Remove redundant mirror stores (STUDENT_PROGRESS_PERSIST across all scopes,
      // and non-active STUDENT_SESSIONS_PERSIST)
      const allKeys = Object.keys(localStorage);
      allKeys.forEach((k) => {
        if (k === protectedKey) return;
        if (k.startsWith(BASE_STORAGE_KEYS.STUDENT_PROGRESS_PERSIST)) {
          localStorage.removeItem(k);
        } else if (
          k.startsWith(BASE_STORAGE_KEYS.STUDENT_SESSIONS_PERSIST) &&
          (!activeScope || !k.endsWith(`::${activeScope}`))
        ) {
          localStorage.removeItem(k);
        }
      });
      return;
    }

    if (tier === 3) {
      // Tier 3: Evict regenerable cloud-backed caches belonging to OTHER account scopes
      // NEVER touch PENDING_SYNC_QUEUE, STUDENT_SESSION, APP_ROLE, or ACTIVE_ACCOUNT_SCOPE_KEY
      const protectedPrefixes = [
        BASE_STORAGE_KEYS.PENDING_SYNC_QUEUE,
        BASE_STORAGE_KEYS.STUDENT_SESSION,
        BASE_STORAGE_KEYS.APP_ROLE,
        ACTIVE_ACCOUNT_SCOPE_KEY,
        LEGACY_SCOPE_MIGRATED_KEY,
      ];
      const otherScopeEntries: { key: string; size: number }[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || k === protectedKey) continue;
        if (protectedPrefixes.some((p) => k.startsWith(p))) continue;

        const isScopedOther =
          k.includes('::') && (!activeScope || !k.endsWith(`::${activeScope}`));
        const isOtherTrainerProfile =
          k.startsWith(`${BASE_STORAGE_KEYS.TRAINER_PROFILE}_`) &&
          (!activeScope ||
            !activeScope.startsWith('trainer:') ||
            k !== `${BASE_STORAGE_KEYS.TRAINER_PROFILE}_${activeScope.slice('trainer:'.length)}`);

        if (isScopedOther || isOtherTrainerProfile) {
          const val = localStorage.getItem(k);
          otherScopeEntries.push({ key: k, size: val ? val.length : 0 });
        }
      }
      // Remove largest other-account caches first (they will re-sync from Firestore on next login)
      otherScopeEntries.sort((a, b) => b.size - a.size);
      otherScopeEntries.forEach((entry) => {
        try {
          localStorage.removeItem(entry.key);
        } catch {
          // ignore
        }
      });
      return;
    }

    if (tier === 4) {
      // Tier 4: Trim heavy regenerable caches inside the current scope
      const nutKey = STORAGE_KEYS.NUTRITION_LIBRARY;
      if (nutKey !== protectedKey) {
        localStorage.removeItem(nutKey);
      }

      const sessPersistKey = STORAGE_KEYS.STUDENT_SESSIONS_PERSIST;
      if (sessPersistKey !== protectedKey) {
        localStorage.removeItem(sessPersistKey);
      }

      const snapKey = STORAGE_KEYS.EXERCISE_FINISHED_SNAPSHOTS;
      if (snapKey !== protectedKey) {
        const rawSnaps = localStorage.getItem(snapKey);
        if (rawSnaps) {
          try {
            const snaps = JSON.parse(rawSnaps);
            if (Array.isArray(snaps) && snaps.length > 25) {
              localStorage.setItem(snapKey, JSON.stringify(snaps.slice(-25)));
            } else {
              localStorage.removeItem(snapKey);
            }
          } catch {
            localStorage.removeItem(snapKey);
          }
        }
      }

      const completedKey = STORAGE_KEYS.COMPLETED_WORKOUTS;
      if (completedKey !== protectedKey) {
        const rawComp = localStorage.getItem(completedKey);
        if (rawComp) {
          try {
            const comp = JSON.parse(rawComp);
            if (Array.isArray(comp) && comp.length > 30) {
              localStorage.setItem(completedKey, JSON.stringify(comp.slice(0, 30)));
            }
          } catch {
            localStorage.removeItem(completedKey);
          }
        }
      }
    }
  } catch {
    // ignore eviction errors
  }
}

function safeSetItem(key: string, value: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    if (!isQuotaExceededError(err)) {
      console.warn(`Storage write failed for ${key}:`, err);
      return false;
    }

    // Progressive eviction across tiers until the write succeeds
    for (const tier of [1, 2, 3, 4] as const) {
      evictStorageTier(tier, key);
      try {
        localStorage.setItem(key, value);
        return true;
      } catch (retryErr) {
        if (!isQuotaExceededError(retryErr)) {
          return false;
        }
      }
    }

    console.warn(`Local storage quota full; skipped caching ${key} (cloud sync remains active).`);
    return false;
  }
}

const STORAGE_KEYS = {
  get CLIENTS() { return resolveScopedKey(BASE_STORAGE_KEYS.CLIENTS); },
  get WORKOUTS() { return resolveScopedKey(BASE_STORAGE_KEYS.WORKOUTS); },
  get CALENDAR() { return resolveScopedKey(BASE_STORAGE_KEYS.CALENDAR); },
  get HISTORY() { return resolveScopedKey(BASE_STORAGE_KEYS.HISTORY); },
  get ACTIVE_SESSION() { return resolveScopedKey(BASE_STORAGE_KEYS.ACTIVE_SESSION); },
  get COMPLETED_WORKOUTS() { return resolveScopedKey(BASE_STORAGE_KEYS.COMPLETED_WORKOUTS); },
  get EXERCISE_DATABASE() { return resolveScopedKey(BASE_STORAGE_KEYS.EXERCISE_DATABASE); },
  LEGACY_EXERCISE_DATABASE: BASE_STORAGE_KEYS.LEGACY_EXERCISE_DATABASE,
  get EXERCISE_FINISHED_SNAPSHOTS() { return resolveScopedKey(BASE_STORAGE_KEYS.EXERCISE_FINISHED_SNAPSHOTS); },
  get EXERCISE_COMMENTS() { return resolveScopedKey(BASE_STORAGE_KEYS.EXERCISE_COMMENTS); },
  TRAINER_PROFILE: BASE_STORAGE_KEYS.TRAINER_PROFILE,
  get CUSTOM_METHODS() { return resolveScopedKey(BASE_STORAGE_KEYS.CUSTOM_METHODS); },
  get DIET_PLANS() { return resolveScopedKey(BASE_STORAGE_KEYS.DIET_PLANS); },
  get PHYSICAL_ASSESSMENTS() { return resolveScopedKey(BASE_STORAGE_KEYS.PHYSICAL_ASSESSMENTS); },
  get AEROBIC_PLANS() { return resolveScopedKey(BASE_STORAGE_KEYS.AEROBIC_PLANS); },
  get AEROBIC_LOGS() { return resolveScopedKey(BASE_STORAGE_KEYS.AEROBIC_LOGS); },
  get NUTRITION_LIBRARY() { return resolveScopedKey(BASE_STORAGE_KEYS.NUTRITION_LIBRARY); },
  APP_ROLE: BASE_STORAGE_KEYS.APP_ROLE,
  get ACTIVE_STUDENT_ID() { return resolveScopedKey(BASE_STORAGE_KEYS.ACTIVE_STUDENT_ID); },
  STUDENT_SESSION: BASE_STORAGE_KEYS.STUDENT_SESSION,
  get PENDING_SYNC_QUEUE() { return resolveScopedKey(BASE_STORAGE_KEYS.PENDING_SYNC_QUEUE); },
  get STUDENT_SESSIONS_PERSIST() { return resolveScopedKey(BASE_STORAGE_KEYS.STUDENT_SESSIONS_PERSIST); },
  get STUDENT_PROGRESS_PERSIST() { return resolveScopedKey(BASE_STORAGE_KEYS.STUDENT_PROGRESS_PERSIST); },
};

export function isStudentAccessComplete(client?: Client | null): boolean {
  if (!client) return false;
  const hasName = Boolean(client.name && client.name.trim().length >= 3);
  const hasBirth = Boolean(client.birthDate && client.birthDate.trim().length >= 8);
  const hasEmail = Boolean(client.email && client.email.includes('@'));
  const hasPhone = Boolean(client.phone && client.phone.replace(/\D/g, '').length >= 8);
  const hasPass = Boolean(client.accessPassword && client.accessPassword.trim().length >= 6);
  return hasName && hasBirth && hasEmail && hasPhone && hasPass;
}

// Clean initial state (no dummy clients, workouts, calendar events, or histories)
export const INITIAL_CLIENTS: Client[] = [];

export const CLEAN_SLATE_KEY = 'ironcoach_clean_slate_v3_applied';

export function purgeAllSampleData() {
  if (typeof window === 'undefined') return;
  try {
    safeSetItem(STORAGE_KEYS.CLIENTS, JSON.stringify([]));
    safeSetItem(STORAGE_KEYS.WORKOUTS, JSON.stringify([]));
    safeSetItem(STORAGE_KEYS.CALENDAR, JSON.stringify([]));
    safeSetItem(STORAGE_KEYS.COMPLETED_WORKOUTS, JSON.stringify([]));
    safeSetItem(STORAGE_KEYS.HISTORY, JSON.stringify({}));
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
    localStorage.removeItem(STORAGE_KEYS.EXERCISE_FINISHED_SNAPSHOTS);
    safeSetItem(CLEAN_SLATE_KEY, 'true');
  } catch (e) {
    console.error('Error purging sample data:', e);
  }
}

export function ensureCleanSlate() {
  if (typeof window === 'undefined') return;
  try {
    const isApplied = localStorage.getItem(CLEAN_SLATE_KEY);
    if (!isApplied) {
      purgeAllSampleData();
    }
  } catch (e) {
    console.error('Error ensuring clean slate:', e);
  }
}


export const INITIAL_WORKOUTS: WorkoutProgram[] = [];

// Initial Seed History (empty)
const INITIAL_HISTORY: Record<string, ExerciseHistoricalEntry[]> = {};

// Initial Seed Calendar Events (empty)
export const INITIAL_CALENDAR: CalendarEvent[] = [];

// Initial Completed Workouts (empty)
export const INITIAL_COMPLETED_WORKOUTS: CompletedWorkoutRecord[] = [];


export function expandLegacyRecurringEvents(rawEvents: CalendarEvent[]): {
  events: CalendarEvent[];
  changedEvents: CalendarEvent[];
} {
  const hasLegacy = rawEvents.some(
    (e) => Array.isArray(e.recurringDays) && e.recurringDays.length > 0
  );
  if (!hasLegacy) {
    return { events: rawEvents, changedEvents: [] };
  }

  const independentEvents = rawEvents.filter(
    (e) => !Array.isArray(e.recurringDays) || e.recurringDays.length === 0
  );
  const legacyEvents = rawEvents.filter(
    (e) => Array.isArray(e.recurringDays) && e.recurringDays.length > 0
  );

  const resultEvents: CalendarEvent[] = [...independentEvents];
  const changedEvents: CalendarEvent[] = [];
  const existingKeys = new Set(
    independentEvents.map((e) => `${e.clientId}::${e.date}`)
  );

  for (const leg of legacyEvents) {
    const startDateStr = leg.date;
    const [sy, sm, sd] = startDateStr.split('-').map(Number);
    let endDateStr = leg.recurringEndDate;
    if (!endDateStr || endDateStr < startDateStr) {
      const fallbackEnd = new Date(sy, sm - 1, sd);
      fallbackEnd.setDate(fallbackEnd.getDate() + 56); // 8 semanas padrão para eventos legados sem data limite
      const fy = fallbackEnd.getFullYear();
      const fm = String(fallbackEnd.getMonth() + 1).padStart(2, '0');
      const fd = String(fallbackEnd.getDate()).padStart(2, '0');
      endDateStr = `${fy}-${fm}-${fd}`;
    }

    const [ey, em, ed] = endDateStr.split('-').map(Number);
    const cur = new Date(sy, sm - 1, sd);
    const end = new Date(ey, em - 1, ed);
    const exceptions = new Set(leg.recurringExceptions || []);
    const recDays = leg.recurringDays || [];

    const matchingDates: string[] = [];
    let safety = 0;
    while (cur <= end && safety < 370) {
      const y = cur.getFullYear();
      const m = String(cur.getMonth() + 1).padStart(2, '0');
      const d = String(cur.getDate()).padStart(2, '0');
      const dStr = `${y}-${m}-${d}`;
      if (recDays.includes(cur.getDay()) && !exceptions.has(dStr)) {
        matchingDates.push(dStr);
      }
      cur.setDate(cur.getDate() + 1);
      safety++;
    }

    if (matchingDates.length === 0 && !exceptions.has(startDateStr)) {
      matchingDates.push(startDateStr);
    }

    let parentIdReused = false;

    matchingDates.forEach((dStr) => {
      const key = `${leg.clientId}::${dStr}`;
      if (!parentIdReused) {
        parentIdReused = true;
        const firstEvt: CalendarEvent = {
          ...leg,
          id: leg.id,
          date: dStr,
          recurringDays: [],
          recurringExceptions: [],
          recurringEndDate: endDateStr,
          recurringParentId: leg.recurringParentId || leg.id,
          status: dStr === startDateStr ? leg.status || 'confirmado' : 'confirmado',
        };
        if (firstEvt.status !== 'reagendado') {
          delete firstEvt.rescheduledDate;
          delete firstEvt.rescheduledTime;
        }
        resultEvents.push(firstEvt);
        changedEvents.push(firstEvt);
        existingKeys.add(key);
        return;
      }

      if (existingKeys.has(key)) return;

      const childEvt: CalendarEvent = {
        ...leg,
        id: `${leg.id}-${dStr}`,
        date: dStr,
        recurringDays: [],
        recurringExceptions: [],
        recurringEndDate: endDateStr,
        recurringParentId: leg.recurringParentId || leg.id,
        status: 'confirmado',
      };
      delete childEvt.rescheduledDate;
      delete childEvt.rescheduledTime;

      resultEvents.push(childEvt);
      changedEvents.push(childEvt);
      existingKeys.add(key);
    });

    // Caso todas as datas estivessem em exceção, ainda limpa recurringDays do registro pai
    if (!parentIdReused) {
      const cleanedParent: CalendarEvent = {
        ...leg,
        recurringDays: [],
        recurringExceptions: [],
        recurringEndDate: endDateStr,
        recurringParentId: leg.recurringParentId || leg.id,
      };
      resultEvents.push(cleanedParent);
      changedEvents.push(cleanedParent);
    }
  }

  return { events: resultEvents, changedEvents };
}

export const storage = {
  purgeAllSampleData() {
    purgeAllSampleData();
  },

  getActiveAccountScope(): string | null {
    return getCurrentAccountScope();
  },

  /**
   * Define o escopo isolado de cache local para a conta atual (treinador ou aluno).
   * Preserva o cache offline individual de cada conta sem misturar dados ao trocar de usuário.
   * Na primeira vez de um treinador após a atualização, migra dados legados não-escopados apenas uma vez.
   */
  setActiveAccountScope(
    scopeId: string | null,
    options?: { isTrainer?: boolean; trainerUid?: string }
  ) {
    if (typeof window === 'undefined') return;
    try {
      const normalizedScope = scopeId && scopeId.trim() ? scopeId.trim() : null;
      cachedAccountScope = normalizedScope;

      if (normalizedScope) {
        safeSetItem(ACTIVE_ACCOUNT_SCOPE_KEY, normalizedScope);
      } else {
        localStorage.removeItem(ACTIVE_ACCOUNT_SCOPE_KEY);
      }

      // Remove redundâncias legadas já migradas para liberar cota no localStorage
      cleanupMigratedLegacyKeys();

      // Migração segura única de chaves legadas (MOVENDO em vez de duplicar) apenas para o 1º treinador
      if (normalizedScope && options?.isTrainer) {
        const alreadyMigrated = localStorage.getItem(LEGACY_SCOPE_MIGRATED_KEY);
        if (!alreadyMigrated) {
          const hasLegacyData = ACCOUNT_SCOPED_BASE_KEYS.some((baseKey) => {
            const val = localStorage.getItem(baseKey);
            return val !== null && val !== '[]' && val !== '{}';
          });
          if (hasLegacyData) {
            ACCOUNT_SCOPED_BASE_KEYS.forEach((baseKey) => {
              const legacyVal = localStorage.getItem(baseKey);
              if (legacyVal === null) return;
              // Não copiar mirror redundante STUDENT_PROGRESS_PERSIST
              if (baseKey === BASE_STORAGE_KEYS.STUDENT_PROGRESS_PERSIST) {
                localStorage.removeItem(baseKey);
                return;
              }
              const scopedTarget = `${baseKey}::${normalizedScope}`;
              if (localStorage.getItem(scopedTarget) === null) {
                safeSetItem(scopedTarget, legacyVal);
              }
              localStorage.removeItem(baseKey);
            });
            // Migrar também perfil legado do treinador se ainda não existir perfil escopado
            const trainerUid = options.trainerUid;
            if (trainerUid) {
              const scopedProfileKey = `${BASE_STORAGE_KEYS.TRAINER_PROFILE}_${trainerUid}`;
              const legacyProfile = localStorage.getItem(BASE_STORAGE_KEYS.TRAINER_PROFILE);
              if (legacyProfile) {
                if (localStorage.getItem(scopedProfileKey) === null) {
                  safeSetItem(scopedProfileKey, legacyProfile);
                }
                localStorage.removeItem(BASE_STORAGE_KEYS.TRAINER_PROFILE);
              }
            }
          }
          safeSetItem(LEGACY_SCOPE_MIGRATED_KEY, normalizedScope);
        }
      }

      window.dispatchEvent(new Event('ironcoach:data-synced'));
    } catch (e) {
      console.error('Error setting active account scope:', e);
    }
  },

  getAppRole(): AppUserRole {
    if (typeof window === 'undefined') return 'trainer';
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.APP_ROLE);
      if (saved === 'student' || saved === 'trainer') {
        return saved;
      }
      return 'trainer';
    } catch {
      return 'trainer';
    }
  },

  saveAppRole(role: AppUserRole) {
    if (typeof window === 'undefined') return;
    safeSetItem(STORAGE_KEYS.APP_ROLE, role);
  },

  getActiveStudentId(): string | null {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem(STORAGE_KEYS.ACTIVE_STUDENT_ID);
    } catch {
      return null;
    }
  },

  saveActiveStudentId(studentId: string | null) {
    if (typeof window === 'undefined') return;
    try {
      if (studentId) {
        safeSetItem(STORAGE_KEYS.ACTIVE_STUDENT_ID, studentId);
      } else {
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_STUDENT_ID);
      }
    } catch (e) {
      console.error('Error saving active student id:', e);
    }
  },

  getStudentSession(): StudentSessionContext | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STUDENT_SESSION);
      if (!raw) return null;
      return JSON.parse(raw) as StudentSessionContext;
    } catch {
      return null;
    }
  },

  saveStudentSession(session: StudentSessionContext | null) {
    if (typeof window === 'undefined') return;
    try {
      if (session) {
        safeSetItem(STORAGE_KEYS.STUDENT_SESSION, JSON.stringify(session));
      } else {
        localStorage.removeItem(STORAGE_KEYS.STUDENT_SESSION);
      }
    } catch (e) {
      console.error('Error saving student session:', e);
    }
  },

  getTrainerProfile(userId?: string): TrainerProfile | null {
    if (typeof window === 'undefined') return null;
    try {
      if (userId) {
        const scopedData = localStorage.getItem(`${STORAGE_KEYS.TRAINER_PROFILE}_${userId}`);
        if (scopedData) {
          return JSON.parse(scopedData);
        }
        return null;
      }
      const scope = getCurrentAccountScope();
      if (scope && scope.startsWith('trainer:')) {
        const scopedUid = scope.slice('trainer:'.length);
        const scopedData = localStorage.getItem(`${STORAGE_KEYS.TRAINER_PROFILE}_${scopedUid}`);
        return scopedData ? JSON.parse(scopedData) : null;
      }
      const data = localStorage.getItem(STORAGE_KEYS.TRAINER_PROFILE);
      if (!data) return null;
      return JSON.parse(data);
    } catch {
      return null;
    }
  },

  saveTrainerProfile(profile: TrainerProfile, userId?: string) {
    if (typeof window === 'undefined') return;
    try {
      const serialized = JSON.stringify(profile);
      if (userId) {
        safeSetItem(`${STORAGE_KEYS.TRAINER_PROFILE}_${userId}`, serialized);
      } else {
        const scope = getCurrentAccountScope();
        if (scope && scope.startsWith('trainer:')) {
          const scopedUid = scope.slice('trainer:'.length);
          safeSetItem(`${STORAGE_KEYS.TRAINER_PROFILE}_${scopedUid}`, serialized);
        } else {
          safeSetItem(STORAGE_KEYS.TRAINER_PROFILE, serialized);
        }
      }
      setTimeout(() => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('ironcoach:trainer-profile-updated', {
              detail: { profile, userId },
            })
          );
        }
      }, 0);
    } catch (e) {
      console.error('Error saving trainer profile:', e);
    }
  },

  getClients(): Client[] {
    if (typeof window === 'undefined') return INITIAL_CLIENTS;
    ensureCleanSlate();
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CLIENTS);
      if (!data) {
        return INITIAL_CLIENTS;
      }
      return JSON.parse(data);
    } catch {
      return INITIAL_CLIENTS;
    }
  },

  saveClients(clients: Client[]) {
    if (typeof window === 'undefined') return;
    safeSetItem(STORAGE_KEYS.CLIENTS, JSON.stringify(clients));
  },

  getWorkouts(): WorkoutProgram[] {
    if (typeof window === 'undefined') return INITIAL_WORKOUTS;
    ensureCleanSlate();
    try {
      const data = localStorage.getItem(STORAGE_KEYS.WORKOUTS);
      if (!data) {
        return INITIAL_WORKOUTS;
      }
      const parsed: WorkoutProgram[] = JSON.parse(data);
      return parsed.map((p) => {
        // Ensure splits exist
        if (!p.splits || p.splits.length === 0) {
          p.splits = [
            {
              id: `${p.id}-split-1`,
              name: p.name || 'Treino A',
              weekDays: p.weekDays || [1, 4],
              exercises: p.exercises || [],
            },
          ];
        }
        return p;
      });
    } catch {
      return INITIAL_WORKOUTS;
    }
  },

  saveWorkouts(workouts: WorkoutProgram[]) {
    if (typeof window === 'undefined') return;
    safeSetItem(STORAGE_KEYS.WORKOUTS, JSON.stringify(workouts));
  },

  deleteWorkout(id: string): WorkoutProgram[] {
    const list = this.getWorkouts().filter((w) => w.id !== id);
    this.saveWorkouts(list);
    return list;
  },

  getCalendarEvents(): CalendarEvent[] {
    if (typeof window === 'undefined') return INITIAL_CALENDAR;
    ensureCleanSlate();
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CALENDAR);
      if (!data) {
        return INITIAL_CALENDAR;
      }
      const parsed: CalendarEvent[] = JSON.parse(data);
      const { events: normalized, changedEvents } = expandLegacyRecurringEvents(parsed);
      if (changedEvents.length > 0) {
        safeSetItem(STORAGE_KEYS.CALENDAR, JSON.stringify(normalized));
      }
      return normalized;
    } catch {
      return INITIAL_CALENDAR;
    }
  },

  saveCalendarEvents(events: CalendarEvent[]) {
    if (typeof window === 'undefined') return;
    safeSetItem(STORAGE_KEYS.CALENDAR, JSON.stringify(events));
  },

  getExerciseHistory(exerciseName: string, clientId?: string): ExerciseHistoricalEntry[] {
    const scopedKey = clientId ? `${clientId}::${exerciseName}` : exerciseName;
    if (typeof window === 'undefined') {
      if (!clientId || clientId === 'client-1') {
        return INITIAL_HISTORY[exerciseName] || [];
      }
      return [];
    }
    try {
      const data = localStorage.getItem(STORAGE_KEYS.HISTORY);
      if (!data) {
        if (!clientId || clientId === 'client-1') {
          return INITIAL_HISTORY[exerciseName] || [];
        }
        return [];
      }
      const parsed = JSON.parse(data);
      if (parsed[scopedKey]) {
        return parsed[scopedKey];
      }
      // If client-1 and no specific entry yet, return seed
      if (clientId === 'client-1' && INITIAL_HISTORY[exerciseName]) {
        return INITIAL_HISTORY[exerciseName];
      }
      return [];
    } catch {
      if (!clientId || clientId === 'client-1') {
        return INITIAL_HISTORY[exerciseName] || [];
      }
      return [];
    }
  },

  recordExerciseHistory(
    exerciseName: string,
    weightKg: number,
    reps: number,
    setsCompleted: number,
    clientId?: string
  ) {
    if (typeof window === 'undefined') return;
    try {
      const scopedKey = clientId ? `${clientId}::${exerciseName}` : exerciseName;
      const data = localStorage.getItem(STORAGE_KEYS.HISTORY);
      const historyMap: Record<string, ExerciseHistoricalEntry[]> = data
        ? JSON.parse(data)
        : {};

      const existing =
        historyMap[scopedKey] ||
        (clientId === 'client-1' ? INITIAL_HISTORY[exerciseName] || [] : []);

      const today = new Date();
      const dateStr = `${String(today.getDate()).padStart(2, '0')}/${String(
        today.getMonth() + 1
      ).padStart(2, '0')}`;

      const newEntry: ExerciseHistoricalEntry = {
        date: dateStr,
        weightKg,
        reps,
        setsCompleted,
      };

      const updated = [...existing, newEntry];
      // Keep only last 8 entries for clean performance
      if (updated.length > 8) {
        updated.splice(0, updated.length - 8);
      }

      historyMap[scopedKey] = updated;
      safeSetItem(STORAGE_KEYS.HISTORY, JSON.stringify(historyMap));
    } catch (e) {
      console.error('Error recording exercise history:', e);
    }
  },

  /**
   * Retorna a carga utilizada no último treino realizado para o exercício específico de acordo com o aluno.
   * Busca primeiro nos treinos concluídos (CompletedWorkoutRecord) e depois no histórico de exercícios.
   * Caso não tenha histórico, retorna null para que seja exibido sem numeração.
   */
  getLastPerformedWeight(
    exerciseName: string,
    clientId?: string,
    setIndex?: number,
    programId?: string,
    splitName?: string,
    splitId?: string
  ): number | null {
    if (!exerciseName) return null;
    const cleanName = exerciseName.trim().toLowerCase();
    const cleanSplit = splitName?.includes('•')
      ? splitName.split('•').slice(1).join('•').trim().toLowerCase()
      : splitName?.trim().toLowerCase();
    const isGenericSplit = !cleanSplit || cleanSplit === 'treino realizado';

    const getRecordTs = (rec: CompletedWorkoutRecord): number => {
      if (rec.completedAt) {
        const parsed = Date.parse(rec.completedAt);
        if (!Number.isNaN(parsed)) return parsed;
      }
      if (rec.date && /^\d{2}\/\d{2}\/\d{4}$/.test(rec.date)) {
        const [dd, mm, yyyy] = rec.date.split('/').map(Number);
        const [hh, min] = (rec.time || '00:00').split(':').map((n) => Number(n) || 0);
        return new Date(yyyy, mm - 1, dd, hh, min).getTime();
      }
      return 0;
    };

    const extractWeightFromRecord = (record: CompletedWorkoutRecord): number | null => {
      const matchingEx = record.exercises?.find(
        (e) => e.name?.trim().toLowerCase() === cleanName
      );
      if (!matchingEx || !matchingEx.sets || matchingEx.sets.length === 0) return null;

      if (setIndex !== undefined && matchingEx.sets[setIndex]) {
        const raw = Number(matchingEx.sets[setIndex].weightKg);
        if (Number.isFinite(raw) && raw > 0) return raw;
      }

      const setsWithWeight = matchingEx.sets.filter((s) => {
        const raw = Number(s.weightKg);
        return Number.isFinite(raw) && raw > 0;
      });
      if (setsWithWeight.length > 0) {
        if (setIndex !== undefined && setIndex < setsWithWeight.length) {
          return Number(setsWithWeight[setIndex].weightKg) || null;
        }
        return Number(setsWithWeight[setsWithWeight.length - 1].weightKg) || null;
      }
      return null;
    };

    // 1. Prioridade: Buscar no histórico de treinos concluídos (mesma divisão/split -> mesmo programa -> qualquer treino)
    const completedList = this.getCompletedWorkouts(clientId);
    if (completedList && completedList.length > 0) {
      const sorted = [...completedList].sort((a, b) => getRecordTs(b) - getRecordTs(a));

      if (splitId) {
        for (const record of sorted) {
          if (record.splitId && record.splitId === splitId) {
            const found = extractWeightFromRecord(record);
            if (found != null) return found;
          }
        }
      }

      if (!isGenericSplit) {
        for (const record of sorted) {
          const recSplit = record.splitName?.trim().toLowerCase();
          if (recSplit && recSplit === cleanSplit) {
            const found = extractWeightFromRecord(record);
            if (found != null) return found;
          }
        }
      }

      if (programId) {
        for (const record of sorted) {
          if (record.programId === programId) {
            const found = extractWeightFromRecord(record);
            if (found != null) return found;
          }
        }
      }

      for (const record of sorted) {
        const found = extractWeightFromRecord(record);
        if (found != null) return found;
      }
    }

    // 2. Buscar no histórico individual do exercício (ExerciseHistoricalEntry)
    const history = this.getExerciseHistory(exerciseName, clientId);
    if (history && history.length > 0) {
      const lastEntry = history[history.length - 1];
      if (typeof lastEntry.weightKg === 'number' && lastEntry.weightKg > 0) {
        return lastEntry.weightKg;
      }
    }

    // Caso não tenha histórico: retorna null (sem numeração)
    return null;
  },

  /**
   * Retorna o número de repetições preenchidas no último treino concluído daquele treino/exercício para o aluno.
   * Prioriza o último treino concluído do mesmo treino/divisão (splitId / splitName / programId), com fallback para qualquer
   * treino concluído do aluno, snapshots de exercícios concluídos e histórico geral do exercício.
   */
  getLastPerformedReps(
    exerciseName: string,
    clientId?: string,
    setIndex?: number,
    subSetIndex?: number,
    programId?: string,
    splitName?: string,
    splitId?: string
  ): number | null {
    if (!exerciseName) return null;
    const cleanName = exerciseName.trim().toLowerCase();
    const cleanSplit = splitName?.includes('•')
      ? splitName.split('•').slice(1).join('•').trim().toLowerCase()
      : splitName?.trim().toLowerCase();
    const isGenericSplit = !cleanSplit || cleanSplit === 'treino realizado';

    const getRecordTs = (rec: CompletedWorkoutRecord): number => {
      if (rec.completedAt) {
        const parsed = Date.parse(rec.completedAt);
        if (!Number.isNaN(parsed)) return parsed;
      }
      if (rec.date && /^\d{2}\/\d{2}\/\d{4}$/.test(rec.date)) {
        const [dd, mm, yyyy] = rec.date.split('/').map(Number);
        const [hh, min] = (rec.time || '00:00').split(':').map((n) => Number(n) || 0);
        return new Date(yyyy, mm - 1, dd, hh, min).getTime();
      }
      return 0;
    };

    const extractRepsFromRecord = (record: CompletedWorkoutRecord): number | null => {
      const matchingEx = record.exercises?.find(
        (e) => e.name?.trim().toLowerCase() === cleanName
      );
      if (!matchingEx || !matchingEx.sets || matchingEx.sets.length === 0) return null;

      // Caso seja subsérie específica
      if (setIndex !== undefined && subSetIndex !== undefined) {
        const targetSet = matchingEx.sets[setIndex];
        const targetSub = targetSet?.subSets?.[subSetIndex];
        if (targetSub && typeof targetSub.completedReps === 'number' && targetSub.completedReps > 0) {
          return targetSub.completedReps;
        }
        const subsWithReps = (targetSet?.subSets || []).filter(
          (sub) => typeof sub.completedReps === 'number' && sub.completedReps > 0
        );
        if (subsWithReps.length > 0) {
          return subsWithReps[Math.min(subSetIndex, subsWithReps.length - 1)].completedReps;
        }
      }

      // Caso seja série principal específica (priorizando séries marcadas como concluídas ou com reps preenchidas)
      if (
        setIndex !== undefined &&
        matchingEx.sets[setIndex] &&
        typeof matchingEx.sets[setIndex].completedReps === 'number' &&
        matchingEx.sets[setIndex].completedReps > 0
      ) {
        return matchingEx.sets[setIndex].completedReps;
      }

      const completedSetsWithReps = matchingEx.sets.filter(
        (s) => s.completed && typeof s.completedReps === 'number' && s.completedReps > 0
      );
      const validSets =
        completedSetsWithReps.length > 0
          ? completedSetsWithReps
          : matchingEx.sets.filter(
              (s) => typeof s.completedReps === 'number' && s.completedReps > 0
            );

      if (validSets.length > 0) {
        if (setIndex !== undefined && setIndex < validSets.length) {
          return validSets[setIndex].completedReps;
        }
        return validSets[validSets.length - 1].completedReps;
      }

      return null;
    };

    // 1. Prioridade máxima: Último treino concluído do aluno (mesmo splitId -> mesmo splitName -> mesmo programId -> qualquer treino)
    const completedList = this.getCompletedWorkouts(clientId);
    if (completedList && completedList.length > 0) {
      const sorted = [...completedList].sort((a, b) => getRecordTs(b) - getRecordTs(a));

      if (splitId) {
        for (const record of sorted) {
          if (record.splitId && record.splitId === splitId) {
            const found = extractRepsFromRecord(record);
            if (found != null) return found;
          }
        }
      }

      if (!isGenericSplit) {
        for (const record of sorted) {
          const recSplit = record.splitName?.trim().toLowerCase();
          if (recSplit && recSplit === cleanSplit) {
            const found = extractRepsFromRecord(record);
            if (found != null) return found;
          }
        }
      }

      if (programId) {
        for (const record of sorted) {
          if (record.programId === programId) {
            const found = extractRepsFromRecord(record);
            if (found != null) return found;
          }
        }
      }

      for (const record of sorted) {
        const found = extractRepsFromRecord(record);
        if (found != null) return found;
      }
    }

    // 2. Fallback: Snapshots de exercícios concluídos ("Concluir e Recolher")
    if (typeof window !== 'undefined' && subSetIndex === undefined) {
      try {
        const snapData = localStorage.getItem(STORAGE_KEYS.EXERCISE_FINISHED_SNAPSHOTS);
        if (snapData) {
          const snaps: ExerciseFinishedSnapshot[] = JSON.parse(snapData);
          const matchingSnaps = snaps
            .filter(
              (s) =>
                (!clientId || s.clientId === clientId) &&
                s.exerciseName?.trim().toLowerCase() === cleanName
            )
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

          for (const snap of matchingSnaps) {
            if (snap.sets && snap.sets.length > 0) {
              if (
                setIndex !== undefined &&
                snap.sets[setIndex] &&
                typeof snap.sets[setIndex].completedReps === 'number' &&
                snap.sets[setIndex].completedReps > 0
              ) {
                return snap.sets[setIndex].completedReps;
              }
              const validSnapSets = snap.sets.filter(
                (s) => typeof s.completedReps === 'number' && s.completedReps > 0
              );
              if (validSnapSets.length > 0) {
                return validSnapSets[validSnapSets.length - 1].completedReps;
              }
            }
          }
        }
      } catch {
        // ignore snapshot parse errors
      }
    }

    // 3. Fallback: Histórico individual do exercício (ExerciseHistoricalEntry)
    const history = this.getExerciseHistory(exerciseName, clientId);
    if (history && history.length > 0) {
      const lastEntry = history[history.length - 1];
      if (typeof lastEntry.reps === 'number' && lastEntry.reps > 0) {
        return lastEntry.reps;
      }
    }

    return null;
  },

  /**
   * Grava o exercício e suas séries no histórico imediatamente quando o usuário clica em "Concluir e Recolher".
   * Retorna o snapshot gravado para sincronização com Firestore.
   */
  recordExerciseFinishedOnCollapse(
    clientId: string | undefined,
    exerciseName: string,
    sets: ExecutionSet[]
  ): ExerciseFinishedSnapshot | null {
    if (typeof window === 'undefined' || !exerciseName) return null;
    try {
      const now = new Date();
      const dateStr = `${String(now.getDate()).padStart(2, '0')}/${String(
        now.getMonth() + 1
      ).padStart(2, '0')}`;

      const newSnapshot: ExerciseFinishedSnapshot = {
        id: `snap-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        clientId: clientId || 'general',
        exerciseName: exerciseName.trim(),
        date: dateStr,
        timestamp: now.toISOString(),
        sets: sets.map((s) => {
          const w = typeof s.weightKg === 'number' ? s.weightKg : null;
          const r = Number(s.completedReps) || Number(s.targetReps) || 10;
          return {
            setNumber: s.setNumber,
            weightKg: w,
            completedReps: r,
            volumeKg: (w || 0) * r,
            completed: s.completed,
            pse: typeof s.pse === 'number' ? s.pse : null,
          };
        }),
      };

      const existingData = localStorage.getItem(STORAGE_KEYS.EXERCISE_FINISHED_SNAPSHOTS);
      const list = existingData ? JSON.parse(existingData) : [];
      list.push(newSnapshot);
      if (list.length > 100) {
        list.splice(0, list.length - 100);
      }
      safeSetItem(STORAGE_KEYS.EXERCISE_FINISHED_SNAPSHOTS, JSON.stringify(list));
      return newSnapshot;
    } catch (e) {
      console.error('Error recording finished exercise snapshot:', e);
      return null;
    }
  },

  /**
   * Mescla snapshots recebidos do Firestore com o cache local (evitando duplicação em massa no localStorage).
   */
  mergeExerciseSnapshots(incoming: ExerciseFinishedSnapshot[]) {
    if (typeof window === 'undefined' || !Array.isArray(incoming)) return;
    try {
      const existingData = localStorage.getItem(STORAGE_KEYS.EXERCISE_FINISHED_SNAPSHOTS);
      const existing: ExerciseFinishedSnapshot[] = existingData ? JSON.parse(existingData) : [];
      const existingIds = new Set(existing.map((s) => s.id));
      const merged = [...existing];
      incoming.forEach((item) => {
        if (!existingIds.has(item.id)) {
          merged.push(item);
          existingIds.add(item.id);
        }
      });
      merged.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
      if (merged.length > 100) {
        merged.splice(0, merged.length - 100);
      }
      safeSetItem(STORAGE_KEYS.EXERCISE_FINISHED_SNAPSHOTS, JSON.stringify(merged));
    } catch (e) {
      console.error('Error merging exercise snapshots:', e);
    }
  },

  /**
   * Retorna o histórico de uma série específica (ex: Série 1) baseado tanto nos
   * registros de exercícios recolhidos ("Concluir e Recolher") quanto nos treinos
   * finalizados sincronizados do Firestore, incluindo o PSE de 0 a 10.
   */
  getSeriesHistory(
    exerciseName: string,
    setNumber: number,
    clientId?: string
  ): Array<{
    date: string;
    timestamp: string;
    weightKg: number;
    reps: number;
    volumeKg: number;
    setNumber: number;
    pse?: number | null;
  }> {
    if (typeof window === 'undefined' || !exerciseName) return [];
    try {
      const cleanName = exerciseName.trim().toLowerCase();
      const points: Array<{
        date: string;
        timestamp: string;
        weightKg: number;
        reps: number;
        volumeKg: number;
        setNumber: number;
        pse?: number | null;
      }> = [];

      const registeredKeys = new Set<string>();

      // 1. Buscar snapshots gravados via "Concluir e Recolher" (global + Data Persist independente do aluno)
      const snapData = localStorage.getItem(STORAGE_KEYS.EXERCISE_FINISHED_SNAPSHOTS);
      const rawGlobalSnaps: ExerciseFinishedSnapshot[] = snapData ? JSON.parse(snapData) : [];
      const progressMap = this.getStudentProgressPersistMap();
      const studentSnaps =
        clientId && progressMap[clientId]?.exerciseSnapshots
          ? progressMap[clientId].exerciseSnapshots
          : [];
      const snapById = new Map<string, ExerciseFinishedSnapshot>();
      if (Array.isArray(rawGlobalSnaps)) {
        rawGlobalSnaps.forEach((s) => {
          if (s && s.id) snapById.set(s.id, s);
        });
      }
      if (Array.isArray(studentSnaps)) {
        studentSnaps.forEach((s) => {
          if (s && s.id && !snapById.has(s.id)) snapById.set(s.id, s);
        });
      }
      const snapshots = Array.from(snapById.values());
      if (snapshots.length > 0) {
        snapshots
          .filter(
            (snap: ExerciseFinishedSnapshot) =>
              (!clientId || !snap.clientId || snap.clientId === 'general' || snap.clientId === clientId) &&
              snap.exerciseName?.trim().toLowerCase() === cleanName
          )
          .forEach((snap: ExerciseFinishedSnapshot) => {
            if (Array.isArray(snap.sets)) {
              const s: (ExerciseFinishedSnapshotSet & { targetReps?: number }) | undefined =
                snap.sets.find((item) => Number(item.setNumber) === Number(setNumber)) ||
                snap.sets[setNumber - 1];
              if (
                s &&
                ((typeof s.weightKg === 'number' && s.weightKg >= 0) ||
                  typeof s.completedReps === 'number' ||
                  typeof s.pse === 'number' ||
                  s.completed)
              ) {
                const reps = Number(s.completedReps) || Number(s.targetReps) || 10;
                const w = typeof s.weightKg === 'number' && !isNaN(s.weightKg) ? s.weightKg : 0;
                const vol = s.volumeKg != null ? Number(s.volumeKg) : w * reps;
                const pseVal = typeof s.pse === 'number' ? s.pse : null;
                const ts = snap.timestamp || new Date().toISOString();
                const dedupKey = `${cleanName}::${setNumber}::${ts.substring(0, 16)}`;
                if (registeredKeys.has(dedupKey)) return;
                registeredKeys.add(dedupKey);
                points.push({
                  date: snap.date || 'Hoje',
                  timestamp: ts,
                  weightKg: w,
                  reps,
                  volumeKg: vol,
                  setNumber,
                  pse: pseVal,
                });
              }
            }
          });
      }

      // 2. Buscar nos treinos finalizados sincronizados no Firestore ("completedWorkouts")
      const completedList = this.getCompletedWorkouts(clientId);
      if (Array.isArray(completedList)) {
        completedList.forEach((cw) => {
          const ts = cw.completedAt || new Date().toISOString();
          const minuteKey = ts.substring(0, 16);

          if (Array.isArray(cw.exercises)) {
            cw.exercises.forEach((ex) => {
              if (ex.name?.trim().toLowerCase() === cleanName && Array.isArray(ex.sets)) {
                const s: CompletedSetRecord | undefined =
                  ex.sets.find((item) => Number(item.setNumber) === Number(setNumber)) ||
                  ex.sets[setNumber - 1];
                if (
                  s &&
                  ((typeof s.weightKg === 'number' && s.weightKg >= 0) ||
                    typeof s.completedReps === 'number' ||
                    typeof s.pse === 'number' ||
                    s.completed)
                ) {
                  const dedupKey = `${cleanName}::${setNumber}::${minuteKey}`;
                  if (registeredKeys.has(dedupKey)) return;
                  registeredKeys.add(dedupKey);

                  const fallbackZoneReps = s.repZone ? parseInt(s.repZone, 10) : 0;
                  const reps =
                    Number(s.completedReps) ||
                    (Number.isFinite(fallbackZoneReps) && fallbackZoneReps > 0 ? fallbackZoneReps : 10);
                  const w = typeof s.weightKg === 'number' && !isNaN(s.weightKg) ? s.weightKg : 0;
                  const vol = w * reps;
                  const pseVal = typeof s.pse === 'number' ? s.pse : null;
                  points.push({
                    date: cw.date || 'Hoje',
                    timestamp: ts,
                    weightKg: w,
                    reps,
                    volumeKg: vol,
                    setNumber,
                    pse: pseVal,
                  });
                }
              }
            });
          }
        });
      }

      // Ordenar cronologicamente do mais antigo para o mais recente
      points.sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      );

      return points;
    } catch (e) {
      console.error('Error in getSeriesHistory:', e);
      return [];
    }
  },

  getActiveSession(clientId?: string, programId?: string): ActiveWorkoutSession | null {
    if (typeof window === 'undefined') return null;
    ensureCleanSlate();
    try {
      if (clientId || programId) {
        const scoped = this.getStudentSessionPersist(clientId, programId);
        if (scoped) return scoped;
      }
      const data = localStorage.getItem(STORAGE_KEYS.ACTIVE_SESSION);
      if (!data) return null;
      return JSON.parse(data);
    } catch {
      return null;
    }
  },

  saveActiveSession(session: ActiveWorkoutSession | null, clientId?: string, programId?: string) {
    if (typeof window === 'undefined') return;
    try {
      const prevSession = this.getActiveSession();
      const targetClientId = clientId || session?.clientId || prevSession?.clientId;
      const targetProgramId = programId || session?.programId || prevSession?.programId;

      if (!session) {
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION);
      } else {
        safeSetItem(STORAGE_KEYS.ACTIVE_SESSION, JSON.stringify(session));
      }

      this.saveStudentSessionPersist(session, targetClientId, targetProgramId);

      setTimeout(() => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('ironcoach:active-session-updated', { detail: { session } })
          );
        }
      }, 0);
    } catch (e) {
      console.error('Error saving active session:', e);
    }
  },

  // EXERCISE DATABASE METHODS
  getExerciseDatabase(): DatabaseExercise[] {
    if (typeof window === 'undefined') return INITIAL_EXERCISE_DATABASE;
    try {
      const customRaw = localStorage.getItem(STORAGE_KEYS.EXERCISE_DATABASE);
      const deletedRaw = localStorage.getItem('ironcoach_deleted_exercise_ids_v3');
      const deletedIds = new Set<string>(deletedRaw ? JSON.parse(deletedRaw) : []);

      let storedList: DatabaseExercise[] = [];
      if (customRaw) {
        const parsed: DatabaseExercise[] = JSON.parse(customRaw);
        storedList = parsed.filter(
          (ex) => ex && (ex.isCustom || ex.isModified)
        );
      } else {
        const legacyRaw = localStorage.getItem(STORAGE_KEYS.LEGACY_EXERCISE_DATABASE);
        if (legacyRaw) {
          const legacyParsed: DatabaseExercise[] = JSON.parse(legacyRaw);
          storedList = legacyParsed.filter(
            (ex) => ex && (ex.isCustom || ex.isModified)
          );
          safeSetItem(STORAGE_KEYS.EXERCISE_DATABASE, JSON.stringify(storedList));
        }
      }

      const storedById = new Map<string, DatabaseExercise>();
      storedList.forEach((item) => {
        if (!deletedIds.has(item.id)) {
          storedById.set(item.id, item);
        }
      });

      const baseCatalogIds = new Set(INITIAL_EXERCISE_DATABASE.map((ex) => ex.id));
      const baseCatalogNames = new Set(
        INITIAL_EXERCISE_DATABASE.map((ex) => ex.name.trim().toLowerCase())
      );
      const pureCustom = storedList.filter(
        (ex) =>
          !deletedIds.has(ex.id) &&
          !baseCatalogIds.has(ex.id) &&
          !baseCatalogNames.has(ex.name.trim().toLowerCase())
      );

      const mergedCatalog = INITIAL_EXERCISE_DATABASE.filter(
        (ex) => !deletedIds.has(ex.id)
      ).map((ex) => {
        const override = storedById.get(ex.id);
        if (!override) return ex;
        return {
          ...ex,
          ...override,
          videoUrl: override.videoUrl || ex.videoUrl,
          mediaType: override.mediaType || ex.mediaType,
          isModified: true,
        };
      });

      return [...pureCustom, ...mergedCatalog];
    } catch {
      return INITIAL_EXERCISE_DATABASE;
    }
  },

  saveExerciseDatabase(exercises: DatabaseExercise[]) {
    if (typeof window === 'undefined') return;
    try {
      const toPersist = exercises.filter(
        (ex) => ex && (ex.isCustom || ex.isModified)
      );
      safeSetItem(
        STORAGE_KEYS.EXERCISE_DATABASE,
        JSON.stringify(toPersist)
      );
      window.dispatchEvent(new CustomEvent('ironcoach:exercise-db-updated'));
    } catch (e) {
      console.error('Error saving exercise database:', e);
    }
  },

  mergeCloudExercises(incoming: DatabaseExercise[]): DatabaseExercise[] {
    if (typeof window === 'undefined') return this.getExerciseDatabase();
    try {
      const pendingOps = this.getPendingOperations();
      const deletedIds = new Set(
        pendingOps
          .filter((op) => op.type === 'DELETE_CUSTOM_EXERCISE')
          .map((op) => op.entityId)
      );
      const pendingUpserts = new Map<string, DatabaseExercise>();
      pendingOps
        .filter((op) => op.type === 'UPSERT_CUSTOM_EXERCISE')
        .forEach((op) => {
          const ex = op.payload as DatabaseExercise;
          if (ex && ex.id) {
            pendingUpserts.set(ex.id, ex);
          }
        });

      const localRaw = localStorage.getItem(STORAGE_KEYS.EXERCISE_DATABASE);
      const localStored: DatabaseExercise[] = localRaw ? JSON.parse(localRaw) : [];

      const byId = new Map<string, DatabaseExercise>();
      localStored.forEach((ex) => {
        if (ex && ex.id && ex.isModified && !ex.isCustom && !deletedIds.has(ex.id)) {
          byId.set(ex.id, ex);
        }
      });
      incoming.forEach((ex) => {
        if (ex && ex.id && (ex.isCustom || ex.isModified) && !deletedIds.has(ex.id)) {
          byId.set(ex.id, pendingUpserts.get(ex.id) || ex);
        }
      });
      pendingUpserts.forEach((ex, id) => {
        if (!deletedIds.has(id)) {
          byId.set(id, ex);
        }
      });

      this.saveExerciseDatabase(Array.from(byId.values()));
    } catch (e) {
      console.error('Error merging cloud exercises:', e);
    }
    return this.getExerciseDatabase();
  },

  addExerciseToDatabase(
    name: string,
    muscleGroup: MuscleGroup,
    extra?: Partial<DatabaseExercise>
  ): DatabaseExercise {
    const currentAll = this.getExerciseDatabase();
    const newEx: DatabaseExercise = {
      id: `custom-ex-${Date.now()}`,
      name: name.trim(),
      muscleGroup,
      primaryMuscles: extra?.primaryMuscles || [],
      secondaryMuscles: extra?.secondaryMuscles || [],
      equipment: extra?.equipment || 'outros',
      level: extra?.level || 'intermediario',
      mechanic: extra?.mechanic || null,
      force: extra?.force || null,
      category: extra?.category || 'forca',
      instructions: extra?.instructions || [],
      images: extra?.images || [],
      videoUrl: extra?.videoUrl,
      gifUrl: extra?.gifUrl,
      mediaType: extra?.mediaType,
      isCustom: true,
      createdAt: new Date().toISOString(),
    };
    const updated = [newEx, ...currentAll];
    this.saveExerciseDatabase(updated);
    return newEx;
  },

  updateExerciseInDatabase(updatedExercise: DatabaseExercise): DatabaseExercise[] {
    const currentAll = this.getExerciseDatabase();
    const exists = currentAll.some((ex) => ex.id === updatedExercise.id);
    const nextItem: DatabaseExercise = {
      ...updatedExercise,
      isModified: true,
    };
    const updatedList = exists
      ? currentAll.map((ex) => (ex.id === updatedExercise.id ? nextItem : ex))
      : [ { ...nextItem, isCustom: true }, ...currentAll ];
    this.saveExerciseDatabase(updatedList);
    return this.getExerciseDatabase();
  },

  deleteExerciseFromDatabase(exerciseId: string): DatabaseExercise[] {
    if (typeof window !== 'undefined') {
      try {
        const deletedRaw = localStorage.getItem('ironcoach_deleted_exercise_ids_v3');
        const deletedIds: string[] = deletedRaw ? JSON.parse(deletedRaw) : [];
        if (!deletedIds.includes(exerciseId)) {
          deletedIds.push(exerciseId);
          safeSetItem('ironcoach_deleted_exercise_ids_v3', JSON.stringify(deletedIds));
        }
      } catch (e) {
        console.error('Error recording deleted exercise id:', e);
      }
    }
    const list = this.getExerciseDatabase().filter((ex) => ex.id !== exerciseId);
    this.saveExerciseDatabase(list);
    return list;
  },

  resetExerciseDatabase(): DatabaseExercise[] {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('ironcoach_deleted_exercise_ids_v3');
      localStorage.removeItem(STORAGE_KEYS.EXERCISE_DATABASE);
      window.dispatchEvent(new CustomEvent('ironcoach:exercise-db-updated'));
    }
    return INITIAL_EXERCISE_DATABASE;
  },

  // CUSTOM WORKOUT METHODS (MÉTODOS AVANÇADOS PERSONALIZADOS)
  getCustomMethods(): CustomWorkoutMethod[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CUSTOM_METHODS);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveCustomMethods(methods: CustomWorkoutMethod[]): CustomWorkoutMethod[] {
    if (typeof window === 'undefined') return methods;
    try {
      safeSetItem(STORAGE_KEYS.CUSTOM_METHODS, JSON.stringify(methods));
      window.dispatchEvent(new CustomEvent('ironcoach:custom-methods-updated'));
    } catch (e) {
      console.error('Error saving custom methods:', e);
    }
    return methods;
  },

  addCustomMethod(
    methodData: Omit<CustomWorkoutMethod, 'id' | 'createdAt'>
  ): CustomWorkoutMethod {
    const current = this.getCustomMethods();
    const cleanName = methodData.name.trim();
    const existingIdx = current.findIndex(
      (m) => m.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    const newMethod: CustomWorkoutMethod = {
      id: existingIdx >= 0 ? current[existingIdx].id : `method-${Date.now()}`,
      name: cleanName,
      hasSubSets: methodData.hasSubSets,
      subSetsTemplate: methodData.hasSubSets ? methodData.subSetsTemplate || [] : [],
      createdAt: new Date().toISOString(),
    };
    const updated =
      existingIdx >= 0
        ? current.map((m, idx) => (idx === existingIdx ? newMethod : m))
        : [newMethod, ...current];
    this.saveCustomMethods(updated);
    return newMethod;
  },

  deleteCustomMethod(methodId: string): CustomWorkoutMethod[] {
    const current = this.getCustomMethods().filter((m) => m.id !== methodId);
    return this.saveCustomMethods(current);
  },

  // COMPLETED WORKOUTS HISTORY METHODS
  getCompletedWorkouts(clientId?: string): CompletedWorkoutRecord[] {
    if (typeof window === 'undefined') {
      return clientId
        ? INITIAL_COMPLETED_WORKOUTS.filter((w) => w.clientId === clientId)
        : INITIAL_COMPLETED_WORKOUTS;
    }
    ensureCleanSlate();
    try {
      const data = localStorage.getItem(STORAGE_KEYS.COMPLETED_WORKOUTS);
      const list: CompletedWorkoutRecord[] = data ? JSON.parse(data) : [];

      // Merge with independent student progress store so history is always available offline
      const progressMap = this.getStudentProgressPersistMap();
      const byId = new Map<string, CompletedWorkoutRecord>();
      list.forEach((item) => {
        if (item && item.id) byId.set(item.id, item);
      });

      if (clientId && progressMap[clientId]?.completedWorkouts) {
        progressMap[clientId].completedWorkouts.forEach((item) => {
          if (item && item.id && !byId.has(item.id)) {
            byId.set(item.id, item);
          }
        });
      } else if (!clientId) {
        Object.values(progressMap).forEach((entry) => {
          entry?.completedWorkouts?.forEach((item) => {
            if (item && item.id && !byId.has(item.id)) {
              byId.set(item.id, item);
            }
          });
        });
      }

      const combined = Array.from(byId.values()).sort(
        (a, b) => new Date(b.completedAt || 0).getTime() - new Date(a.completedAt || 0).getTime()
      );

      return clientId ? combined.filter((w) => w.clientId === clientId) : combined;
    } catch {
      return clientId
        ? INITIAL_COMPLETED_WORKOUTS.filter((w) => w.clientId === clientId)
        : INITIAL_COMPLETED_WORKOUTS;
    }
  },

  saveCompletedWorkout(record: CompletedWorkoutRecord): CompletedWorkoutRecord[] {
    const list = this.getCompletedWorkouts();
    const existingIdx = list.findIndex((w) => w.id === record.id);
    const updated =
      existingIdx >= 0
        ? list.map((w, idx) => (idx === existingIdx ? record : w))
        : [record, ...list];
    if (typeof window !== 'undefined') {
      safeSetItem(
        STORAGE_KEYS.COMPLETED_WORKOUTS,
        JSON.stringify(updated)
      );
      window.dispatchEvent(new Event('ironcoach:completions-updated'));
    }
    return updated;
  },

  mergeCompletedWorkouts(incoming: CompletedWorkoutRecord[]): CompletedWorkoutRecord[] {
    if (typeof window === 'undefined') return incoming;
    try {
      const localList = this.getCompletedWorkouts();
      const pendingOps = this.getPendingOperations();
      const pendingDeletedIds = new Set(
        pendingOps
          .filter((op) => op.type === 'DELETE_COMPLETED_WORKOUT')
          .map((op) => op.entityId)
      );
      const pendingUpserts = new Map<string, CompletedWorkoutRecord>();
      pendingOps
        .filter((op) => op.type === 'UPSERT_COMPLETED_WORKOUT')
        .forEach((op) => {
          const rec = op.payload as CompletedWorkoutRecord;
          if (rec && rec.id) pendingUpserts.set(rec.id, rec);
        });

      const byId = new Map<string, CompletedWorkoutRecord>();
      localList.forEach((item) => {
        if (item && item.id && !pendingDeletedIds.has(item.id)) {
          byId.set(item.id, item);
        }
      });
      incoming.forEach((item) => {
        if (item && item.id && !pendingDeletedIds.has(item.id)) {
          const pendingLocal = pendingUpserts.get(item.id);
          byId.set(item.id, pendingLocal || item);
        }
      });
      pendingUpserts.forEach((rec, id) => {
        if (!pendingDeletedIds.has(id)) {
          byId.set(id, rec);
        }
      });

      const merged = Array.from(byId.values()).sort(
        (a, b) => new Date(b.completedAt || 0).getTime() - new Date(a.completedAt || 0).getTime()
      );

      safeSetItem(STORAGE_KEYS.COMPLETED_WORKOUTS, JSON.stringify(merged));

      return merged;
    } catch (e) {
      console.error('Error merging completed workouts:', e);
      return incoming;
    }
  },

  updateCompletedWorkout(record: CompletedWorkoutRecord): CompletedWorkoutRecord[] {
    return this.saveCompletedWorkout(record);
  },

  generateWorkoutFeedbackReport(currentRecord: CompletedWorkoutRecord): {
    canGenerate: boolean;
    report: WorkoutFeedbackReport | null;
    previousRecord?: CompletedWorkoutRecord;
  } {
    const getRecordTs = (rec: CompletedWorkoutRecord): number => {
      if (rec.completedAt) {
        const parsed = Date.parse(rec.completedAt);
        if (!Number.isNaN(parsed)) return parsed;
      }
      if (rec.date && /^\d{2}\/\d{2}\/\d{4}$/.test(rec.date)) {
        const [dd, mm, yyyy] = rec.date.split('/').map(Number);
        const [hh, min] = (rec.time || '00:00').split(':').map((n) => Number(n) || 0);
        return new Date(yyyy, mm - 1, dd, hh, min).getTime();
      }
      return 0;
    };

    const toPositiveNumber = (val: unknown): number => {
      const n = Number(val);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };

    const currentTs = getRecordTs(currentRecord);
    const allClientWorkouts = this.getCompletedWorkouts(currentRecord.clientId)
      .filter((w) => {
        if (w.id === currentRecord.id) return false;
        const wTs = getRecordTs(w);
        // Compara exclusivamente com treinos anteriores ao registro atual
        if (currentTs > 0 && wTs > currentTs) return false;
        return true;
      })
      .sort((a, b) => getRecordTs(b) - getRecordTs(a));

    if (allClientWorkouts.length === 0) {
      return { canGenerate: false, report: null };
    }

    const currentSplitId = (currentRecord.splitId || '').trim();
    const currentProgramId = (currentRecord.programId || '').trim();
    const currentSplitClean = (currentRecord.splitName || '').trim().toLowerCase();
    const isGenericCurrentSplit =
      !currentSplitClean || currentSplitClean === 'treino realizado';
    const currentExNames = new Set(
      (currentRecord.exercises || [])
        .map((e) => (e.name || '').trim().toLowerCase())
        .filter(Boolean)
    );

    const countExerciseOverlap = (rec: CompletedWorkoutRecord): number => {
      if (currentExNames.size === 0) return 0;
      return (rec.exercises || []).reduce((count, e) => {
        const clean = (e.name || '').trim().toLowerCase();
        return clean && currentExNames.has(clean) ? count + 1 : count;
      }, 0);
    };

    // Prioriza estritamente:
    // 1. Mesmo splitId (preferindo mesmo programId)
    // 2. Mesmo splitName (ignorando rótulo genérico "Treino Realizado", preferindo mesmo programId)
    // 3. Treino anterior com maior quantidade de exercícios em comum
    // 4. Treino anterior mais recente
    const bySplitIdSameProgram = currentSplitId
      ? allClientWorkouts.find(
          (w) =>
            w.splitId === currentSplitId &&
            (!currentProgramId || w.programId === currentProgramId)
        )
      : undefined;

    const bySplitId = currentSplitId
      ? allClientWorkouts.find((w) => w.splitId === currentSplitId)
      : undefined;

    const bySplitNameSameProgram = !isGenericCurrentSplit
      ? allClientWorkouts.find(
          (w) =>
            (w.splitName || '').trim().toLowerCase() === currentSplitClean &&
            Boolean(currentProgramId) &&
            w.programId === currentProgramId
        )
      : undefined;

    const bySplitName = !isGenericCurrentSplit
      ? allClientWorkouts.find(
          (w) => (w.splitName || '').trim().toLowerCase() === currentSplitClean
        )
      : undefined;

    let bestOverlapRecord: CompletedWorkoutRecord | undefined;
    let bestOverlapCount = 0;
    for (const candidate of allClientWorkouts) {
      const overlap = countExerciseOverlap(candidate);
      if (overlap > bestOverlapCount) {
        bestOverlapCount = overlap;
        bestOverlapRecord = candidate;
      }
    }

    const matchingSplitRecord =
      bySplitIdSameProgram ||
      bySplitId ||
      bySplitNameSameProgram ||
      bySplitName ||
      bestOverlapRecord ||
      allClientWorkouts[0];

    const extractExerciseStats = (ex: { sets?: CompletedSetRecord[] }) => {
      const sets = Array.isArray(ex.sets) ? ex.sets : [];
      const activeSets = sets.filter((s) => s.completed);
      const targetSets = activeSets.length > 0 ? activeSets : sets;

      let maxWeightKg = 0;
      let totalReps = 0;
      let volumeKg = 0;
      const pseValues: number[] = [];

      targetSets.forEach((s) => {
        const w = toPositiveNumber(s.weightKg);
        const r = toPositiveNumber(s.completedReps);
        if (w > maxWeightKg) maxWeightKg = w;
        totalReps += r;
        volumeKg += w * r;
        const pseNum = Number(s.pse);
        if (s.pse !== null && s.pse !== undefined && Number.isFinite(pseNum)) {
          pseValues.push(pseNum);
        }

        if (Array.isArray(s.subSets)) {
          s.subSets.forEach((sub: CompletedSubSetRecord) => {
            if (sub.completed || activeSets.length === 0) {
              const subW = toPositiveNumber(sub.weightKg);
              const subR = toPositiveNumber(sub.completedReps);
              if (subW > maxWeightKg) maxWeightKg = subW;
              totalReps += subR;
              volumeKg += subW * subR;
            }
          });
        }
      });

      const avgPse =
        pseValues.length > 0
          ? Number(
              (pseValues.reduce((acc, v) => acc + v, 0) / pseValues.length).toFixed(1)
            )
          : null;

      return {
        maxWeightKg: Number(maxWeightKg.toFixed(1)),
        totalReps,
        volumeKg: Number(volumeKg.toFixed(1)),
        avgPse,
      };
    };

    const exerciseComparisons: ExerciseImprovementItem[] = (
      currentRecord.exercises || []
    ).map((currEx) => {
      const cleanName = (currEx.name || '').trim().toLowerCase();
      const currStats = extractExerciseStats(currEx);

      // Busca o treino anterior mais recente que contenha este exercício específico
      // Priorizando primeiro o treino de referência (mesmo split/programa) se o exercício estiver nele
      let prevWorkoutForEx: CompletedWorkoutRecord | undefined;
      let prevExRecord: CompletedExerciseRecord | undefined;

      const refEx = (matchingSplitRecord.exercises || []).find(
        (e) => (e.name || '').trim().toLowerCase() === cleanName
      );
      if (refEx) {
        prevWorkoutForEx = matchingSplitRecord;
        prevExRecord = refEx;
      } else {
        for (const prevW of allClientWorkouts) {
          const found = (prevW.exercises || []).find(
            (e) => (e.name || '').trim().toLowerCase() === cleanName
          );
          if (found) {
            prevWorkoutForEx = prevW;
            prevExRecord = found;
            break;
          }
        }
      }

      if (!prevExRecord) {
        return {
          exerciseName: currEx.name,
          muscleGroup: currEx.muscleGroup,
          hasPreviousHistory: false,
          previousMaxWeightKg: 0,
          currentMaxWeightKg: currStats.maxWeightKg,
          weightDiffKg: 0,
          weightDiffPercent: 0,
          previousTotalReps: 0,
          currentTotalReps: currStats.totalReps,
          repsDiff: 0,
          repsDiffPercent: 0,
          previousVolumeKg: 0,
          currentVolumeKg: currStats.volumeKg,
          volumeDiffKg: 0,
          volumeDiffPercent: 0,
          previousAvgPse: null,
          currentAvgPse: currStats.avgPse,
          pseDiff: null,
          pseLoadRelationship: '1º registro deste exercício no histórico',
          pseLoadStatus: 'maintained',
          hasAnyImprovement: false,
          improvementsSummary: ['Exercício registrado pela 1ª vez para base futura'],
        };
      }

      const prevStats = extractExerciseStats(prevExRecord);
      const weightDiffKg = Number((currStats.maxWeightKg - prevStats.maxWeightKg).toFixed(1));
      const weightDiffPercent =
        prevStats.maxWeightKg > 0
          ? Number(
              (((currStats.maxWeightKg - prevStats.maxWeightKg) / prevStats.maxWeightKg) * 100).toFixed(
                1
              )
            )
          : currStats.maxWeightKg > 0
          ? 100
          : 0;

      const repsDiff = currStats.totalReps - prevStats.totalReps;
      const repsDiffPercent =
        prevStats.totalReps > 0
          ? Number((((currStats.totalReps - prevStats.totalReps) / prevStats.totalReps) * 100).toFixed(1))
          : currStats.totalReps > 0
          ? 100
          : 0;

      const volumeDiffKg = Number((currStats.volumeKg - prevStats.volumeKg).toFixed(1));
      const volumeDiffPercent =
        prevStats.volumeKg > 0
          ? Number((((currStats.volumeKg - prevStats.volumeKg) / prevStats.volumeKg) * 100).toFixed(1))
          : currStats.volumeKg > 0
          ? 100
          : 0;

      const pseDiff =
        currStats.avgPse !== null && prevStats.avgPse !== null
          ? Number((currStats.avgPse - prevStats.avgPse).toFixed(1))
          : null;

      const improvementsSummary: string[] = [];
      if (weightDiffKg > 0) {
        improvementsSummary.push(
          `Carga +${weightDiffPercent}% (+${weightDiffKg} kg)`
        );
      }
      if (repsDiff > 0) {
        improvementsSummary.push(`+${repsDiff} repetições totais`);
      }
      if (volumeDiffKg > 0) {
        improvementsSummary.push(
          `Volume +${volumeDiffPercent}% (+${volumeDiffKg} kg)`
        );
      }

      let pseLoadRelationship = 'Manutenção da relação PSE × Carga';
      let pseLoadStatus: 'improved' | 'progressed' | 'maintained' | 'demanding' =
        'maintained';

      if (currStats.avgPse !== null && prevStats.avgPse !== null) {
        if (weightDiffKg > 0 && currStats.avgPse < prevStats.avgPse) {
          pseLoadRelationship = `Eficiência Superior: Carga +${weightDiffPercent}% com menor esforço (PSE ${prevStats.avgPse} → ${currStats.avgPse})`;
          pseLoadStatus = 'improved';
          improvementsSummary.push('Menor PSE com carga maior');
        } else if (weightDiffKg > 0 && currStats.avgPse === prevStats.avgPse) {
          pseLoadRelationship = `Ganho Real de Força: Carga +${weightDiffPercent}% mantendo PSE ${currStats.avgPse}`;
          pseLoadStatus = 'improved';
          improvementsSummary.push('Mesma PSE com carga maior');
        } else if (weightDiffKg > 0 && currStats.avgPse > prevStats.avgPse) {
          pseLoadRelationship = `Progressão de Carga (+${weightDiffPercent}%) com PSE proporcional (${prevStats.avgPse} → ${currStats.avgPse})`;
          pseLoadStatus = 'progressed';
        } else if (weightDiffKg === 0 && currStats.avgPse < prevStats.avgPse) {
          pseLoadRelationship = `Adaptação de Esforço: Mesma carga (${currStats.maxWeightKg} kg) com menor PSE (${prevStats.avgPse} → ${currStats.avgPse})`;
          pseLoadStatus = 'improved';
          improvementsSummary.push(`Redução de esforço (PSE ${prevStats.avgPse} → ${currStats.avgPse})`);
        } else if (weightDiffKg === 0 && repsDiff > 0 && currStats.avgPse <= prevStats.avgPse) {
          pseLoadRelationship = `Resistência Muscular: +${repsDiff} reps sem aumento de PSE (${currStats.avgPse})`;
          pseLoadStatus = 'improved';
        } else if (currStats.avgPse > prevStats.avgPse && weightDiffKg <= 0) {
          pseLoadRelationship = `Maior percepção de esforço (PSE ${prevStats.avgPse} → ${currStats.avgPse}) para a carga atual`;
          pseLoadStatus = 'demanding';
        } else {
          pseLoadRelationship = `Estabilidade: Carga ${currStats.maxWeightKg} kg • PSE ${currStats.avgPse}`;
          pseLoadStatus = 'maintained';
        }
      } else if (weightDiffKg > 0) {
        pseLoadRelationship = `Evolução de Carga (+${weightDiffPercent}%)${
          currStats.avgPse !== null ? ` • PSE atual ${currStats.avgPse}` : ''
        }`;
        pseLoadStatus = 'progressed';
      } else if (repsDiff > 0 || volumeDiffKg > 0) {
        pseLoadRelationship = `Evolução de Volume/Repetições mantendo carga base (${currStats.maxWeightKg} kg)`;
        pseLoadStatus = 'progressed';
      }

      const hasAnyImprovement =
        weightDiffKg > 0 ||
        repsDiff > 0 ||
        volumeDiffKg > 0 ||
        pseLoadStatus === 'improved';

      return {
        exerciseName: currEx.name,
        muscleGroup: currEx.muscleGroup,
        hasPreviousHistory: true,
        previousDate: prevWorkoutForEx?.date,
        previousProgramName: prevWorkoutForEx?.programName,
        previousSplitName: prevWorkoutForEx?.splitName,
        previousMaxWeightKg: prevStats.maxWeightKg,
        currentMaxWeightKg: currStats.maxWeightKg,
        weightDiffKg,
        weightDiffPercent,
        previousTotalReps: prevStats.totalReps,
        currentTotalReps: currStats.totalReps,
        repsDiff,
        repsDiffPercent,
        previousVolumeKg: prevStats.volumeKg,
        currentVolumeKg: currStats.volumeKg,
        volumeDiffKg,
        volumeDiffPercent,
        previousAvgPse: prevStats.avgPse,
        currentAvgPse: currStats.avgPse,
        pseDiff,
        pseLoadRelationship,
        pseLoadStatus,
        hasAnyImprovement,
        improvementsSummary,
      };
    });

    // Métricas globais da sessão comparada ao último treino de referência
    const prevGlobalExercises = matchingSplitRecord.exercises || [];
    const prevGlobalStats = prevGlobalExercises.map((e) => extractExerciseStats(e));
    const currGlobalStats = (currentRecord.exercises || []).map((e) =>
      extractExerciseStats(e)
    );

    const previousTotalVolumeKg = Number(
      (
        toPositiveNumber(matchingSplitRecord.totalVolumeKg) ||
        prevGlobalStats.reduce((sum, s) => sum + s.volumeKg, 0)
      ).toFixed(1)
    );
    const currentTotalVolumeKg = Number(
      (
        toPositiveNumber(currentRecord.totalVolumeKg) ||
        currGlobalStats.reduce((sum, s) => sum + s.volumeKg, 0)
      ).toFixed(1)
    );

    const totalVolumeDiffKg = Number(
      (currentTotalVolumeKg - previousTotalVolumeKg).toFixed(1)
    );
    const totalVolumeDiffPercent =
      previousTotalVolumeKg > 0
        ? Number(
            (
              ((currentTotalVolumeKg - previousTotalVolumeKg) / previousTotalVolumeKg) *
              100
            ).toFixed(1)
          )
        : currentTotalVolumeKg > 0
        ? 100
        : 0;

    const previousTotalReps = prevGlobalStats.reduce((sum, s) => sum + s.totalReps, 0);
    const currentTotalReps = currGlobalStats.reduce((sum, s) => sum + s.totalReps, 0);
    const totalRepsDiff = currentTotalReps - previousTotalReps;

    const prevValidPses = prevGlobalStats
      .map((s) => s.avgPse)
      .filter((v): v is number => v !== null);
    const currValidPses = currGlobalStats
      .map((s) => s.avgPse)
      .filter((v): v is number => v !== null);

    const previousAvgPse =
      prevValidPses.length > 0
        ? Number(
            (prevValidPses.reduce((a, b) => a + b, 0) / prevValidPses.length).toFixed(1)
          )
        : null;
    const currentAvgPse =
      currValidPses.length > 0
        ? Number(
            (currValidPses.reduce((a, b) => a + b, 0) / currValidPses.length).toFixed(1)
          )
        : null;

    const comparedItems = exerciseComparisons.filter((c) => c.hasPreviousHistory);
    const avgWeightDiffPercent =
      comparedItems.length > 0
        ? Number(
            (
              comparedItems.reduce((sum, item) => sum + item.weightDiffPercent, 0) /
              comparedItems.length
            ).toFixed(1)
          )
        : 0;

    const exercisesImprovedCount = exerciseComparisons.filter(
      (c) => c.hasAnyImprovement
    ).length;

    const report: WorkoutFeedbackReport = {
      id: `rep-${Date.now()}`,
      generatedAt: new Date().toISOString(),
      comparedWorkoutId: matchingSplitRecord.id,
      comparedWorkoutDate: matchingSplitRecord.date,
      comparedProgramName: matchingSplitRecord.programName,
      comparedSplitName: matchingSplitRecord.splitName,
      previousTotalVolumeKg,
      currentTotalVolumeKg,
      totalVolumeDiffKg,
      totalVolumeDiffPercent,
      previousTotalReps,
      currentTotalReps,
      totalRepsDiff,
      previousAvgPse,
      currentAvgPse,
      avgWeightDiffPercent,
      exercisesImprovedCount,
      totalComparedExercises: comparedItems.length,
      exerciseComparisons,
      nextWorkoutGoal: currentRecord.nextWorkoutGoal || '',
    };

    return {
      canGenerate: true,
      report,
      previousRecord: matchingSplitRecord,
    };
  },

  getPreWorkoutHistoryAnalysis(
    clientId: string,
    splitName?: string,
    programName?: string,
    splitId?: string
  ): {
    latestRecord: CompletedWorkoutRecord | null;
    recordsWithFeedbackOrGoal: CompletedWorkoutRecord[];
    allPreviousRecords: CompletedWorkoutRecord[];
  } {
    const getRecordTs = (rec: CompletedWorkoutRecord): number => {
      if (rec.completedAt) {
        const parsed = Date.parse(rec.completedAt);
        if (!Number.isNaN(parsed)) return parsed;
      }
      if (rec.date && /^\d{2}\/\d{2}\/\d{4}$/.test(rec.date)) {
        const [dd, mm, yyyy] = rec.date.split('/').map(Number);
        const [hh, min] = (rec.time || '00:00').split(':').map((n) => Number(n) || 0);
        return new Date(yyyy, mm - 1, dd, hh, min).getTime();
      }
      return 0;
    };

    const allClientRecords = this.getCompletedWorkouts(clientId).sort(
      (a, b) => getRecordTs(b) - getRecordTs(a)
    );

    if (allClientRecords.length === 0) {
      return {
        latestRecord: null,
        recordsWithFeedbackOrGoal: [],
        allPreviousRecords: [],
      };
    }

    const cleanSplitId = (splitId || '').trim();
    const rawSplit = (splitName || '').trim();
    const cleanSplit = rawSplit.includes('•')
      ? rawSplit.split('•').slice(1).join('•').trim().toLowerCase()
      : rawSplit.toLowerCase();
    const isGenericSplit = !cleanSplit || cleanSplit === 'treino realizado';
    const cleanProg = (programName || '').trim().toLowerCase();

    const bySplitId = cleanSplitId
      ? allClientRecords.filter((r) => r.splitId && r.splitId === cleanSplitId)
      : [];

    const bySplitName =
      bySplitId.length === 0 && !isGenericSplit
        ? allClientRecords.filter((r) => {
            const rSplit = (r.splitName || '').trim().toLowerCase();
            if (rSplit !== cleanSplit) return false;
            if (cleanProg && r.programName) {
              return r.programName.trim().toLowerCase() === cleanProg;
            }
            return true;
          })
        : [];

    const bySplitNameAnyProg =
      bySplitId.length === 0 && bySplitName.length === 0 && !isGenericSplit
        ? allClientRecords.filter(
            (r) => (r.splitName || '').trim().toLowerCase() === cleanSplit
          )
        : [];

    const prioritizedList =
      bySplitId.length > 0
        ? bySplitId
        : bySplitName.length > 0
        ? bySplitName
        : bySplitNameAnyProg.length > 0
        ? bySplitNameAnyProg
        : allClientRecords;

    const latestRecord = prioritizedList[0] || allClientRecords[0] || null;
    const recordsWithFeedbackOrGoal = allClientRecords.filter(
      (r) =>
        r.feedbackReport ||
        (r.nextWorkoutGoal && r.nextWorkoutGoal.trim().length > 0) ||
        (r.trainerNotes && r.trainerNotes.trim().length > 0)
    );

    return {
      latestRecord,
      recordsWithFeedbackOrGoal,
      allPreviousRecords: allClientRecords,
    };
  },

  deleteCompletedWorkout(workoutId: string): CompletedWorkoutRecord[] {
    const list = this.getCompletedWorkouts();
    const updated = list.filter((w) => w.id !== workoutId);
    if (typeof window !== 'undefined') {
      safeSetItem(
        STORAGE_KEYS.COMPLETED_WORKOUTS,
        JSON.stringify(updated)
      );
      window.dispatchEvent(new Event('ironcoach:completions-updated'));
    }
    return updated;
  },

  deleteCompletedWorkoutsByClient(clientId: string): string[] {
    const list = this.getCompletedWorkouts();
    const removedIds = list
      .filter((w) => w.clientId === clientId)
      .map((w) => w.id);
    if (removedIds.length > 0 && typeof window !== 'undefined') {
      const updated = list.filter((w) => w.clientId !== clientId);
      safeSetItem(
        STORAGE_KEYS.COMPLETED_WORKOUTS,
        JSON.stringify(updated)
      );
      window.dispatchEvent(new Event('ironcoach:completions-updated'));
    }
    return removedIds;
  },

  saveExerciseComment(clientId: string, exerciseName: string, commentText: string) {
    if (typeof window === 'undefined' || !commentText.trim()) return;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.EXERCISE_COMMENTS);
      const allComments: ExerciseCommentRecord[] = data ? JSON.parse(data) : [];
      const now = new Date();
      const dateStr = `${String(now.getDate()).padStart(2, '0')}/${String(
        now.getMonth() + 1
      ).padStart(2, '0')}/${now.getFullYear()}`;

      const newRecord: ExerciseCommentRecord = {
        id: `com-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        clientId,
        exerciseName,
        comment: commentText.trim(),
        date: dateStr,
        timestamp: now.toISOString(),
      };

      allComments.push(newRecord);
      safeSetItem(STORAGE_KEYS.EXERCISE_COMMENTS, JSON.stringify(allComments));
      window.dispatchEvent(new Event('ironcoach:data-synced'));
    } catch (e) {
      console.error('Error saving exercise comment:', e);
    }
  },

  getExerciseComments(exerciseName: string, clientId?: string): ExerciseCommentRecord[] {
    if (typeof window === 'undefined') return [];
    try {
      const data = localStorage.getItem(STORAGE_KEYS.EXERCISE_COMMENTS);
      if (!data) return [];
      const allComments: ExerciseCommentRecord[] = JSON.parse(data);
      return allComments
        .filter(
          (c) =>
            c.exerciseName.toLowerCase() === exerciseName.toLowerCase() &&
            (!clientId || c.clientId === clientId)
        )
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    } catch {
      return [];
    }
  },

  // ============================================================================
  // NUTRITION & DIET PLANS STORAGE
  // ============================================================================
  getDietPlans(): ClientDietPlan[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.DIET_PLANS);
      if (!raw) return [];
      return JSON.parse(raw) as ClientDietPlan[];
    } catch (e) {
      console.error('Error reading diet plans:', e);
      return [];
    }
  },

  saveDietPlans(plans: ClientDietPlan[]) {
    if (typeof window === 'undefined') return;
    safeSetItem(STORAGE_KEYS.DIET_PLANS, JSON.stringify(plans));
  },

  getClientDietPlan(clientId: string): ClientDietPlan | null {
    const plans = this.getDietPlans();
    return plans.find((p) => p.clientId === clientId) || null;
  },

  saveClientDietPlan(plan: ClientDietPlan): ClientDietPlan[] {
    const plans = this.getDietPlans();
    const idx = plans.findIndex((p) => p.clientId === plan.clientId || p.id === plan.id);
    const updatedPlan: ClientDietPlan = {
      ...plan,
      updatedAt: new Date().toISOString(),
    };
    let updatedList: ClientDietPlan[];
    if (idx >= 0) {
      updatedList = [...plans];
      updatedList[idx] = updatedPlan;
    } else {
      updatedList = [updatedPlan, ...plans];
    }
    this.saveDietPlans(updatedList);
    return updatedList;
  },

  deleteClientDietPlan(clientId: string): ClientDietPlan[] {
    const plans = this.getDietPlans().filter((p) => p.clientId !== clientId);
    this.saveDietPlans(plans);
    return plans;
  },

  // ============================================================================
  // AVALIAÇÃO FÍSICA (JACKSON & POLLOCK + CIRCUNFERÊNCIAS CORPORAIS)
  // ============================================================================
  getPhysicalAssessments(): PhysicalAssessment[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PHYSICAL_ASSESSMENTS);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as PhysicalAssessment[];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading physical assessments:', e);
      return [];
    }
  },

  savePhysicalAssessments(assessments: PhysicalAssessment[]) {
    if (typeof window === 'undefined') return;
    safeSetItem(STORAGE_KEYS.PHYSICAL_ASSESSMENTS, JSON.stringify(assessments));
  },

  getClientPhysicalAssessments(clientId: string): PhysicalAssessment[] {
    return this.getPhysicalAssessments()
      .filter((a) => a.clientId === clientId)
      .sort((a, b) => {
        const dateCmp = (b.date || '').localeCompare(a.date || '');
        if (dateCmp !== 0) return dateCmp;
        return (b.updatedAt || b.createdAt || '').localeCompare(
          a.updatedAt || a.createdAt || ''
        );
      });
  },

  savePhysicalAssessment(assessment: PhysicalAssessment): PhysicalAssessment[] {
    const all = this.getPhysicalAssessments();
    const idx = all.findIndex((a) => a.id === assessment.id);
    const updatedItem: PhysicalAssessment = {
      ...assessment,
      updatedAt: new Date().toISOString(),
    };
    let nextList: PhysicalAssessment[];
    if (idx >= 0) {
      nextList = [...all];
      nextList[idx] = updatedItem;
    } else {
      nextList = [updatedItem, ...all];
    }
    this.savePhysicalAssessments(nextList);
    return nextList;
  },

  deletePhysicalAssessment(assessmentId: string): PhysicalAssessment[] {
    const nextList = this.getPhysicalAssessments().filter((a) => a.id !== assessmentId);
    this.savePhysicalAssessments(nextList);
    return nextList;
  },

  // ============================================================================
  // TREINO AERÓBICO (PLANOS E REGISTROS DE CONCLUSÃO)
  // ============================================================================
  getAerobicPlans(): AerobicPlan[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.AEROBIC_PLANS);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as AerobicPlan[];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading aerobic plans:', e);
      return [];
    }
  },

  saveAerobicPlans(plans: AerobicPlan[]) {
    if (typeof window === 'undefined') return;
    safeSetItem(STORAGE_KEYS.AEROBIC_PLANS, JSON.stringify(plans));
  },

  getClientAerobicPlan(clientId: string): AerobicPlan | null {
    return this.getAerobicPlans().find((p) => p.clientId === clientId) || null;
  },

  saveAerobicPlan(plan: AerobicPlan): AerobicPlan[] {
    const all = this.getAerobicPlans();
    const idx = all.findIndex((p) => p.id === plan.id || p.clientId === plan.clientId);
    const updatedItem: AerobicPlan = {
      ...plan,
      updatedAt: new Date().toISOString(),
    };
    let nextList: AerobicPlan[];
    if (idx >= 0) {
      nextList = [...all];
      nextList[idx] = updatedItem;
    } else {
      nextList = [updatedItem, ...all];
    }
    this.saveAerobicPlans(nextList);
    return nextList;
  },

  deleteAerobicPlan(planId: string): AerobicPlan[] {
    const nextList = this.getAerobicPlans().filter((p) => p.id !== planId);
    this.saveAerobicPlans(nextList);
    return nextList;
  },

  deleteAerobicPlansByClient(clientId: string): string[] {
    const all = this.getAerobicPlans();
    const removedIds = all.filter((p) => p.clientId === clientId).map((p) => p.id);
    if (removedIds.length > 0) {
      this.saveAerobicPlans(all.filter((p) => p.clientId !== clientId));
    }
    return removedIds;
  },

  getAerobicLogs(): AerobicSessionLog[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.AEROBIC_LOGS);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as AerobicSessionLog[];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading aerobic logs:', e);
      return [];
    }
  },

  saveAerobicLogs(logs: AerobicSessionLog[]) {
    if (typeof window === 'undefined') return;
    safeSetItem(STORAGE_KEYS.AEROBIC_LOGS, JSON.stringify(logs));
  },

  getClientAerobicLogs(clientId: string): AerobicSessionLog[] {
    return this.getAerobicLogs()
      .filter((l) => l.clientId === clientId)
      .sort((a, b) => {
        const dateCmp = (b.date || '').localeCompare(a.date || '');
        if (dateCmp !== 0) return dateCmp;
        return (b.completedAt || b.updatedAt || b.createdAt || '').localeCompare(
          a.completedAt || a.updatedAt || a.createdAt || ''
        );
      });
  },

  saveAerobicLog(log: AerobicSessionLog): AerobicSessionLog[] {
    const all = this.getAerobicLogs();
    const idx = all.findIndex((l) => l.id === log.id);
    const updatedItem: AerobicSessionLog = {
      ...log,
      updatedAt: new Date().toISOString(),
    };
    let nextList: AerobicSessionLog[];
    if (idx >= 0) {
      nextList = [...all];
      nextList[idx] = updatedItem;
    } else {
      nextList = [updatedItem, ...all];
    }
    this.saveAerobicLogs(nextList);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('ironcoach:completions-updated'));
    }
    return nextList;
  },

  deleteAerobicLog(logId: string): AerobicSessionLog[] {
    const nextList = this.getAerobicLogs().filter((l) => l.id !== logId);
    this.saveAerobicLogs(nextList);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('ironcoach:completions-updated'));
    }
    return nextList;
  },

  deleteAerobicLogsByClient(clientId: string): string[] {
    const all = this.getAerobicLogs();
    const removedIds = all.filter((l) => l.clientId === clientId).map((l) => l.id);
    if (removedIds.length > 0) {
      this.saveAerobicLogs(all.filter((l) => l.clientId !== clientId));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('ironcoach:completions-updated'));
      }
    }
    return removedIds;
  },

  getNutritionLibrary(): NutritionProfessionalLibrary {
    const defaults = getInitialProfessionalLibrary();
    if (typeof window === 'undefined') return defaults;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.NUTRITION_LIBRARY);
      if (!raw) {
        return defaults;
      }
      const parsed = JSON.parse(raw) as Partial<NutritionProfessionalLibrary>;
      return {
        customFoods: Array.isArray(parsed.customFoods)
          ? parsed.customFoods
          : defaults.customFoods,
        recipes: Array.isArray(parsed.recipes) && parsed.recipes.length > 0
          ? parsed.recipes
          : defaults.recipes,
        mealTemplates: Array.isArray(parsed.mealTemplates) && parsed.mealTemplates.length > 0
          ? parsed.mealTemplates
          : defaults.mealTemplates,
        customPortions: Array.isArray(parsed.customPortions)
          ? parsed.customPortions
          : defaults.customPortions,
        updatedAt: parsed.updatedAt || defaults.updatedAt,
      };
    } catch (e) {
      console.error('Error reading nutrition library:', e);
      return defaults;
    }
  },

  saveNutritionLibrary(library: NutritionProfessionalLibrary) {
    if (typeof window === 'undefined') return;
    const updated: NutritionProfessionalLibrary = {
      ...library,
      updatedAt: new Date().toISOString(),
    };
    safeSetItem(STORAGE_KEYS.NUTRITION_LIBRARY, JSON.stringify(updated));
  },

  // ============================================================================
  // DATA PERSIST: INDEPENDENT STUDENT WORKOUT SESSION & PROGRESS STORAGE
  // ============================================================================
  getStudentProgressPersistMap(): Record<string, StudentIndependentProgressPersist> {
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STUDENT_PROGRESS_PERSIST);
      if (!raw) return {};
      return JSON.parse(raw) as Record<string, StudentIndependentProgressPersist>;
    } catch {
      return {};
    }
  },

  saveStudentProgressPersistMap(map: Record<string, StudentIndependentProgressPersist>) {
    if (typeof window === 'undefined') return;
    safeSetItem(STORAGE_KEYS.STUDENT_PROGRESS_PERSIST, JSON.stringify(map));
  },

  ensureStudentProgressBucket(
    map: Record<string, StudentIndependentProgressPersist>,
    clientId: string
  ): StudentIndependentProgressPersist {
    if (!map[clientId]) {
      map[clientId] = {
        clientId,
        activeSession: null,
        sessionsByProgram: {},
        completedWorkouts: [],
        exerciseSnapshots: [],
        updatedAt: new Date().toISOString(),
      };
    }
    return map[clientId];
  },

  saveStudentSessionPersist(
    session: ActiveWorkoutSession | null,
    clientId?: string,
    programId?: string
  ) {
    if (typeof window === 'undefined') return;
    try {
      const targetClientId = clientId || session?.clientId;
      const targetProgramId = programId || session?.programId;
      if (!targetClientId) return;

      const rawMap = localStorage.getItem(STORAGE_KEYS.STUDENT_SESSIONS_PERSIST);
      const sessionsMap: Record<string, ActiveWorkoutSession> = rawMap
        ? JSON.parse(rawMap)
        : {};

      const primaryKey = targetProgramId
        ? `${targetClientId}::${targetProgramId}`
        : `${targetClientId}::latest`;

      if (session) {
        sessionsMap[primaryKey] = session;
        // Remove chave duplicada '::latest' quando já temos a chave específica do programa
        if (targetProgramId && sessionsMap[`${targetClientId}::latest`]) {
          delete sessionsMap[`${targetClientId}::latest`];
        }
      } else {
        delete sessionsMap[`${targetClientId}::latest`];
        if (targetProgramId) {
          delete sessionsMap[`${targetClientId}::${targetProgramId}`];
        }
      }

      if (Object.keys(sessionsMap).length === 0) {
        localStorage.removeItem(STORAGE_KEYS.STUDENT_SESSIONS_PERSIST);
      } else {
        safeSetItem(
          STORAGE_KEYS.STUDENT_SESSIONS_PERSIST,
          JSON.stringify(sessionsMap)
        );
      }
    } catch (e) {
      console.error('Error saving student session persist:', e);
    }
  },

  getStudentSessionPersist(
    clientId?: string,
    programId?: string
  ): ActiveWorkoutSession | null {
    if (typeof window === 'undefined') return null;
    try {
      const rawMap = localStorage.getItem(STORAGE_KEYS.STUDENT_SESSIONS_PERSIST);
      const sessionsMap: Record<string, ActiveWorkoutSession> = rawMap
        ? JSON.parse(rawMap)
        : {};

      if (clientId && programId && sessionsMap[`${clientId}::${programId}`]) {
        return sessionsMap[`${clientId}::${programId}`];
      }
      if (clientId && sessionsMap[`${clientId}::latest`]) {
        const latest = sessionsMap[`${clientId}::latest`];
        if (!programId || latest.programId === programId) {
          return latest;
        }
      }
      if (clientId && !programId) {
        const matchingKey = Object.keys(sessionsMap).find((k) =>
          k.startsWith(`${clientId}::`)
        );
        if (matchingKey && sessionsMap[matchingKey]) {
          return sessionsMap[matchingKey];
        }
      }

      if (clientId) {
        const progressMap = this.getStudentProgressPersistMap();
        const bucket = progressMap[clientId];
        if (bucket) {
          if (programId && bucket.sessionsByProgram?.[programId]) {
            return bucket.sessionsByProgram[programId];
          }
          if (bucket.activeSession && (!programId || bucket.activeSession.programId === programId)) {
            return bucket.activeSession;
          }
        }
      }
      return null;
    } catch {
      return null;
    }
  },

  persistStudentIndependentCompletedWorkout(
    clientId: string,
    record: CompletedWorkoutRecord
  ) {
    if (typeof window === 'undefined' || !clientId) return;
    try {
      const progressMap = this.getStudentProgressPersistMap();
      const bucket = this.ensureStudentProgressBucket(progressMap, clientId);
      const idx = bucket.completedWorkouts.findIndex((w) => w.id === record.id);
      if (idx >= 0) {
        bucket.completedWorkouts[idx] = record;
      } else {
        bucket.completedWorkouts.unshift(record);
      }
      bucket.completedWorkouts.sort(
        (a, b) =>
          new Date(b.completedAt || 0).getTime() - new Date(a.completedAt || 0).getTime()
      );
      bucket.updatedAt = new Date().toISOString();
      this.saveStudentProgressPersistMap(progressMap);
    } catch (e) {
      console.error('Error persisting student independent completed workout:', e);
    }
  },

  persistStudentIndependentCompletedWorkoutList(
    clientId: string,
    records: CompletedWorkoutRecord[]
  ) {
    if (typeof window === 'undefined' || !clientId) return;
    try {
      const progressMap = this.getStudentProgressPersistMap();
      const bucket = this.ensureStudentProgressBucket(progressMap, clientId);
      bucket.completedWorkouts = [...records].sort(
        (a, b) =>
          new Date(b.completedAt || 0).getTime() - new Date(a.completedAt || 0).getTime()
      );
      bucket.updatedAt = new Date().toISOString();
      this.saveStudentProgressPersistMap(progressMap);
    } catch (e) {
      console.error('Error persisting student independent completed workout list:', e);
    }
  },

  persistStudentIndependentSnapshot(
    clientId: string,
    snapshot: ExerciseFinishedSnapshot
  ) {
    if (typeof window === 'undefined' || !clientId) return;
    try {
      const progressMap = this.getStudentProgressPersistMap();
      const bucket = this.ensureStudentProgressBucket(progressMap, clientId);
      const exists = bucket.exerciseSnapshots.some((s) => s.id === snapshot.id);
      if (!exists) {
        bucket.exerciseSnapshots.push(snapshot);
        if (bucket.exerciseSnapshots.length > 120) {
          bucket.exerciseSnapshots.splice(0, bucket.exerciseSnapshots.length - 120);
        }
        bucket.updatedAt = new Date().toISOString();
        this.saveStudentProgressPersistMap(progressMap);
      }
    } catch (e) {
      console.error('Error persisting student independent snapshot:', e);
    }
  },

  // ============================================================================
  // OFFLINE-SAFE MERGE HELPERS RESPECTING PENDING QUEUE OPERATIONS
  // ============================================================================
  mergeClients(incoming: Client[]): Client[] {
    if (typeof window === 'undefined') return incoming;
    try {
      const pendingOps = this.getPendingOperations();
      const deletedIds = new Set(
        pendingOps
          .filter((op) => op.type === 'DELETE_CLIENT')
          .map((op) => op.entityId)
      );
      const pendingUpserts = new Map<string, Client>();
      pendingOps
        .filter((op) => op.type === 'UPSERT_CLIENT')
        .forEach((op) => {
          const client = op.payload as Client;
          if (client && client.id) {
            pendingUpserts.set(client.id, client);
          }
        });

      const byId = new Map<string, Client>();
      incoming.forEach((c) => {
        if (c && c.id && !deletedIds.has(c.id)) {
          byId.set(c.id, pendingUpserts.get(c.id) || c);
        }
      });
      pendingUpserts.forEach((c, id) => {
        if (!deletedIds.has(id)) {
          byId.set(id, c);
        }
      });

      const merged = Array.from(byId.values());
      this.saveClients(merged);
      return merged;
    } catch (e) {
      console.error('Error merging clients:', e);
      return incoming;
    }
  },

  mergeWorkouts(incoming: WorkoutProgram[]): WorkoutProgram[] {
    if (typeof window === 'undefined') return incoming;
    try {
      const pendingOps = this.getPendingOperations();
      const deletedIds = new Set(
        pendingOps
          .filter((op) => op.type === 'DELETE_WORKOUT')
          .map((op) => op.entityId)
      );
      const pendingUpserts = new Map<string, WorkoutProgram>();
      pendingOps
        .filter((op) => op.type === 'UPSERT_WORKOUT')
        .forEach((op) => {
          const workout = op.payload as WorkoutProgram;
          if (workout && workout.id) {
            pendingUpserts.set(workout.id, workout);
          }
        });

      const byId = new Map<string, WorkoutProgram>();
      incoming.forEach((w) => {
        if (w && w.id && !deletedIds.has(w.id)) {
          byId.set(w.id, pendingUpserts.get(w.id) || w);
        }
      });
      pendingUpserts.forEach((w, id) => {
        if (!deletedIds.has(id)) {
          byId.set(id, w);
        }
      });

      const merged = Array.from(byId.values());
      this.saveWorkouts(merged);
      return merged;
    } catch (e) {
      console.error('Error merging workouts:', e);
      return incoming;
    }
  },

  mergeCalendarEvents(incoming: CalendarEvent[]): CalendarEvent[] {
    if (typeof window === 'undefined') return incoming;
    try {
      const pendingOps = this.getPendingOperations();
      const deletedIds = new Set(
        pendingOps
          .filter((op) => op.type === 'DELETE_CALENDAR_EVENT')
          .map((op) => op.entityId)
      );
      const pendingUpserts = new Map<string, CalendarEvent>();
      pendingOps
        .filter((op) => op.type === 'UPSERT_CALENDAR_EVENT')
        .forEach((op) => {
          const evt = op.payload as CalendarEvent;
          if (evt && evt.id) {
            pendingUpserts.set(evt.id, evt);
          }
        });

      const byId = new Map<string, CalendarEvent>();
      incoming.forEach((e) => {
        if (e && e.id && !deletedIds.has(e.id)) {
          byId.set(e.id, pendingUpserts.get(e.id) || e);
        }
      });
      pendingUpserts.forEach((e, id) => {
        if (!deletedIds.has(id)) {
          byId.set(id, e);
        }
      });

      const merged = Array.from(byId.values());
      this.saveCalendarEvents(merged);
      return merged;
    } catch (e) {
      console.error('Error merging calendar events:', e);
      return incoming;
    }
  },

  mergeDietPlans(incoming: ClientDietPlan[]): ClientDietPlan[] {
    if (typeof window === 'undefined') return incoming;
    try {
      const pendingOps = this.getPendingOperations();
      const deletedIds = new Set(
        pendingOps
          .filter((op) => op.type === 'DELETE_DIET_PLAN')
          .map((op) => op.entityId)
      );
      const pendingUpserts = new Map<string, ClientDietPlan>();
      pendingOps
        .filter((op) => op.type === 'UPSERT_DIET_PLAN')
        .forEach((op) => {
          const plan = op.payload as ClientDietPlan;
          if (plan && plan.id) {
            pendingUpserts.set(plan.id, plan);
          }
        });

      const byId = new Map<string, ClientDietPlan>();
      incoming.forEach((p) => {
        if (p && p.id && !deletedIds.has(p.id)) {
          byId.set(p.id, pendingUpserts.get(p.id) || p);
        }
      });
      pendingUpserts.forEach((p, id) => {
        if (!deletedIds.has(id)) {
          byId.set(id, p);
        }
      });

      const merged = Array.from(byId.values());
      this.saveDietPlans(merged);
      return merged;
    } catch (e) {
      console.error('Error merging diet plans:', e);
      return incoming;
    }
  },

  mergePhysicalAssessments(incoming: PhysicalAssessment[]): PhysicalAssessment[] {
    if (typeof window === 'undefined') return incoming;
    try {
      const pendingOps = this.getPendingOperations();
      const deletedIds = new Set(
        pendingOps
          .filter((op) => op.type === 'DELETE_PHYSICAL_ASSESSMENT')
          .map((op) => op.entityId)
      );
      const pendingUpserts = new Map<string, PhysicalAssessment>();
      pendingOps
        .filter((op) => op.type === 'UPSERT_PHYSICAL_ASSESSMENT')
        .forEach((op) => {
          const assessment = op.payload as PhysicalAssessment;
          if (assessment && assessment.id) {
            pendingUpserts.set(assessment.id, assessment);
          }
        });

      const byId = new Map<string, PhysicalAssessment>();
      incoming.forEach((a) => {
        if (a && a.id && !deletedIds.has(a.id)) {
          byId.set(a.id, pendingUpserts.get(a.id) || a);
        }
      });
      pendingUpserts.forEach((a, id) => {
        if (!deletedIds.has(id)) {
          byId.set(id, a);
        }
      });

      const merged = Array.from(byId.values());
      this.savePhysicalAssessments(merged);
      return merged;
    } catch (e) {
      console.error('Error merging physical assessments:', e);
      return incoming;
    }
  },

  mergeAerobicPlans(incoming: AerobicPlan[]): AerobicPlan[] {
    if (typeof window === 'undefined') return incoming;
    try {
      const pendingOps = this.getPendingOperations();
      const deletedIds = new Set(
        pendingOps
          .filter((op) => op.type === 'DELETE_AEROBIC_PLAN')
          .map((op) => op.entityId)
      );
      const pendingUpserts = new Map<string, AerobicPlan>();
      pendingOps
        .filter((op) => op.type === 'UPSERT_AEROBIC_PLAN')
        .forEach((op) => {
          const plan = op.payload as AerobicPlan;
          if (plan && plan.id) {
            pendingUpserts.set(plan.id, plan);
          }
        });

      const byId = new Map<string, AerobicPlan>();
      incoming.forEach((p) => {
        if (p && p.id && !deletedIds.has(p.id)) {
          byId.set(p.id, pendingUpserts.get(p.id) || p);
        }
      });
      pendingUpserts.forEach((p, id) => {
        if (!deletedIds.has(id)) {
          byId.set(id, p);
        }
      });

      const merged = Array.from(byId.values());
      this.saveAerobicPlans(merged);
      return merged;
    } catch (e) {
      console.error('Error merging aerobic plans:', e);
      return incoming;
    }
  },

  mergeAerobicLogs(incoming: AerobicSessionLog[]): AerobicSessionLog[] {
    if (typeof window === 'undefined') return incoming;
    try {
      const pendingOps = this.getPendingOperations();
      const deletedIds = new Set(
        pendingOps
          .filter((op) => op.type === 'DELETE_AEROBIC_LOG')
          .map((op) => op.entityId)
      );
      const pendingUpserts = new Map<string, AerobicSessionLog>();
      pendingOps
        .filter((op) => op.type === 'UPSERT_AEROBIC_LOG')
        .forEach((op) => {
          const log = op.payload as AerobicSessionLog;
          if (log && log.id) {
            pendingUpserts.set(log.id, log);
          }
        });

      const byId = new Map<string, AerobicSessionLog>();
      incoming.forEach((l) => {
        if (l && l.id && !deletedIds.has(l.id)) {
          byId.set(l.id, pendingUpserts.get(l.id) || l);
        }
      });
      pendingUpserts.forEach((l, id) => {
        if (!deletedIds.has(id)) {
          byId.set(id, l);
        }
      });

      const merged = Array.from(byId.values());
      this.saveAerobicLogs(merged);
      return merged;
    } catch (e) {
      console.error('Error merging aerobic logs:', e);
      return incoming;
    }
  },

  // ============================================================================
  // OFFLINE PENDING OPERATIONS QUEUE
  // ============================================================================
  getPendingOperations(): PendingSyncOperation[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PENDING_SYNC_QUEUE);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  savePendingOperations(ops: PendingSyncOperation[]) {
    if (typeof window === 'undefined') return;
    try {
      safeSetItem(STORAGE_KEYS.PENDING_SYNC_QUEUE, JSON.stringify(ops));
      window.dispatchEvent(
        new CustomEvent('ironcoach:sync-queue-updated', {
          detail: { count: ops.length, operations: ops },
        })
      );
    } catch (e) {
      console.error('Error saving pending operations queue:', e);
    }
  },

  enqueuePendingOperation(input: {
    type: PendingSyncOperationType;
    entityId: string;
    payload: unknown;
    previousEmail?: string;
    clientEmail?: string;
  }): PendingSyncOperation {
    const queue = this.getPendingOperations();
    const nowIso = new Date().toISOString();

    const deleteCounterpartMap: Partial<Record<PendingSyncOperationType, PendingSyncOperationType>> = {
      DELETE_CLIENT: 'UPSERT_CLIENT',
      DELETE_WORKOUT: 'UPSERT_WORKOUT',
      DELETE_CALENDAR_EVENT: 'UPSERT_CALENDAR_EVENT',
      DELETE_COMPLETED_WORKOUT: 'UPSERT_COMPLETED_WORKOUT',
      DELETE_CUSTOM_EXERCISE: 'UPSERT_CUSTOM_EXERCISE',
      DELETE_DIET_PLAN: 'UPSERT_DIET_PLAN',
      DELETE_PHYSICAL_ASSESSMENT: 'UPSERT_PHYSICAL_ASSESSMENT',
    };

    const upsertCounterpartMap: Partial<Record<PendingSyncOperationType, PendingSyncOperationType>> = {
      UPSERT_CLIENT: 'DELETE_CLIENT',
      UPSERT_WORKOUT: 'DELETE_WORKOUT',
      UPSERT_CALENDAR_EVENT: 'DELETE_CALENDAR_EVENT',
      UPSERT_COMPLETED_WORKOUT: 'DELETE_COMPLETED_WORKOUT',
      UPSERT_CUSTOM_EXERCISE: 'DELETE_CUSTOM_EXERCISE',
      UPSERT_DIET_PLAN: 'DELETE_DIET_PLAN',
      UPSERT_PHYSICAL_ASSESSMENT: 'DELETE_PHYSICAL_ASSESSMENT',
    };

    let filteredQueue = [...queue];

    // If enqueueing a DELETE, remove any prior UPSERT for the same entityId
    const upsertToCancel = deleteCounterpartMap[input.type];
    if (upsertToCancel) {
      filteredQueue = filteredQueue.filter(
        (op) => !(op.type === upsertToCancel && op.entityId === input.entityId)
      );
    }

    // If enqueueing an UPSERT, remove any prior DELETE for the same entityId
    const deleteToCancel = upsertCounterpartMap[input.type];
    if (deleteToCancel) {
      filteredQueue = filteredQueue.filter(
        (op) => !(op.type === deleteToCancel && op.entityId === input.entityId)
      );
    }

    // Coalesce if an operation of the same type + entityId already exists in queue
    const existingIdx = filteredQueue.findIndex(
      (op) => op.type === input.type && op.entityId === input.entityId
    );

    if (existingIdx >= 0) {
      const existingOp = filteredQueue[existingIdx];
      const updatedOp: PendingSyncOperation = {
        ...existingOp,
        payload: input.payload,
        previousEmail: existingOp.previousEmail || input.previousEmail,
        clientEmail: input.clientEmail || existingOp.clientEmail,
        createdAt: nowIso,
      };
      filteredQueue[existingIdx] = updatedOp;
      this.savePendingOperations(filteredQueue);
      return updatedOp;
    }

    const newOp: PendingSyncOperation = {
      id: `qop-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      type: input.type,
      entityId: input.entityId,
      payload: input.payload,
      previousEmail: input.previousEmail,
      clientEmail: input.clientEmail,
      createdAt: nowIso,
      retryCount: 0,
    };

    filteredQueue.push(newOp);
    this.savePendingOperations(filteredQueue);
    return newOp;
  },

  removePendingOperation(operationId: string) {
    const queue = this.getPendingOperations();
    const next = queue.filter((op) => op.id !== operationId);
    if (next.length !== queue.length) {
      this.savePendingOperations(next);
    }
  },

  markPendingOperationAttempt(operationId: string) {
    const queue = this.getPendingOperations();
    const next = queue.map((op) =>
      op.id === operationId
        ? {
            ...op,
            retryCount: (op.retryCount || 0) + 1,
            lastAttemptAt: new Date().toISOString(),
          }
        : op
    );
    this.savePendingOperations(next);
  },

  clearPendingOperations() {
    this.savePendingOperations([]);
  },
};

