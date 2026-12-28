'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AerobicMethod,
  AerobicPlan,
  AerobicSession,
  AerobicSessionLog,
  Client,
  HrFormulaType,
} from '@/types';
import { storage } from '@/lib/storage';
import { cloudSync } from '@/lib/firebase';
import {
  AEROBIC_METHODS,
  AEROBIC_QUICK_TEMPLATES,
  buildSessionFromTemplate,
  calculateMaxHr,
  calculatePlanWeeklyMinutes,
  calculateSessionTotalMinutes,
  createAerobicId,
  createEmptyAerobicPlan,
  formatAerobicDateBr,
  formatDurationMinutes,
  formatSecondsShort,
  formatWeekDaysLabel,
  getHeartRateZones,
  getIntensitySummaryParts,
  getMethodMeta,
  getModalityLabel,
  getZoneMeta,
  parseBirthDateToAge,
  summarizeAerobicLogs,
} from '@/lib/aerobic';
import { AerobicSessionEditorModal } from '@/components/AerobicSessionEditorModal';
import { AerobicLogModal } from '@/components/AerobicLogModal';
import { AerobicExecutionModal } from '@/components/AerobicExecutionModal';
import { sounds } from '@/lib/sound';
import {
  ArrowLeft,
  Plus,
  HeartPulse,
  SlidersHorizontal,
  CheckCircle2,
  Edit2,
  Copy,
  Trash2,
  Clock,
  Calendar,
  Activity,
  ChevronDown,
  ChevronUp,
  Layers,
  History,
  Check,
  X,
  Play,
} from 'lucide-react';

interface AerobicWorkspaceProps {
  client: Client;
  onBack?: () => void;
  readOnly?: boolean;
  hideBackButton?: boolean;
}

type TrainerTab = 'prescricao' | 'modelos' | 'historico';
type StudentTab = 'prescricao' | 'historico';

const PhaseDistributionBar: React.FC<{ session: AerobicSession }> = ({ session }) => {
  const warmup = Math.max(0, session.warmupMinutes || 0);
  const cooldown = Math.max(0, session.cooldownMinutes || 0);

  const segments: Array<{ key: string; flex: number; color: string; title: string }> = [];

  if (warmup > 0) {
    segments.push({
      key: 'warmup',
      flex: warmup,
      color: 'bg-slate-600',
      title: `Aquecimento: ${formatDurationMinutes(warmup)}`,
    });
  }

  if (session.method === 'continuo') {
    const main = Math.max(1, session.continuousDurationMinutes || 0);
    const barColor = session.intensity?.hrZone
      ? getZoneMeta(session.intensity.hrZone).barClass
      : 'bg-cyan-500';
    segments.push({
      key: 'main',
      flex: main,
      color: barColor,
      title: `Bloco principal: ${formatDurationMinutes(main)}`,
    });
  } else if (session.method === 'hiit') {
    const rounds = Math.max(1, session.rounds || 1);
    const workMin = Math.max(0.1, (session.workDurationSeconds || 30) / 60);
    const restMin = Math.max(0, (session.restDurationSeconds || 0) / 60);
    const visualRounds = Math.min(rounds, 16);
    for (let i = 0; i < visualRounds; i += 1) {
      segments.push({
        key: `w-${i}`,
        flex: workMin,
        color: 'bg-amber-500',
        title: `Estímulo ${formatSecondsShort(session.workDurationSeconds || 30)}`,
      });
      if (restMin > 0) {
        segments.push({
          key: `r-${i}`,
          flex: restMin,
          color: session.restType === 'ativa' ? 'bg-cyan-600' : 'bg-slate-700',
          title: `Recuperação ${formatSecondsShort(session.restDurationSeconds || 0)}`,
        });
      }
    }
  } else if (session.method === 'fartlek' && session.segments?.length) {
    session.segments.forEach((seg) => {
      const barColor = seg.intensity?.hrZone
        ? getZoneMeta(seg.intensity.hrZone).barClass
        : 'bg-emerald-500';
      segments.push({
        key: seg.id,
        flex: Math.max(0.5, seg.durationMinutes),
        color: barColor,
        title: `${seg.label}: ${formatDurationMinutes(seg.durationMinutes)}`,
      });
    });
  }

  if (cooldown > 0) {
    segments.push({
      key: 'cooldown',
      flex: cooldown,
      color: 'bg-slate-600',
      title: `Desaquecimento: ${formatDurationMinutes(cooldown)}`,
    });
  }

  if (segments.length === 0) return null;

  return (
    <div className="flex items-center gap-0.5 h-2 w-full rounded-full overflow-hidden bg-slate-950">
      {segments.map((seg) => (
        <div
          key={seg.key}
          title={seg.title}
          style={{ flexGrow: seg.flex }}
          className={`h-full min-w-[3px] ${seg.color}`}
        />
      ))}
    </div>
  );
};

