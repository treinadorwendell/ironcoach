'use client';

import React, { useMemo, useState } from 'react';
import {
  AerobicIntensityTarget,
  AerobicMethod,
  AerobicModality,
  AerobicSession,
  FartlekSegment,
  HeartRateZone,
} from '@/types';
import {
  AEROBIC_METHODS,
  AEROBIC_MODALITIES,
  HEART_RATE_ZONES,
  WEEK_DAYS_SHORT,
  calculateSessionTotalMinutes,
  createAerobicId,
  formatDurationMinutes,
  getZoneBpmRange,
} from '@/lib/aerobic';
import {
  X,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Clock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface AerobicSessionEditorModalProps {
  initialSession?: AerobicSession | null;
  maxHr: number;
  onSave: (session: AerobicSession) => void;
  onClose: () => void;
}

interface IntensityFieldsProps {
  label?: string;
  value: AerobicIntensityTarget;
  maxHr: number;
  onChange: (next: AerobicIntensityTarget) => void;
}

const IntensityFields: React.FC<IntensityFieldsProps> = ({
  label,
  value,
  maxHr,
  onChange,
}) => {
  const update = <K extends keyof AerobicIntensityTarget>(
    key: K,
    val: AerobicIntensityTarget[K]
  ) => {
    onChange({ ...value, [key]: val });
  };

  return (
    <div className="space-y-3">
      {label && (
        <div className="text-xs font-bold text-slate-300">{label}</div>
      )}

      {/* Seletor rápido de Zona de FC */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>Zona de FC alvo</span>
          {value.hrZone && (
            <span className="font-mono tabular-nums text-cyan-300 font-semibold">
              {getZoneBpmRange(value.hrZone, maxHr)}
            </span>
          )}
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          <button
            type="button"
            onClick={() => update('hrZone', undefined)}
            className={`min-h-[40px] rounded-xl text-[11px] font-bold border transition cursor-pointer touch-manipulation ${
              !value.hrZone
                ? 'bg-slate-800 text-white border-slate-600'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            —
          </button>
          {HEART_RATE_ZONES.map((z) => {
            const active = value.hrZone === z.zone;
            return (
              <button
                key={z.zone}
                type="button"
                onClick={() => update('hrZone', z.zone as HeartRateZone)}
                className={`min-h-[40px] rounded-xl text-xs font-bold border transition cursor-pointer touch-manipulation ${
                  active
                    ? 'bg-cyan-600 text-white border-cyan-500'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                }`}
                title={`${z.label} (${getZoneBpmRange(z.zone, maxHr)})`}
              >
                {z.zone}
              </button>
            );
          })}
        </div>
      </div>

      {/* PSE, Velocidade, Pace, Inclinação, Resistência/Watts */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">PSE (0–10)</span>
          <input
            type="number"
            min={0}
            max={10}
            step={0.5}
            inputMode="decimal"
            value={value.rpe ?? ''}
            onChange={(e) => {
              const raw = e.target.value;
              update('rpe', raw === '' ? undefined : Math.min(10, Math.max(0, Number(raw))));
            }}
            placeholder="Ex: 6"
            className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Velocidade (km/h)</span>
          <input
            type="number"
            min={0}
            max={50}
            step={0.1}
            inputMode="decimal"
            value={value.speedKmh ?? ''}
            onChange={(e) => {
              const raw = e.target.value;
              update('speedKmh', raw === '' ? undefined : Math.min(50, Math.max(0, Number(raw))));
            }}
            placeholder="Ex: 8.5"
            className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Inclinação (%)</span>
          <input
            type="number"
            min={0}
            max={30}
            step={0.5}
            inputMode="decimal"
            value={value.inclinePercent ?? ''}
            onChange={(e) => {
              const raw = e.target.value;
              update(
                'inclinePercent',
                raw === '' ? undefined : Math.min(30, Math.max(0, Number(raw)))
              );
            }}
            placeholder="Ex: 4"
            className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[11px] text-slate-400 block">Pace (min/km)</span>
          <input
            type="text"
            maxLength={12}
            value={value.paceMinPerKm ?? ''}
            onChange={(e) => update('paceMinPerKm', e.target.value || undefined)}
            placeholder="Ex: 5:30"
            className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
          />
        </label>

        <label className="space-y-1 col-span-2">
          <span className="text-[11px] text-slate-400 block">
            Carga / Nível / Watts (opcional)
          </span>
          <input
            type="text"
            maxLength={60}
            value={value.resistanceOrWatts ?? ''}
            onChange={(e) => update('resistanceOrWatts', e.target.value || undefined)}
            placeholder="Ex: Nível 7, 150W, 85 rpm"
            className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white"
          />
        </label>
      </div>
    </div>
  );
};

export const AerobicSessionEditorModal: React.FC<AerobicSessionEditorModalProps> = ({
  initialSession,
  maxHr,
  onSave,
  onClose,
}) => {
  const [title, setTitle] = useState(initialSession?.title || '');
  const [method, setMethod] = useState<AerobicMethod>(initialSession?.method || 'continuo');
  const [modality, setModality] = useState<AerobicModality>(initialSession?.modality || 'esteira');
  const [weekDays, setWeekDays] = useState<number[]>(initialSession?.weekDays || [1, 3, 5]);
  const [warmupMinutes, setWarmupMinutes] = useState<string>(
    initialSession?.warmupMinutes !== undefined ? String(initialSession.warmupMinutes) : '3'
  );
  const [cooldownMinutes, setCooldownMinutes] = useState<string>(
    initialSession?.cooldownMinutes !== undefined ? String(initialSession.cooldownMinutes) : '2'
  );

  // Contínuo
  const [continuousDuration, setContinuousDuration] = useState<string>(
    initialSession?.continuousDurationMinutes !== undefined
      ? String(initialSession.continuousDurationMinutes)
      : '30'
  );
  const [continuousDistance, setContinuousDistance] = useState<string>(
    initialSession?.continuousDistanceKm !== undefined
      ? String(initialSession.continuousDistanceKm)
      : ''
  );
  const [continuousIntensity, setContinuousIntensity] = useState<AerobicIntensityTarget>(
    initialSession?.intensity || { hrZone: 'Z2', rpe: 4 }
  );

  // HIIT
  const [rounds, setRounds] = useState<string>(
    initialSession?.rounds !== undefined ? String(initialSession.rounds) : '10'
  );
  const [workSeconds, setWorkSeconds] = useState<string>(
    initialSession?.workDurationSeconds !== undefined
      ? String(initialSession.workDurationSeconds)
      : '60'
  );
  const [restSeconds, setRestSeconds] = useState<string>(
    initialSession?.restDurationSeconds !== undefined
      ? String(initialSession.restDurationSeconds)
      : '60'
  );
  const [restType, setRestType] = useState<'ativa' | 'passiva'>(
    initialSession?.restType || 'ativa'
  );
  const [workIntensity, setWorkIntensity] = useState<AerobicIntensityTarget>(
    initialSession?.workIntensity || { hrZone: 'Z4', rpe: 8 }
  );
  const [restIntensity, setRestIntensity] = useState<AerobicIntensityTarget>(
    initialSession?.restIntensity || { hrZone: 'Z2', rpe: 3 }
  );

  // Fartlek
  const [segments, setSegments] = useState<FartlekSegment[]>(
    initialSession?.segments && initialSession.segments.length > 0
      ? initialSession.segments.map((s) => ({ ...s, intensity: { ...s.intensity } }))
      : [
          {
            id: createAerobicId('seg'),
            label: 'Ritmo Base',
            durationMinutes: 6,
            intensity: { hrZone: 'Z2', rpe: 4 },
          },
          {
            id: createAerobicId('seg'),
            label: 'Estímulo Forte',
            durationMinutes: 3,
            intensity: { hrZone: 'Z4', rpe: 8 },
          },
          {
            id: createAerobicId('seg'),
            label: 'Soltura',
            durationMinutes: 3,
            intensity: { hrZone: 'Z2', rpe: 4 },
          },
        ]
  );

  const [notes, setNotes] = useState(initialSession?.notes || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleDay = (dayIdx: number) => {
    setWeekDays((prev) =>
      prev.includes(dayIdx)
        ? prev.filter((d) => d !== dayIdx)
        : [...prev, dayIdx].sort((a, b) => a - b)
    );
  };

  const draftPreviewMinutes = useMemo(() => {
    return calculateSessionTotalMinutes({
      method,
      warmupMinutes: Number(warmupMinutes) || 0,
      cooldownMinutes: Number(cooldownMinutes) || 0,
      continuousDurationMinutes: Number(continuousDuration) || 0,
      rounds: Number(rounds) || 0,
      workDurationSeconds: Number(workSeconds) || 0,
      restDurationSeconds: Number(restSeconds) || 0,
      segments,
    });
  }, [
    method,
    warmupMinutes,
    cooldownMinutes,
    continuousDuration,
    rounds,
    workSeconds,
    restSeconds,
    segments,
  ]);

  const addSegment = () => {
    if (segments.length >= 30) {
      setErrorMsg('Limite máximo de 30 blocos no Fartlek.');
      return;
    }
    setSegments((prev) => [
      ...prev,
      {
        id: createAerobicId('seg'),
        label: `Bloco ${prev.length + 1}`,
        durationMinutes: 4,
        intensity: { hrZone: 'Z3', rpe: 6 },
      },
    ]);
  };

  const updateSegment = (id: string, patch: Partial<FartlekSegment>) => {
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const removeSegment = (id: string) => {
    setSegments((prev) => prev.filter((s) => s.id !== id));
  };

  const moveSegment = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= segments.length) return;
    setSegments((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Informe um nome para a sessão aeróbica.');
      return;
    }

    const warmup = Math.max(0, Math.min(120, Number(warmupMinutes) || 0));
    const cooldown = Math.max(0, Math.min(120, Number(cooldownMinutes) || 0));

    let nextSession: AerobicSession = {
      id: initialSession?.id || createAerobicId('aerobic-session'),
      title: trimmedTitle.slice(0, 120),
      method,
      modality,
      weekDays,
      warmupMinutes: warmup,
      cooldownMinutes: cooldown,
      totalEstimatedMinutes: 0,
      notes: notes.trim().slice(0, 1000) || undefined,
    };

    if (method === 'continuo') {
      const mainDur = Number(continuousDuration);
      if (!mainDur || mainDur <= 0 || mainDur > 480) {
        setErrorMsg('Informe uma duração principal válida (1 a 480 minutos).');
        return;
      }
      const dist = continuousDistance.trim() !== '' ? Number(continuousDistance) : undefined;
      if (dist !== undefined && (Number.isNaN(dist) || dist < 0 || dist > 300)) {
        setErrorMsg('A distância deve estar entre 0 e 300 km.');
        return;
      }
      nextSession = {
        ...nextSession,
        continuousDurationMinutes: mainDur,
        continuousDistanceKm: dist,
        intensity: continuousIntensity,
      };
    } else if (method === 'hiit') {
      const parsedRounds = Math.floor(Number(rounds));
      const parsedWork = Math.round(Number(workSeconds));
      const parsedRest = Math.round(Number(restSeconds) || 0);
      if (!parsedRounds || parsedRounds < 1 || parsedRounds > 60) {
        setErrorMsg('Informe entre 1 e 60 ciclos no HIIT.');
        return;
      }
      if (!parsedWork || parsedWork < 5 || parsedWork > 1800) {
        setErrorMsg('O tempo de estímulo deve estar entre 5 e 1800 segundos.');
        return;
      }
      if (parsedRest < 0 || parsedRest > 1800) {
        setErrorMsg('O tempo de recuperação deve estar entre 0 e 1800 segundos.');
        return;
      }
      nextSession = {
        ...nextSession,
        rounds: parsedRounds,
        workDurationSeconds: parsedWork,
        restDurationSeconds: parsedRest,
        restType,
        workIntensity,
        restIntensity: restType === 'ativa' ? restIntensity : undefined,
      };
    } else {
      const validSegments = segments
        .map((s) => ({
          ...s,
          label: s.label.trim() || 'Bloco',
          durationMinutes: Math.max(0.5, Math.min(240, Number(s.durationMinutes) || 0)),
        }))
        .filter((s) => s.durationMinutes > 0);

      if (validSegments.length === 0) {
        setErrorMsg('Adicione pelo menos um bloco no treino Fartlek.');
        return;
      }
      nextSession = {
        ...nextSession,
        segments: validSegments,
      };
    }

    nextSession.totalEstimatedMinutes = calculateSessionTotalMinutes(nextSession);
    onSave(nextSession);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={initialSession ? 'Editar sessão aeróbica' : 'Nova sessão aeróbica'}
    >
      <div className="w-full max-w-2xl max-h-[92vh] sm:max-h-[88vh] rounded-t-3xl sm:rounded-3xl bg-slate-900 border border-slate-800 flex flex-col overflow-hidden">
        {/* Handle mobile */}
        <div className="sm:hidden pt-2.5 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-700" />
        </div>

        {/* Cabeçalho */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-white truncate">
              {initialSession ? 'Editar Sessão Aeróbica' : 'Nova Sessão Aeróbica'}
            </h3>
            <p className="text-xs text-slate-400 flex items-center gap-1.5 tabular-nums mt-0.5">
              <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>Duração estimada: {formatDurationMinutes(draftPreviewMinutes)}</span>
              <span>·</span>
              <span>FCmáx base: {maxHr} bpm</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Conteúdo rolável */}
        <form id="aerobic-session-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-800 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Nome e Modalidade */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-300 block">
                Nome da sessão
              </span>
              <input
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: LISS Esteira Pós-Treino"
                className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-300 block">
                Modalidade / Equipamento
              </span>
              <select
                value={modality}
                onChange={(e) => setModality(e.target.value as AerobicModality)}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white"
              >
                {AEROBIC_MODALITIES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Método */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-300 block">
              Metodologia
            </span>
            <div className="grid grid-cols-3 gap-2">
              {AEROBIC_METHODS.map((m) => {
                const active = method === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMethod(m.id)}
                    className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer touch-manipulation ${
                      active
                        ? 'bg-slate-800 text-white border-emerald-500'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {m.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dias da semana */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-300 block">
              Dias sugeridos (opcional)
            </span>
            <div className="grid grid-cols-7 gap-1.5">
              {WEEK_DAYS_SHORT.map((dayLabel, idx) => {
                const active = weekDays.includes(idx);
                return (
                  <button
                    key={dayLabel}
                    type="button"
                    onClick={() => toggleDay(idx)}
                    className={`min-h-[44px] rounded-xl text-xs font-bold border transition cursor-pointer touch-manipulation ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {dayLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Aquecimento & Desaquecimento */}
          <div className="grid grid-cols-2 gap-3.5 pt-1 border-t border-slate-800">
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Aquecimento (min)</span>
              <input
                type="number"
                min={0}
                max={120}
                inputMode="numeric"
                value={warmupMinutes}
                onChange={(e) => setWarmupMinutes(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Desaquecimento (min)</span>
              <input
                type="number"
                min={0}
                max={120}
                inputMode="numeric"
                value={cooldownMinutes}
                onChange={(e) => setCooldownMinutes(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
              />
            </label>
          </div>

          {/* Campos específicos por metodologia */}
          {method === 'continuo' && (
            <div className="space-y-4 pt-3 border-t border-slate-800">
              <div className="grid grid-cols-2 gap-3.5">
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-slate-300 block">
                    Bloco principal (min)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={480}
                    step={0.5}
                    inputMode="decimal"
                    value={continuousDuration}
                    onChange={(e) => setContinuousDuration(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-semibold text-slate-300 block">
                    Distância alvo (km · opcional)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    step={0.1}
                    inputMode="decimal"
                    value={continuousDistance}
                    onChange={(e) => setContinuousDistance(e.target.value)}
                    placeholder="Ex: 5.0"
                    className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
                  />
                </label>
              </div>

              <IntensityFields
                label="Intensidade alvo do bloco principal"
                value={continuousIntensity}
                maxHr={maxHr}
                onChange={setContinuousIntensity}
              />
            </div>
          )}

          {method === 'hiit' && (
            <div className="space-y-4 pt-3 border-t border-slate-800">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Ciclos</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    inputMode="numeric"
                    value={rounds}
                    onChange={(e) => setRounds(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-white tabular-nums"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Estímulo (s)</span>
                  <input
                    type="number"
                    min={5}
                    max={1800}
                    inputMode="numeric"
                    value={workSeconds}
                    onChange={(e) => setWorkSeconds(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-amber-500 focus:outline-none text-sm text-white tabular-nums"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Recuperação (s)</span>
                  <input
                    type="number"
                    min={0}
                    max={1800}
                    inputMode="numeric"
                    value={restSeconds}
                    onChange={(e) => setRestSeconds(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
                  />
                </label>

                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Pausa</span>
                  <div className="grid grid-cols-2 gap-1 h-11">
                    <button
                      type="button"
                      onClick={() => setRestType('ativa')}
                      className={`rounded-xl text-xs font-bold border transition cursor-pointer ${
                        restType === 'ativa'
                          ? 'bg-cyan-600 text-white border-cyan-500'
                          : 'bg-slate-950 text-slate-400 border-slate-800'
                      }`}
                    >
                      Ativa
                    </button>
                    <button
                      type="button"
                      onClick={() => setRestType('passiva')}
                      className={`rounded-xl text-xs font-bold border transition cursor-pointer ${
                        restType === 'passiva'
                          ? 'bg-slate-700 text-white border-slate-600'
                          : 'bg-slate-950 text-slate-400 border-slate-800'
                      }`}
                    >
                      Pass.
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800/80">
                <IntensityFields
                  label="Intensidade do Estímulo (Tiro)"
                  value={workIntensity}
                  maxHr={maxHr}
                  onChange={setWorkIntensity}
                />
              </div>

              {restType === 'ativa' && (
                <div className="pt-2 border-t border-slate-800/80">
                  <IntensityFields
                    label="Intensidade da Recuperação Ativa"
                    value={restIntensity}
                    maxHr={maxHr}
                    onChange={setRestIntensity}
                  />
                </div>
              )}
            </div>
          )}

          {method === 'fartlek' && (
            <div className="space-y-3.5 pt-3 border-t border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-300">
                  Blocos de ritmo ({segments.length})
                </span>
                <button
                  type="button"
                  onClick={addSegment}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Adicionar Bloco</span>
                </button>
              </div>

              <div className="space-y-3">
                {segments.map((seg, idx) => (
                  <div
                    key={seg.id}
                    className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-emerald-400 tabular-nums shrink-0 w-5">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        maxLength={60}
                        value={seg.label}
                        onChange={(e) => updateSegment(seg.id, { label: e.target.value })}
                        placeholder="Nome do bloco (ex: Forte)"
                        className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-slate-900 border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm text-white"
                      />
                      <input
                        type="number"
                        min={0.5}
                        max={240}
                        step={0.5}
                        inputMode="decimal"
                        value={seg.durationMinutes}
                        onChange={(e) =>
                          updateSegment(seg.id, {
                            durationMinutes: Number(e.target.value) || 0,
                          })
                        }
                        className="w-18 h-10 px-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm text-white tabular-nums text-center shrink-0"
                        aria-label={`Duração do bloco ${idx + 1} em minutos`}
                      />
                      <span className="text-[11px] text-slate-400 shrink-0">min</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveSegment(idx, -1)}
                          disabled={idx === 0}
                          className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white disabled:opacity-30 flex items-center justify-center cursor-pointer"
                          aria-label="Mover bloco para cima"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSegment(idx, 1)}
                          disabled={idx === segments.length - 1}
                          className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white disabled:opacity-30 flex items-center justify-center cursor-pointer"
                          aria-label="Mover bloco para baixo"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSegment(seg.id)}
                          disabled={segments.length <= 1}
                          className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 text-rose-400 hover:text-rose-300 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                          aria-label="Remover bloco"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <IntensityFields
                      value={seg.intensity}
                      maxHr={maxHr}
                      onChange={(next) => updateSegment(seg.id, { intensity: next })}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Observações */}
          <label className="space-y-1.5 block pt-2 border-t border-slate-800">
            <span className="text-xs font-semibold text-slate-300 block">
              Orientações ao aluno (opcional)
            </span>
            <textarea
              rows={3}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Fazer após o treino de musculação. Atenção à respiração e hidratação."
              className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white resize-none"
            />
          </label>
        </form>

        {/* Rodapé fixo */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="aerobic-session-form"
            className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{initialSession ? 'Salvar Alterações' : 'Adicionar Sessão'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
