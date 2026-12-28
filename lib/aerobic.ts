import {
  AerobicIntensityTarget,
  AerobicMethod,
  AerobicModality,
  AerobicPlan,
  AerobicSession,
  AerobicSessionLog,
  Client,
  FartlekSegment,
  HeartRateZone,
  HrFormulaType,
} from '@/types';
import { getLocalDateIso } from '@/lib/utils';

export const AEROBIC_METHODS: Array<{
  id: AerobicMethod;
  label: string;
  shortLabel: string;
  description: string;
  accentText: string;
  accentSurface: string;
  barColor: string;
}> = [
  {
    id: 'continuo',
    label: 'Contínuo (LISS / MISS)',
    shortLabel: 'Contínuo',
    description: 'Esforço estável de baixa ou moderada intensidade sem pausas.',
    accentText: 'text-cyan-400',
    accentSurface: 'bg-cyan-500/15',
    barColor: 'bg-cyan-500',
  },
  {
    id: 'hiit',
    label: 'HIIT (Intervalado)',
    shortLabel: 'HIIT',
    description: 'Alternância entre tiros de alta intensidade e recuperação.',
    accentText: 'text-amber-400',
    accentSurface: 'bg-amber-500/15',
    barColor: 'bg-amber-500',
  },
  {
    id: 'fartlek',
    label: 'Fartlek (Jogo de Ritmos)',
    shortLabel: 'Fartlek',
    description: 'Blocos contínuos com variações planejadas de ritmo e inclinação.',
    accentText: 'text-emerald-400',
    accentSurface: 'bg-emerald-500/15',
    barColor: 'bg-emerald-500',
  },
];

export const AEROBIC_MODALITIES: Array<{
  id: AerobicModality;
  label: string;
}> = [
  { id: 'esteira', label: 'Esteira' },
  { id: 'bike', label: 'Bike / Ergométrica' },
  { id: 'eliptico', label: 'Elíptico' },
  { id: 'escada', label: 'Escada (Stair)' },
  { id: 'remo', label: 'Remo' },
  { id: 'corrida', label: 'Corrida de Rua' },
  { id: 'caminhada', label: 'Caminhada' },
  { id: 'corda', label: 'Pular Corda' },
  { id: 'natacao', label: 'Natação' },
  { id: 'outro', label: 'Outro' },
];

export const WEEK_DAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

export interface HeartRateZoneMeta {
  zone: HeartRateZone;
  label: string;
  shortLabel: string;
  minPct: number;
  maxPct: number;
  cue: string;
  textClass: string;
  barClass: string;
}

export const HEART_RATE_ZONES: HeartRateZoneMeta[] = [
  {
    zone: 'Z1',
    label: 'Z1 · Recuperação',
    shortLabel: 'Z1 (50–60%)',
    minPct: 0.5,
    maxPct: 0.6,
    cue: 'Bem leve, conversa tranquila',
    textClass: 'text-slate-300',
    barClass: 'bg-slate-400',
  },
  {
    zone: 'Z2',
    label: 'Z2 · Base Aeróbica (LISS)',
    shortLabel: 'Z2 (60–70%)',
    minPct: 0.6,
    maxPct: 0.7,
    cue: 'Leve a moderado, oxidação lipídica',
    textClass: 'text-cyan-400',
    barClass: 'bg-cyan-500',
  },
  {
    zone: 'Z3',
    label: 'Z3 · Aeróbico Moderado (MISS)',
    shortLabel: 'Z3 (70–80%)',
    minPct: 0.7,
    maxPct: 0.8,
    cue: 'Ritmo sustentado, frases curtas',
    textClass: 'text-emerald-400',
    barClass: 'bg-emerald-500',
  },
  {
    zone: 'Z4',
    label: 'Z4 · Limiar Anaeróbico',
    shortLabel: 'Z4 (80–90%)',
    minPct: 0.8,
    maxPct: 0.9,
    cue: 'Forte e exigente, respiração ofegante',
    textClass: 'text-amber-400',
    barClass: 'bg-amber-500',
  },
  {
    zone: 'Z5',
    label: 'Z5 · Potência Máxima (VO2)',
    shortLabel: 'Z5 (90–100%)',
    minPct: 0.9,
    maxPct: 1.0,
    cue: 'Esforço máximo em tiros curtos',
    textClass: 'text-rose-400',
    barClass: 'bg-rose-500',
  },
];