export const AerobicWorkspace: React.FC<AerobicWorkspaceProps> = ({
  client,
  onBack,
  readOnly = false,
  hideBackButton = false,
}) => {
  const [activeTab, setActiveTab] = useState<TrainerTab | StudentTab>('prescricao');
  const [plan, setPlan] = useState<AerobicPlan | null>(null);
  const [logs, setLogs] = useState<AerobicSessionLog[]>([]);

  // Modais e estados auxiliares
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<AerobicSession | null>(null);
  const [logModalSession, setLogModalSession] = useState<AerobicSession | null | undefined>(
    undefined
  ); // undefined = fechado, null = livre, AerobicSession = pré-preenchido
  const [logInitialDuration, setLogInitialDuration] = useState<number | undefined>(undefined);
  const [executingSession, setExecutingSession] = useState<AerobicSession | null>(null);

  const handleStartExecution = (session: AerobicSession) => {
    sounds.unlock();
    setExecutingSession(session);
  };

  const openLogModal = (session: AerobicSession | null, durationMinutes?: number) => {
    setLogInitialDuration(durationMinutes);
    setLogModalSession(session);
  };

  const [showZonesTable, setShowZonesTable] = useState(false);
  const [showPlanSettings, setShowPlanSettings] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | AerobicMethod>('all');
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Draft de configurações do protocolo (treinador)
  const [draftTitle, setDraftTitle] = useState('');
  const [draftGoal, setDraftGoal] = useState('');
  const [draftFormula, setDraftFormula] = useState<HrFormulaType>('tanaka');
  const [draftMaxHrOverride, setDraftMaxHrOverride] = useState('');
  const [draftWeeklyTarget, setDraftWeeklyTarget] = useState('150');
  const [draftGeneralNotes, setDraftGeneralNotes] = useState('');

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  const refreshFromStorage = useCallback(() => {
    const savedPlan = storage.getClientAerobicPlan(client.id);
    const savedLogs = storage.getClientAerobicLogs(client.id);
    setPlan(savedPlan);
    setLogs(savedLogs);
  }, [client.id]);

  useEffect(() => {
    refreshFromStorage();
    const handleSynced = () => refreshFromStorage();
    window.addEventListener('ironcoach:data-synced', handleSynced);
    return () => window.removeEventListener('ironcoach:data-synced', handleSynced);
  }, [refreshFromStorage]);

  const effectivePlan = useMemo(() => {
    return plan || createEmptyAerobicPlan(client);
  }, [plan, client]);

  const openPlanSettings = () => {
    setDraftTitle(effectivePlan.title || `Protocolo Aeróbico — ${client.name}`);
    setDraftGoal(effectivePlan.goal || '');
    setDraftFormula(effectivePlan.hrFormula || 'tanaka');
    setDraftMaxHrOverride(
      effectivePlan.maxHrOverride !== undefined ? String(effectivePlan.maxHrOverride) : ''
    );
    setDraftWeeklyTarget(
      effectivePlan.weeklyTargetMinutes !== undefined
        ? String(effectivePlan.weeklyTargetMinutes)
        : '150'
    );
    setDraftGeneralNotes(effectivePlan.generalNotes || '');
    setShowPlanSettings((prev) => !prev);
  };

  const ageYears = useMemo(() => parseBirthDateToAge(client.birthDate), [client.birthDate]);

  const maxHr = useMemo(
    () =>
      calculateMaxHr(
        ageYears,
        effectivePlan.hrFormula || 'tanaka',
        effectivePlan.maxHrOverride
      ),
    [ageYears, effectivePlan.hrFormula, effectivePlan.maxHrOverride]
  );

  const hrZones = useMemo(() => getHeartRateZones(maxHr), [maxHr]);

  const prescribedWeeklyMinutes = useMemo(
    () => calculatePlanWeeklyMinutes(plan),
    [plan]
  );

  const logSummary = useMemo(() => summarizeAerobicLogs(logs), [logs]);

  const todayWeekday = new Date().getDay();
  const todaySessions = useMemo(() => {
    return (plan?.sessions || []).filter((s) => s.weekDays?.includes(todayWeekday));
  }, [plan, todayWeekday]);

  const filteredLogs = useMemo(() => {
    if (historyFilter === 'all') return logs;
    return logs.filter((l) => l.method === historyFilter);
  }, [logs, historyFilter]);

  const persistPlan = (nextPlan: AerobicPlan) => {
    const normalized: AerobicPlan = {
      ...nextPlan,
      clientId: client.id,
      clientName: client.name,
      updatedAt: new Date().toISOString(),
    };
    storage.saveAerobicPlan(normalized);
    cloudSync.syncAerobicPlan(normalized);
    setPlan(normalized);
  };

  const handleSavePlanSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = draftTitle.trim() || `Protocolo Aeróbico — ${client.name}`;
    const overrideNum =
      draftFormula === 'manual' && draftMaxHrOverride.trim() !== ''
        ? Math.max(100, Math.min(230, Math.round(Number(draftMaxHrOverride) || 180)))
        : undefined;
    const weeklyTargetNum =
      draftWeeklyTarget.trim() !== ''
        ? Math.max(0, Math.min(2000, Math.round(Number(draftWeeklyTarget) || 0)))
        : undefined;

    persistPlan({
      ...effectivePlan,
      title: trimmedTitle.slice(0, 150),
      goal: draftGoal.trim().slice(0, 250) || undefined,
      hrFormula: draftFormula,
      maxHrOverride: overrideNum,
      weeklyTargetMinutes: weeklyTargetNum,
      generalNotes: draftGeneralNotes.trim().slice(0, 2000) || undefined,
    });
    setShowPlanSettings(false);
    showToast('Configurações do protocolo salvas.');
  };

  const handleSaveSession = (session: AerobicSession) => {
    const currentSessions = effectivePlan.sessions || [];
    const exists = currentSessions.some((s) => s.id === session.id);
    let nextSessions: AerobicSession[];
    if (exists) {
      nextSessions = currentSessions.map((s) => (s.id === session.id ? session : s));
    } else {
      if (currentSessions.length >= 21) {
        showToast('Limite de 21 sessões por protocolo atingido.');
        return;
      }
      nextSessions = [...currentSessions, session];
    }
    persistPlan({
      ...effectivePlan,
      sessions: nextSessions,
    });
    setIsEditorOpen(false);
    setEditingSession(null);
    showToast(exists ? 'Sessão atualizada.' : 'Sessão adicionada ao protocolo.');
  };

  const handleDuplicateSession = (session: AerobicSession) => {
    const currentSessions = effectivePlan.sessions || [];
    if (currentSessions.length >= 21) {
      showToast('Limite de 21 sessões por protocolo atingido.');
      return;
    }
    const copy: AerobicSession = {
      ...session,
      id: createAerobicId('aerobic-session'),
      title: `${session.title} (Cópia)`.slice(0, 120),
      weekDays: [...(session.weekDays || [])],
      intensity: session.intensity ? { ...session.intensity } : undefined,
      workIntensity: session.workIntensity ? { ...session.workIntensity } : undefined,
      restIntensity: session.restIntensity ? { ...session.restIntensity } : undefined,
      segments: session.segments?.map((seg) => ({
        ...seg,
        id: createAerobicId('seg'),
        intensity: { ...seg.intensity },
      })),
    };
    copy.totalEstimatedMinutes = calculateSessionTotalMinutes(copy);
    persistPlan({
      ...effectivePlan,
      sessions: [...currentSessions, copy],
    });
    showToast('Sessão duplicada.');
  };

  const handleDeleteSession = (sessionId: string) => {
    const nextSessions = (effectivePlan.sessions || []).filter((s) => s.id !== sessionId);
    persistPlan({
      ...effectivePlan,
      sessions: nextSessions,
    });
    setConfirmDeleteSessionId(null);
    showToast('Sessão removida.');
  };

  const handleApplyTemplate = (templateId: string) => {
    const tpl = AEROBIC_QUICK_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const currentSessions = effectivePlan.sessions || [];
    if (currentSessions.length >= 21) {
      showToast('Limite de 21 sessões por protocolo atingido.');
      return;
    }
    const newSession = buildSessionFromTemplate(tpl);
    persistPlan({
      ...effectivePlan,
      sessions: [...currentSessions, newSession],
    });
    setActiveTab('prescricao');
    showToast(`Modelo "${tpl.name}" aplicado.`);
  };

  const handleSaveLog = (log: AerobicSessionLog) => {
    const nextLogs = storage.saveAerobicLog(log);
    cloudSync.syncAerobicLog(log);
    setLogs(
      nextLogs
        .filter((l) => l.clientId === client.id)
        .sort((a, b) => {
          const dateCmp = (b.date || '').localeCompare(a.date || '');
          if (dateCmp !== 0) return dateCmp;
          return (b.completedAt || '').localeCompare(a.completedAt || '');
        })
    );
    setLogModalSession(undefined);
    setLogInitialDuration(undefined);
    showToast('Sessão aeróbica registrada com sucesso!');
  };

  const handleDeleteLog = (logId: string) => {
    storage.deleteAerobicLog(logId);
    cloudSync.removeAerobicLog(logId);
    setLogs((prev) => prev.filter((l) => l.id !== logId));
    setConfirmDeleteLogId(null);
    showToast('Registro removido do histórico.');
  };

  const weeklyTarget = effectivePlan.weeklyTargetMinutes || 0;
  const weeklyProgressPct =
    weeklyTarget > 0 ? Math.min(100, Math.round((logSummary.weekMinutes / weeklyTarget) * 100)) : 0;

  const sessionsList = plan?.sessions || [];

  return (
    <div className="space-y-4 sm:space-y-5 pb-24 w-full max-w-6xl mx-auto">
      {/* Toast discreto */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold border border-emerald-500 flex items-center gap-2 whitespace-nowrap max-w-[92vw]"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="truncate">{toastMsg}</span>
        </div>
      )}

      {/* Barra superior (voltar + ação rápida) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {!hideBackButton && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-800 text-xs sm:text-sm font-bold transition active:scale-95 cursor-pointer touch-manipulation whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Voltar</span>
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-white tracking-tight truncate">
              {readOnly ? 'Treino Aeróbico' : effectivePlan.title}
            </h1>
            <p className="text-xs text-slate-400 truncate">
              {readOnly ? `${client.name}` : `${client.name}`}
              {' · '}
              <span className="tabular-nums">FCmáx {maxHr} bpm</span>
              {ageYears !== null ? (
                <>
                  {' · '}
                  <span className="tabular-nums">{ageYears} anos</span>
                </>
              ) : (
                <>
                  {' · '}
                  <span>Idade não informada</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={openPlanSettings}
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-xs font-bold gap-1.5 transition cursor-pointer touch-manipulation"
              title="Configurações de FCmáx e metas"
              aria-label="Configurações de FCmáx e metas"
            >
              <SlidersHorizontal className="w-4 h-4 text-cyan-400 shrink-0" />
              <span className="hidden sm:inline">Configurar</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openLogModal(null)}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition active:scale-95 cursor-pointer touch-manipulation whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Registrar Cardio</span>
          </button>
        </div>
      </div>

      {/* Painel de configurações do protocolo (Treinador) */}
      {!readOnly && showPlanSettings && (
        <form
          onSubmit={handleSavePlanSettings}
          className="p-4 sm:p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-white">Configurações do Protocolo</h2>
            <button
              type="button"
              onClick={() => setShowPlanSettings(false)}
              className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              aria-label="Fechar configurações"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Título do protocolo</span>
              <input
                type="text"
                maxLength={150}
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Objetivo</span>
              <input
                type="text"
                maxLength={250}
                value={draftGoal}
                onChange={(e) => setDraftGoal(e.target.value)}
                placeholder="Ex: Redução de gordura e resistência"
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Fórmula de FCmáx</span>
              <select
                value={draftFormula}
                onChange={(e) => setDraftFormula(e.target.value as HrFormulaType)}
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white"
              >
                <option value="tanaka">Tanaka (208 − 0,7 × idade)</option>
                <option value="220-age">Clássica (220 − idade)</option>
                <option value="manual">Manual (Teste / Ergoespirometria)</option>
              </select>
            </label>

            {draftFormula === 'manual' ? (
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400 block">FCmáx manual (bpm)</span>
                <input
                  type="number"
                  min={100}
                  max={230}
                  inputMode="numeric"
                  value={draftMaxHrOverride}
                  onChange={(e) => setDraftMaxHrOverride(e.target.value)}
                  placeholder="Ex: 188"
                  className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
                />
              </label>
            ) : (
              <div className="space-y-1">
                <span className="text-[11px] text-slate-400 block">FCmáx calculada</span>
                <div className="h-11 px-3 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center text-sm font-bold font-mono tabular-nums text-cyan-300">
                  {calculateMaxHr(ageYears, draftFormula)} bpm
                </div>
              </div>
            )}

            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Meta semanal (min)</span>
              <input
                type="number"
                min={0}
                max={2000}
                inputMode="numeric"
                value={draftWeeklyTarget}
                onChange={(e) => setDraftWeeklyTarget(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
              />
            </label>
          </div>

          <label className="space-y-1 block">
            <span className="text-[11px] text-slate-400 block">
              Observações gerais do protocolo (opcional)
            </span>
            <textarea
              rows={2}
              maxLength={2000}
              value={draftGeneralNotes}
              onChange={(e) => setDraftGeneralNotes(e.target.value)}
              placeholder="Ex: Priorizar sessões leves em dias de membros inferiores."
              className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white resize-none"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPlanSettings(false)}
              className="min-h-[42px] px-4 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
            >
              Salvar Protocolo
            </button>
          </div>
        </form>
      )}

      {/* Faixa de resumo rápido */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
          <div className="text-[11px] text-slate-400 font-medium">Sessões no plano</div>
          <div className="text-xl font-black text-white tabular-nums">
            {sessionsList.length}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            {prescribedWeeklyMinutes > 0
              ? `${formatDurationMinutes(prescribedWeeklyMinutes)} prescritos/sem`
              : 'Sem volume semanal'}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
          <div className="text-[11px] text-slate-400 font-medium">Últimos 7 dias</div>
          <div className="text-xl font-black text-emerald-400 tabular-nums">
            {formatDurationMinutes(logSummary.weekMinutes)}
          </div>
          <div className="text-[11px] text-slate-500 tabular-nums">
            {logSummary.weekSessions}{' '}
            {logSummary.weekSessions === 1 ? 'sessão concluída' : 'sessões concluídas'}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium">
            <span>Meta semanal</span>
            {weeklyTarget > 0 && (
              <span className="font-mono tabular-nums text-cyan-300 font-bold">
                {weeklyProgressPct}%
              </span>
            )}
          </div>
          <div className="text-xl font-black text-white tabular-nums">
            {weeklyTarget > 0 ? formatDurationMinutes(weeklyTarget) : 'Livre'}
          </div>
          {weeklyTarget > 0 ? (
            <div className="h-1.5 w-full rounded-full bg-slate-950 overflow-hidden">
              <div
                style={{ width: `${weeklyProgressPct}%` }}
                className={`h-full rounded-full ${
                  weeklyProgressPct >= 100 ? 'bg-emerald-500' : 'bg-cyan-500'
                }`}
              />
            </div>
          ) : (
            <div className="text-[11px] text-slate-500">Defina em Configurar</div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowZonesTable((prev) => !prev)}
          className="p-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left space-y-1 transition cursor-pointer touch-manipulation"
        >
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium">
            <span>Zonas de FC</span>
            {showZonesTable ? (
              <ChevronUp className="w-4 h-4 text-cyan-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-cyan-400 shrink-0" />
            )}
          </div>
          <div className="text-xl font-black text-cyan-400 tabular-nums flex items-baseline gap-1">
            <span>{maxHr}</span>
            <span className="text-xs font-semibold text-slate-400">bpm</span>
          </div>
          <div className="text-[11px] text-slate-500">
            {showZonesTable ? 'Ocultar Z1–Z5' : 'Ver faixas Z1–Z5'}
          </div>
        </button>
      </div>

      {/* Tabela expansível de zonas de FC */}
      {showZonesTable && (
        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold text-white flex items-center gap-2">
              <HeartPulse className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Zonas de Frequência Cardíaca ({effectivePlan.hrFormula === 'manual' ? 'Manual' : effectivePlan.hrFormula === '220-age' ? '220 − idade' : 'Tanaka'})</span>
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              FCmáx: {maxHr} bpm
            </span>
          </div>
          <div className="divide-y divide-slate-800">
            {hrZones.map((z) => (
              <div
                key={z.zone}
                className="py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className={`font-black font-mono w-6 shrink-0 ${z.textClass}`}>
                    {z.zone}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-200 truncate">{z.label.replace(`${z.zone} · `, '')}</div>
                    <div className="text-[11px] text-slate-500 truncate">{z.cue}</div>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums font-mono">
                  <div className="font-bold text-white">
                    {z.minBpm}–{z.maxBpm} bpm
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {Math.round(z.minPct * 100)}–{Math.round(z.maxPct * 100)}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Abas segmentadas */}
      <div
        className={`grid ${
          readOnly ? 'grid-cols-2' : 'grid-cols-3'
        } gap-1 p-1 rounded-2xl bg-slate-900 border border-slate-800`}
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'prescricao'}
          onClick={() => setActiveTab('prescricao')}
          className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer touch-manipulation whitespace-nowrap ${
            activeTab === 'prescricao'
              ? 'bg-slate-800 text-white border border-slate-700'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          <Activity className="w-4 h-4 shrink-0" />
          <span>{readOnly ? 'Meu Aeróbico' : 'Prescrição'}</span>
        </button>

        {!readOnly && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'modelos'}
            onClick={() => setActiveTab('modelos')}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer touch-manipulation whitespace-nowrap ${
              activeTab === 'modelos'
                ? 'bg-slate-800 text-white border border-slate-700'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Layers className="w-4 h-4 shrink-0" />
            <span>Modelos Rápidos</span>
          </button>
        )}

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'historico'}
          onClick={() => setActiveTab('historico')}
          className={`min-h-[44px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer touch-manipulation whitespace-nowrap ${
            activeTab === 'historico'
              ? 'bg-slate-800 text-white border border-slate-700'
              : 'text-slate-400 hover:text-slate-200 border border-transparent'
          }`}
        >
          <History className="w-4 h-4 shrink-0" />
          <span>Histórico</span>
          {logs.length > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              ({logs.length})
            </span>
          )}
        </button>
      </div>

      {/* CONTEÚDO: PRESCRIÇÃO */}
      {activeTab === 'prescricao' && (
        <div className="space-y-4">
          {/* Destaque do dia (portal do aluno) */}
          {readOnly && todaySessions.length > 0 && (
            <div className="p-4 rounded-2xl bg-slate-900 border border-emerald-700/70 space-y-2.5">
              <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 shrink-0" />
                <span>Previsto para hoje</span>
              </div>
              <div className="space-y-2">
                {todaySessions.map((s) => (
                  <div
                    key={`today-${s.id}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 first:pt-0 border-t first:border-t-0 border-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-white truncate">{s.title}</div>
                      <div className="text-xs text-slate-400 tabular-nums">
                        {getMethodMeta(s.method).shortLabel} · {getModalityLabel(s.modality)} ·{' '}
                        {formatDurationMinutes(s.totalEstimatedMinutes)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartExecution(s)}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition cursor-pointer touch-manipulation shrink-0"
                      >
                        <Play className="w-4 h-4 shrink-0 fill-white" />
                        <span>Iniciar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openLogModal(s)}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-400 text-xs font-bold transition cursor-pointer touch-manipulation shrink-0"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Concluir</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Observações gerais do protocolo */}
          {effectivePlan.generalNotes && (
            <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 text-xs text-slate-300 leading-relaxed">
              <span className="font-bold text-white block mb-1">Orientações gerais</span>
              {effectivePlan.generalNotes}
            </div>
          )}

          {/* Ação principal do treinador */}
          {!readOnly && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-400">
                {effectivePlan.goal || 'Monte sessões Contínuo (LISS/MISS), HIIT ou Fartlek.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingSession(null);
                  setIsEditorOpen(true);
                }}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition active:scale-95 cursor-pointer touch-manipulation whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Nova Sessão</span>
              </button>
            </div>
          )}

          {/* Lista vazia */}
          {sessionsList.length === 0 ? (
            <div className="p-8 sm:p-10 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-slate-800 text-cyan-400 flex items-center justify-center mx-auto">
                <Activity className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-base font-extrabold text-white">
                  {readOnly
                    ? 'Nenhum treino aeróbico prescrito ainda'
                    : 'Comece a prescrição aeróbica deste aluno'}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {readOnly
                    ? 'Assim que seu treinador prescrever seu protocolo de cardio, ele aparecerá aqui. Enquanto isso, você pode registrar um cardio livre acima.'
                    : 'Crie uma sessão personalizada (Contínuo, HIIT ou Fartlek) ou aplique um dos modelos rápidos prontos.'}
                </p>
              </div>
              {!readOnly && (
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSession(null);
                      setIsEditorOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Criar Primeira Sessão</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('modelos')}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold cursor-pointer"
                  >
                    <Layers className="w-4 h-4 text-emerald-400" />
                    <span>Explorar Modelos</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
              {sessionsList.map((session) => {
                const methodMeta = getMethodMeta(session.method);
                const continuousParts = getIntensitySummaryParts(session.intensity, maxHr);
                const workParts = getIntensitySummaryParts(session.workIntensity, maxHr);
                const restParts = getIntensitySummaryParts(session.restIntensity, maxHr);

                return (
                  <div
                    key={session.id}
                    className="p-4 sm:p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col justify-between gap-4 h-full"
                  >
                    <div className="space-y-3 min-w-0">
                      {/* Título e metadados limpos */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <h3 className="text-base font-extrabold text-white leading-snug">
                            {session.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                            <span className={`font-bold ${methodMeta.accentText}`}>
                              {methodMeta.shortLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{getModalityLabel(session.modality)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatWeekDaysLabel(session.weekDays)}</span>
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <div className="text-sm font-black text-white flex items-center gap-1 justify-end">
                            <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                            <span>{formatDurationMinutes(session.totalEstimatedMinutes)}</span>
                          </div>
                          {((session.warmupMinutes || 0) > 0 || (session.cooldownMinutes || 0) > 0) && (
                            <div className="text-[11px] text-slate-500">
                              Aq. {session.warmupMinutes || 0}&apos; · Des. {session.cooldownMinutes || 0}&apos;
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Barra visual de distribuição */}
                      <PhaseDistributionBar session={session} />

                      {/* Detalhes por método */}
                      {session.method === 'continuo' && (
                        <div className="pt-2 border-t border-slate-800/80 space-y-1.5 text-xs">
                          <div className="text-slate-200 font-semibold tabular-nums">
                            Bloco principal: {formatDurationMinutes(session.continuousDurationMinutes || 0)}
                            {session.continuousDistanceKm
                              ? ` · Meta ${String(session.continuousDistanceKm).replace('.', ',')} km`
                              : ''}
                          </div>
                          {continuousParts.length > 0 && (
                            <div className="text-slate-400 tabular-nums leading-relaxed">
                              {continuousParts.join(' · ')}
                            </div>
                          )}
                        </div>
                      )}

                      {session.method === 'hiit' && (
                        <div className="pt-2 border-t border-slate-800/80 space-y-2 text-xs">
                          <div className="text-slate-200 font-semibold tabular-nums">
                            {session.rounds || 0} ciclos · Tiro {formatSecondsShort(session.workDurationSeconds || 0)} · Recuperação {formatSecondsShort(session.restDurationSeconds || 0)} ({session.restType === 'passiva' ? 'passiva' : 'ativa'})
                          </div>
                          {workParts.length > 0 && (
                            <div className="text-amber-300/95 tabular-nums leading-relaxed">
                              <span className="font-bold">Estímulo:</span> {workParts.join(' · ')}
                            </div>
                          )}
                          {session.restType === 'ativa' && restParts.length > 0 && (
                            <div className="text-cyan-300/90 tabular-nums leading-relaxed">
                              <span className="font-bold">Recuperação:</span> {restParts.join(' · ')}
                            </div>
                          )}
                        </div>
                      )}

                      {session.method === 'fartlek' && session.segments && session.segments.length > 0 && (
                        <div className="pt-2 border-t border-slate-800/80 divide-y divide-slate-800/70">
                          {session.segments.map((seg, idx) => {
                            const segParts = getIntensitySummaryParts(seg.intensity, maxHr);
                            return (
                              <div
                                key={seg.id}
                                className="py-1.5 flex items-baseline justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="font-bold text-slate-200">
                                    {idx + 1}. {seg.label}
                                  </span>
                                  {segParts.length > 0 && (
                                    <span className="text-slate-400 block text-[11px] tabular-nums">
                                      {segParts.join(' · ')}
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                                  {formatDurationMinutes(seg.durationMinutes)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {session.notes && (
                        <p className="text-xs text-slate-400 leading-relaxed pt-2 border-t border-slate-800/80">
                          {session.notes}
                        </p>
                      )}
                    </div>

                    {/* Ações no rodapé */}
                    {readOnly ? (
                      <div className="pt-3 border-t border-slate-800 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleStartExecution(session)}
                          className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition active:scale-[0.99] cursor-pointer touch-manipulation"
                        >
                          <Play className="w-4 h-4 shrink-0 fill-white" />
                          <span>Iniciar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openLogModal(session)}
                          className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition active:scale-[0.99] cursor-pointer touch-manipulation"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>Registrar</span>
                        </button>
                      </div>
                    ) : (
                      <div className="pt-3 border-t border-slate-800 space-y-2">
                        {confirmDeleteSessionId === session.id ? (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-rose-300 font-semibold">
                              Excluir esta sessão?
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSessionId(null)}
                                className="min-h-[40px] px-3 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSession(session.id)}
                                className="min-h-[40px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Excluir</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStartExecution(session)}
                              className="w-full min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition active:scale-[0.99] cursor-pointer touch-manipulation"
                            >
                              <Play className="w-4 h-4 shrink-0 fill-white" />
                              <span>Iniciar Execução ao Vivo</span>
                            </button>
                            <div className="grid grid-cols-4 gap-2">
                            <button
                              type="button"
                              onClick={() => openLogModal(session)}
                              className="min-h-[44px] px-1.5 py-2 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/60 border border-slate-800 text-emerald-400 flex flex-col items-center justify-center gap-1 transition cursor-pointer touch-manipulation"
                            >
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span className="text-[10px] font-bold leading-none">Registrar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSession(session);
                                setIsEditorOpen(true);
                              }}
                              className="min-h-[44px] px-1.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex flex-col items-center justify-center gap-1 transition cursor-pointer touch-manipulation"
                            >
                              <Edit2 className="w-4 h-4 shrink-0" />
                              <span className="text-[10px] font-bold leading-none">Editar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateSession(session)}
                              className="min-h-[44px] px-1.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex flex-col items-center justify-center gap-1 transition cursor-pointer touch-manipulation"
                            >
                              <Copy className="w-4 h-4 shrink-0" />
                              <span className="text-[10px] font-bold leading-none">Duplicar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSessionId(session.id)}
                              className="min-h-[44px] px-1.5 py-2 rounded-xl bg-slate-800 hover:bg-rose-950/70 border border-slate-700 text-rose-400 flex flex-col items-center justify-center gap-1 transition cursor-pointer touch-manipulation"
                            >
                              <Trash2 className="w-4 h-4 shrink-0" />
                              <span className="text-[10px] font-bold leading-none">Excluir</span>
                            </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CONTEÚDO: MODELOS RÁPIDOS (Treinador) */}
      {!readOnly && activeTab === 'modelos' && (
        <div className="space-y-3.5">
          <p className="text-xs text-slate-400">
            Aplique um modelo pronto ao protocolo de {client.name} e ajuste velocidade, inclinação ou zonas depois se desejar.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 items-stretch">
            {AEROBIC_QUICK_TEMPLATES.map((tpl) => {
              const methodMeta = getMethodMeta(tpl.session.method);
              const total = calculateSessionTotalMinutes(tpl.session);
              return (
                <div
                  key={tpl.id}
                  className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col justify-between gap-4 h-full"
                >
                  <div className="space-y-2">
                    <div className="text-[11px] text-slate-400 font-medium">
                      <span className={`font-bold ${methodMeta.accentText}`}>
                        {methodMeta.shortLabel}
                      </span>
                      {' · '}
                      <span>{getModalityLabel(tpl.session.modality)}</span>
                      {' · '}
                      <span className="tabular-nums">{formatDurationMinutes(total)}</span>
                    </div>
                    <h3 className="text-sm sm:text-base font-extrabold text-white">
                      {tpl.name}
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{tpl.summary}</p>
                    <div className="text-[11px] text-slate-500">{tpl.category}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleApplyTemplate(tpl.id)}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-cyan-600 text-slate-100 hover:text-white border border-slate-700 hover:border-cyan-500 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer touch-manipulation"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Aplicar ao Protocolo</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CONTEÚDO: HISTÓRICO */}
      {activeTab === 'historico' && (
        <div className="space-y-4">
          {/* Resumo mensal */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
              <div className="text-[11px] text-slate-400">Sessões no mês</div>
              <div className="text-xl font-black text-white tabular-nums mt-0.5">
                {logSummary.monthSessions}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
              <div className="text-[11px] text-slate-400">Tempo no mês</div>
              <div className="text-xl font-black text-cyan-400 tabular-nums mt-0.5">
                {formatDurationMinutes(logSummary.monthMinutes)}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
              <div className="text-[11px] text-slate-400">Distância no mês</div>
              <div className="text-xl font-black text-emerald-400 tabular-nums mt-0.5">
                {logSummary.monthDistanceKm > 0
                  ? `${String(logSummary.monthDistanceKm).replace('.', ',')} km`
                  : '—'}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
              <div className="text-[11px] text-slate-400">PSE média</div>
              <div className="text-xl font-black text-amber-400 tabular-nums mt-0.5">
                {logSummary.avgRpe !== null
                  ? `${String(logSummary.avgRpe).replace('.', ',')}/10`
                  : '—'}
              </div>
            </div>
          </div>

          {/* Filtro por metodologia */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(['all', ...AEROBIC_METHODS.map((m) => m.id)] as Array<'all' | AerobicMethod>).map(
              (f) => {
                const active = historyFilter === f;
                const label =
                  f === 'all' ? 'Todos' : getMethodMeta(f).shortLabel;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setHistoryFilter(f)}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold border transition cursor-pointer touch-manipulation whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-800 text-white border-slate-600'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              }
            )}
          </div>

          {filteredLogs.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2">
              <h3 className="text-sm font-bold text-white">
                Nenhum registro encontrado
              </h3>
              <p className="text-xs text-slate-400">
                Toque em &quot;Registrar Cardio&quot; para lançar a primeira sessão concluída.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800 rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
              {filteredLogs.map((log) => {
                const methodMeta = getMethodMeta(log.method);
                const canDelete = !readOnly || log.loggedByRole === 'student';
                const metrics: string[] = [formatDurationMinutes(log.durationMinutes)];
                if (typeof log.distanceKm === 'number' && log.distanceKm > 0) {
                  metrics.push(`${String(log.distanceKm).replace('.', ',')} km`);
                }
                if (typeof log.avgHeartRateBpm === 'number' && log.avgHeartRateBpm > 0) {
                  metrics.push(`FC ${log.avgHeartRateBpm} bpm`);
                }
                if (typeof log.avgSpeedKmh === 'number' && log.avgSpeedKmh > 0) {
                  metrics.push(`${String(log.avgSpeedKmh).replace('.', ',')} km/h`);
                }
                if (typeof log.inclinePercent === 'number' && log.inclinePercent > 0) {
                  metrics.push(`Incl. ${String(log.inclinePercent).replace('.', ',')}%`);
                }
                metrics.push(`PSE ${log.rpe}/10`);

                return (
                  <div key={log.id} className="p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-bold text-white truncate">
                          {log.sessionTitle}
                        </div>
                        <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="tabular-nums">{formatAerobicDateBr(log.date)}</span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-semibold ${methodMeta.accentText}`}>
                            {methodMeta.shortLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{getModalityLabel(log.modality)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{log.loggedByRole === 'student' ? 'Aluno' : 'Treinador'}</span>
                        </div>
                      </div>

                      {canDelete && (
                        <div className="shrink-0">
                          {confirmDeleteLogId === log.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteLogId(null)}
                                className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
                              >
                                Não
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteLog(log.id)}
                                className="min-h-[36px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                              >
                                Excluir
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteLogId(log.id)}
                              className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-950 hover:bg-rose-950/60 border border-slate-800 text-slate-400 hover:text-rose-400 flex items-center justify-center transition cursor-pointer"
                              aria-label="Excluir registro"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="text-xs font-medium text-slate-200 tabular-nums">
                      {metrics.join(' · ')}
                    </div>

                    {log.notes && (
                      <p className="text-xs text-slate-400 leading-relaxed pt-0.5">
                        {log.notes}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modais */}
      {isEditorOpen && !readOnly && (
        <AerobicSessionEditorModal
          initialSession={editingSession}
          maxHr={maxHr}
          onSave={handleSaveSession}
          onClose={() => {
            setIsEditorOpen(false);
            setEditingSession(null);
          }}
        />
      )}

      {executingSession && (
        <AerobicExecutionModal
          session={executingSession}
          maxHr={maxHr}
          onFinishToLog={(actualDurationMinutes) => {
            const finishedSession = executingSession;
            setExecutingSession(null);
            openLogModal(finishedSession, actualDurationMinutes);
          }}
          onClose={() => setExecutingSession(null)}
        />
      )}

      {logModalSession !== undefined && (
        <AerobicLogModal
          clientId={client.id}
          planId={plan?.id}
          session={logModalSession}
          initialDurationMinutes={logInitialDuration}
          loggedByRole={readOnly ? 'student' : 'trainer'}
          onSave={handleSaveLog}
          onClose={() => {
            setLogModalSession(undefined);
            setLogInitialDuration(undefined);
          }}
        />
      )}
    </div>
  );
};
