'use client';

import React, { useState } from 'react';
import {
  AerobicMethod,
  AerobicModality,
  AerobicSession,
  AerobicSessionLog,
  AppUserRole,
} from '@/types';
import {
  AEROBIC_METHODS,
  AEROBIC_MODALITIES,
  createAerobicId,
} from '@/lib/aerobic';
import { getLocalDateIso } from '@/lib/utils';
import { X, CheckCircle2, AlertCircle } from 'lucide-react';

interface AerobicLogModalProps {
  clientId: string;
  planId?: string;
  session?: AerobicSession | null;
  initialDurationMinutes?: number;
  loggedByRole: AppUserRole;
  onSave: (log: AerobicSessionLog) => void;
  onClose: () => void;
}

export const AerobicLogModal: React.FC<AerobicLogModalProps> = ({
  clientId,
  planId,
  session,
  initialDurationMinutes,
  loggedByRole,
  onSave,
  onClose,
}) => {
  const defaultSpeed =
    session?.intensity?.speedKmh ?? session?.workIntensity?.speedKmh ?? undefined;
  const defaultIncline =
    session?.intensity?.inclinePercent ?? session?.workIntensity?.inclinePercent ?? undefined;
  const defaultRpe =
    session?.intensity?.rpe ?? session?.workIntensity?.rpe ?? 6;

  const [sessionTitle, setSessionTitle] = useState(
    session?.title || 'Sessão Aeróbica Livre'
  );
  const [method, setMethod] = useState<AerobicMethod>(session?.method || 'continuo');
  const [modality, setModality] = useState<AerobicModality>(session?.modality || 'esteira');
  const [date, setDate] = useState(getLocalDateIso());
  const [durationMinutes, setDurationMinutes] = useState(
    initialDurationMinutes && initialDurationMinutes > 0
      ? String(initialDurationMinutes)
      : session?.totalEstimatedMinutes
      ? String(session.totalEstimatedMinutes)
      : '30'
  );
  const [distanceKm, setDistanceKm] = useState(
    session?.continuousDistanceKm !== undefined ? String(session.continuousDistanceKm) : ''
  );
  const [avgHeartRate, setAvgHeartRate] = useState('');
  const [maxHeartRate, setMaxHeartRate] = useState('');
  const [avgSpeed, setAvgSpeed] = useState(
    defaultSpeed !== undefined ? String(defaultSpeed) : ''
  );
  const [inclinePercent, setInclinePercent] = useState(
    defaultIncline !== undefined ? String(defaultIncline) : ''
  );
  const [rpe, setRpe] = useState<number>(Math.round(defaultRpe));
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedTitle = sessionTitle.trim();
    if (!trimmedTitle) {
      setErrorMsg('Informe o nome da sessão realizada.');
      return;
    }

    const parsedDuration = Number(durationMinutes);
    if (!Number.isFinite(parsedDuration) || parsedDuration < 0.1 || parsedDuration > 720) {
      setErrorMsg('A duração deve estar entre 0,1 e 720 minutos.');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setErrorMsg('Selecione uma data válida.');
      return;
    }

    const parsedDistance = distanceKm.trim() !== '' ? Number(distanceKm) : undefined;
    if (
      parsedDistance !== undefined &&
      (Number.isNaN(parsedDistance) || parsedDistance < 0 || parsedDistance > 300)
    ) {
      setErrorMsg('A distância deve estar entre 0 e 300 km.');
      return;
    }

    const parsedAvgHr = avgHeartRate.trim() !== '' ? Number(avgHeartRate) : undefined;
    if (
      parsedAvgHr !== undefined &&
      (Number.isNaN(parsedAvgHr) || parsedAvgHr < 30 || parsedAvgHr > 240)
    ) {
      setErrorMsg('A FC média deve estar entre 30 e 240 bpm.');
      return;
    }

    const parsedMaxHr = maxHeartRate.trim() !== '' ? Number(maxHeartRate) : undefined;
    if (
      parsedMaxHr !== undefined &&
      (Number.isNaN(parsedMaxHr) || parsedMaxHr < 30 || parsedMaxHr > 240)
    ) {
      setErrorMsg('A FC máxima deve estar entre 30 e 240 bpm.');
      return;
    }

    const parsedSpeed = avgSpeed.trim() !== '' ? Number(avgSpeed) : undefined;
    if (
      parsedSpeed !== undefined &&
      (Number.isNaN(parsedSpeed) || parsedSpeed < 0 || parsedSpeed > 50)
    ) {
      setErrorMsg('A velocidade média deve estar entre 0 e 50 km/h.');
      return;
    }

    const parsedIncline = inclinePercent.trim() !== '' ? Number(inclinePercent) : undefined;
    if (
      parsedIncline !== undefined &&
      (Number.isNaN(parsedIncline) || parsedIncline < 0 || parsedIncline > 30)
    ) {
      setErrorMsg('A inclinação deve estar entre 0 e 30%.');
      return;
    }

    const now = new Date().toISOString();
    const log: AerobicSessionLog = {
      id: createAerobicId('aerobic-log'),
      clientId,
      planId: session ? planId : undefined,
      sessionId: session?.id,
      sessionTitle: trimmedTitle.slice(0, 150),
      method,
      modality,
      date,
      completedAt: now,
      durationMinutes: Math.max(0.1, Math.round(parsedDuration * 10) / 10),
      ...(parsedDistance !== undefined ? { distanceKm: Math.round(parsedDistance * 100) / 100 } : {}),
      ...(parsedAvgHr !== undefined ? { avgHeartRateBpm: Math.round(parsedAvgHr) } : {}),
      ...(parsedMaxHr !== undefined ? { maxHeartRateBpm: Math.round(parsedMaxHr) } : {}),
      ...(parsedSpeed !== undefined ? { avgSpeedKmh: Math.round(parsedSpeed * 10) / 10 } : {}),
      ...(parsedIncline !== undefined ? { inclinePercent: Math.round(parsedIncline * 10) / 10 } : {}),
      rpe: Math.max(0, Math.min(10, rpe)),
      ...(notes.trim() ? { notes: notes.trim().slice(0, 2000) } : {}),
      loggedByRole,
      createdAt: now,
      updatedAt: now,
    };

    onSave(log);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Registrar sessão aeróbica concluída"
    >
      <div className="w-full max-w-lg max-h-[92vh] sm:max-h-[88vh] rounded-t-3xl sm:rounded-3xl bg-slate-900 border border-slate-800 flex flex-col overflow-hidden">
        {/* Handle mobile */}
        <div className="sm:hidden pt-2.5 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-700" />
        </div>

        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-white truncate">
              Registrar Sessão Concluída
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {session ? `Baseado em: ${session.title}` : 'Registro rápido de aeróbico livre'}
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

        <form id="aerobic-log-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-800 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <label className="space-y-1 block">
            <span className="text-xs font-semibold text-slate-300 block">Sessão</span>
            <input
              type="text"
              maxLength={150}
              value={sessionTitle}
              onChange={(e) => setSessionTitle(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm text-white"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-300 block">Data</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm text-white tabular-nums"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-semibold text-slate-300 block">Duração (min)</span>
              <input
                type="number"
                min={1}
                max={720}
                step={0.5}
                inputMode="decimal"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm text-white tabular-nums"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Método</span>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as AerobicMethod)}
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm text-white"
              >
                {AEROBIC_METHODS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.shortLabel}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Modalidade</span>
              <select
                value={modality}
                onChange={(e) => setModality(e.target.value as AerobicModality)}
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm text-white"
              >
                {AEROBIC_MODALITIES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Métricas opcionais */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 block">Distância (km)</span>
              <input
                type="number"
                min={0}
                max={300}
                step={0.01}
                inputMode="decimal"
                value={distanceKm}
                onChange={(e) => setDistanceKm(e.target.value)}
                placeholder="Opcional"
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 block">FC Média (bpm)</span>
              <input
                type="number"
                min={30}
                max={240}
                inputMode="numeric"
                value={avgHeartRate}
                onChange={(e) => setAvgHeartRate(e.target.value)}
                placeholder="Opcional"
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] text-slate-400 block">FC Máx (bpm)</span>
              <input
                type="number"
                min={30}
                max={240}
                inputMode="numeric"
                value={maxHeartRate}
                onChange={(e) => setMaxHeartRate(e.target.value)}
                placeholder="Opcional"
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
                value={avgSpeed}
                onChange={(e) => setAvgSpeed(e.target.value)}
                placeholder="Opcional"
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
                value={inclinePercent}
                onChange={(e) => setInclinePercent(e.target.value)}
                placeholder="Opcional"
                className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 focus:outline-none text-sm text-white tabular-nums"
              />
            </label>
          </div>

          {/* Seletor tátil de PSE (0–10) */}
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">Percepção de esforço (PSE)</span>
              <span className="font-mono font-bold tabular-nums text-emerald-400">
                {rpe}/10
              </span>
            </div>
            <div className="grid grid-cols-6 sm:grid-cols-11 gap-1.5">
              {Array.from({ length: 11 }, (_, n) => {
                const active = rpe === n;
                const activeColor =
                  n <= 3
                    ? 'bg-cyan-600 border-cyan-500 text-white'
                    : n <= 6
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : n <= 8
                    ? 'bg-amber-600 border-amber-500 text-white'
                    : 'bg-rose-600 border-rose-500 text-white';
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRpe(n)}
                    className={`min-h-[42px] rounded-xl text-xs font-bold tabular-nums border transition cursor-pointer touch-manipulation ${
                      active
                        ? activeColor
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="space-y-1 block">
            <span className="text-[11px] text-slate-400 block">Observações (opcional)</span>
            <textarea
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Como se sentiu durante o aeróbico?"
              className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none text-sm text-white resize-none"
            />
          </label>
        </form>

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
            form="aerobic-log-form"
            className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Confirmar Registro</span>
          </button>
        </div>
      </div>
    </div>
  );
};
