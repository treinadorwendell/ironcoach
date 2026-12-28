'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AerobicSession } from '@/types';
import {
  AerobicExecutionPhase,
  buildExecutionPhases,
  formatClockMMSS,
  getMethodMeta,
  getModalityLabel,
} from '@/lib/aerobic';
import { sounds } from '@/lib/sound';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Flag,
  X,
  CheckCircle2,
  Sun,
} from 'lucide-react';

interface AerobicExecutionModalProps {
  session: AerobicSession;
  maxHr: number;
  onFinishToLog: (actualDurationMinutes: number) => void;
  onClose: () => void;
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

function vibrateDevice(pattern: number | number[]) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported vibration
  }
}

function roundMinutesHalf(totalSeconds: number): number {
  const mins = totalSeconds / 60;
  return Math.max(1, Math.round(mins * 2) / 2);
}

export const AerobicExecutionModal: React.FC<AerobicExecutionModalProps> = ({
  session,
  maxHr,
  onFinishToLog,
  onClose,
}) => {
  const phases = useMemo<AerobicExecutionPhase[]>(
    () => buildExecutionPhases(session, maxHr),
    [session, maxHr]
  );

  const totalSessionSeconds = useMemo(
    () => phases.reduce((acc, p) => acc + p.durationSeconds, 0),
    [phases]
  );

  const [phaseIndex, setPhaseIndex] = useState(0);
  const [phaseRemainingSec, setPhaseRemainingSec] = useState<number>(
    phases[0]?.durationSeconds || 60
  );
  const [totalElapsedSec, setTotalElapsedSec] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [showFinishConfirm, setShowFinishConfirm] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  // Refs para relógio de alta precisão baseado em Date.now()
  const phaseIndexRef = useRef(0);
  const phaseEndTimeMsRef = useRef<number>(Date.now() + (phases[0]?.durationSeconds || 60) * 1000);
  const phaseRemainingMsPausedRef = useRef<number>((phases[0]?.durationSeconds || 60) * 1000);
  const accumulatedElapsedMsRef = useRef<number>(0);
  const runSegmentStartMsRef = useRef<number>(Date.now());
  const isPausedRef = useRef(false);
  const isCompletedRef = useRef(false);
  const isMutedRef = useRef(false);
  const countdownBeepedRef = useRef<Set<number>>(new Set());
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const autoAdvanceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasTriggeredFinishCallbackRef = useRef(false);
  const wasRunningBeforeConfirmRef = useRef(false);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const releaseWakeLock = useCallback(async () => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (sentinel && !sentinel.released) {
      try {
        await sentinel.release();
      } catch {
        // Ignore wake lock release error
      }
    }
    setWakeLockActive(false);
  }, []);

  const requestWakeLock = useCallback(async () => {
    if (typeof navigator === 'undefined') return;
    const navWithWake = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!navWithWake.wakeLock) return;
    try {
      if (wakeLockRef.current && !wakeLockRef.current.released) return;
      const sentinel = await navWithWake.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  // Gerencia Wake Lock enquanto em execução e reativa ao voltar para a aba
  useEffect(() => {
    if (!isPaused && !isCompleted) {
      requestWakeLock();
    }
    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        !isPausedRef.current &&
        !isCompletedRef.current
      ) {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isPaused, isCompleted, requestWakeLock]);

  useEffect(() => {
    return () => {
      releaseWakeLock();
      if (autoAdvanceTimeoutRef.current) {
        clearTimeout(autoAdvanceTimeoutRef.current);
      }
    };
  }, [releaseWakeLock]);

  const playCueIfUnmuted = useCallback((cue: 'work' | 'rest' | 'transition' | 'complete') => {
    if (isMutedRef.current) return;
    sounds.playPhaseCue(cue);
    if (cue === 'work') {
      vibrateDevice([120, 60, 180]);
    } else if (cue === 'complete') {
      vibrateDevice([150, 80, 150, 80, 260]);
    } else {
      vibrateDevice(90);
    }
  }, []);

  const finishAndOpenLog = useCallback(
    (elapsedSecondsValue: number) => {
      if (hasTriggeredFinishCallbackRef.current) return;
      hasTriggeredFinishCallbackRef.current = true;
      releaseWakeLock();
      onFinishToLog(roundMinutesHalf(elapsedSecondsValue));
    },
    [onFinishToLog, releaseWakeLock]
  );

  const computeCurrentElapsedMs = useCallback(() => {
    if (isPausedRef.current || isCompletedRef.current) {
      return accumulatedElapsedMsRef.current;
    }
    return accumulatedElapsedMsRef.current + Math.max(0, Date.now() - runSegmentStartMsRef.current);
  }, []);

  const handleCompleteSession = useCallback(() => {
    if (isCompletedRef.current) return;
    const finalElapsedMs = computeCurrentElapsedMs();
    accumulatedElapsedMsRef.current = finalElapsedMs;
    const finalElapsedSec = Math.max(1, Math.round(finalElapsedMs / 1000));

    isCompletedRef.current = true;
    setIsCompleted(true);
    setPhaseRemainingSec(0);
    setTotalElapsedSec(finalElapsedSec);
    playCueIfUnmuted('complete');
    releaseWakeLock();

    autoAdvanceTimeoutRef.current = setTimeout(() => {
      finishAndOpenLog(finalElapsedSec);
    }, 1500);
  }, [computeCurrentElapsedMs, finishAndOpenLog, playCueIfUnmuted, releaseWakeLock]);

  const jumpToPhase = useCallback(
    (targetIdx: number, playAudio: boolean) => {
      if (targetIdx < 0) {
        targetIdx = 0;
      }
      if (targetIdx >= phases.length) {
        handleCompleteSession();
        return;
      }

      const nextPhase = phases[targetIdx];
      phaseIndexRef.current = targetIdx;
      countdownBeepedRef.current.clear();

      const nextDurationMs = nextPhase.durationSeconds * 1000;
      phaseRemainingMsPausedRef.current = nextDurationMs;
      phaseEndTimeMsRef.current = Date.now() + nextDurationMs;

      setPhaseIndex(targetIdx);
      setPhaseRemainingSec(nextPhase.durationSeconds);
      if (playAudio) {
        playCueIfUnmuted(nextPhase.audioCue);
      }
    },
    [phases, handleCompleteSession, playCueIfUnmuted]
  );

  // Toca o bipe inicial da primeira fase ao abrir o modo execução
  const hasPlayedInitialCueRef = useRef(false);
  useEffect(() => {
    if (hasPlayedInitialCueRef.current) return;
    hasPlayedInitialCueRef.current = true;
    const first = phases[0];
    if (first) {
      phaseEndTimeMsRef.current = Date.now() + first.durationSeconds * 1000;
      runSegmentStartMsRef.current = Date.now();
      playCueIfUnmuted(first.audioCue);
    }
  }, [phases, playCueIfUnmuted]);

  // Ticker de alta precisão em Web Worker dedicado (fallback para setInterval)
  useEffect(() => {
    const tick = () => {
      if (isPausedRef.current || isCompletedRef.current) return;

      const now = Date.now();
      const remainingMs = phaseEndTimeMsRef.current - now;
      const elapsedMs =
        accumulatedElapsedMsRef.current + Math.max(0, now - runSegmentStartMsRef.current);

      setTotalElapsedSec(Math.floor(elapsedMs / 1000));

      if (remainingMs <= 0) {
        const nextIdx = phaseIndexRef.current + 1;
        if (nextIdx >= phases.length) {
          handleCompleteSession();
        } else {
          jumpToPhase(nextIdx, true);
        }
        return;
      }

      const remainingSecCeil = Math.ceil(remainingMs / 1000);
      setPhaseRemainingSec(remainingSecCeil);

      if (remainingSecCeil <= 3 && remainingSecCeil >= 1) {
        if (!countdownBeepedRef.current.has(remainingSecCeil)) {
          countdownBeepedRef.current.add(remainingSecCeil);
          if (!isMutedRef.current) {
            sounds.playCountdownBeep(remainingSecCeil);
          }
        }
      }
    };

    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    let fallbackInterval: ReturnType<typeof setInterval> | null = null;

    if (typeof Worker !== 'undefined') {
      try {
        const blob = new Blob(
          [
            `
            const id = setInterval(() => self.postMessage('TICK'), 250);
            self.onmessage = (e) => { if (e.data === 'STOP') clearInterval(id); };
            `,
          ],
          { type: 'application/javascript' }
        );
        workerUrl = URL.createObjectURL(blob);
        worker = new Worker(workerUrl);
        worker.onmessage = tick;
      } catch {
        fallbackInterval = setInterval(tick, 250);
      }
    } else {
      fallbackInterval = setInterval(tick, 250);
    }

    return () => {
      if (worker) {
        worker.postMessage('STOP');
        worker.terminate();
      }
      if (workerUrl) {
        URL.revokeObjectURL(workerUrl);
      }
      if (fallbackInterval) {
        clearInterval(fallbackInterval);
      }
    };
  }, [phases.length, handleCompleteSession, jumpToPhase]);

  const handleTogglePause = () => {
    sounds.unlock();
    if (isCompletedRef.current) return;

    if (!isPausedRef.current) {
      const now = Date.now();
      phaseRemainingMsPausedRef.current = Math.max(0, phaseEndTimeMsRef.current - now);
      accumulatedElapsedMsRef.current += Math.max(0, now - runSegmentStartMsRef.current);
      isPausedRef.current = true;
      setIsPaused(true);
      setTotalElapsedSec(Math.floor(accumulatedElapsedMsRef.current / 1000));
      releaseWakeLock();
    } else {
      const now = Date.now();
      phaseEndTimeMsRef.current = now + phaseRemainingMsPausedRef.current;
      runSegmentStartMsRef.current = now;
      isPausedRef.current = false;
      setIsPaused(false);
      requestWakeLock();
    }
  };

  const handlePrevPhase = () => {
    sounds.unlock();
    if (isCompletedRef.current) return;
    const current = phases[phaseIndexRef.current];
    const currentRemaining = isPausedRef.current
      ? phaseRemainingMsPausedRef.current / 1000
      : Math.max(0, (phaseEndTimeMsRef.current - Date.now()) / 1000);
    const elapsedInPhase = current ? current.durationSeconds - currentRemaining : 0;

    if (elapsedInPhase > 3 || phaseIndexRef.current === 0) {
      jumpToPhase(phaseIndexRef.current, true);
    } else {
      jumpToPhase(phaseIndexRef.current - 1, true);
    }
  };

  const handleNextPhase = () => {
    sounds.unlock();
    if (isCompletedRef.current) return;
    jumpToPhase(phaseIndexRef.current + 1, true);
  };

  const handleToggleMute = () => {
    sounds.unlock();
    setIsMuted((prev) => !prev);
  };

  const handleRequestFinish = () => {
    if (isCompletedRef.current) {
      finishAndOpenLog(totalElapsedSec);
      return;
    }
    if (!isPausedRef.current) {
      const now = Date.now();
      phaseRemainingMsPausedRef.current = Math.max(0, phaseEndTimeMsRef.current - now);
      accumulatedElapsedMsRef.current += Math.max(0, now - runSegmentStartMsRef.current);
      isPausedRef.current = true;
      setIsPaused(true);
      setTotalElapsedSec(Math.floor(accumulatedElapsedMsRef.current / 1000));
      wasRunningBeforeConfirmRef.current = true;
    } else {
      wasRunningBeforeConfirmRef.current = false;
    }
    setShowFinishConfirm(true);
  };

  const handleCancelFinishConfirm = () => {
    setShowFinishConfirm(false);
    if (wasRunningBeforeConfirmRef.current && !isCompletedRef.current) {
      const now = Date.now();
      phaseEndTimeMsRef.current = now + phaseRemainingMsPausedRef.current;
      runSegmentStartMsRef.current = now;
      isPausedRef.current = false;
      setIsPaused(false);
      requestWakeLock();
    }
    wasRunningBeforeConfirmRef.current = false;
  };

  const handleConfirmFinishAndLog = () => {
    const finalSec = Math.max(1, Math.round(computeCurrentElapsedMs() / 1000));
    finishAndOpenLog(finalSec);
  };

  const handleDiscard = () => {
    releaseWakeLock();
    onClose();
  };

  const currentPhase = phases[phaseIndex] || phases[0];
  const nextPhase = phases[phaseIndex + 1] || null;
  const phaseProgressPct = currentPhase
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((currentPhase.durationSeconds - phaseRemainingSec) /
              Math.max(1, currentPhase.durationSeconds)) *
              100
          )
        )
      )
    : 0;

  const totalRemainingSec = useMemo(() => {
    const futureSeconds = phases
      .slice(phaseIndex + 1)
      .reduce((acc, p) => acc + p.durationSeconds, 0);
    return Math.max(0, phaseRemainingSec + futureSeconds);
  }, [phases, phaseIndex, phaseRemainingSec]);

  const isCountdownUrgent = !isPaused && !isCompleted && phaseRemainingSec <= 3 && phaseRemainingSec >= 1;
  const methodMeta = getMethodMeta(session.method);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950 flex flex-col justify-between overflow-hidden pl-[max(0px,var(--sal))] pr-[max(0px,var(--sar))] pt-[max(0.75rem,var(--sat))] pb-[max(1rem,var(--sab))]"
      role="dialog"
      aria-modal="true"
      aria-label={`Execução ao vivo: ${session.title}`}
    >
      {/* Cabeçalho compacto */}
      <div className="px-4 sm:px-6 py-3 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
            {session.title}
          </h2>
          <div className="flex items-center gap-2 text-[11px] sm:text-xs text-slate-400 tabular-nums mt-0.5">
            <span className={`font-bold ${methodMeta.accentText}`}>
              {methodMeta.shortLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{getModalityLabel(session.modality)}</span>
            {wakeLockActive && !isPaused && !isCompleted && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <Sun className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">Tela ativa</span>
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleMute}
            className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center transition cursor-pointer touch-manipulation ${
              isMuted
                ? 'bg-rose-950/70 border-rose-800 text-rose-300'
                : 'bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800'
            }`}
            aria-label={isMuted ? 'Ativar alertas sonoros' : 'Silenciar alertas sonoros'}
            title={isMuted ? 'Ativar áudio' : 'Silenciar áudio'}
          >
            {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={handleRequestFinish}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer touch-manipulation"
            aria-label="Encerrar execução"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Área central: Fase ativa & Cronômetro */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-2xl w-full min-h-full mx-auto flex flex-col justify-center gap-5">
        {isCompleted ? (
          <div className="p-6 sm:p-8 rounded-3xl bg-slate-900 border border-emerald-700/70 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-600/60 text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1">
              <h3 className="text-xl sm:text-2xl font-black text-white">
                Treino Aeróbico Concluído
              </h3>
              <p className="text-sm text-slate-300 tabular-nums">
                Tempo total realizado: <strong className="text-emerald-400">{formatClockMMSS(totalElapsedSec)}</strong>
              </p>
              <p className="text-xs text-slate-400 pt-1">
                Abrindo o registro rápido com o tempo real preenchido...
              </p>
            </div>
            <button
              type="button"
              onClick={() => finishAndOpenLog(totalElapsedSec)}
              className="w-full min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer"
            >
              Ir para o Registro
            </button>
          </div>
        ) : (
          <>
            {/* Faixa segmentada com todos os ciclos */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
                <span>
                  Fase <strong className="text-white">{phaseIndex + 1}</strong> de {phases.length}
                </span>
                <span>
                  Decorrido <strong className="text-slate-200">{formatClockMMSS(totalElapsedSec)}</strong>
                  {' · '}
                  Restante <strong className="text-slate-200">{formatClockMMSS(totalRemainingSec)}</strong>
                </span>
              </div>

              <div className="flex items-center gap-1 h-2.5 w-full">
                {phases.map((p, idx) => {
                  const isDone = idx < phaseIndex;
                  const isCurrent = idx === phaseIndex;
                  return (
                    <div
                      key={p.id}
                      style={{ flexGrow: Math.max(1, p.durationSeconds) }}
                      title={`${p.label} (${formatClockMMSS(p.durationSeconds)})`}
                      className={`h-full rounded-full min-w-[4px] transition-opacity ${
                        isDone
                          ? 'bg-emerald-500 opacity-90'
                          : isCurrent
                          ? p.barColor
                          : 'bg-slate-800'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Painel principal da fase atual */}
            <div
              className={`p-5 sm:p-7 rounded-3xl bg-slate-900 border ${
                isCountdownUrgent ? 'border-rose-500' : currentPhase.borderColor
              } text-center space-y-4 transition-colors`}
            >
              <div className="space-y-1">
                <div className={`text-sm sm:text-base font-black tracking-tight ${currentPhase.textColor}`}>
                  {isPaused ? 'Pausado · ' : ''}
                  {currentPhase.label}
                </div>
                {currentPhase.subtitle && (
                  <p className="text-xs text-slate-400">{currentPhase.subtitle}</p>
                )}
              </div>

              {/* Cronômetro gigante */}
              <div
                className={`text-6xl sm:text-7xl lg:text-8xl font-black font-mono tabular-nums tracking-tight leading-none ${
                  isCountdownUrgent
                    ? 'text-rose-400'
                    : isPaused
                    ? 'text-slate-400'
                    : 'text-white'
                }`}
              >
                {formatClockMMSS(phaseRemainingSec)}
              </div>

              {/* Barra de progresso da fase */}
              <div className="h-2 w-full rounded-full bg-slate-950 overflow-hidden">
                <div
                  style={{ width: `${phaseProgressPct}%` }}
                  className={`h-full rounded-full ${
                    isCountdownUrgent ? 'bg-rose-500' : currentPhase.barColor
                  }`}
                />
              </div>

              {/* Metas de intensidade */}
              <div className="pt-2 border-t border-slate-800 text-xs sm:text-sm font-semibold text-slate-200 tabular-nums leading-relaxed">
                {currentPhase.intensitySummary}
              </div>
            </div>

            {/* Próxima fase */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-400">
                  {nextPhase ? 'A seguir' : 'Etapa final'}
                </div>
                <div className="text-sm font-extrabold text-white truncate mt-0.5">
                  {nextPhase ? nextPhase.label : 'Conclusão da sessão'}
                </div>
                {nextPhase && (
                  <div className="text-xs text-slate-400 truncate tabular-nums">
                    {nextPhase.intensitySummary}
                  </div>
                )}
              </div>
              {nextPhase ? (
                <div className="text-sm font-mono font-bold text-slate-200 tabular-nums shrink-0">
                  {formatClockMMSS(nextPhase.durationSeconds)}
                </div>
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              )}
            </div>
          </>
        )}
        </div>
      </div>

      {/* Confirmação inline de encerramento ou controles de execução */}
      {!isCompleted && (
        <div className="px-4 sm:px-6 pt-3 border-t border-slate-800 bg-slate-950 shrink-0">
          {showFinishConfirm ? (
            <div className="max-w-2xl mx-auto space-y-2.5">
              <div className="text-xs sm:text-sm font-bold text-white text-center">
                Deseja encerrar agora? ({formatClockMMSS(totalElapsedSec)} decorridos)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleCancelFinishConfirm}
                  className="min-h-[48px] px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold cursor-pointer touch-manipulation"
                >
                  Continuar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmFinishAndLog}
                  className="min-h-[48px] px-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer touch-manipulation"
                >
                  Encerrar e Registrar
                </button>
                <button
                  type="button"
                  onClick={handleDiscard}
                  className="min-h-[48px] px-2 rounded-xl bg-rose-950/70 hover:bg-rose-900/70 border border-rose-800 text-rose-200 text-xs font-bold cursor-pointer touch-manipulation"
                >
                  Descartar
                </button>
              </div>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto grid grid-cols-4 gap-2 sm:gap-3 items-center">
              <button
                type="button"
                onClick={handlePrevPhase}
                className="min-h-[54px] px-2 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-95 cursor-pointer touch-manipulation"
                aria-label="Voltar fase"
              >
                <SkipBack className="w-5 h-5 shrink-0" />
                <span className="text-[10px] font-bold leading-none">Voltar</span>
              </button>

              <button
                type="button"
                onClick={handleTogglePause}
                className={`min-h-[54px] px-3 rounded-2xl border font-bold flex flex-col items-center justify-center gap-1 transition active:scale-95 cursor-pointer touch-manipulation ${
                  isPaused
                    ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                    : 'bg-amber-600 hover:bg-amber-500 border-amber-500 text-white'
                }`}
                aria-label={isPaused ? 'Retomar execução' : 'Pausar execução'}
              >
                {isPaused ? (
                  <Play className="w-5 h-5 shrink-0 fill-white" />
                ) : (
                  <Pause className="w-5 h-5 shrink-0" />
                )}
                <span className="text-[10px] font-bold leading-none">
                  {isPaused ? 'Retomar' : 'Pausar'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleNextPhase}
                className="min-h-[54px] px-2 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 flex flex-col items-center justify-center gap-1 transition active:scale-95 cursor-pointer touch-manipulation"
                aria-label="Pular para próxima fase"
              >
                <SkipForward className="w-5 h-5 shrink-0" />
                <span className="text-[10px] font-bold leading-none">Pular</span>
              </button>

              <button
                type="button"
                onClick={handleRequestFinish}
                className="min-h-[54px] px-2 rounded-2xl bg-slate-900 hover:bg-rose-950/60 border border-slate-800 text-rose-400 flex flex-col items-center justify-center gap-1 transition active:scale-95 cursor-pointer touch-manipulation"
                aria-label="Finalizar execução"
              >
                <Flag className="w-5 h-5 shrink-0" />
                <span className="text-[10px] font-bold leading-none">Finalizar</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