export interface CalculatedHrZone extends HeartRateZoneMeta {
  minBpm: number;
  maxBpm: number;
}

export function getMethodMeta(method: AerobicMethod) {
  return AEROBIC_METHODS.find((m) => m.id === method) || AEROBIC_METHODS[0];
}

export function getModalityLabel(modality: AerobicModality): string {
  return AEROBIC_MODALITIES.find((m) => m.id === modality)?.label || 'Outro';
}

export function getZoneMeta(zone: HeartRateZone): HeartRateZoneMeta {
  return HEART_RATE_ZONES.find((z) => z.zone === zone) || HEART_RATE_ZONES[1];
}

export function parseBirthDateToAge(birthDate?: string): number | null {
  if (!birthDate) return null;
  const trimmed = birthDate.trim();
  let day = 0;
  let month = 0;
  let year = 0;

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
    const parts = trimmed.split('/').map(Number);
    day = parts[0];
    month = parts[1];
    year = parts[2];
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parts = trimmed.split('-').map(Number);
    year = parts[0];
    month = parts[1];
    day = parts[2];
  } else {
    return null;
  }

  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const today = new Date();
  let age = today.getFullYear() - year;
  const monthDiff = today.getMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
    age -= 1;
  }
  return age >= 5 && age <= 120 ? age : null;
}

export function calculateMaxHr(
  ageYears: number | null,
  formula: HrFormulaType,
  manualOverride?: number
): number {
  if (formula === 'manual' && typeof manualOverride === 'number' && manualOverride >= 100 && manualOverride <= 230) {
    return Math.round(manualOverride);
  }
  const safeAge = ageYears !== null && ageYears >= 5 && ageYears <= 120 ? ageYears : 30;
  if (formula === '220-age') {
    return Math.max(120, Math.min(220, Math.round(220 - safeAge)));
  }
  // Tanaka (2001): 208 - 0.7 * idade
  return Math.max(120, Math.min(220, Math.round(208 - 0.7 * safeAge)));
}

export function getHeartRateZones(maxHr: number): CalculatedHrZone[] {
  return HEART_RATE_ZONES.map((z) => ({
    ...z,
    minBpm: Math.round(maxHr * z.minPct),
    maxBpm: Math.round(maxHr * z.maxPct),
  }));
}

export function getZoneBpmRange(zone: HeartRateZone, maxHr: number): string {
  const z = getZoneMeta(zone);
  const minBpm = Math.round(maxHr * z.minPct);
  const maxBpm = Math.round(maxHr * z.maxPct);
  return `${minBpm}–${maxBpm} bpm`;
}

export function calculateSessionTotalMinutes(session: Partial<AerobicSession>): number {
  const warmup = Math.max(0, Number(session.warmupMinutes) || 0);
  const cooldown = Math.max(0, Number(session.cooldownMinutes) || 0);

  if (session.method === 'continuo') {
    const main = Math.max(0, Number(session.continuousDurationMinutes) || 0);
    return roundOneDecimal(warmup + main + cooldown);
  }

  if (session.method === 'hiit') {
    const rounds = Math.max(0, Math.floor(Number(session.rounds) || 0));
    const workSec = Math.max(0, Number(session.workDurationSeconds) || 0);
    const restSec = Math.max(0, Number(session.restDurationSeconds) || 0);
    const hiitMinutes = (rounds * (workSec + restSec)) / 60;
    return roundOneDecimal(warmup + hiitMinutes + cooldown);
  }

  if (session.method === 'fartlek') {
    const segSum = (session.segments || []).reduce(
      (acc, seg) => acc + Math.max(0, Number(seg.durationMinutes) || 0),
      0
    );
    return roundOneDecimal(warmup + segSum + cooldown);
  }

  return roundOneDecimal(warmup + cooldown);
}

