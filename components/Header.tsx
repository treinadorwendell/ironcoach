'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dumbbell,
  ShieldCheck,
  GraduationCap,
  Settings,
  Users,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';
import { CloudSyncBadge } from './CloudSyncBadge';
import { WorkoutNotificationsBell } from './WorkoutNotificationsBell';
import { User } from 'firebase/auth';
import {
  TrainerProfile,
  AppUserRole,
  Client,
  CompletedWorkoutRecord,
  AerobicSessionLog,
} from '@/types';

interface HeaderProps {
  activeClientName?: string;
  currentUser?: User | null;
  trainerProfile?: TrainerProfile | null;
  onLogout?: () => void;
  onOpenTrainerProfile?: () => void;
  onOpenStudentSettings?: () => void;
  appRole?: AppUserRole;
  onChangeRole?: (role: AppUserRole) => void;
  isStudentAccountLocked?: boolean;
  clients?: Client[];
  activeStudentId?: string;
  onSelectStudentId?: (studentId: string) => void;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  completedWorkouts?: CompletedWorkoutRecord[];
  aerobicLogs?: AerobicSessionLog[];
  notificationScopeKey?: string;
}

const COMPACT_VIEWPORT_QUERY = '(max-width: 1023px)';
const AUTO_HIDE_DELAY_MS = 3000;
const HOLD_ACTIVATION_MS = 3000;
const TOP_EDGE_TOLERANCE_PX = 10;
const PULL_DOWN_THRESHOLD_PX = 36;
const PULL_CANCEL_THRESHOLD_PX = 16;

