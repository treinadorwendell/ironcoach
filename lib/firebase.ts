import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  updatePassword,
  sendPasswordResetEmail,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  collection,
  onSnapshot,
  setDoc,
  deleteDoc,
  getDocs,
  query,
  where,
  writeBatch,
  disableNetwork,
  enableNetwork,
  Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  Client,
  WorkoutProgram,
  CalendarEvent,
  CompletedWorkoutRecord,
  ExerciseHistoricalEntry,
  DatabaseExercise,
  ActiveWorkoutSession,
  ExerciseFinishedSnapshot,
  TrainerProfile,
  ClientDietPlan,
  NutritionProfessionalLibrary,
  StudentAccessAccount,
  StudentSessionContext,
  PendingSyncOperation,
  PhysicalAssessment,
  AerobicPlan,
  AerobicSessionLog,
} from '@/types';
import { storage, isStudentAccessComplete } from './storage';

export function normalizeStudentEmailKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9@._-]/g, '');
}

// Initialize Firebase App
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// CRITICAL: Must pass databaseId from config
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Firestore Error Handler Specification
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let isFirestoreQuotaExhausted = false;
let hasLoggedQuotaExhaustedNotice = false;

export function isQuotaExhaustedError(error: unknown): boolean {
  if (!error) return false;
  const code = (error as { code?: string })?.code || '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'resource-exhausted' ||
    msg.includes('resource-exhausted') ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('Quota exceeded')
  );
}

function triggerQuotaCircuitBreaker() {
  if (!isFirestoreQuotaExhausted) {
    isFirestoreQuotaExhausted = true;
    disableNetwork(db).catch(() => {});
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('ironcoach:quota-exhausted', {
          detail: { timestamp: new Date().toISOString() },
        })
      );
    }
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  shouldThrow: boolean = false
) {
  if (isQuotaExhaustedError(error)) {
    triggerQuotaCircuitBreaker();
    if (!hasLoggedQuotaExhaustedNotice) {
      hasLoggedQuotaExhaustedNotice = true;
      console.warn(
        'Limite diário gratuito do Firestore atingido (resource-exhausted). Operando em modo Local-First (localStorage) sem retentativas em loop.'
      );
    }
    return;
  }

  const currentUser = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  if (shouldThrow) {
    throw new Error(JSON.stringify(errInfo));
  }
}

/**
 * Recursively removes all `undefined` values from an object or array,
 * because Firestore setDoc / updateDoc rejects documents with `undefined` properties.
 */
export function sanitizeForFirestore<T>(data: T): T {
  if (data === null || data === undefined) {
    return null as unknown as T;
  }
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof data === 'object') {
    if (data instanceof Date) {
      return data as unknown as T;
    }
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(data as Record<string, any>)) {
      if (value !== undefined) {
        cleaned[key] = sanitizeForFirestore(value);
      }
    }
    return cleaned as T;
  }
  return data;
}

// Connectivity test
export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.warn('Firebase client is offline, using local cache.');
    }
    return false;
  }
}

// Authentication Helpers
export async function loginWithGoogle(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    console.warn('Google Sign-In notice:', error);
    throw error;
  }
}

export async function logoutUser(): Promise<void> {
  try {
    await signOut(auth);
  } catch (error) {
    console.warn('Sign-Out notice:', error);
    throw error;
  }
}

export async function loginWithEmail(
  email: string,
  password: string
): Promise<User> {
  try {
    const credential = await signInWithEmailAndPassword(
      auth,
      email.trim(),
      password
    );
    return credential.user;
  } catch (error) {
    console.warn('Email Login notice:', error);
    throw error;
  }
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  try {
    const credential = await createUserWithEmailAndPassword(
      auth,
      email.trim(),
      password
    );
    if (displayName && displayName.trim()) {
      try {
        await updateProfile(credential.user, {
          displayName: displayName.trim(),
        });
      } catch (err) {
        console.warn('Could not update display name:', err);
      }
    }
    return credential.user;
  } catch (error) {
    console.warn('Email Registration notice:', error);
    throw error;
  }
}

export async function resetPassword(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (error) {
    console.warn('Password Reset notice:', error);
    throw error;
  }
}

export async function updateTrainerPassword(newPassword: string): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Nenhum treinador autenticado no momento.');
  }
  await updatePassword(auth.currentUser, newPassword);
}

export async function updateTrainerDisplayName(displayName: string): Promise<void> {
  if (!auth.currentUser || !displayName.trim()) return;
  try {
    await updateProfile(auth.currentUser, {
      displayName: displayName.trim(),
    });
  } catch (err) {
    console.warn('Could not update auth displayName:', err);
  }
}

export async function lookupStudentAccountByEmail(
  email: string
): Promise<StudentAccessAccount | null> {
  const cleanEmail = email.trim().toLowerCase();
  const emailKey = normalizeStudentEmailKey(cleanEmail);
  if (!emailKey || !cleanEmail.includes('@')) return null;

  try {
    const snap = await getDoc(doc(db, 'studentAccounts', emailKey));
    if (snap.exists()) {
      return snap.data() as StudentAccessAccount;
    }
  } catch (err) {
    console.warn('Could not query studentAccounts from Firestore:', err);
  }
  return null;
}

/**
 * Verifica se o e-mail pertence a uma conta de Aluno vinculada a um treinador.
 * Se currentUid for igual ao trainerUid, trata-se do próprio treinador testando com seu e-mail.
 */
export async function checkIsLinkedStudentAccount(
  email: string,
  currentUid?: string
): Promise<StudentAccessAccount | null> {
  const account = await lookupStudentAccountByEmail(email);
  if (!account) return null;
  if (currentUid && account.trainerUid === currentUid) {
    return null;
  }
  return account;
}

export async function loginExclusiveStudent(
  email: string,
  password: string
): Promise<{ user: User; studentSession: StudentSessionContext }> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanPassword = password.trim();
  const emailKey = normalizeStudentEmailKey(cleanEmail);

  if (!emailKey || !cleanEmail.includes('@')) {
    throw new Error('Informe o e-mail válido cadastrado pelo seu treinador.');
  }
  if (!cleanPassword || cleanPassword.length < 6) {
    throw new Error('Informe a senha gerada pelo seu treinador (mínimo de 6 caracteres).');
  }

  // 1. Consultar registro do aluno no diretório na nuvem (studentAccounts) ou no armazenamento local
  let accountRecord: StudentAccessAccount | null = await lookupStudentAccountByEmail(cleanEmail);

  // Fallback / verificação complementar na lista local de clientes
  if (!accountRecord) {
    const localClients = storage.getClients();
    const matchedLocal = localClients.find(
      (c) => c.email.trim().toLowerCase() === cleanEmail
    );
    if (matchedLocal) {
      if (!isStudentAccessComplete(matchedLocal)) {
        throw new Error(
          'Seu cadastro ainda está incompleto. O treinador precisa preencher Nome completo, Data de nascimento, E-mail, Telefone e gerar sua senha de acesso.'
        );
      }
      accountRecord = {
        clientId: matchedLocal.id,
        trainerUid: matchedLocal.trainerUid || auth.currentUser?.uid || 'local-trainer',
        name: matchedLocal.name.trim(),
        birthDate: matchedLocal.birthDate.trim(),
        email: matchedLocal.email.trim().toLowerCase(),
        phone: (matchedLocal.phone || '').trim(),
        accessPassword: (matchedLocal.accessPassword || '').trim(),
        updatedAt: new Date().toISOString(),
      };
    }
  }

  if (!accountRecord) {
    throw new Error(
      'Acesso negado: Este e-mail não foi encontrado. Você só pode acessar a plataforma após o Treinador cadastrar seu Nome completo, Data de nascimento, E-mail, Telefone e gerar sua senha.'
    );
  }

  // 2. Validar obrigatoriamente os 4 dados cadastrais + senha gerada pelo treinador
  const hasAllFourFields =
    Boolean(accountRecord.name && accountRecord.name.trim().length >= 3) &&
    Boolean(accountRecord.birthDate && accountRecord.birthDate.trim().length >= 8) &&
    Boolean(accountRecord.email && accountRecord.email.includes('@')) &&
    Boolean(accountRecord.phone && accountRecord.phone.replace(/\D/g, '').length >= 8) &&
    Boolean(accountRecord.accessPassword && accountRecord.accessPassword.trim().length >= 6);

  if (!hasAllFourFields) {
    throw new Error(
      'Seu cadastro está pendente de conclusão pelo treinador. Solicite que ele confira seu Nome completo, Data de nascimento, E-mail, Telefone e Senha.'
    );
  }

  if (accountRecord.accessPassword.trim() !== cleanPassword) {
    throw new Error('Senha incorreta. Utilize a senha exclusiva gerada pelo seu treinador.');
  }

  const studentSession: StudentSessionContext = {
    clientId: accountRecord.clientId,
    trainerUid: accountRecord.trainerUid,
    email: accountRecord.email,
    name: accountRecord.name,
    birthDate: accountRecord.birthDate,
    phone: accountRecord.phone,
  };

  // Salvar snapshot anterior para rollback caso a autenticação no Firebase falhe
  const prevSession = storage.getStudentSession();
  const prevRole = storage.getAppRole();
  const prevScope = storage.getActiveAccountScope();
  const prevStudentId = storage.getActiveStudentId();

  // Persistir sessão e escopo isolado do aluno ANTES do sign-in para evitar condição de corrida com onAuthStateChanged
  const studentScope = `student:${accountRecord.trainerUid}:${accountRecord.clientId}`;
  storage.setActiveAccountScope(studentScope, { isTrainer: false });
  storage.saveStudentSession(studentSession);
  storage.saveAppRole('student');
  storage.saveActiveStudentId(accountRecord.clientId);

  const rollbackStudentContext = () => {
    storage.saveStudentSession(prevSession);
    storage.saveAppRole(prevRole);
    storage.setActiveAccountScope(prevScope);
    storage.saveActiveStudentId(prevStudentId);
  };

  // 3. Autenticar ou provisionar sessão no Firebase Auth para sincronização em tempo real
  let authenticatedUser: User | null = null;
  try {
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, cleanPassword);
      authenticatedUser = cred.user;
    } catch (signInErr: unknown) {
      const errCode = (signInErr as { code?: string })?.code || '';
      if (
        errCode === 'auth/user-not-found' ||
        errCode === 'auth/invalid-credential' ||
        errCode === 'auth/wrong-password'
      ) {
        try {
          const created = await createUserWithEmailAndPassword(auth, cleanEmail, cleanPassword);
          try {
            await updateProfile(created.user, { displayName: accountRecord.name });
          } catch {
            // ignore displayName error
          }
          authenticatedUser = created.user;
        } catch (createErr: unknown) {
          const createCode = (createErr as { code?: string })?.code || '';
          if (createCode === 'auth/email-already-in-use') {
            const mismatchErr = new Error(
              'Sua senha foi alterada ou já existia uma senha anterior para este e-mail. Use o botão abaixo para enviar um link de redefinição para o seu e-mail.'
            ) as Error & { code?: string };
            mismatchErr.code = 'auth/student-password-mismatch';
            throw mismatchErr;
          }
          throw createErr;
        }
      } else {
        throw signInErr;
      }
    }
  } catch (authErr) {
    rollbackStudentContext();
    throw authErr;
  }

  if (!authenticatedUser) {
    rollbackStudentContext();
    throw new Error('Não foi possível estabelecer a sessão do aluno.');
  }

  return { user: authenticatedUser, studentSession };
}