function roundOneDecimal(val: number): number {
  return Math.round(val * 10) / 10;
}

export function calculatePlanWeeklyMinutes(plan: AerobicPlan | null): number {
  if (!plan || !Array.isArray(plan.sessions)) return 0;
  const total = plan.sessions.reduce((acc, session) => {
    const daysCount = Math.max(1, session.weekDays?.length || 1);
    const sessionMins =
      session.totalEstimatedMinutes > 0
        ? session.totalEstimatedMinutes
        : calculateSessionTotalMinutes(session);
    return acc + sessionMins * daysCount;
  }, 0);
  return Math.round(total);
}

export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Number(minutes) || 0);
  if (safe < 60) {
    const formatted = Number.isInteger(safe) ? safe.toString() : safe.toFixed(1).replace('.', ',');
    return `${formatted} min`;
  }
  const whole = Math.round(safe);
  const hours = Math.floor(whole / 60);
  const rem = whole % 60;
  if (rem === 0) return `${hours}h`;
  return `${hours}h ${String(rem).padStart(2, '0')}min`;
}

export function formatSecondsShort(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe}s`;
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return s === 0 ? `${m}min` : `${m}m${String(s).padStart(2, '0')}s`;
}

export function formatAerobicDateBr(isoDate?: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatWeekDaysLabel(weekDays: number[]): string {
  if (!weekDays || weekDays.length === 0) return 'Livre';
  if (weekDays.length === 7) return 'Todos os dias';
  const sorted = [...new Set(weekDays)].sort((a, b) => a - b);
  return sorted.map((d) => WEEK_DAYS_SHORT[d] || '').filter(Boolean).join(' · ');
}

export function getIntensitySummaryParts(
  intensity?: AerobicIntensityTarget,
  maxHr?: number
): string[] {
  if (!intensity) return [];
  const parts: string[] = [];
  if (intensity.hrZone) {
    parts.push(
      maxHr
        ? `${intensity.hrZone} (${getZoneBpmRange(intensity.hrZone, maxHr)})`
        : intensity.hrZone
    );
  }
  if (typeof intensity.rpe === 'number' && !Number.isNaN(intensity.rpe)) {
    parts.push(`PSE ${intensity.rpe}/10`);
  }
  if (typeof intensity.speedKmh === 'number' && intensity.speedKmh > 0) {
    parts.push(`${String(intensity.speedKmh).replace('.', ',')} km/h`);
  }
  if (intensity.paceMinPerKm?.trim()) {
    parts.push(`Pace ${intensity.paceMinPerKm.trim()} min/km`);
  }
  if (typeof intensity.inclinePercent === 'number' && intensity.inclinePercent > 0) {
    parts.push(`Incl. ${String(intensity.inclinePercent).replace('.', ',')}%`);
  }
  if (intensity.resistanceOrWatts?.trim()) {
    parts.push(intensity.resistanceOrWatts.trim());
  }
  return parts;
}

export function createAerobicId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyAerobicPlan(client: Client): AerobicPlan {
  const now = new Date().toISOString();
  return {
    id: `aerobic-plan-${client.id}`,
    clientId: client.id,
    clientName: client.name,
    title: `Protocolo Aeróbico — ${client.name}`,
    goal: 'Condicionamento e saúde cardiovascular',
    hrFormula: 'tanaka',
    weeklyTargetMinutes: 150,
    generalNotes: '',
    sessions: [],
    createdAt: now,
    updatedAt: now,
  };
}

export interface AerobicQuickTemplate {
  id: string;
  name: string;
  category: string;
  summary: string;
  session: Omit<AerobicSession, 'id' | 'totalEstimatedMinutes'>;
}

export const AEROBIC_QUICK_TEMPLATES: AerobicQuickTemplate[] = [
  {
    id: 'tpl-liss-esteira-35',
    name: 'LISS Esteira Inclinada',
    category: 'Emagrecimento · Base Aeróbica',
    summary: 'Caminhada inclinada contínua em Z2 para baixo impacto articular.',
    session: {
      title: 'LISS Esteira Inclinada (Z2)',
      method: 'continuo',
      modality: 'esteira',
      weekDays: [1, 3, 5],
      warmupMinutes: 3,
      cooldownMinutes: 2,
      continuousDurationMinutes: 30,
      intensity: {
        hrZone: 'Z2',
        rpe: 4,
        speedKmh: 5.5,
        inclinePercent: 6,
      },
      notes: 'Manter respiração controlada e postura ereta, evitando apoiar o peso nas barras.',
    },
  },
  {
    id: 'tpl-miss-bike-30',
    name: 'MISS Bike Moderado',
    category: 'Condicionamento · Intermediário',
    summary: 'Esforço sustentado em Z3 com cadência constante na ergométrica.',
    session: {
      title: 'MISS Bike Ergométrica (Z3)',
      method: 'continuo',
      modality: 'bike',
      weekDays: [2, 4],
      warmupMinutes: 4,
      cooldownMinutes: 3,
      continuousDurationMinutes: 25,
      intensity: {
        hrZone: 'Z3',
        rpe: 6,
        resistanceOrWatts: 'Cadência 80–90 rpm',
      },
      notes: 'Ajustar resistência para sustentar a zona alvo sem perder o ritmo de pedalada.',
    },
  },
  {
    id: 'tpl-hiit-esteira-1x1',
    name: 'HIIT Esteira 10× 1\' / 1\'',
    category: 'VO2 Máx · Alta Intensidade',
    summary: 'Dez tiros intensos de 1 minuto alternados com 1 minuto de recuperação ativa.',
    session: {
      title: 'HIIT Esteira 10× 1\'/1\'',
      method: 'hiit',
      modality: 'esteira',
      weekDays: [2, 5],
      warmupMinutes: 5,
      cooldownMinutes: 5,
      rounds: 10,
      workDurationSeconds: 60,
      restDurationSeconds: 60,
      restType: 'ativa',
      workIntensity: {
        hrZone: 'Z4',
        rpe: 8,
        speedKmh: 12,
        inclinePercent: 1,
      },
      restIntensity: {
        hrZone: 'Z2',
        rpe: 3,
        speedKmh: 5.5,
        inclinePercent: 1,
      },
      notes: 'Aumentar a velocidade nos últimos 3 segundos da recuperação para evitar perda de tempo no tiro.',
    },
  },
  {
    id: 'tpl-hiit-bike-30x30',
    name: 'HIIT Bike Sprint 12× 30s / 30s',
    category: 'Potência · Baixo Impacto',
    summary: 'Tiros curtos e intensos na bike com recuperação controlada.',
    session: {
      title: 'HIIT Bike 12× 30s/30s',
      method: 'hiit',
      modality: 'bike',
      weekDays: [4],
      warmupMinutes: 5,
      cooldownMinutes: 4,
      rounds: 12,
      workDurationSeconds: 30,
      restDurationSeconds: 30,
      restType: 'ativa',
      workIntensity: {
        hrZone: 'Z5',
        rpe: 9,
        resistanceOrWatts: 'Carga alta',
      },
      restIntensity: {
        hrZone: 'Z1',
        rpe: 2,
        resistanceOrWatts: 'Carga leve',
      },
      notes: 'Focar em aceleração forte durante todo o estímulo de 30s.',
    },
  },
  {
    id: 'tpl-fartlek-corrida-30',
    name: 'Fartlek Progressivo 30 min',
    category: 'Resistência · Jogo de Ritmos',
    summary: 'Alternância estruturada entre ritmo confortável, moderado e forte.',
    session: {
      title: 'Fartlek Progressivo',
      method: 'fartlek',
      modality: 'corrida',
      weekDays: [6],
      warmupMinutes: 5,
      cooldownMinutes: 4,
      segments: [
        {
          id: 'seg-1',
          label: 'Ritmo Base',
          durationMinutes: 6,
          intensity: { hrZone: 'Z2', rpe: 4, paceMinPerKm: '6:30' },
        },
        {
          id: 'seg-2',
          label: 'Aceleração Moderada',
          durationMinutes: 4,
          intensity: { hrZone: 'Z3', rpe: 6, paceMinPerKm: '5:45' },
        },
        {
          id: 'seg-3',
          label: 'Estímulo Forte',
          durationMinutes: 3,
          intensity: { hrZone: 'Z4', rpe: 8, paceMinPerKm: '5:05' },
        },
        {
          id: 'seg-4',
          label: 'Soltura Ativa',
          durationMinutes: 3,
          intensity: { hrZone: 'Z2', rpe: 4, paceMinPerKm: '6:40' },
        },
        {
          id: 'seg-5',
          label: 'Fechamento Forte',
          durationMinutes: 5,
          intensity: { hrZone: 'Z3', rpe: 7, paceMinPerKm: '5:30' },
        },
      ],
      notes: 'Transições suaves entre blocos, buscando constância de passada nas acelerações.',
    },
  },
  {
    id: 'tpl-liss-escada-20',
    name: 'LISS Escada Pós-Treino',
    category: 'Compacto · Pós-Musculação',
    summary: 'Sessão objetiva de 20 minutos na escada em intensidade controlada.',
    session: {
      title: 'Escada Pós-Treino (Z2–Z3)',
      method: 'continuo',
      modality: 'escada',
      weekDays: [1, 3, 5],
      warmupMinutes: 2,
      cooldownMinutes: 2,
      continuousDurationMinutes: 16,
      intensity: {
        hrZone: 'Z2',
        rpe: 5,
        resistanceOrWatts: 'Nível 5–6',
      },
      notes: 'Passada completa apoiando todo o pé no degrau para ativação de glúteos.',
    },
  },
];

export function buildSessionFromTemplate(template: AerobicQuickTemplate): AerobicSession {
  const segments: FartlekSegment[] | undefined = template.session.segments?.map((seg, idx) => ({
    ...seg,
    id: createAerobicId(`seg-${idx + 1}`),
    intensity: { ...seg.intensity },
  }));

  const session: AerobicSession = {
    ...template.session,
    id: createAerobicId('aerobic-session'),
    weekDays: [...template.session.weekDays],
    intensity: template.session.intensity ? { ...template.session.intensity } : undefined,
    workIntensity: template.session.workIntensity ? { ...template.session.workIntensity } : undefined,
    restIntensity: template.session.restIntensity ? { ...template.session.restIntensity } : undefined,
    segments,
    totalEstimatedMinutes: 0,
  };
  session.totalEstimatedMinutes = calculateSessionTotalMinutes(session);
  return session;
}

export interface AerobicLogSummary {
  weekSessions: number;
  weekMinutes: number;
  monthSessions: number;
  monthMinutes: number;
  monthDistanceKm: number;
  avgRpe: number | null;
}

export function summarizeAerobicLogs(
  logs: AerobicSessionLog[],
  referenceDateIso = getLocalDateIso()
): AerobicLogSummary {
  const refDate = new Date(`${referenceDateIso}T12:00:00`);
  const sevenDaysAgo = new Date(refDate);
  sevenDaysAgo.setDate(refDate.getDate() - 6);
  const weekStartIso = `${sevenDaysAgo.getFullYear()}-${String(sevenDaysAgo.getMonth() + 1).padStart(2, '0')}-${String(sevenDaysAgo.getDate()).padStart(2, '0')}`;
  const monthPrefix = referenceDateIso.slice(0, 7);

  let weekSessions = 0;
  let weekMinutes = 0;
  let monthSessions = 0;
  let monthMinutes = 0;
  let monthDistanceKm = 0;
  let rpeSum = 0;
  let rpeCount = 0;

  logs.forEach((log) => {
    const mins = Number(log.durationMinutes) || 0;
    if (log.date >= weekStartIso && log.date <= referenceDateIso) {
      weekSessions += 1;
      weekMinutes += mins;
    }
    if ((log.date || '').startsWith(monthPrefix)) {
      monthSessions += 1;
      monthMinutes += mins;
      if (typeof log.distanceKm === 'number' && log.distanceKm > 0) {
        monthDistanceKm += log.distanceKm;
      }
      if (typeof log.rpe === 'number' && log.rpe >= 0 && log.rpe <= 10) {
        rpeSum += log.rpe;
        rpeCount += 1;
      }
    }
  });

  return {
    weekSessions,
    weekMinutes: Math.round(weekMinutes),
    monthSessions,
    monthMinutes: Math.round(monthMinutes),
    monthDistanceKm: Math.round(monthDistanceKm * 10) / 10,
    avgRpe: rpeCount > 0 ? Math.round((rpeSum / rpeCount) * 10) / 10 : null,
  };
}

export type AerobicPhaseKind =
  | 'warmup'
  | 'main'
  | 'work'
  | 'rest'
  | 'segment'
  | 'cooldown';

export interface AerobicExecutionPhase {
  id: string;
  kind: AerobicPhaseKind;
  label: string;
  subtitle?: string;
  durationSeconds: number;
  cycleIndex?: number;
  totalCycles?: number;
  intensitySummary: string;
  barColor: string;
  textColor: string;
  borderColor: string;
  audioCue: 'work' | 'rest' | 'transition';
}

export function formatClockMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildExecutionPhases(
  session: AerobicSession,
  maxHr: number
): AerobicExecutionPhase[] {
  const phases: AerobicExecutionPhase[] = [];

  const warmupSec = Math.max(0, Math.round((session.warmupMinutes || 0) * 60));
  if (warmupSec > 0) {
    phases.push({
      id: `${session.id}-warmup`,
      kind: 'warmup',
      label: 'Aquecimento',
      subtitle: 'Elevação gradual da frequência cardíaca',
      durationSeconds: warmupSec,
      intensitySummary: 'Ritmo leve e progressivo · Z1–Z2',
      barColor: 'bg-slate-500',
      textColor: 'text-slate-300',
      borderColor: 'border-slate-700',
      audioCue: 'transition',
    });
  }

  if (session.method === 'continuo') {
    const mainSec = Math.max(60, Math.round((session.continuousDurationMinutes || 1) * 60));
    const zone = session.intensity?.hrZone;
    const zoneMeta = zone ? getZoneMeta(zone) : null;
    const summary = getIntensitySummaryParts(session.intensity, maxHr).join(' · ');
    phases.push({
      id: `${session.id}-main`,
      kind: 'main',
      label: 'Bloco Principal',
      subtitle: session.continuousDistanceKm
        ? `Meta de distância: ${String(session.continuousDistanceKm).replace('.', ',')} km`
        : 'Esforço contínuo e estável',
      durationSeconds: mainSec,
      intensitySummary: summary || 'Ritmo constante conforme orientado',
      barColor: zoneMeta?.barClass || 'bg-cyan-500',
      textColor: zoneMeta?.textClass || 'text-cyan-400',
      borderColor: 'border-cyan-700/70',
      audioCue: 'transition',
    });
  } else if (session.method === 'hiit') {
    const totalRounds = Math.max(1, Math.floor(session.rounds || 1));
    const workSec = Math.max(5, Math.round(session.workDurationSeconds || 30));
    const restSec = Math.max(0, Math.round(session.restDurationSeconds || 0));
    const workSummary = getIntensitySummaryParts(session.workIntensity, maxHr).join(' · ');
    const restSummary =
      session.restType === 'ativa'
        ? getIntensitySummaryParts(session.restIntensity, maxHr).join(' · ')
        : 'Pausa passiva · reduza o ritmo ou descanse';

    for (let i = 1; i <= totalRounds; i += 1) {
      phases.push({
        id: `${session.id}-work-${i}`,
        kind: 'work',
        label: `Estímulo ${i}/${totalRounds}`,
        subtitle: 'Alta intensidade — mantenha o ritmo alvo',
        durationSeconds: workSec,
        cycleIndex: i,
        totalCycles: totalRounds,
        intensitySummary: workSummary || 'Esforço forte conforme orientado',
        barColor: 'bg-amber-500',
        textColor: 'text-amber-400',
        borderColor: 'border-amber-600/80',
        audioCue: 'work',
      });

      if (restSec > 0) {
        phases.push({
          id: `${session.id}-rest-${i}`,
          kind: 'rest',
          label: `Recuperação ${i}/${totalRounds}`,
          subtitle: session.restType === 'passiva' ? 'Recuperação passiva' : 'Recuperação ativa',
          durationSeconds: restSec,
          cycleIndex: i,
          totalCycles: totalRounds,
          intensitySummary: restSummary || 'Recupere o fôlego para o próximo ciclo',
          barColor: session.restType === 'ativa' ? 'bg-cyan-600' : 'bg-slate-600',
          textColor: session.restType === 'ativa' ? 'text-cyan-400' : 'text-slate-300',
          borderColor: session.restType === 'ativa' ? 'border-cyan-700/70' : 'border-slate-700',
          audioCue: 'rest',
        });
      }
    }
  } else if (session.method === 'fartlek') {
    const segs = session.segments || [];
    segs.forEach((seg, idx) => {
      const segSec = Math.max(10, Math.round((seg.durationMinutes || 1) * 60));
      const zone = seg.intensity?.hrZone;
      const zoneMeta = zone ? getZoneMeta(zone) : null;
      const isHard = zone === 'Z4' || zone === 'Z5' || (typeof seg.intensity?.rpe === 'number' && seg.intensity.rpe >= 8);
      const isEasy = zone === 'Z1' || (typeof seg.intensity?.rpe === 'number' && seg.intensity.rpe <= 3);
      const summary = getIntensitySummaryParts(seg.intensity, maxHr).join(' · ');

      phases.push({
        id: `${session.id}-seg-${seg.id}`,
        kind: 'segment',
        label: seg.label || `Bloco ${idx + 1}`,
        subtitle: `Bloco ${idx + 1} de ${segs.length}`,
        durationSeconds: segSec,
        cycleIndex: idx + 1,
        totalCycles: segs.length,
        intensitySummary: summary || 'Ajuste o ritmo conforme orientado',
        barColor: zoneMeta?.barClass || (isHard ? 'bg-amber-500' : 'bg-emerald-500'),
        textColor: zoneMeta?.textClass || (isHard ? 'text-amber-400' : 'text-emerald-400'),
        borderColor: isHard ? 'border-amber-600/80' : isEasy ? 'border-slate-700' : 'border-emerald-700/70',
        audioCue: isHard ? 'work' : isEasy ? 'rest' : 'transition',
      });
    });
  }

  const cooldownSec = Math.max(0, Math.round((session.cooldownMinutes || 0) * 60));
  if (cooldownSec > 0) {
    phases.push({
      id: `${session.id}-cooldown`,
      kind: 'cooldown',
      label: 'Desaquecimento',
      subtitle: 'Retorno gradual à calma',
      durationSeconds: cooldownSec,
      intensitySummary: 'Ritmo bem leve · Z1',
      barColor: 'bg-slate-500',
      textColor: 'text-slate-300',
      borderColor: 'border-slate-700',
      audioCue: 'rest',
    });
  }

  if (phases.length === 0) {
    phases.push({
      id: `${session.id}-default`,
      kind: 'main',
      label: session.title,
      durationSeconds: Math.max(60, Math.round((session.totalEstimatedMinutes || 10) * 60)),
      intensitySummary: 'Execute conforme orientação do treinador',
      barColor: 'bg-cyan-500',
      textColor: 'text-cyan-400',
      borderColor: 'border-cyan-700/70',
      audioCue: 'transition',
    });
  }

  return phases;
}