interface PullHoldGesture {
  source: 'touch' | 'pointer';
  pointerId?: number;
  startX: number;
  startY: number;
  blocked: boolean;
  holdArmed: boolean;
  holdAnchorY: number | null;
  revealed: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activeClientName,
  currentUser,
  trainerProfile,
  onOpenTrainerProfile,
  onOpenStudentSettings,
  appRole = 'trainer',
  onChangeRole,
  isStudentAccountLocked = false,
  clients = [],
  activeStudentId,
  onSelectStudentId,
  scrollContainerRef,
  completedWorkouts = [],
  aerobicLogs = [],
  notificationScopeKey = 'local',
}) => {
  const [isCompactVisible, setIsCompactVisible] = useState(true);
  const headerRef = useRef<HTMLElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInteractingRef = useRef(false);
  const isCloudOverlayOpenRef = useRef(false);
  const isPwaOverlayOpenRef = useRef(false);
  const isNotificationsOverlayOpenRef = useRef(false);
  const pullGestureRef = useRef<PullHoldGesture | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const isCompactViewport = useCallback(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(COMPACT_VIEWPORT_QUERY).matches;
  }, []);

  const isHeaderBusy = useCallback(() => {
    return (
      isInteractingRef.current ||
      isCloudOverlayOpenRef.current ||
      isPwaOverlayOpenRef.current ||
      isNotificationsOverlayOpenRef.current
    );
  }, []);

  const scheduleAutoHide = useCallback(() => {
    clearHideTimer();
    if (!isCompactViewport() || isHeaderBusy()) return;
    hideTimerRef.current = setTimeout(() => {
      if (isCompactViewport() && !isHeaderBusy()) {
        setIsCompactVisible(false);
      }
    }, AUTO_HIDE_DELAY_MS);
  }, [clearHideTimer, isCompactViewport, isHeaderBusy]);

  const handleCloudOverlayChange = useCallback(
    (open: boolean) => {
      const prev = isCloudOverlayOpenRef.current;
      isCloudOverlayOpenRef.current = open;
      if (!isCompactViewport()) return;
      if (open) {
        clearHideTimer();
        setIsCompactVisible(true);
      } else if (prev) {
        scheduleAutoHide();
      }
    },
    [clearHideTimer, isCompactViewport, scheduleAutoHide]
  );

  const handlePwaOverlayChange = useCallback(
    (open: boolean) => {
      const prev = isPwaOverlayOpenRef.current;
      isPwaOverlayOpenRef.current = open;
      if (!isCompactViewport()) return;
      if (open) {
        clearHideTimer();
        setIsCompactVisible(true);
      } else if (prev) {
        scheduleAutoHide();
      }
    },
    [clearHideTimer, isCompactViewport, scheduleAutoHide]
  );

  const handleNotificationsOverlayChange = useCallback(
    (open: boolean) => {
      const prev = isNotificationsOverlayOpenRef.current;
      isNotificationsOverlayOpenRef.current = open;
      if (!isCompactViewport()) return;
      if (open) {
        clearHideTimer();
        setIsCompactVisible(true);
      } else if (prev) {
        scheduleAutoHide();
      }
    },
    [clearHideTimer, isCompactViewport, scheduleAutoHide]
  );

  const isAtTopEdge = useCallback(() => {
    if (typeof window === 'undefined') return false;
    const winTop = Math.max(window.scrollY || 0, document.documentElement.scrollTop || 0);
    const containerTop = scrollContainerRef?.current?.scrollTop || 0;
    return Math.max(winTop, containerTop) <= TOP_EDGE_TOLERANCE_PX;
  }, [scrollContainerRef]);

  const isInsideOtherFixedOrScrolledElement = useCallback(
    (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const scrollEl = scrollContainerRef?.current || null;
      let node: HTMLElement | null = target;

      while (
        node &&
        node !== scrollEl &&
        node !== document.body &&
        node !== document.documentElement
      ) {
        if (node === headerRef.current) return false;
        if (node.classList.contains('BottomNav')) return true;
        if (node.hasAttribute('data-app-shell')) return false;
        if (node.getAttribute('role') === 'dialog') return true;

        const style = window.getComputedStyle(node);
        if (style.position === 'fixed' && !node.classList.contains('Header')) {
          return true;
        }

        // Ignora contêineres roláveis internos que ainda não atingiram o próprio topo
        if (
          (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
          node.scrollTop > TOP_EDGE_TOLERANCE_PX
        ) {
          return true;
        }

        node = node.parentElement;
      }
      return false;
    },
    [scrollContainerRef]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mq = window.matchMedia(COMPACT_VIEWPORT_QUERY);

    // Ao abrir o app em celular ou tablet, inicia visível por 3 segundos e depois recolhe
    if (mq.matches) {
      scheduleAutoHide();
    }

    const cancelActiveGesture = () => {
      const active = pullGestureRef.current;
      clearHoldTimer();
      pullGestureRef.current = null;
      if (active?.revealed) {
        scheduleAutoHide();
      }
    };

    const startPullGesture = (
      source: 'touch' | 'pointer',
      x: number,
      y: number,
      target: EventTarget | null,
      pointerId?: number
    ) => {
      cancelActiveGesture();
      if (!mq.matches) return;

      const isBlockedFormControl =
        source === 'pointer' &&
        target instanceof HTMLElement &&
        Boolean(target.closest('input, textarea, select, option'));

      pullGestureRef.current = {
        source,
        pointerId,
        startX: x,
        startY: y,
        blocked: isBlockedFormControl || isInsideOtherFixedOrScrolledElement(target),
        holdArmed: false,
        holdAnchorY: null,
        revealed: false,
      };
    };

    const updatePullGesture = (
      source: 'touch' | 'pointer',
      x: number,
      y: number,
      pointerId?: number
    ) => {
      const gesture = pullGestureRef.current;
      if (!gesture || gesture.source !== source) return;
      if (pointerId !== undefined && gesture.pointerId !== pointerId) return;
      if (!mq.matches || gesture.blocked || gesture.revealed) {
        return;
      }

      if (!isAtTopEdge()) {
        if (gesture.holdArmed) {
          clearHoldTimer();
          gesture.holdArmed = false;
          gesture.holdAnchorY = null;
        }
        return;
      }

      // Arraste de cima para baixo (dedo desce na tela no topo máximo)
      const downwardDelta = y - gesture.startY;
      const horizontalDelta = Math.abs(x - gesture.startX);

      if (!gesture.holdArmed) {
        if (
          downwardDelta >= PULL_DOWN_THRESHOLD_PX &&
          downwardDelta > horizontalDelta * 1.25
        ) {
          gesture.holdArmed = true;
          gesture.holdAnchorY = y;
          clearHoldTimer();
          holdTimerRef.current = setTimeout(() => {
            holdTimerRef.current = null;
            if (
              !mq.matches ||
              pullGestureRef.current !== gesture ||
              !gesture.holdArmed ||
              !isAtTopEdge()
            ) {
              return;
            }
            gesture.holdArmed = false;
            gesture.holdAnchorY = null;
            gesture.revealed = true;
            // Exibe diretamente ao completar 3s e aguarda soltar o toque para contar os 3s de recolhimento
            clearHideTimer();
            setIsCompactVisible(true);
          }, HOLD_ACTIVATION_MS);
        }
      } else {
        const pulledBackFromAnchor =
          gesture.holdAnchorY !== null &&
          gesture.holdAnchorY - y > PULL_CANCEL_THRESHOLD_PX;
        const pulledBackUp =
          downwardDelta < PULL_CANCEL_THRESHOLD_PX || pulledBackFromAnchor;
        const driftedHorizontally =
          horizontalDelta > Math.max(downwardDelta * 1.25, 60);
        if (pulledBackUp || driftedHorizontally) {
          clearHoldTimer();
          gesture.holdArmed = false;
          gesture.holdAnchorY = null;
        }
      }
    };

    const endPullGesture = (source: 'touch' | 'pointer', pointerId?: number) => {
      const gesture = pullGestureRef.current;
      if (!gesture || gesture.source !== source) return;
      if (pointerId !== undefined && gesture.pointerId !== pointerId) return;

      const wasRevealed = gesture.revealed;
      clearHoldTimer();
      pullGestureRef.current = null;

      if (wasRevealed && mq.matches) {
        scheduleAutoHide();
      }
    };

    const handleMediaChange = (e: MediaQueryListEvent) => {
      clearHoldTimer();
      pullGestureRef.current = null;
      if (e.matches) {
        setIsCompactVisible(true);
        scheduleAutoHide();
      } else {
        clearHideTimer();
        setIsCompactVisible(true);
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (!mq.matches || e.touches.length !== 1) {
        cancelActiveGesture();
        return;
      }
      const t = e.touches[0];
      startPullGesture('touch', t.clientX, t.clientY, e.target);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!mq.matches || e.touches.length !== 1) {
        cancelActiveGesture();
        return;
      }
      const t = e.touches[0];
      updatePullGesture('touch', t.clientX, t.clientY);
    };

    const handleTouchEnd = () => {
      endPullGesture('touch');
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 0 || !mq.matches) return;
      startPullGesture('pointer', e.clientX, e.clientY, e.target, e.pointerId);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !mq.matches) return;
      updatePullGesture('pointer', e.clientX, e.clientY, e.pointerId);
    };

    const handlePointerUpOrCancel = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      endPullGesture('pointer', e.pointerId);
    };

    const handleScroll = () => {
      const gesture = pullGestureRef.current;
      if (gesture && !gesture.revealed && !isAtTopEdge()) {
        clearHoldTimer();
        gesture.holdArmed = false;
        gesture.holdAnchorY = null;
      }
    };

    const handleDragStart = (e: DragEvent) => {
      const gesture = pullGestureRef.current;
      if (gesture && gesture.source === 'pointer' && !gesture.blocked) {
        e.preventDefault();
      }
    };

    const handleVisibilityOrBlur = () => {
      if (document.hidden) {
        cancelActiveGesture();
      }
    };

    mq.addEventListener('change', handleMediaChange);
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUpOrCancel, { passive: true });
    window.addEventListener('pointercancel', handlePointerUpOrCancel, { passive: true });
    window.addEventListener('dragstart', handleDragStart);
    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    window.addEventListener('blur', cancelActiveGesture);
    document.addEventListener('visibilitychange', handleVisibilityOrBlur);

    return () => {
      clearHideTimer();
      clearHoldTimer();
      pullGestureRef.current = null;
      mq.removeEventListener('change', handleMediaChange);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUpOrCancel);
      window.removeEventListener('pointercancel', handlePointerUpOrCancel);
      window.removeEventListener('dragstart', handleDragStart);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('blur', cancelActiveGesture);
      document.removeEventListener('visibilitychange', handleVisibilityOrBlur);
    };
  }, [
    clearHideTimer,
    clearHoldTimer,
    isAtTopEdge,
    isInsideOtherFixedOrScrolledElement,
    scheduleAutoHide,
  ]);

  const handleHeaderInteractionStart = () => {
    if (!isCompactViewport()) return;
    setIsCompactVisible(true);
    scheduleAutoHide();
  };

  const handleHeaderFocusCapture = (e: React.FocusEvent<HTMLElement>) => {
    if (!isCompactViewport()) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') {
      isInteractingRef.current = true;
      clearHideTimer();
    } else {
      scheduleAutoHide();
    }
  };

  const handleHeaderBlurCapture = (e: React.FocusEvent<HTMLElement>) => {
    if (!isCompactViewport()) return;
    const nextTarget = e.relatedTarget as HTMLElement | null;
    const nextTag = nextTarget?.tagName;
    if (
      nextTarget &&
      headerRef.current?.contains(nextTarget) &&
      (nextTag === 'SELECT' || nextTag === 'INPUT' || nextTag === 'TEXTAREA')
    ) {
      return;
    }
    isInteractingRef.current = false;
    scheduleAutoHide();
  };

  const trainerDisplayName =
    trainerProfile?.name?.trim() ||
    currentUser?.displayName ||
    currentUser?.email ||
    '';

  const currentStudent =
    clients.find((c) => c.id === activeStudentId) || clients[0] || null;

  const isTrainer = !isStudentAccountLocked && appRole === 'trainer';
  const handleLogoClick = isTrainer ? onOpenTrainerProfile : onOpenStudentSettings;

  // Se o seletor de aluno for desmontado enquanto estava focado, garante que o recolhimento volte a funcionar
  useEffect(() => {
    if (isTrainer && isInteractingRef.current) {
      isInteractingRef.current = false;
      scheduleAutoHide();
    }
  }, [isTrainer, scheduleAutoHide]);

  return (
    <header
      ref={headerRef}
      onPointerDown={handleHeaderInteractionStart}
      onFocusCapture={handleHeaderFocusCapture}
      onBlurCapture={handleHeaderBlurCapture}
      className={`Header relative shrink-0 z-30 w-full bg-slate-950 lg:bg-slate-950/95 lg:backdrop-blur-md pt-[max(var(--sat),env(safe-area-inset-top,0px))] transition-colors duration-200 lg:border-b lg:border-slate-800 ${
        isCompactVisible
          ? 'border-b border-slate-800'
          : 'border-b border-transparent'
      }`}
    >
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none lg:grid-rows-[1fr] lg:opacity-100 lg:pointer-events-auto ${
          isCompactVisible
            ? 'grid-rows-[1fr] opacity-100 pointer-events-auto'
            : 'grid-rows-[0fr] opacity-0 pointer-events-none'
        }`}
      >
        <div className="overflow-hidden">
          {/* Barra principal do cabeçalho posicionada abaixo da área segura do iOS (Notch / Dynamic Island) */}
          <nav
            aria-label="Cabeçalho principal"
            className="w-full flex items-center justify-between gap-1.5 min-[390px]:gap-2 sm:gap-3 pl-[max(0.625rem,var(--sal))] pr-[max(0.625rem,var(--sar))] sm:pl-[max(1.25rem,var(--sal))] sm:pr-[max(1.25rem,var(--sar))] lg:pl-[max(1.5rem,var(--sal))] lg:pr-[max(1.5rem,var(--sar))] py-2 sm:py-3"
          >
        {/* Brand & Profile / Settings trigger */}
        <button
          type="button"
          onClick={handleLogoClick}
          className={`flex-1 flex items-center gap-2 sm:gap-3 min-w-0 min-h-[44px] py-0.5 rounded-2xl text-left ${
            handleLogoClick ? 'cursor-pointer group select-none' : ''
          }`}
          title={
            isTrainer
              ? 'Abrir perfil do treinador'
              : 'Configurações do Aluno (Editar dados, senha e sair)'
          }
        >
          <div className="relative flex-shrink-0">
            <div
              className={`w-8 h-8 min-[380px]:w-9 min-[380px]:h-9 sm:w-10 sm:h-10 lg:w-11 lg:h-11 rounded-xl sm:rounded-2xl overflow-hidden flex items-center justify-center transition ${
                isTrainer
                  ? 'bg-emerald-600 group-hover:scale-105'
                  : 'bg-cyan-600 group-hover:scale-105'
              }`}
            >
              {trainerProfile?.logoDataUrl ? (
                <img
                  src={trainerProfile.logoDataUrl}
                  alt="Logo IronCoach"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Dumbbell className="w-4 h-4 min-[380px]:w-4.5 min-[380px]:h-4.5 sm:w-5 sm:h-5 text-white" />
              )}
            </div>
            {!isTrainer && (
              <span className="absolute -bottom-1 -right-1 w-4 h-4 sm:w-4.5 sm:h-4.5 rounded-full bg-slate-900 border border-slate-800 text-cyan-400 flex items-center justify-center group-hover:bg-cyan-500 group-hover:text-slate-950 transition">
                <Settings className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-extrabold text-[13px] min-[380px]:text-sm sm:text-base lg:text-lg tracking-tight text-white leading-tight truncate group-hover:text-cyan-300 transition">
                IronCoach
              </span>
              {!isTrainer && (
                <span className="text-[10px] font-bold text-cyan-400 hidden sm:inline whitespace-nowrap">
                  · {isStudentAccountLocked ? 'Portal do Aluno' : 'Pré-visualização Aluno'}
                </span>
              )}
            </div>
            <p className="text-[10px] sm:text-xs text-slate-400 truncate max-w-full">
              {!isTrainer ? (
                <span>
                  {currentStudent ? (
                    <>
                      Aluno: <strong className="text-cyan-400 font-semibold">{currentStudent.name}</strong>
                    </>
                  ) : (
                    <span className="text-amber-400 font-semibold">Visão do Aluno</span>
                  )}
                </span>
              ) : activeClientName ? (
                <span>
                  {trainerDisplayName ? (
                    <>
                      <strong className="text-slate-200 font-semibold">{trainerDisplayName}</strong>
                      {' • '}
                    </>
                  ) : null}
                  Aluno: <strong className="text-emerald-400 font-semibold">{activeClientName}</strong>
                </span>
              ) : trainerDisplayName ? (
                <span className="truncate inline-block max-w-full text-emerald-400 font-semibold">
                  {trainerDisplayName}
                </span>
              ) : (
                'Gestão & Prescrição'
              )}
            </p>
          </div>
        </button>

        {/* Center/Right: Trainer Preview Switcher (hidden for locked Student login) + Cloud Sync/Offline/PWA */}
        <div className="flex items-center gap-1 min-[380px]:gap-1.5 sm:gap-2.5 shrink-0">
          {!isStudentAccountLocked && onChangeRole && (
            <div className="flex items-center gap-0.5 sm:gap-1 bg-slate-900 lg:bg-slate-900/95 border border-slate-800 p-0.5 sm:p-1 rounded-xl">
              <button
                type="button"
                onClick={() => onChangeRole('trainer')}
                title="Painel Exclusivo do Treinador (Gestão Completa)"
                aria-label="Modo Treinador"
                className={`flex items-center justify-center gap-1 px-1.5 min-[380px]:px-2 sm:px-2.5 py-1.5 min-h-[36px] rounded-lg text-[10px] sm:text-xs font-bold transition whitespace-nowrap cursor-pointer touch-manipulation ${
                  isTrainer
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden min-[355px]:inline">Treinador</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeRole('student')}
                title="Pré-visualizar Visão do Aluno (Treino, Dieta e Progresso)"
                aria-label="Aluno"
                className={`flex items-center justify-center gap-1 px-1.5 min-[380px]:px-2 sm:px-2.5 py-1.5 min-h-[36px] rounded-lg text-[10px] sm:text-xs font-bold transition whitespace-nowrap cursor-pointer touch-manipulation ${
                  !isTrainer
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden min-[355px]:inline">Aluno</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 min-[380px]:gap-1.5 sm:gap-2">
            {isTrainer && (
              <WorkoutNotificationsBell
                completedWorkouts={completedWorkouts}
                aerobicLogs={aerobicLogs}
                clients={clients}
                scopeKey={notificationScopeKey}
                onOverlayOpenChange={handleNotificationsOverlayChange}
              />
            )}
            <CloudSyncBadge onOverlayOpenChange={handleCloudOverlayChange} />
            <OfflineIndicator />
          </div>

          <PWAInstallButton onOverlayOpenChange={handlePwaOverlayChange} />
        </div>
      </nav>

      {/* Seletor de aluno quando o treinador ativa o modo "Ver como Aluno" */}
      {!isTrainer && !isStudentAccountLocked && onSelectStudentId && clients.length > 0 && (
        <div className="w-full border-t border-slate-800 bg-slate-900 lg:border-slate-800/80 lg:bg-slate-900/90 pl-[max(0.75rem,var(--sal))] pr-[max(0.75rem,var(--sar))] sm:pl-[max(1.25rem,var(--sal))] sm:pr-[max(1.25rem,var(--sar))] lg:pl-[max(1.5rem,var(--sal))] lg:pr-[max(1.5rem,var(--sar))] py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-cyan-300 shrink-0">
            <Users className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>Pré-visualizando:</span>
          </div>
          <select
            aria-label="Selecionar aluno para pré-visualização"
            value={currentStudent?.id || ''}
            onChange={(e) => onSelectStudentId(e.target.value)}
            className="flex-1 max-w-xs h-8 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-cyan-500 cursor-pointer"
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}
        </div>
      </div>
    </header>
  );
};