export function getFirebaseAuthErrorMessage(error: unknown): string {
  if (!error) return 'Ocorreu um erro inesperado. Tente novamente.';
  const code = (error as { code?: string })?.code || '';
  const message = (error as Error)?.message || '';

  switch (code) {
    case 'auth/email-already-in-use':
      return 'Este e-mail já está cadastrado. Alterne para a aba Entrar para acessar com sua senha ou recupere o acesso.';
    case 'auth/invalid-email':
      return 'Endereço de e-mail inválido. Verifique o formato digitado (exemplo: usuario@email.com).';
    case 'auth/operation-not-allowed':
      return 'O provedor de E-mail/Senha não está ativado no Firebase Console deste projeto. Utilize a opção "Continuar com Google" para entrar com 1 toque.';
    case 'auth/weak-password':
      return 'Senha muito fraca. Digite pelo menos 6 caracteres (recomendado mesclar letras e números).';
    case 'auth/user-disabled':
      return 'Esta conta foi desativada pelo administrador.';
    case 'auth/user-not-found':
      return 'Nenhuma conta encontrada com este e-mail. Verifique o endereço ou cadastre-se.';
    case 'auth/wrong-password':
      return 'Senha incorreta. Verifique suas credenciais e tente novamente.';
    case 'auth/invalid-credential':
      return 'E-mail ou senha incorretos. Verifique suas credenciais.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas sem sucesso. Por segurança, aguarde alguns instantes antes de tentar novamente.';
    case 'auth/network-request-failed':
      return 'Falha na conexão de rede. Verifique sua conexão à internet.';
    case 'auth/popup-closed-by-user':
      return 'A janela de autenticação foi fechada antes de concluir o processo.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela pop-up de login. Permita pop-ups para este site.';
    case 'auth/requires-recent-login':
      return 'Por segurança, faça login novamente para prosseguir.';
    default:
      if (message.includes('password')) {
        return 'Erro na validação da senha. A senha deve possuir pelo menos 6 caracteres.';
      }
      if (message.includes('email')) {
        return 'Erro no e-mail informado. Por favor, verifique a digitação.';
      }
      return message || 'Não foi possível concluir a autenticação. Tente novamente.';
  }
}

// Sync Service for Multi-Tablet Real-Time Syncing
export interface CloudSyncCallbacks {
  onClientsChange?: (clients: Client[]) => void;
  onWorkoutsChange?: (workouts: WorkoutProgram[]) => void;
  onCalendarChange?: (events: CalendarEvent[]) => void;
  onCompletedWorkoutsChange?: (records: CompletedWorkoutRecord[]) => void;
  onAerobicLogsChange?: (logs: AerobicSessionLog[]) => void;
  onActiveSessionChange?: (session: ActiveWorkoutSession | null) => void;
  onExerciseDbChange?: (exercises: DatabaseExercise[]) => void;
  onExerciseSnapshotsChange?: (snapshots: ExerciseFinishedSnapshot[]) => void;
  onTrainerProfileChange?: (profile: TrainerProfile | null) => void;
  onSyncStatusChange?: (status: 'synced' | 'syncing' | 'offline' | 'unauthenticated') => void;
}

