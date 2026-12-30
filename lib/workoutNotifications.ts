import { AerobicSessionLog, Client, CompletedWorkoutRecord } from '@/types';

export type CompletionNotificationKind = 'musculacao' | 'aerobico';

export interface CompletionNotificationItem {
  id: string; // 'strength:<id>' | 'aerobic:<id>'
  kind: CompletionNotificationKind;
  clientId: string;
  clientName: string;
  workoutTitle: string;
  timestampMs: number;
  timeLabel: string; // HH:mm (local)
  dateLabel: string; // 'Hoje' | 'Ontem' | 'DD/MM'
  isRead: boolean;
}

export interface CompletionNotificationReadState {
  readIds: string[];
  allReadBeforeMs: number;
}

const STORAGE_PREFIX = 'ironcoach_completion_notifications_read_v1';
const MAX_READ_IDS = 250;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatLocalTimeHHMM(timestampMs: number): string {
  const dt = new Date(timestampMs);
  if (Number.isNaN(dt.getTime())) return '--:--';
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
}

export function formatLocalDayLabel(timestampMs: number, nowMs = Date.now()): string {
  const dt = new Date(timestampMs);
  if (Number.isNaN(dt.getTime())) return '';
  const now = new Date(nowMs);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfItem = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfItem) / 86_400_000);

  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Ontem';
  return `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}`;
}

function parseBrDateAndTime(dateBr?: string, timeHHMM?: string): number | null {
  if (!dateBr) return null;
  const parts = dateBr.trim().split('/');
  if (parts.length !== 3) return null;
  const day = Number(parts[0]);
  const month = Number(parts[1]);
  const year = Number(parts[2]);
  if (!day || !month || !year) return null;

  let hour = 12;
  let minute = 0;
  if (timeHHMM && /^\d{1,2}:\d{2}/.test(timeHHMM.trim())) {
    const [h, m] = timeHHMM.trim().split(':').map(Number);
    if (!Number.isNaN(h) && !Number.isNaN(m)) {
      hour = h;
      minute = m;
    }
  }
  const dt = new Date(year, month - 1, day, hour, minute, 0, 0);
  const ms = dt.getTime();
  return Number.isNaN(ms) ? null : ms;
}

function resolveStrengthTimestamp(rec: CompletedWorkoutRecord): {
  timestampMs: number;
  timeLabel: string;
} {
  const parsedIso = rec.completedAt ? Date.parse(rec.completedAt) : NaN;
  if (!Number.isNaN(parsedIso)) {
    const timeLabel =
      rec.time && /^\d{1,2}:\d{2}/.test(rec.time.trim())
        ? rec.time.trim().slice(0, 5)
        : formatLocalTimeHHMM(parsedIso);
    return { timestampMs: parsedIso, timeLabel };
  }

  const fromBr = parseBrDateAndTime(rec.date, rec.time);
  if (fromBr !== null) {
    return {
      timestampMs: fromBr,
      timeLabel:
        rec.time && /^\d{1,2}:\d{2}/.test(rec.time.trim())
          ? rec.time.trim().slice(0, 5)
          : formatLocalTimeHHMM(fromBr),
    };
  }

  return { timestampMs: 0, timeLabel: rec.time?.trim().slice(0, 5) || '--:--' };
}

function resolveAerobicTimestamp(log: AerobicSessionLog): number {
  const candidates = [log.completedAt, log.createdAt, log.updatedAt];
  for (const raw of candidates) {
    if (!raw) continue;
    const ms = Date.parse(raw);
    if (!Number.isNaN(ms)) return ms;
  }
  if (log.date && /^\d{4}-\d{2}-\d{2}/.test(log.date)) {
    const [y, m, d] = log.date.slice(0, 10).split('-').map(Number);
    const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
    if (!Number.isNaN(dt.getTime())) return dt.getTime();
  }
  return 0;
}

function getStorageKey(scopeKey: string): string {
  return `${STORAGE_PREFIX}_${scopeKey || 'local'}`;
}

export function loadNotificationReadState(scopeKey: string): CompletionNotificationReadState {
  if (typeof window === 'undefined') {
    return { readIds: [], allReadBeforeMs: 0 };
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(scopeKey));
    if (!raw) return { readIds: [], allReadBeforeMs: 0 };
    const parsed = JSON.parse(raw) as Partial<CompletionNotificationReadState>;
    return {
      readIds: Array.isArray(parsed.readIds)
        ? parsed.readIds.filter((id): id is string => typeof id === 'string')
        : [],
      allReadBeforeMs:
        typeof parsed.allReadBeforeMs === 'number' && !Number.isNaN(parsed.allReadBeforeMs)
          ? parsed.allReadBeforeMs
          : 0,
    };
  } catch {
    return { readIds: [], allReadBeforeMs: 0 };
  }
}

export function saveNotificationReadState(
  scopeKey: string,
  state: CompletionNotificationReadState
): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed: CompletionNotificationReadState = {
      readIds: state.readIds.slice(-MAX_READ_IDS),
      allReadBeforeMs: state.allReadBeforeMs || 0,
    };
    window.localStorage.setItem(getStorageKey(scopeKey), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildCompletionNotifications(
  completedWorkouts: CompletedWorkoutRecord[],
  aerobicLogs: AerobicSessionLog[],
  clients: Client[],
  readState: CompletionNotificationReadState,
  limit = 50,
  nowMs = Date.now()
): CompletionNotificationItem[] {
  const clientNameById = new Map<string, string>();
  clients.forEach((c) => {
    if (c.id && c.name) {
      clientNameById.set(c.id, c.name.trim());
    }
  });

  const readIdSet = new Set(readState.readIds);
  const watermark = readState.allReadBeforeMs || 0;

  const isItemRead = (id: string, timestampMs: number) =>
    readIdSet.has(id) || (watermark > 0 && timestampMs > 0 && timestampMs <= watermark);

  const items: CompletionNotificationItem[] = [];

  completedWorkouts.forEach((rec) => {
    if (!rec?.id) return;
    const id = `strength:${rec.id}`;
    const { timestampMs, timeLabel } = resolveStrengthTimestamp(rec);
    const clientName =
      clientNameById.get(rec.clientId) || rec.clientName?.trim() || 'Aluno';
    const workoutTitle =
      rec.splitName?.trim() || rec.programName?.trim() || 'Treino finalizado';

    items.push({
      id,
      kind: 'musculacao',
      clientId: rec.clientId,
      clientName,
      workoutTitle,
      timestampMs,
      timeLabel,
      dateLabel: formatLocalDayLabel(timestampMs, nowMs),
      isRead: isItemRead(id, timestampMs),
    });
  });

  aerobicLogs.forEach((log) => {
    if (!log?.id) return;
    const id = `aerobic:${log.id}`;
    const timestampMs = resolveAerobicTimestamp(log);
    const clientName = clientNameById.get(log.clientId) || 'Aluno';
    const workoutTitle = log.sessionTitle?.trim() || 'Treino aeróbico';

    items.push({
      id,
      kind: 'aerobico',
      clientId: log.clientId,
      clientName,
      workoutTitle,
      timestampMs,
      timeLabel: formatLocalTimeHHMM(timestampMs),
      dateLabel: formatLocalDayLabel(timestampMs, nowMs),
      isRead: isItemRead(id, timestampMs),
    });
  });

  items.sort((a, b) => b.timestampMs - a.timestampMs);
  return items.slice(0, limit);
}
