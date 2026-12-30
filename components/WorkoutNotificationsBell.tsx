'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CheckCheck, X } from 'lucide-react';
import { AerobicSessionLog, Client, CompletedWorkoutRecord } from '@/types';
import {
  CompletionNotificationItem,
  CompletionNotificationReadState,
  buildCompletionNotifications,
  loadNotificationReadState,
  saveNotificationReadState,
} from '@/lib/workoutNotifications';

interface WorkoutNotificationsBellProps {
  completedWorkouts: CompletedWorkoutRecord[];
  aerobicLogs: AerobicSessionLog[];
  clients: Client[];
  scopeKey: string;
  onOverlayOpenChange?: (isOpen: boolean) => void;
}

const TOAST_AUTO_DISMISS_MS = 5000;
const BASELINE_GRACE_MS = 1200;
const MAX_ITEMS = 50;

export const WorkoutNotificationsBell: React.FC<WorkoutNotificationsBellProps> = ({
  completedWorkouts,
  aerobicLogs,
  clients,
  scopeKey,
  onOverlayOpenChange,
}) => {
  const [isMounted, setIsMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [readState, setReadState] = useState<CompletionNotificationReadState>({
    readIds: [],
    allReadBeforeMs: 0,
  });
  const [activeToast, setActiveToast] = useState<CompletionNotificationItem | null>(null);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const baselineReadyRef = useRef(false);
  const baselineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isOpenRef = useRef(false);

  useEffect(() => {
    setIsMounted(true);
    return () => {
      if (baselineTimerRef.current) clearTimeout(baselineTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    isOpenRef.current = isOpen;
    onOverlayOpenChange?.(isOpen);
  }, [isOpen, onOverlayOpenChange]);

  useEffect(() => {
    return () => {
      if (isOpenRef.current) {
        onOverlayOpenChange?.(false);
      }
    };
  }, [onOverlayOpenChange]);

  // Reset read state & toast baseline whenever account scope changes
  useEffect(() => {
    setReadState(loadNotificationReadState(scopeKey));
    setActiveToast(null);
    seenIdsRef.current = new Set();
    baselineReadyRef.current = false;

    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (baselineTimerRef.current) {
      clearTimeout(baselineTimerRef.current);
    }
    baselineTimerRef.current = setTimeout(() => {
      baselineReadyRef.current = true;
      baselineTimerRef.current = null;
    }, BASELINE_GRACE_MS);

    return () => {
      if (baselineTimerRef.current) {
        clearTimeout(baselineTimerRef.current);
        baselineTimerRef.current = null;
      }
    };
  }, [scopeKey]);

  const notifications = useMemo(
    () =>
      buildCompletionNotifications(
        completedWorkouts,
        aerobicLogs,
        clients,
        readState,
        MAX_ITEMS
      ),
    [completedWorkouts, aerobicLogs, clients, readState]
  );

  const unreadCount = useMemo(
    () => notifications.reduce((acc, item) => acc + (item.isRead ? 0 : 1), 0),
    [notifications]
  );

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setActiveToast(null);
  }, []);

  // Detect newly completed workouts after initial hydration grace window
  useEffect(() => {
    if (!isMounted) return;

    const seen = seenIdsRef.current;
    const newlyArrived: CompletionNotificationItem[] = [];

    for (const item of notifications) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        if (baselineReadyRef.current && !item.isRead) {
          newlyArrived.push(item);
        }
      }
    }

    if (newlyArrived.length > 0 && !isOpenRef.current) {
      const latest = newlyArrived.reduce((best, curr) =>
        curr.timestampMs > best.timestampMs ? curr : best
      );
      setActiveToast(latest);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setActiveToast(null);
        toastTimerRef.current = null;
      }, TOAST_AUTO_DISMISS_MS);
    }
  }, [notifications, isMounted]);

  // Close popover / sheet on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const markItemAsRead = useCallback(
    (itemId: string) => {
      setReadState((prev) => {
        if (prev.readIds.includes(itemId)) return prev;
        const next: CompletionNotificationReadState = {
          ...prev,
          readIds: [...prev.readIds, itemId],
        };
        saveNotificationReadState(scopeKey, next);
        return next;
      });
    },
    [scopeKey]
  );

  const handleMarkAllAsRead = useCallback(() => {
    const maxItemTimestamp = notifications.reduce(
      (max, item) => (item.timestampMs > max ? item.timestampMs : max),
      0
    );
    const next: CompletionNotificationReadState = {
      readIds: [],
      allReadBeforeMs: Math.max(Date.now(), maxItemTimestamp),
    };
    setReadState(next);
    saveNotificationReadState(scopeKey, next);
    dismissToast();
  }, [notifications, scopeKey, dismissToast]);

  const handleToggleOpen = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        dismissToast();
      }
      return next;
    });
  };

  const handleToastClick = () => {
    if (activeToast) {
      markItemAsRead(activeToast.id);
    }
    dismissToast();
    setIsOpen(true);
  };

  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <>
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={
          unreadCount > 0
            ? `Notificações de treinos finalizados (${unreadCount} não lidas)`
            : 'Notificações de treinos finalizados'
        }
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title="Treinos finalizados"
        className={`relative flex items-center justify-center min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl border transition cursor-pointer touch-manipulation shrink-0 ${
          isOpen
            ? 'bg-slate-800 border-emerald-500/60 text-white'
            : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
        }`}
      >
        <Bell className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-bold leading-none flex items-center justify-center tabular-nums border border-slate-950"
          >
            {badgeLabel}
          </span>
        )}
      </button>

      {isMounted &&
        activeToast &&
        !isOpen &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            className={`fixed z-[85] bottom-[calc(4.75rem+var(--sab))] left-3 right-3 sm:left-auto sm:right-6 sm:top-20 sm:bottom-auto sm:w-80 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden ${
              activeToast.kind === 'aerobico'
                ? 'border-l-4 border-l-cyan-500'
                : 'border-l-4 border-l-emerald-500'
            }`}
          >
            <div className="flex items-start gap-2.5 p-3">
              <button
                type="button"
                onClick={handleToastClick}
                className="flex-1 min-w-0 text-left cursor-pointer touch-manipulation"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[13px] font-bold text-white truncate">
                    {activeToast.clientName}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400 tabular-nums shrink-0">
                    {activeToast.dateLabel} · {activeToast.timeLabel}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-300 truncate">
                  {activeToast.workoutTitle}
                  <span
                    className={
                      activeToast.kind === 'aerobico'
                        ? ' text-cyan-400'
                        : ' text-emerald-400'
                    }
                  >
                    {' '}
                    · {activeToast.kind === 'aerobico' ? 'Aeróbico' : 'Musculação'}
                  </span>
                </p>
              </button>
              <button
                type="button"
                onClick={dismissToast}
                aria-label="Fechar aviso"
                className="min-w-[32px] min-h-[32px] -mr-1 -mt-1 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>,
          document.body
        )}

      {isMounted &&
        isOpen &&
        createPortal(
          <div className="fixed inset-0 z-[90] flex items-end sm:items-start justify-center sm:justify-end">
            {/* Backdrop */}
            <button
              type="button"
              aria-label="Fechar notificações"
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-slate-950/70 sm:bg-slate-950/40 cursor-default"
            />

            {/* Mobile bottom sheet / Desktop anchored popover */}
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="workout-notifications-title"
              className="relative z-10 w-full sm:w-96 sm:mt-16 sm:mr-6 max-h-[78dvh] sm:max-h-[70vh] flex flex-col bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-2xl overflow-hidden pb-[max(1rem,var(--sab))] sm:pb-0"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3 border-b border-slate-800 shrink-0">
                <div className="min-w-0">
                  <h2
                    id="workout-notifications-title"
                    className="text-sm sm:text-base font-bold text-white leading-tight truncate"
                  >
                    Treinos finalizados
                  </h2>
                  <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                    {unreadCount > 0
                      ? unreadCount === 1
                        ? '1 não lido'
                        : `${unreadCount} não lidos`
                      : 'Tudo lido'}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllAsRead}
                      className="min-h-[40px] px-2.5 flex items-center gap-1.5 rounded-xl text-xs font-semibold text-emerald-400 hover:text-emerald-300 hover:bg-slate-800 transition cursor-pointer touch-manipulation whitespace-nowrap"
                    >
                      <CheckCheck className="w-4 h-4 shrink-0" />
                      <span>Marcar tudo</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="Fechar painel"
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer touch-manipulation"
                  >
                    <X className="w-4.5 h-4.5" />
                  </button>
                </div>
              </div>

              {/* List */}
              <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-slate-800">
                {notifications.length === 0 ? (
                  <div className="px-4 py-10 text-center">
                    <Bell className="w-7 h-7 text-slate-600 mx-auto mb-2.5" />
                    <p className="text-sm font-medium text-slate-300">
                      Nenhum treino finalizado registrado ainda
                    </p>
                  </div>
                ) : (
                  notifications.map((item) => {
                    const isUnread = !item.isRead;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (isUnread) markItemAsRead(item.id);
                        }}
                        className={`w-full text-left px-4 py-3.5 min-h-[56px] flex items-start justify-between gap-3 transition cursor-pointer touch-manipulation ${
                          isUnread
                            ? 'bg-slate-800/70 hover:bg-slate-800'
                            : 'bg-slate-900 hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`text-sm truncate ${
                                isUnread
                                  ? 'font-bold text-white'
                                  : 'font-semibold text-slate-300'
                              }`}
                            >
                              {item.clientName}
                            </span>
                            {isUnread && (
                              <span className="text-[11px] font-bold text-emerald-400 shrink-0">
                                Novo
                              </span>
                            )}
                          </div>
                          <p
                            className={`mt-0.5 text-xs truncate ${
                              isUnread ? 'text-slate-200' : 'text-slate-400'
                            }`}
                          >
                            {item.workoutTitle}
                            <span
                              className={
                                item.kind === 'aerobico'
                                  ? ' text-cyan-400'
                                  : ' text-emerald-400'
                              }
                            >
                              {' '}
                              · {item.kind === 'aerobico' ? 'Aeróbico' : 'Musculação'}
                            </span>
                          </p>
                        </div>

                        <div className="text-right shrink-0 pt-0.5 tabular-nums">
                          <div
                            className={`text-xs font-bold leading-tight ${
                              isUnread ? 'text-white' : 'text-slate-400'
                            }`}
                          >
                            {item.timeLabel}
                          </div>
                          {item.dateLabel && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {item.dateLabel}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