class FirestoreSyncService {
  private activeUnsubscribers: Unsubscribe[] = [];
  private currentUserId: string | null = null;
  private isInitialSyncDone = false;
  private currentCallbacks: CloudSyncCallbacks | null = null;
  private lastSyncTimestamp: number = Date.now();
  private isSyncingNow: boolean = false;
  private isProcessingQueue: boolean = false;
  private lastSessionClearedAt: number = 0;
  private queueRetryTimer: ReturnType<typeof setInterval> | null = null;
  private activeSessionDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastWrittenPayloadHashes: Map<string, string> = new Map();
  private seededUserIds: Set<string> = new Set();
  private hasReceivedClientsFromCloud: Set<string> = new Set();
  private syncedTrainerProfileUserIds: Set<string> = new Set();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        if (isFirestoreQuotaExhausted) return;
        this.processPendingQueue().then(() => {
          if (this.currentUserId && !isFirestoreQuotaExhausted) {
            this.forceSync(this.currentUserId);
          }
        });
      });

      this.queueRetryTimer = setInterval(() => {
        if (
          !isFirestoreQuotaExhausted &&
          typeof navigator !== 'undefined' &&
          navigator.onLine &&
          (this.currentUserId || auth.currentUser?.uid) &&
          storage.getPendingOperations().length > 0
        ) {
          this.processPendingQueue();
        }
      }, 60000);
    }
  }

  public isQuotaExhausted(): boolean {
    return isFirestoreQuotaExhausted;
  }

  public async resetQuotaCircuitBreaker(): Promise<void> {
    isFirestoreQuotaExhausted = false;
    hasLoggedQuotaExhaustedNotice = false;
    await enableNetwork(db).catch(() => {});
  }

  private isNetworkOnline(): boolean {
    if (isFirestoreQuotaExhausted) return false;
    if (typeof navigator === 'undefined') return true;
    return navigator.onLine;
  }

  private normalizeForHash(payload: unknown): string {
    try {
      if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
        const { updatedAt: _u, userId: _uid, ...rest } = payload as Record<string, unknown>;
        return JSON.stringify(rest);
      }
      return JSON.stringify(payload);
    } catch {
      return '';
    }
  }

  private hasPayloadChanged(docKey: string, payload: unknown): boolean {
    const serialized = this.normalizeForHash(payload);
    if (!serialized) return true;
    return this.lastWrittenPayloadHashes.get(docKey) !== serialized;
  }

  private recordPayloadHash(docKey: string, payload: unknown): void {
    const serialized = this.normalizeForHash(payload);
    if (serialized) {
      this.lastWrittenPayloadHashes.set(docKey, serialized);
    }
  }

  public getPendingQueueCount(): number {
    return storage.getPendingOperations().length;
  }

  public subscribe(userId: string, callbacks: CloudSyncCallbacks) {
    this.unsubscribe();
    this.currentUserId = userId;
    this.currentCallbacks = callbacks;

    if (isFirestoreQuotaExhausted) {
      callbacks.onSyncStatusChange?.('offline');
      return;
    }

    callbacks.onSyncStatusChange?.('syncing');

    // Flush any pending offline operations first when subscribing
    if (this.isNetworkOnline() && storage.getPendingOperations().length > 0) {
      this.processPendingQueue(userId);
    }

    const initialStudentFilterId = storage.getStudentSession()?.clientId || null;
    const getStudentClientFilterId = (): string | null =>
      storage.getStudentSession()?.clientId || initialStudentFilterId;

    try {
      // 1. Clients listener (student listens only to own client doc; trainer lists own clients)
      if (initialStudentFilterId) {
        const ownClientRef = doc(db, 'users', userId, 'clients', initialStudentFilterId);
        const unsubOwnClient = onSnapshot(
          ownClientRef,
          (docSnap) => {
            if (docSnap.exists()) {
              const data = docSnap.data() as Client;
              this.recordPayloadHash(`users/${userId}/clients/${data.id}`, data);
              const merged = storage.mergeClients([data]);
              callbacks.onClientsChange?.(merged);
            }
            callbacks.onSyncStatusChange?.('synced');
          },
          (error) => {
            handleFirestoreError(
              error,
              OperationType.GET,
              `users/${userId}/clients/${initialStudentFilterId}`
            );
            callbacks.onSyncStatusChange?.('offline');
          }
        );
        this.activeUnsubscribers.push(unsubOwnClient);
      } else {
        const clientsRef = collection(db, 'users', userId, 'clients');
        const unsubClients = onSnapshot(
          clientsRef,
          (snapshot) => {
            if (!snapshot.empty) {
              this.hasReceivedClientsFromCloud.add(userId);
              const list: Client[] = [];
              snapshot.forEach((docSnap) => {
                const data = docSnap.data() as Client;
                this.recordPayloadHash(`users/${userId}/clients/${data.id}`, data);
                list.push(data);
              });
              const merged = storage.mergeClients(list);
              callbacks.onClientsChange?.(merged);
            } else if (!snapshot.metadata.fromCache && this.hasReceivedClientsFromCloud.has(userId)) {
              const merged = storage.mergeClients([]);
              callbacks.onClientsChange?.(merged);
            } else if (
              !snapshot.metadata.fromCache &&
              !this.seededUserIds.has(userId) &&
              !isFirestoreQuotaExhausted &&
              !storage.getStudentSession() &&
              auth.currentUser?.uid === userId
            ) {
              // First time cloud sync (trainer only): seed local data to cloud once
              this.seededUserIds.add(userId);
              this.seedLocalToCloud(userId);
            }
            callbacks.onSyncStatusChange?.('synced');
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, `users/${userId}/clients`);
            callbacks.onSyncStatusChange?.('offline');
          }
        );
        this.activeUnsubscribers.push(unsubClients);
      }

      // 2. Workouts listener (scoped by clientId for linked students)
      const workoutsColRef = collection(db, 'users', userId, 'workouts');
      const workoutsQuery = initialStudentFilterId
        ? query(workoutsColRef, where('clientId', '==', initialStudentFilterId))
        : workoutsColRef;
      const unsubWorkouts = onSnapshot(
        workoutsQuery,
        (snapshot) => {
          const studentFilterId = getStudentClientFilterId();
          if (!snapshot.empty || !snapshot.metadata.fromCache) {
            const list: WorkoutProgram[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as WorkoutProgram;
              if (studentFilterId && data.clientId !== studentFilterId) return;
              this.recordPayloadHash(`users/${userId}/workouts/${data.id}`, data);
              list.push(data);
            });
            const merged = storage.mergeWorkouts(list);
            callbacks.onWorkoutsChange?.(merged);
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `users/${userId}/workouts`);
        }
      );
      this.activeUnsubscribers.push(unsubWorkouts);

      // 3. Calendar listener (scoped by clientId for linked students)
      const calendarColRef = collection(db, 'users', userId, 'calendar');
      const calendarQuery = initialStudentFilterId
        ? query(calendarColRef, where('clientId', '==', initialStudentFilterId))
        : calendarColRef;
      const unsubCalendar = onSnapshot(
        calendarQuery,
        (snapshot) => {
          const studentFilterId = getStudentClientFilterId();
          if (!snapshot.empty || !snapshot.metadata.fromCache) {
            const list: CalendarEvent[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as CalendarEvent;
              if (studentFilterId && data.clientId !== studentFilterId) return;
              this.recordPayloadHash(`users/${userId}/calendar/${data.id}`, data);
              list.push(data);
            });
            const merged = storage.mergeCalendarEvents(list);
            callbacks.onCalendarChange?.(merged);
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `users/${userId}/calendar`);
        }
      );
      this.activeUnsubscribers.push(unsubCalendar);

      // 4. Completed Workouts History listener (scoped by clientId for linked students)
      const completedColRef = collection(db, 'users', userId, 'completedWorkouts');
      const completedQuery = initialStudentFilterId
        ? query(completedColRef, where('clientId', '==', initialStudentFilterId))
        : completedColRef;
      const unsubCompleted = onSnapshot(
        completedQuery,
        (snapshot) => {
          const studentFilterId = getStudentClientFilterId();
          const list: CompletedWorkoutRecord[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as CompletedWorkoutRecord;
            if (studentFilterId && data.clientId !== studentFilterId) return;
            this.recordPayloadHash(`users/${userId}/completedWorkouts/${data.id}`, data);
            list.push(data);
          });
          const merged = storage.mergeCompletedWorkouts(list);
          callbacks.onCompletedWorkoutsChange?.(merged);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `users/${userId}/completedWorkouts`);
        }
      );
      this.activeUnsubscribers.push(unsubCompleted);

      // 5. Active Session & Settings listener
      const sessionDocRef = doc(db, 'users', userId, 'settings', 'activeSession');
      const unsubSession = onSnapshot(
        sessionDocRef,
        (docSnap) => {
          const studentFilterId = getStudentClientFilterId();
          if (docSnap.exists()) {
            const data = docSnap.data();
            const session = (data?.session as ActiveWorkoutSession | null) ?? null;
            if (studentFilterId && session && session.clientId && session.clientId !== studentFilterId) {
              return;
            }
            this.recordPayloadHash(`users/${userId}/settings/activeSession`, session);
            if (session && Date.now() - this.lastSessionClearedAt < 5000) {
              return;
            }
            const localCurrent = storage.getActiveSession();
            if (localCurrent && localCurrent.isStarted) {
              return;
            }
            // Prevent a shared remote null clear from wiping a student's local in-progress session
            if (
              studentFilterId &&
              (!session || !session.clientId) &&
              localCurrent &&
              localCurrent.clientId === studentFilterId
            ) {
              return;
            }
            storage.saveActiveSession(session);
            callbacks.onActiveSessionChange?.(session);
          } else {
            this.recordPayloadHash(`users/${userId}/settings/activeSession`, null);
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, `users/${userId}/settings/activeSession`);
        }
      );
      this.activeUnsubscribers.push(unsubSession);

      // 6. Custom Exercise Database listener
      const exercisesRef = collection(db, 'users', userId, 'customExercises');
      const unsubExercises = onSnapshot(
        exercisesRef,
        (snapshot) => {
          if (!snapshot.empty) {
            const list: DatabaseExercise[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as DatabaseExercise;
              if (data && (data.isCustom || data.isModified)) {
                list.push(data);
              }
            });
            const mergedExercises = storage.mergeCloudExercises(list);
            callbacks.onExerciseDbChange?.(mergedExercises);
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `users/${userId}/customExercises`);
        }
      );
      this.activeUnsubscribers.push(unsubExercises);

      // 7. Exercise Snapshots with PSE listener (scoped by clientId for linked students)
      const snapshotsColRef = collection(db, 'users', userId, 'exerciseSnapshots');
      const snapshotsQuery = initialStudentFilterId
        ? query(snapshotsColRef, where('clientId', '==', initialStudentFilterId))
        : snapshotsColRef;
      const unsubSnapshots = onSnapshot(
        snapshotsQuery,
        (snapshot) => {
          const studentFilterId = getStudentClientFilterId();
          if (!snapshot.empty) {
            const list: ExerciseFinishedSnapshot[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as ExerciseFinishedSnapshot;
              if (studentFilterId && data.clientId !== studentFilterId) return;
              list.push(data);
            });
            storage.mergeExerciseSnapshots(list);
            callbacks.onExerciseSnapshotsChange?.(list);
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `users/${userId}/exerciseSnapshots`);
        }
      );
      this.activeUnsubscribers.push(unsubSnapshots);

      // 8. Diet Plans listener (scoped by clientId for linked students)
      const dietPlansColRef = collection(db, 'users', userId, 'dietPlans');
      const dietPlansQuery = initialStudentFilterId
        ? query(dietPlansColRef, where('clientId', '==', initialStudentFilterId))
        : dietPlansColRef;
      const unsubDietPlans = onSnapshot(
        dietPlansQuery,
        (snapshot) => {
          const studentFilterId = getStudentClientFilterId();
          const plans: ClientDietPlan[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as ClientDietPlan;
            if (studentFilterId && data.clientId !== studentFilterId) return;
            this.recordPayloadHash(`users/${userId}/dietPlans/${data.id}`, data);
            plans.push(data);
          });
          storage.mergeDietPlans(plans);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('ironcoach:data-synced'));
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `users/${userId}/dietPlans`);
        }
      );
      this.activeUnsubscribers.push(unsubDietPlans);

      // 8b. Physical Assessments listener (scoped by clientId for linked students)
      const physicalAssessmentsColRef = collection(db, 'users', userId, 'physicalAssessments');
      const physicalAssessmentsQuery = initialStudentFilterId
        ? query(physicalAssessmentsColRef, where('clientId', '==', initialStudentFilterId))
        : physicalAssessmentsColRef;
      const unsubPhysicalAssessments = onSnapshot(
        physicalAssessmentsQuery,
        (snapshot) => {
          const studentFilterId = getStudentClientFilterId();
          const assessments: PhysicalAssessment[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as PhysicalAssessment;
            if (studentFilterId && data.clientId !== studentFilterId) return;
            this.recordPayloadHash(`users/${userId}/physicalAssessments/${data.id}`, data);
            assessments.push(data);
          });
          storage.mergePhysicalAssessments(assessments);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('ironcoach:data-synced'));
          }
        },
        (error) => {
          handleFirestoreError(
            error,
            OperationType.LIST,
            `users/${userId}/physicalAssessments`
          );
        }
      );
      this.activeUnsubscribers.push(unsubPhysicalAssessments);

      // 8c. Aerobic Plans listener (scoped by clientId for linked students)
      const aerobicPlansColRef = collection(db, 'users', userId, 'aerobicPlans');
      const aerobicPlansQuery = initialStudentFilterId
        ? query(aerobicPlansColRef, where('clientId', '==', initialStudentFilterId))
        : aerobicPlansColRef;
      const unsubAerobicPlans = onSnapshot(
        aerobicPlansQuery,
        (snapshot) => {
          const studentFilterId = getStudentClientFilterId();
          const plans: AerobicPlan[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as AerobicPlan;
            if (studentFilterId && data.clientId !== studentFilterId) return;
            this.recordPayloadHash(`users/${userId}/aerobicPlans/${data.id}`, data);
            plans.push(data);
          });
          storage.mergeAerobicPlans(plans);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('ironcoach:data-synced'));
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `users/${userId}/aerobicPlans`);
        }
      );
      this.activeUnsubscribers.push(unsubAerobicPlans);

      // 8d. Aerobic Logs listener (scoped by clientId for linked students)
      const aerobicLogsColRef = collection(db, 'users', userId, 'aerobicLogs');
      const aerobicLogsQuery = initialStudentFilterId
        ? query(aerobicLogsColRef, where('clientId', '==', initialStudentFilterId))
        : aerobicLogsColRef;
      const unsubAerobicLogs = onSnapshot(
        aerobicLogsQuery,
        (snapshot) => {
          const studentFilterId = getStudentClientFilterId();
          const logs: AerobicSessionLog[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as AerobicSessionLog;
            if (studentFilterId && data.clientId !== studentFilterId) return;
            this.recordPayloadHash(`users/${userId}/aerobicLogs/${data.id}`, data);
            logs.push(data);
          });
          const mergedLogs = storage.mergeAerobicLogs(logs);
          callbacks.onAerobicLogsChange?.(mergedLogs);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('ironcoach:data-synced'));
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, `users/${userId}/aerobicLogs`);
        }
      );
      this.activeUnsubscribers.push(unsubAerobicLogs);

      // 9. Trainer Profile listener
      const profileDocRef = doc(db, 'users', userId, 'settings', 'trainerProfile');
      const unsubProfile = onSnapshot(
        profileDocRef,
        (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            const profile = (data?.profile as TrainerProfile | null) ?? null;
            if (profile) {
              storage.saveTrainerProfile(profile, userId);
              callbacks.onTrainerProfileChange?.(profile);
              return;
            }
          }
          const localScoped = storage.getTrainerProfile(userId);
          if (localScoped && localScoped.name?.trim() && localScoped.isProfileCompleted) {
            if (
              !docSnap.metadata.fromCache &&
              !this.syncedTrainerProfileUserIds.has(userId) &&
              !isFirestoreQuotaExhausted &&
              !storage.getStudentSession() &&
              auth.currentUser?.uid === userId
            ) {
              this.syncedTrainerProfileUserIds.add(userId);
              this.syncTrainerProfile(localScoped);
            }
            callbacks.onTrainerProfileChange?.(localScoped);
          } else {
            callbacks.onTrainerProfileChange?.(null);
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, `users/${userId}/settings/trainerProfile`);
          const localFallback = storage.getTrainerProfile(userId);
          callbacks.onTrainerProfileChange?.(localFallback);
        }
      );
      this.activeUnsubscribers.push(unsubProfile);

      // 10. Nutrition Professional Library hydration on login (one-time lightweight read for trainer)
      if (!initialStudentFilterId) {
        const nutLibRef = doc(db, 'users', userId, 'settings', 'nutritionLibrary');
        getDoc(nutLibRef)
          .then((nutLibSnap) => {
            if (this.currentUserId !== userId) return;
            if (nutLibSnap.exists()) {
              const libData = nutLibSnap.data()?.library as NutritionProfessionalLibrary | undefined;
              if (libData) {
                storage.saveNutritionLibrary(libData);
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new Event('ironcoach:data-synced'));
                }
              }
            }
          })
          .catch((error) => {
            handleFirestoreError(error, OperationType.GET, `users/${userId}/settings/nutritionLibrary`);
          });
      }

      this.isInitialSyncDone = true;
    } catch (err) {
      console.error('Error in subscribeToCloudSync:', err);
      callbacks.onSyncStatusChange?.('offline');
    }
  }

  public unsubscribe() {
    this.activeUnsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch (e) {
        console.error('Error unsubscribing:', e);
      }
    });
    this.activeUnsubscribers = [];
    this.currentUserId = null;
  }

  // Upload initial seed/local data to Firestore if cloud is fresh
  public async seedLocalToCloud(userId: string) {
    if (!this.isNetworkOnline()) return;
    try {
      const localClients = storage.getClients();
      const localWorkouts = storage.getWorkouts();
      const localCalendar = storage.getCalendarEvents();
      const localCompleted = storage.getCompletedWorkouts();
      const localExercises = storage
        .getExerciseDatabase()
        .filter((ex) => ex.isCustom || ex.isModified);
      const localDietPlans = storage.getDietPlans();
      const localAssessments = storage.getPhysicalAssessments();
      const localAerobicPlans = storage.getAerobicPlans();
      const localAerobicLogs = storage.getAerobicLogs();
      const localNutritionLibrary = storage.getNutritionLibrary();

      const hasAnyData =
        localClients.length > 0 ||
        localWorkouts.length > 0 ||
        localCalendar.length > 0 ||
        localCompleted.length > 0 ||
        localExercises.length > 0 ||
        localDietPlans.length > 0 ||
        localAssessments.length > 0 ||
        localAerobicPlans.length > 0 ||
        localAerobicLogs.length > 0;

      if (!hasAnyData) return;

      const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
      const nowIso = new Date().toISOString();

      localClients.forEach((client) => {
        ops.push({
          ref: doc(db, 'users', userId, 'clients', client.id),
          data: sanitizeForFirestore({ ...client, userId, trainerUid: userId, updatedAt: nowIso }),
        });
        if (isStudentAccessComplete(client)) {
          const emailKey = normalizeStudentEmailKey(client.email);
          if (emailKey) {
            const studentAcc: StudentAccessAccount = {
              clientId: client.id,
              trainerUid: userId,
              name: client.name.trim(),
              birthDate: client.birthDate.trim(),
              email: client.email.trim().toLowerCase(),
              phone: (client.phone || '').trim(),
              accessPassword: (client.accessPassword || '').trim(),
              updatedAt: nowIso,
            };
            ops.push({
              ref: doc(db, 'studentAccounts', emailKey),
              data: sanitizeForFirestore(studentAcc) as unknown as Record<string, unknown>,
            });
          }
        }
      });

      localWorkouts.forEach((w) => {
        ops.push({
          ref: doc(db, 'users', userId, 'workouts', w.id),
          data: sanitizeForFirestore({ ...w, userId, updatedAt: nowIso }),
        });
      });

      localCalendar.forEach((evt) => {
        ops.push({
          ref: doc(db, 'users', userId, 'calendar', evt.id),
          data: sanitizeForFirestore({ ...evt, userId, updatedAt: nowIso }),
        });
      });

      localCompleted.forEach((rec) => {
        ops.push({
          ref: doc(db, 'users', userId, 'completedWorkouts', rec.id),
          data: sanitizeForFirestore({ ...rec, userId }),
        });
      });

      localExercises.forEach((ex) => {
        ops.push({
          ref: doc(db, 'users', userId, 'customExercises', ex.id),
          data: sanitizeForFirestore({ ...ex, userId }),
        });
      });

      localDietPlans.forEach((plan) => {
        ops.push({
          ref: doc(db, 'users', userId, 'dietPlans', plan.id),
          data: sanitizeForFirestore({ ...plan, userId, updatedAt: nowIso }),
        });
      });

      localAssessments.forEach((assessment) => {
        ops.push({
          ref: doc(db, 'users', userId, 'physicalAssessments', assessment.id),
          data: sanitizeForFirestore({ ...assessment, userId, updatedAt: nowIso }),
        });
      });

      localAerobicPlans.forEach((plan) => {
        ops.push({
          ref: doc(db, 'users', userId, 'aerobicPlans', plan.id),
          data: sanitizeForFirestore({ ...plan, userId, updatedAt: nowIso }),
        });
      });

      localAerobicLogs.forEach((log) => {
        ops.push({
          ref: doc(db, 'users', userId, 'aerobicLogs', log.id),
          data: sanitizeForFirestore({ ...log, userId, updatedAt: nowIso }),
        });
      });

      if (
        localNutritionLibrary &&
        (localNutritionLibrary.customFoods.length > 0 ||
          localNutritionLibrary.recipes.length > 0 ||
          localNutritionLibrary.mealTemplates.length > 0)
      ) {
        ops.push({
          ref: doc(db, 'users', userId, 'settings', 'nutritionLibrary'),
          data: sanitizeForFirestore({
            library: localNutritionLibrary,
            userId,
            updatedAt: nowIso,
          }),
        });
      }

      // Commit in safe chunks of 400 to stay strictly below Firestore's 500-op batch cap
      const CHUNK_SIZE = 400;
      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const chunk = ops.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        chunk.forEach(({ ref, data }) => {
          batch.set(ref, data, { merge: true });
        });
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${userId}/seed`);
    }
  }

  // Cloud Write Methods with Write-Ahead Offline Queueing
  private async writeClientToFirestore(
    targetUid: string,
    client: Client,
    previousEmail?: string
  ) {
    await setDoc(
      doc(db, 'users', targetUid, 'clients', client.id),
      sanitizeForFirestore({
        ...client,
        userId: targetUid,
        trainerUid: targetUid,
        updatedAt: new Date().toISOString(),
      })
    );

    if (
      previousEmail &&
      previousEmail.trim().toLowerCase() !== client.email.trim().toLowerCase()
    ) {
      const oldKey = normalizeStudentEmailKey(previousEmail);
      if (oldKey) {
        await deleteDoc(doc(db, 'studentAccounts', oldKey)).catch(() => {});
      }
    }

    const emailKey = normalizeStudentEmailKey(client.email);
    if (emailKey && isStudentAccessComplete(client)) {
      const studentAcc: StudentAccessAccount = {
        clientId: client.id,
        trainerUid: targetUid,
        name: client.name.trim(),
        birthDate: client.birthDate.trim(),
        email: client.email.trim().toLowerCase(),
        phone: (client.phone || '').trim(),
        accessPassword: (client.accessPassword || '').trim(),
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'studentAccounts', emailKey), sanitizeForFirestore(studentAcc));
    }
  }

  public async syncClient(client: Client, previousEmail?: string) {
    const targetUid = this.currentUserId || client.trainerUid || auth.currentUser?.uid;
    const path = targetUid ? `users/${targetUid}/clients/${client.id}` : '';
    if (path && !previousEmail && !this.hasPayloadChanged(path, client)) {
      return;
    }

    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_CLIENT',
      entityId: client.id,
      payload: client,
      previousEmail,
    });

    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    try {
      await this.writeClientToFirestore(targetUid, client, previousEmail);
      this.recordPayloadHash(path, client);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async removeClient(clientId: string, clientEmail?: string) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'DELETE_CLIENT',
      entityId: clientId,
      payload: { clientId, clientEmail },
      clientEmail,
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/clients/${clientId}`;
    try {
      await deleteDoc(doc(db, 'users', targetUid, 'clients', clientId));
      if (clientEmail) {
        const emailKey = normalizeStudentEmailKey(clientEmail);
        if (emailKey) {
          await deleteDoc(doc(db, 'studentAccounts', emailKey)).catch(() => {});
        }
      }
      this.lastWrittenPayloadHashes.delete(path);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  public async syncWorkout(workout: WorkoutProgram) {
    const targetUid = this.currentUserId || auth.currentUser?.uid;
    const path = targetUid ? `users/${targetUid}/workouts/${workout.id}` : '';
    if (path && !this.hasPayloadChanged(path, workout)) {
      return;
    }

    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_WORKOUT',
      entityId: workout.id,
      payload: workout,
    });

    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    try {
      await setDoc(
        doc(db, 'users', targetUid, 'workouts', workout.id),
        sanitizeForFirestore({
          ...workout,
          userId: targetUid,
          updatedAt: new Date().toISOString(),
        })
      );
      this.recordPayloadHash(path, workout);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async syncWorkoutsBatch(workoutsList: WorkoutProgram[]) {
    if (!workoutsList || workoutsList.length === 0) return;

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    const queuedOps = workoutsList.map((workout) => ({
      workout,
      op: storage.enqueuePendingOperation({
        type: 'UPSERT_WORKOUT',
        entityId: workout.id,
        payload: workout,
      }),
    }));

    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const updatedAt = new Date().toISOString();
    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < queuedOps.length; i += CHUNK_SIZE) {
        const chunk = queuedOps.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        chunk.forEach(({ workout }) => {
          const docRef = doc(db, 'users', targetUid, 'workouts', workout.id);
          batch.set(
            docRef,
            sanitizeForFirestore({
              ...workout,
              userId: targetUid,
              updatedAt,
            })
          );
        });
        await batch.commit();
      }

      queuedOps.forEach(({ workout, op }) => {
        const path = `users/${targetUid}/workouts/${workout.id}`;
        this.recordPayloadHash(path, workout);
        storage.removePendingOperation(op.id);
      });
    } catch (error) {
      queuedOps.forEach(({ op }) => {
        storage.markPendingOperationAttempt(op.id);
      });
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `users/${targetUid}/workouts`
      );
    }
  }

  public async removeWorkout(workoutId: string) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'DELETE_WORKOUT',
      entityId: workoutId,
      payload: { workoutId },
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/workouts/${workoutId}`;
    try {
      await deleteDoc(doc(db, 'users', targetUid, 'workouts', workoutId));
      this.lastWrittenPayloadHashes.delete(path);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  public async syncCalendarEvent(event: CalendarEvent) {
    const targetUid = this.currentUserId || auth.currentUser?.uid;
    const path = targetUid ? `users/${targetUid}/calendar/${event.id}` : '';
    if (path && !this.hasPayloadChanged(path, event)) {
      return;
    }

    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_CALENDAR_EVENT',
      entityId: event.id,
      payload: event,
    });

    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    try {
      await setDoc(
        doc(db, 'users', targetUid, 'calendar', event.id),
        sanitizeForFirestore({
          ...event,
          userId: targetUid,
          updatedAt: new Date().toISOString(),
        })
      );
      this.recordPayloadHash(path, event);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async syncCalendarEventsBatch(events: CalendarEvent[]) {
    if (!events || events.length === 0) return;
    if (events.length === 1) {
      await this.syncCalendarEvent(events[0]);
      return;
    }

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    const changedEvents = events.filter((evt) => {
      if (!targetUid) return true;
      return this.hasPayloadChanged(`users/${targetUid}/calendar/${evt.id}`, evt);
    });
    if (changedEvents.length === 0) return;

    const queuedOps = changedEvents.map((evt) =>
      storage.enqueuePendingOperation({
        type: 'UPSERT_CALENDAR_EVENT',
        entityId: evt.id,
        payload: evt,
      })
    );

    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/calendar/batch`;
    try {
      const CHUNK_SIZE = 400;
      const nowIso = new Date().toISOString();
      for (let i = 0; i < changedEvents.length; i += CHUNK_SIZE) {
        const chunk = changedEvents.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((evt) => {
          const ref = doc(db, 'users', targetUid, 'calendar', evt.id);
          batch.set(
            ref,
            sanitizeForFirestore({
              ...evt,
              userId: targetUid,
              updatedAt: nowIso,
            })
          );
        });
        await batch.commit();
      }
      changedEvents.forEach((evt) => {
        this.recordPayloadHash(`users/${targetUid}/calendar/${evt.id}`, evt);
      });
      queuedOps.forEach((op) => storage.removePendingOperation(op.id));
    } catch (error) {
      queuedOps.forEach((op) => storage.markPendingOperationAttempt(op.id));
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async removeCalendarEvent(eventId: string) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'DELETE_CALENDAR_EVENT',
      entityId: eventId,
      payload: { eventId },
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/calendar/${eventId}`;
    try {
      await deleteDoc(doc(db, 'users', targetUid, 'calendar', eventId));
      this.lastWrittenPayloadHashes.delete(path);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  public async syncCompletedWorkout(record: CompletedWorkoutRecord) {
    const targetUid = this.currentUserId || auth.currentUser?.uid;
    const path = targetUid ? `users/${targetUid}/completedWorkouts/${record.id}` : '';
    if (path && !this.hasPayloadChanged(path, record)) {
      return;
    }

    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_COMPLETED_WORKOUT',
      entityId: record.id,
      payload: record,
    });

    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    try {
      await setDoc(
        doc(db, 'users', targetUid, 'completedWorkouts', record.id),
        sanitizeForFirestore({
          ...record,
          userId: targetUid,
        })
      );
      this.recordPayloadHash(path, record);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async removeCompletedWorkout(workoutId: string) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'DELETE_COMPLETED_WORKOUT',
      entityId: workoutId,
      payload: { workoutId },
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/completedWorkouts/${workoutId}`;
    try {
      await deleteDoc(doc(db, 'users', targetUid, 'completedWorkouts', workoutId));
      this.lastWrittenPayloadHashes.delete(path);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  public async syncActiveSession(
    session: ActiveWorkoutSession | null,
    _immediate: boolean = false
  ) {
    if (!session) {
      this.lastSessionClearedAt = Date.now();
    } else {
      this.lastSessionClearedAt = 0;
    }

    if (this.activeSessionDebounceTimer) {
      clearTimeout(this.activeSessionDebounceTimer);
      this.activeSessionDebounceTimer = null;
    }

    // Active workout execution is saved 100% locally in localStorage;
    // Only clear cloud activeSession if one previously existed in Firestore.
    if (session !== null) {
      return;
    }

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    const path = targetUid ? `users/${targetUid}/settings/activeSession` : '';
    const lastHash = path ? this.lastWrittenPayloadHashes.get(path) : undefined;
    if (!lastHash || lastHash === 'null') {
      return;
    }

    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_ACTIVE_SESSION',
      entityId: 'activeSession',
      payload: null,
    });

    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    try {
      await setDoc(
        doc(db, 'users', targetUid, 'settings', 'activeSession'),
        sanitizeForFirestore({
          session: null,
          userId: targetUid,
          updatedAt: new Date().toISOString(),
        })
      );
      this.recordPayloadHash(path, null);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async syncExerciseDatabase(exercise: DatabaseExercise) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_CUSTOM_EXERCISE',
      entityId: exercise.id,
      payload: exercise,
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/customExercises/${exercise.id}`;
    try {
      await setDoc(
        doc(db, 'users', targetUid, 'customExercises', exercise.id),
        sanitizeForFirestore({
          ...exercise,
          userId: targetUid,
        })
      );
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async removeExerciseFromDatabase(exerciseId: string) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'DELETE_CUSTOM_EXERCISE',
      entityId: exerciseId,
      payload: { exerciseId },
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/customExercises/${exerciseId}`;
    try {
      await deleteDoc(doc(db, 'users', targetUid, 'customExercises', exerciseId));
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  public async syncFinishedExerciseSnapshot(snapshot: ExerciseFinishedSnapshot) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_EXERCISE_SNAPSHOT',
      entityId: snapshot.id,
      payload: snapshot,
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/exerciseSnapshots/${snapshot.id}`;
    try {
      await setDoc(
        doc(db, 'users', targetUid, 'exerciseSnapshots', snapshot.id),
        sanitizeForFirestore({
          ...snapshot,
          userId: targetUid,
        })
      );
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async syncTrainerProfile(profile: TrainerProfile) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_TRAINER_PROFILE',
      entityId: 'trainerProfile',
      payload: profile,
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/settings/trainerProfile`;
    try {
      await setDoc(
        doc(db, 'users', targetUid, 'settings', 'trainerProfile'),
        sanitizeForFirestore({
          profile,
          userId: targetUid,
          updatedAt: new Date().toISOString(),
        })
      );
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async syncDietPlan(plan: ClientDietPlan) {
    const targetUid = this.currentUserId || auth.currentUser?.uid;
    const path = targetUid ? `users/${targetUid}/dietPlans/${plan.id}` : '';
    if (path && !this.hasPayloadChanged(path, plan)) {
      return;
    }

    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_DIET_PLAN',
      entityId: plan.id,
      payload: plan,
    });

    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    try {
      await setDoc(
        doc(db, 'users', targetUid, 'dietPlans', plan.id),
        sanitizeForFirestore({
          ...plan,
          userId: targetUid,
          updatedAt: new Date().toISOString(),
        })
      );
      this.recordPayloadHash(path, plan);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async removeDietPlan(planId: string) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'DELETE_DIET_PLAN',
      entityId: planId,
      payload: { planId },
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/dietPlans/${planId}`;
    try {
      await deleteDoc(doc(db, 'users', targetUid, 'dietPlans', planId));
      this.lastWrittenPayloadHashes.delete(path);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  public async syncPhysicalAssessment(assessment: PhysicalAssessment) {
    const targetUid = this.currentUserId || auth.currentUser?.uid;
    const path = targetUid ? `users/${targetUid}/physicalAssessments/${assessment.id}` : '';
    if (path && !this.hasPayloadChanged(path, assessment)) {
      return;
    }

    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_PHYSICAL_ASSESSMENT',
      entityId: assessment.id,
      payload: assessment,
    });

    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    try {
      await setDoc(
        doc(db, 'users', targetUid, 'physicalAssessments', assessment.id),
        sanitizeForFirestore({
          ...assessment,
          userId: targetUid,
          updatedAt: new Date().toISOString(),
        })
      );
      this.recordPayloadHash(path, assessment);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async removePhysicalAssessment(assessmentId: string) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'DELETE_PHYSICAL_ASSESSMENT',
      entityId: assessmentId,
      payload: { assessmentId },
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/physicalAssessments/${assessmentId}`;
    try {
      await deleteDoc(doc(db, 'users', targetUid, 'physicalAssessments', assessmentId));
      this.lastWrittenPayloadHashes.delete(path);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  public async syncAerobicPlan(plan: AerobicPlan) {
    const targetUid = this.currentUserId || auth.currentUser?.uid;
    const path = targetUid ? `users/${targetUid}/aerobicPlans/${plan.id}` : '';
    if (path && !this.hasPayloadChanged(path, plan)) {
      return;
    }

    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_AEROBIC_PLAN',
      entityId: plan.id,
      payload: plan,
    });

    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    try {
      await setDoc(
        doc(db, 'users', targetUid, 'aerobicPlans', plan.id),
        sanitizeForFirestore({
          ...plan,
          userId: targetUid,
          updatedAt: new Date().toISOString(),
        })
      );
      this.recordPayloadHash(path, plan);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async removeAerobicPlan(planId: string) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'DELETE_AEROBIC_PLAN',
      entityId: planId,
      payload: { planId },
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/aerobicPlans/${planId}`;
    try {
      await deleteDoc(doc(db, 'users', targetUid, 'aerobicPlans', planId));
      this.lastWrittenPayloadHashes.delete(path);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  public async syncAerobicLog(log: AerobicSessionLog) {
    const targetUid = this.currentUserId || auth.currentUser?.uid;
    const path = targetUid ? `users/${targetUid}/aerobicLogs/${log.id}` : '';
    if (path && !this.hasPayloadChanged(path, log)) {
      return;
    }

    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_AEROBIC_LOG',
      entityId: log.id,
      payload: log,
    });

    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    try {
      await setDoc(
        doc(db, 'users', targetUid, 'aerobicLogs', log.id),
        sanitizeForFirestore({
          ...log,
          userId: targetUid,
          updatedAt: new Date().toISOString(),
        })
      );
      this.recordPayloadHash(path, log);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  public async removeAerobicLog(logId: string) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'DELETE_AEROBIC_LOG',
      entityId: logId,
      payload: { logId },
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/aerobicLogs/${logId}`;
    try {
      await deleteDoc(doc(db, 'users', targetUid, 'aerobicLogs', logId));
      this.lastWrittenPayloadHashes.delete(path);
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  public async syncNutritionLibrary(library: NutritionProfessionalLibrary) {
    const queuedOp = storage.enqueuePendingOperation({
      type: 'UPSERT_NUTRITION_LIBRARY',
      entityId: 'nutritionLibrary',
      payload: library,
    });

    const targetUid = this.currentUserId || auth.currentUser?.uid;
    if (!targetUid || !this.isNetworkOnline()) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return;
    }

    const path = `users/${targetUid}/settings/nutritionLibrary`;
    try {
      await setDoc(
        doc(db, 'users', targetUid, 'settings', 'nutritionLibrary'),
        sanitizeForFirestore({
          library,
          userId: targetUid,
          updatedAt: new Date().toISOString(),
        })
      );
      storage.removePendingOperation(queuedOp.id);
    } catch (error) {
      storage.markPendingOperationAttempt(queuedOp.id);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  /**
   * Executa uma operação individual da fila pendente no Firestore.
   */
  private async executeQueuedOperation(
    op: PendingSyncOperation,
    targetUid: string
  ): Promise<void> {
    switch (op.type) {
      case 'UPSERT_CLIENT': {
        const client = op.payload as Client;
        const resolvedUid = client.trainerUid || targetUid;
        await this.writeClientToFirestore(resolvedUid, client, op.previousEmail);
        break;
      }
      case 'DELETE_CLIENT': {
        const clientId = op.entityId;
        await deleteDoc(doc(db, 'users', targetUid, 'clients', clientId));
        if (op.clientEmail) {
          const emailKey = normalizeStudentEmailKey(op.clientEmail);
          if (emailKey) {
            await deleteDoc(doc(db, 'studentAccounts', emailKey)).catch(() => {});
          }
        }
        break;
      }
      case 'UPSERT_WORKOUT': {
        const workout = op.payload as WorkoutProgram;
        await setDoc(
          doc(db, 'users', targetUid, 'workouts', workout.id),
          sanitizeForFirestore({
            ...workout,
            userId: targetUid,
            updatedAt: new Date().toISOString(),
          })
        );
        this.recordPayloadHash(`users/${targetUid}/workouts/${workout.id}`, workout);
        break;
      }
      case 'DELETE_WORKOUT': {
        await deleteDoc(doc(db, 'users', targetUid, 'workouts', op.entityId));
        this.lastWrittenPayloadHashes.delete(`users/${targetUid}/workouts/${op.entityId}`);
        break;
      }
      case 'UPSERT_CALENDAR_EVENT': {
        const event = op.payload as CalendarEvent;
        await setDoc(
          doc(db, 'users', targetUid, 'calendar', event.id),
          sanitizeForFirestore({
            ...event,
            userId: targetUid,
            updatedAt: new Date().toISOString(),
          })
        );
        this.recordPayloadHash(`users/${targetUid}/calendar/${event.id}`, event);
        break;
      }
      case 'DELETE_CALENDAR_EVENT': {
        await deleteDoc(doc(db, 'users', targetUid, 'calendar', op.entityId));
        this.lastWrittenPayloadHashes.delete(`users/${targetUid}/calendar/${op.entityId}`);
        break;
      }
      case 'UPSERT_COMPLETED_WORKOUT': {
        const record = op.payload as CompletedWorkoutRecord;
        await setDoc(
          doc(db, 'users', targetUid, 'completedWorkouts', record.id),
          sanitizeForFirestore({
            ...record,
            userId: targetUid,
          })
        );
        this.recordPayloadHash(`users/${targetUid}/completedWorkouts/${record.id}`, record);
        break;
      }
      case 'DELETE_COMPLETED_WORKOUT': {
        await deleteDoc(doc(db, 'users', targetUid, 'completedWorkouts', op.entityId));
        this.lastWrittenPayloadHashes.delete(`users/${targetUid}/completedWorkouts/${op.entityId}`);
        break;
      }
      case 'UPSERT_ACTIVE_SESSION': {
        const session = (op.payload as ActiveWorkoutSession | null) ?? null;
        await setDoc(
          doc(db, 'users', targetUid, 'settings', 'activeSession'),
          sanitizeForFirestore({
            session,
            userId: targetUid,
            updatedAt: new Date().toISOString(),
          })
        );
        this.recordPayloadHash(`users/${targetUid}/settings/activeSession`, session);
        break;
      }
      case 'UPSERT_EXERCISE_SNAPSHOT': {
        const snapshot = op.payload as ExerciseFinishedSnapshot;
        await setDoc(
          doc(db, 'users', targetUid, 'exerciseSnapshots', snapshot.id),
          sanitizeForFirestore({
            ...snapshot,
            userId: targetUid,
          })
        );
        break;
      }
      case 'UPSERT_CUSTOM_EXERCISE': {
        const exercise = op.payload as DatabaseExercise;
        await setDoc(
          doc(db, 'users', targetUid, 'customExercises', exercise.id),
          sanitizeForFirestore({
            ...exercise,
            userId: targetUid,
          })
        );
        break;
      }
      case 'DELETE_CUSTOM_EXERCISE': {
        await deleteDoc(doc(db, 'users', targetUid, 'customExercises', op.entityId));
        break;
      }
      case 'UPSERT_DIET_PLAN': {
        const plan = op.payload as ClientDietPlan;
        await setDoc(
          doc(db, 'users', targetUid, 'dietPlans', plan.id),
          sanitizeForFirestore({
            ...plan,
            userId: targetUid,
            updatedAt: new Date().toISOString(),
          })
        );
        this.recordPayloadHash(`users/${targetUid}/dietPlans/${plan.id}`, plan);
        break;
      }
      case 'DELETE_DIET_PLAN': {
        await deleteDoc(doc(db, 'users', targetUid, 'dietPlans', op.entityId));
        this.lastWrittenPayloadHashes.delete(`users/${targetUid}/dietPlans/${op.entityId}`);
        break;
      }
      case 'UPSERT_PHYSICAL_ASSESSMENT': {
        const assessment = op.payload as PhysicalAssessment;
        await setDoc(
          doc(db, 'users', targetUid, 'physicalAssessments', assessment.id),
          sanitizeForFirestore({
            ...assessment,
            userId: targetUid,
            updatedAt: new Date().toISOString(),
          })
        );
        this.recordPayloadHash(`users/${targetUid}/physicalAssessments/${assessment.id}`, assessment);
        break;
      }
      case 'DELETE_PHYSICAL_ASSESSMENT': {
        await deleteDoc(doc(db, 'users', targetUid, 'physicalAssessments', op.entityId));
        this.lastWrittenPayloadHashes.delete(`users/${targetUid}/physicalAssessments/${op.entityId}`);
        break;
      }
      case 'UPSERT_AEROBIC_PLAN': {
        const plan = op.payload as AerobicPlan;
        await setDoc(
          doc(db, 'users', targetUid, 'aerobicPlans', plan.id),
          sanitizeForFirestore({
            ...plan,
            userId: targetUid,
            updatedAt: new Date().toISOString(),
          })
        );
        this.recordPayloadHash(`users/${targetUid}/aerobicPlans/${plan.id}`, plan);
        break;
      }
      case 'DELETE_AEROBIC_PLAN': {
        await deleteDoc(doc(db, 'users', targetUid, 'aerobicPlans', op.entityId));
        this.lastWrittenPayloadHashes.delete(`users/${targetUid}/aerobicPlans/${op.entityId}`);
        break;
      }
      case 'UPSERT_AEROBIC_LOG': {
        const log = op.payload as AerobicSessionLog;
        await setDoc(
          doc(db, 'users', targetUid, 'aerobicLogs', log.id),
          sanitizeForFirestore({
            ...log,
            userId: targetUid,
            updatedAt: new Date().toISOString(),
          })
        );
        this.recordPayloadHash(`users/${targetUid}/aerobicLogs/${log.id}`, log);
        break;
      }
      case 'DELETE_AEROBIC_LOG': {
        await deleteDoc(doc(db, 'users', targetUid, 'aerobicLogs', op.entityId));
        this.lastWrittenPayloadHashes.delete(`users/${targetUid}/aerobicLogs/${op.entityId}`);
        break;
      }
      case 'UPSERT_TRAINER_PROFILE': {
        const profile = op.payload as TrainerProfile;
        await setDoc(
          doc(db, 'users', targetUid, 'settings', 'trainerProfile'),
          sanitizeForFirestore({
            profile,
            userId: targetUid,
            updatedAt: new Date().toISOString(),
          })
        );
        break;
      }
      case 'UPSERT_NUTRITION_LIBRARY': {
        const library = op.payload as NutritionProfessionalLibrary;
        await setDoc(
          doc(db, 'users', targetUid, 'settings', 'nutritionLibrary'),
          sanitizeForFirestore({
            library,
            userId: targetUid,
            updatedAt: new Date().toISOString(),
          })
        );
        break;
      }
    }
  }

  /**
   * Processa e sincroniza todas as operações pendentes da fila offline com o Firestore.
   */
  public async processPendingQueue(
    userId?: string
  ): Promise<{ processed: number; remaining: number }> {
    const studentSession = storage.getStudentSession();
    const targetUid =
      userId ||
      this.currentUserId ||
      (studentSession?.trainerUid && studentSession.trainerUid !== 'local-trainer'
        ? studentSession.trainerUid
        : auth.currentUser?.uid);

    const initialQueue = storage.getPendingOperations();
    if (!targetUid || !this.isNetworkOnline() || initialQueue.length === 0) {
      return { processed: 0, remaining: initialQueue.length };
    }

    if (this.isProcessingQueue) {
      return { processed: 0, remaining: initialQueue.length };
    }

    this.isProcessingQueue = true;
    this.currentCallbacks?.onSyncStatusChange?.('syncing');
    let processedCount = 0;

    try {
      for (const op of initialQueue) {
        if (!this.isNetworkOnline() || isFirestoreQuotaExhausted) break;
        // Skip operations that have already failed repeatedly to avoid infinite write loops
        if ((op.retryCount || 0) >= 3) {
          storage.removePendingOperation(op.id);
          continue;
        }
        try {
          await this.executeQueuedOperation(op, targetUid);
          storage.removePendingOperation(op.id);
          processedCount++;
        } catch (err) {
          if (isQuotaExhaustedError(err)) {
            handleFirestoreError(err, OperationType.WRITE, `queue/${op.type}/${op.entityId}`);
            break;
          }
          storage.markPendingOperationAttempt(op.id);
          console.warn(`Error flushing queued op ${op.type} (${op.entityId}):`, err);
        }
      }

      const remaining = storage.getPendingOperations().length;
      if (remaining === 0 && !isFirestoreQuotaExhausted) {
        this.lastSyncTimestamp = Date.now();
        this.currentCallbacks?.onSyncStatusChange?.('synced');
        if (typeof window !== 'undefined' && processedCount > 0) {
          window.dispatchEvent(
            new CustomEvent('ironcoach:data-synced', {
              detail: {
                timestamp: new Date().toISOString(),
                userId: targetUid,
                flushedCount: processedCount,
              },
            })
          );
        }
      } else {
        this.currentCallbacks?.onSyncStatusChange?.('offline');
      }

      return { processed: processedCount, remaining };
    } finally {
      this.isProcessingQueue = false;
    }
  }

  public getLastSyncTimestamp(): number {
    return this.lastSyncTimestamp;
  }

  public isSyncing(): boolean {
    return this.isSyncingNow || this.isProcessingQueue;
  }

  /**
   * Força a sincronização imediata de todos os dados com o Firestore:
   * 1. Esvazia a fila de operações offline pendentes (queue)
   * 2. Recarrega e mescla treinos, clientes, agenda e histórico de exercícios com PSE sem regravar documentos já existentes.
   */
  public async forceSync(userId?: string): Promise<{ success: boolean; error?: string; count?: number }> {
    const studentSession = storage.getStudentSession();
    const targetUid =
      userId ||
      this.currentUserId ||
      (studentSession?.trainerUid && studentSession.trainerUid !== 'local-trainer'
        ? studentSession.trainerUid
        : auth.currentUser?.uid);
    if (!targetUid) {
      return { success: false, error: 'Usuário não autenticado' };
    }

    if (!this.isNetworkOnline() || isFirestoreQuotaExhausted) {
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return {
        success: false,
        error: isFirestoreQuotaExhausted
          ? 'Cota diária gratuita do Firestore atingida. Dados seguros localmente.'
          : 'Sem conexão com a internet',
      };
    }

    if (this.isSyncingNow) {
      return { success: true };
    }

    this.isSyncingNow = true;
    this.currentCallbacks?.onSyncStatusChange?.('syncing');

    try {
      // 0. Primeiro processar toda a fila de operações offline pendentes
      if (storage.getPendingOperations().length > 0) {
        await this.processPendingQueue(targetUid);
      }

      if (isFirestoreQuotaExhausted) {
        this.currentCallbacks?.onSyncStatusChange?.('offline');
        return {
          success: false,
          error: 'Cota diária gratuita do Firestore atingida. Dados seguros localmente.',
        };
      }

      const studentFilterId = studentSession?.clientId || null;

      // 1. Forçar busca e mesclagem do histórico completo de treinos concluídos com PSE
      const completedRef = collection(db, 'users', targetUid, 'completedWorkouts');
      const completedSnap = await getDocs(
        studentFilterId ? query(completedRef, where('clientId', '==', studentFilterId)) : completedRef
      );
      const completedList: CompletedWorkoutRecord[] = [];
      completedSnap.forEach((docSnap) => {
        const data = docSnap.data() as CompletedWorkoutRecord;
        if (studentFilterId && data.clientId !== studentFilterId) return;
        completedList.push(data);
      });
      const mergedCompleted = storage.mergeCompletedWorkouts(completedList);
      this.currentCallbacks?.onCompletedWorkoutsChange?.(mergedCompleted);

      // 2. Forçar busca de snapshots de exercícios ("Concluir e Recolher" com PSE)
      const snapshotsRef = collection(db, 'users', targetUid, 'exerciseSnapshots');
      const snapshotsSnap = await getDocs(
        studentFilterId ? query(snapshotsRef, where('clientId', '==', studentFilterId)) : snapshotsRef
      );
      if (!snapshotsSnap.empty) {
        const snapList: ExerciseFinishedSnapshot[] = [];
        snapshotsSnap.forEach((docSnap) => {
          const data = docSnap.data() as ExerciseFinishedSnapshot;
          if (studentFilterId && data.clientId !== studentFilterId) return;
          snapList.push(data);
        });
        storage.mergeExerciseSnapshots(snapList);
        this.currentCallbacks?.onExerciseSnapshotsChange?.(snapList);
      }

      // 3. Forçar busca e mesclagem de alunos (aluno busca apenas seu próprio doc)
      if (studentFilterId) {
        const ownClientSnap = await getDoc(doc(db, 'users', targetUid, 'clients', studentFilterId));
        if (ownClientSnap.exists()) {
          const mergedClients = storage.mergeClients([ownClientSnap.data() as Client]);
          this.currentCallbacks?.onClientsChange?.(mergedClients);
        }
      } else {
        const clientsRef = collection(db, 'users', targetUid, 'clients');
        const clientsSnap = await getDocs(clientsRef);
        if (!clientsSnap.empty) {
          this.hasReceivedClientsFromCloud.add(targetUid);
          const clientsList: Client[] = [];
          clientsSnap.forEach((docSnap) => {
            clientsList.push(docSnap.data() as Client);
          });
          const mergedClients = storage.mergeClients(clientsList);
          this.currentCallbacks?.onClientsChange?.(mergedClients);
        } else if (this.hasReceivedClientsFromCloud.has(targetUid)) {
          const mergedClients = storage.mergeClients([]);
          this.currentCallbacks?.onClientsChange?.(mergedClients);
        }
      }

      // 4. Forçar busca e mesclagem de fichas de treino
      const workoutsRef = collection(db, 'users', targetUid, 'workouts');
      const workoutsSnap = await getDocs(
        studentFilterId ? query(workoutsRef, where('clientId', '==', studentFilterId)) : workoutsRef
      );
      const workoutsList: WorkoutProgram[] = [];
      workoutsSnap.forEach((docSnap) => {
        const data = docSnap.data() as WorkoutProgram;
        if (studentFilterId && data.clientId !== studentFilterId) return;
        workoutsList.push(data);
      });
      const mergedWorkouts = storage.mergeWorkouts(workoutsList);
      this.currentCallbacks?.onWorkoutsChange?.(mergedWorkouts);

      // 5. Forçar busca e mesclagem da agenda
      const calendarRef = collection(db, 'users', targetUid, 'calendar');
      const calendarSnap = await getDocs(
        studentFilterId ? query(calendarRef, where('clientId', '==', studentFilterId)) : calendarRef
      );
      const calendarList: CalendarEvent[] = [];
      calendarSnap.forEach((docSnap) => {
        const data = docSnap.data() as CalendarEvent;
        if (studentFilterId && data.clientId !== studentFilterId) return;
        calendarList.push(data);
      });
      const mergedCalendar = storage.mergeCalendarEvents(calendarList);
      this.currentCallbacks?.onCalendarChange?.(mergedCalendar);

      // 6. Forçar busca da sessão ativa (somente leitura para evitar gravações redundantes no forceSync)
      const localActiveSession = storage.getActiveSession();
      const hasLocalStarted = Boolean(localActiveSession && localActiveSession.isStarted);
      const sessionDocRef = doc(db, 'users', targetUid, 'settings', 'activeSession');
      const sessionSnap = await getDoc(sessionDocRef);
      if (sessionSnap.exists()) {
        const data = sessionSnap.data();
        const cloudSession = (data?.session as ActiveWorkoutSession | null) ?? null;
        const belongsToStudent =
          !studentFilterId || !cloudSession || !cloudSession.clientId || cloudSession.clientId === studentFilterId;
        const protectStudentLocal =
          Boolean(
            studentFilterId &&
              (!cloudSession || !cloudSession.clientId) &&
              localActiveSession &&
              localActiveSession.clientId === studentFilterId
          );
        if (
          belongsToStudent &&
          !protectStudentLocal &&
          !hasLocalStarted &&
          !(cloudSession && Date.now() - this.lastSessionClearedAt < 5000)
        ) {
          storage.saveActiveSession(cloudSession);
          this.currentCallbacks?.onActiveSessionChange?.(cloudSession);
        }
      }

      // 7. Forçar busca do banco de exercícios customizados
      const exercisesRef = collection(db, 'users', targetUid, 'customExercises');
      const exercisesSnap = await getDocs(exercisesRef);
      if (!exercisesSnap.empty) {
        const exercisesList: DatabaseExercise[] = [];
        exercisesSnap.forEach((docSnap) => {
          const data = docSnap.data() as DatabaseExercise;
          if (data && (data.isCustom || data.isModified)) {
            exercisesList.push(data);
          }
        });
        const mergedExercises = storage.mergeCloudExercises(exercisesList);
        this.currentCallbacks?.onExerciseDbChange?.(mergedExercises);
      }

      // 8. Forçar busca e mesclagem de planos alimentares (dietPlans)
      const dietPlansRef = collection(db, 'users', targetUid, 'dietPlans');
      const dietPlansSnap = await getDocs(
        studentFilterId ? query(dietPlansRef, where('clientId', '==', studentFilterId)) : dietPlansRef
      );
      const dietPlansList: ClientDietPlan[] = [];
      dietPlansSnap.forEach((docSnap) => {
        const data = docSnap.data() as ClientDietPlan;
        if (studentFilterId && data.clientId !== studentFilterId) return;
        this.recordPayloadHash(`users/${targetUid}/dietPlans/${data.id}`, data);
        dietPlansList.push(data);
      });
      storage.mergeDietPlans(dietPlansList);

      // 9. Forçar busca e mesclagem de avaliações físicas (physicalAssessments)
      const assessmentsRef = collection(db, 'users', targetUid, 'physicalAssessments');
      const assessmentsSnap = await getDocs(
        studentFilterId ? query(assessmentsRef, where('clientId', '==', studentFilterId)) : assessmentsRef
      );
      const assessmentsList: PhysicalAssessment[] = [];
      assessmentsSnap.forEach((docSnap) => {
        const data = docSnap.data() as PhysicalAssessment;
        if (studentFilterId && data.clientId !== studentFilterId) return;
        this.recordPayloadHash(`users/${targetUid}/physicalAssessments/${data.id}`, data);
        assessmentsList.push(data);
      });
      storage.mergePhysicalAssessments(assessmentsList);

      // 9b. Forçar busca e mesclagem de planos aeróbicos (aerobicPlans)
      const aerobicPlansRef = collection(db, 'users', targetUid, 'aerobicPlans');
      const aerobicPlansSnap = await getDocs(
        studentFilterId ? query(aerobicPlansRef, where('clientId', '==', studentFilterId)) : aerobicPlansRef
      );
      const aerobicPlansList: AerobicPlan[] = [];
      aerobicPlansSnap.forEach((docSnap) => {
        const data = docSnap.data() as AerobicPlan;
        if (studentFilterId && data.clientId !== studentFilterId) return;
        this.recordPayloadHash(`users/${targetUid}/aerobicPlans/${data.id}`, data);
        aerobicPlansList.push(data);
      });
      storage.mergeAerobicPlans(aerobicPlansList);

      // 9c. Forçar busca e mesclagem de registros aeróbicos (aerobicLogs)
      const aerobicLogsRef = collection(db, 'users', targetUid, 'aerobicLogs');
      const aerobicLogsSnap = await getDocs(
        studentFilterId ? query(aerobicLogsRef, where('clientId', '==', studentFilterId)) : aerobicLogsRef
      );
      const aerobicLogsList: AerobicSessionLog[] = [];
      aerobicLogsSnap.forEach((docSnap) => {
        const data = docSnap.data() as AerobicSessionLog;
        if (studentFilterId && data.clientId !== studentFilterId) return;
        this.recordPayloadHash(`users/${targetUid}/aerobicLogs/${data.id}`, data);
        aerobicLogsList.push(data);
      });
      const mergedAerobicLogs = storage.mergeAerobicLogs(aerobicLogsList);
      this.currentCallbacks?.onAerobicLogsChange?.(mergedAerobicLogs);

      // 10. Forçar busca da biblioteca nutricional (settings/nutritionLibrary)
      const nutLibRef = doc(db, 'users', targetUid, 'settings', 'nutritionLibrary');
      const nutLibSnap = await getDoc(nutLibRef);
      if (nutLibSnap.exists()) {
        const libData = nutLibSnap.data()?.library as NutritionProfessionalLibrary | undefined;
        if (libData) {
          storage.saveNutritionLibrary(libData);
        }
      }

      this.lastSyncTimestamp = Date.now();
      this.currentCallbacks?.onSyncStatusChange?.('synced');

      // Disparar evento global para todos os componentes reagirem à atualização
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('ironcoach:data-synced', {
            detail: { timestamp: new Date().toISOString(), userId: targetUid },
          })
        );
      }

      return { success: true, count: mergedCompleted.length };
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${targetUid}/forceSync`);
      this.currentCallbacks?.onSyncStatusChange?.('offline');
      return { success: false, error: String(err) };
    } finally {
      this.isSyncingNow = false;
    }
  }
}

export const cloudSync = new FirestoreSyncService();
