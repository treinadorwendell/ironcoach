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
import { User } from 'firebase/auth';
import { TrainerProfile, AppUserRole, Client } from '@/types';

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
}

const COMPACT_VIEWPORT_QUERY = '(max-width: 1023px)';
const AUTO_HIDE_DELAY_MS = 3000;
const TOP_EDGE_TOLERANCE_PX = 8;
const UPWARD_SWIPE_MIN_PX = 32;
const UPWARD_SWIPE_MAX_DURATION_MS = 650;
const DOUBLE_SWIPE_WINDOW_MS = 900;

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
}) => {
  const [isCompactVisible, setIsCompactVisible] = useState(true);
  const headerRef = useRef<HTMLElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInteractingRef = useRef(false);
  const firstUpSwipeRef = useRef<{ timestamp: number } | null>(null);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    startedAtTop: boolean;
    blocked: boolean;
  } | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const isCompactViewport = useCallback(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(COMPACT_VIEWPORT_QUERY).matches;
  }, []);

  const scheduleAutoHide = useCallback(() => {
    clearHideTimer();
    if (!isCompactViewport() || isInteractingRef.current) return;
    hideTimerRef.current = setTimeout(() => {
      if (isCompactViewport() && !isInteractingRef.current) {
        setIsCompactVisible(false);
      }
    }, AUTO_HIDE_DELAY_MS);
  }, [clearHideTimer, isCompactViewport]);

  const revealHeaderTemporarily = useCallback(() => {
    if (!isCompactViewport()) return;
    setIsCompactVisible(true);
    scheduleAutoHide();
  }, [isCompactViewport, scheduleAutoHide]);

  const getCurrentScrollTop = useCallback(() => {
    const winTop =
      typeof window !== 'undefined'
        ? Math.max(window.scrollY || 0, document.documentElement.scrollTop || 0)
        : 0;
    const containerTop = scrollContainerRef?.current?.scrollTop || 0;
    return Math.max(winTop, containerTop);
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
        if (node.scrollTop > TOP_EDGE_TOLERANCE_PX) return true;
        if (node.getAttribute('role') === 'dialog') return true;
        const pos = window.getComputedStyle(node).position;
        if (pos === 'fixed' && !node.classList.contains('Header')) {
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

    const handleMediaChange = (e: MediaQueryListEvent) => {
      firstUpSwipeRef.current = null;
      touchStartRef.current = null;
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
        touchStartRef.current = null;
        return;
      }
      const t = e.touches[0];
      touchStartRef.current = {
        x: t.clientX,
        y: t.clientY,
        time: Date.now(),
        startedAtTop: getCurrentScrollTop() <= TOP_EDGE_TOLERANCE_PX,
        blocked: isInsideOtherFixedOrScrolledElement(e.target),
      };
    };

    const handleTouchEnd = (e: TouchEvent) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!mq.matches || !start || start.blocked || e.changedTouches.length === 0) {
        firstUpSwipeRef.current = null;
        return;
      }

      const endTouch = e.changedTouches[0];
      const now = Date.now();
      const upwardDelta = start.y - endTouch.clientY;
      const horizontalDelta = Math.abs(endTouch.clientX - start.x);
      const duration = now - start.time;

      const isValidUpwardSwipe =
        upwardDelta >= UPWARD_SWIPE_MIN_PX &&
        upwardDelta > horizontalDelta * 1.35 &&
        duration <= UPWARD_SWIPE_MAX_DURATION_MS;

      if (!isValidUpwardSwipe) {
        firstUpSwipeRef.current = null;
        return;
      }

      // Segundo deslize consecutivo para cima dentro da janela -> reexibe a barra por 3s
      if (
        firstUpSwipeRef.current &&
        now - firstUpSwipeRef.current.timestamp <= DOUBLE_SWIPE_WINDOW_MS
      ) {
        firstUpSwipeRef.current = null;
        revealHeaderTemporarily();
        return;
      }

      // Primeiro deslize para cima só conta se iniciado no topo máximo da página
      if (start.startedAtTop) {
        firstUpSwipeRef.current = { timestamp: now };
      } else {
        firstUpSwipeRef.current = null;
      }
    };

    const handleTouchCancel = () => {
      touchStartRef.current = null;
      firstUpSwipeRef.current = null;
    };

    mq.addEventListener('change', handleMediaChange);
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchCancel, { passive: true });

    return () => {
      clearHideTimer();
      mq.removeEventListener('change', handleMediaChange);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, [
    clearHideTimer,
    getCurrentScrollTop,
    isInsideOtherFixedOrScrolledElement,
    revealHeaderTemporarily,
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

  return (
    <header
      ref={headerRef}
      onPointerDown={handleHeaderInteractionStart}
      onFocusCapture={handleHeaderFocusCapture}
      onBlurCapture={handleHeaderBlurCapture}
      className={`Header relative shrink-0 z-30 w-full bg-slate-950/95 backdrop-blur-md pt-[max(var(--sat),env(safe-area-inset-top,0px))] transition-colors duration-200 lg:border-b lg:border-slate-800 ${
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
            className="w-full flex items-center justify-between gap-2 sm:gap-3 pl-[max(0.75rem,var(--sal))] pr-[max(0.75rem,var(--sar))] sm:pl-[max(1.25rem,var(--sal))] sm:pr-[max(1.25rem,var(--sar))] lg:pl-[max(1.5rem,var(--sal))] lg:pr-[max(1.5rem,var(--sar))] py-2.5 sm:py-3"
          >
        {/* Brand & Profile / Settings trigger */}
        <button
          type="button"
          onClick={handleLogoClick}
          className={`flex items-center gap-2 sm:gap-3 min-w-0 min-h-[44px] py-0.5 rounded-2xl text-left ${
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
              className={`w-9 h-9 sm:w-10 sm:h-10 lg:w-11 lg:h-11 rounded-2xl overflow-hidden flex items-center justify-center  transition ${
                isTrainer
                  ? 'bg-emerald-600  group-hover:scale-105'
                  : 'bg-cyan-600  group-hover:scale-105'
              }`}
            >
              {trainerProfile?.logoDataUrl ? (
                <img
                  src={trainerProfile.logoDataUrl}
                  alt="Logo IronCoach"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Dumbbell className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-white" />
              )}
            </div>
            {!isTrainer && (
              <span className="absolute -bottom-1 -right-1 w-4 h-4 sm:w-4.5 sm:h-4.5 rounded-full bg-slate-900 border border-slate-800 text-cyan-400 flex items-center justify-center  group-hover:bg-cyan-500 group-hover:text-slate-950 transition">
                <Settings className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-sm sm:text-base lg:text-lg tracking-tight text-white leading-tight whitespace-nowrap group-hover:text-cyan-300 transition">
                IronCoach
              </span>
              {!isTrainer && (
                <span className="text-[10px] font-bold text-cyan-400 hidden sm:inline whitespace-nowrap">
                  · {isStudentAccountLocked ? 'Portal do Aluno' : 'Pré-visualização Aluno'}
                </span>
              )}
            </div>
            <p className="text-[10px] sm:text-xs text-slate-400 truncate max-w-[130px] min-[390px]:max-w-[155px] min-[414px]:max-w-[180px] sm:max-w-xs">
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
                <span className="truncate inline-block text-emerald-400 font-semibold">
                  {trainerDisplayName}
                </span>
              ) : (
                'Gestão & Prescrição'
              )}
            </p>
          </div>
        </button>

        {/* Center/Right: Trainer Preview Switcher (hidden for locked Student login) + Cloud Sync/Offline/PWA */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {!isStudentAccountLocked && onChangeRole && (
            <div className="flex items-center gap-0.5 sm:gap-1 bg-slate-900/95 border border-slate-800 p-1 rounded-xl ">
              <button
                type="button"
                onClick={() => onChangeRole('trainer')}
                title="Painel Exclusivo do Treinador (Gestão Completa)"
                className={`flex items-center gap-1 px-2 sm:px-2.5 py-1.5 min-h-[34px] rounded-lg text-[10px] sm:text-xs font-bold transition whitespace-nowrap cursor-pointer touch-manipulation ${
                  isTrainer
                    ? 'bg-emerald-600 text-white  '
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Treinador</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeRole('student')}
                title="Pré-visualizar Visão do Aluno (Treino, Dieta e Progresso)"
                className={`flex items-center gap-1 px-2 sm:px-2.5 py-1.5 min-h-[34px] rounded-lg text-[10px] sm:text-xs font-bold transition whitespace-nowrap cursor-pointer touch-manipulation ${
                  !isTrainer
                    ? 'bg-cyan-600 text-white  '
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden min-[420px]:inline">Ver como Aluno</span>
                <span className="inline min-[420px]:hidden">Aluno</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2">
            <CloudSyncBadge />
            <OfflineIndicator />
          </div>

          <PWAInstallButton />
        </div>
      </nav>

      {/* Seletor de aluno quando o treinador ativa o modo "Ver como Aluno" */}
      {!isTrainer && !isStudentAccountLocked && onSelectStudentId && clients.length > 0 && (
        <div className="w-full border-t border-slate-800/80 bg-slate-900/90 pl-[max(0.75rem,var(--sal))] pr-[max(0.75rem,var(--sar))] sm:pl-[max(1.25rem,var(--sal))] sm:pr-[max(1.25rem,var(--sar))] lg:pl-[max(1.5rem,var(--sal))] lg:pr-[max(1.5rem,var(--sar))] py-1.5 flex items-center justify-between gap-2">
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
