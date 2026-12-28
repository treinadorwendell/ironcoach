'use client';

import React from 'react';
import { MainNavSection, AppUserRole, StudentNavSection } from '@/types';
import {
  Users,
  CalendarDays,
  Flame,
  Dumbbell,
  Utensils,
  Ruler,
  TrendingUp,
  HeartPulse,
} from 'lucide-react';
import { motion } from 'motion/react';

interface BottomNavProps {
  currentSection: MainNavSection;
  onSelectSection: (section: MainNavSection) => void;
  hasActiveSession?: boolean;
  appRole?: AppUserRole;
  studentSection?: StudentNavSection;
  onSelectStudentSection?: (section: StudentNavSection) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentSection,
  onSelectSection,
  hasActiveSession = false,
  appRole = 'trainer',
  studentSection = 'meu-treino',
  onSelectStudentSection,
}) => {
  const trainerNavItems: {
    id: MainNavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    accentColor: string;
    badge?: string;
  }[] = [
    {
      id: 'cliente',
      label: 'Cliente',
      icon: Users,
      accentColor: 'text-blue-400',
    },
    {
      id: 'agenda',
      label: 'Agenda',
      icon: CalendarDays,
      accentColor: 'text-purple-400',
    },
    {
      id: 'execucao',
      label: 'Execução do Treino',
      icon: Flame,
      accentColor: 'text-emerald-400',
      badge: hasActiveSession ? 'EM ANDAMENTO' : undefined,
    },
  ];

  const studentNavItems: {
    id: StudentNavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    accentColor: string;
    badge?: string;
  }[] = [
    {
      id: 'meu-treino',
      label: 'Treino',
      icon: Dumbbell,
      accentColor: 'text-emerald-400',
      badge: hasActiveSession ? 'AO VIVO' : undefined,
    },
    {
      id: 'meu-aerobico',
      label: 'Aeróbico',
      icon: HeartPulse,
      accentColor: 'text-amber-400',
    },
    {
      id: 'minha-dieta',
      label: 'Dieta',
      icon: Utensils,
      accentColor: 'text-cyan-400',
    },
    {
      id: 'minha-avaliacao',
      label: 'Avaliação',
      icon: Ruler,
      accentColor: 'text-purple-400',
    },
    {
      id: 'meu-progresso',
      label: 'Progresso',
      icon: TrendingUp,
      accentColor: 'text-amber-400',
    },
  ];

  const isStudent = appRole === 'student';
  const items = isStudent ? studentNavItems : trainerNavItems;

  return (
    <nav
      aria-label="Navegação principal"
      className="BottomNav relative shrink-0 z-40 w-full min-h-[calc(70px+var(--sab))] flex items-center bg-slate-950 lg:bg-slate-950/95 lg:backdrop-blur-xl border-t border-slate-800 pl-[max(0.375rem,var(--sal))] pr-[max(0.375rem,var(--sar))] sm:pl-[max(1.5rem,var(--sal))] sm:pr-[max(1.5rem,var(--sar))] lg:pl-[max(2.5rem,var(--sal))] lg:pr-[max(2.5rem,var(--sar))] pt-1.5 pb-[calc(var(--sab)+0.375rem)]"
    >
      <div
        className={`w-full max-w-6xl mx-auto grid items-stretch ${
          isStudent ? 'grid-cols-5' : 'grid-cols-3'
        } gap-1 sm:gap-2 lg:gap-3`}
      >
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = isStudent
            ? studentSection === item.id
            : currentSection === item.id ||
              (item.id === 'cliente' && currentSection === 'criar-treino');

          return (
            <motion.button
              key={item.id}
              type="button"
              onClick={() => {
                if (isStudent) {
                  onSelectStudentSection?.(item.id as StudentNavSection);
                } else {
                  onSelectSection(item.id as MainNavSection);
                }
              }}
              whileTap={{ scale: 0.94 }}
              className={`relative flex flex-col sm:flex-row sm:gap-2 lg:gap-2.5 items-center justify-center w-full min-w-0 pt-2 pb-1.5 sm:py-2 px-1 sm:px-2.5 lg:px-3 min-h-[52px] sm:min-h-[56px] lg:min-h-[58px] rounded-xl sm:rounded-2xl transition-colors touch-manipulation select-none cursor-pointer ${
                isActive
                  ? 'text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {/* Sliding active background for smooth fluid feeling */}
              {isActive && (
                <motion.div
                  layoutId="activeBottomNavBg"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 bg-slate-800 lg:bg-slate-800/90 rounded-xl sm:rounded-2xl border border-slate-700"
                />
              )}

              {/* Sliding active indicator bar */}
              {isActive && (
                <motion.span
                  layoutId="activeBottomNavIndicator"
                  transition={{ type: 'spring', stiffness: 480, damping: 32 }}
                  className={`absolute top-1 sm:top-1.5 left-1/2 -translate-x-1/2 w-7 sm:w-10 h-1 rounded-full z-10 ${
                    isStudent
                      ? 'bg-cyan-400'
                      : 'bg-emerald-400'
                  }`}
                />
              )}

              {/* Badge for active workout */}
              {item.badge && (
                <span className="absolute -top-1.5 right-1 sm:right-2 px-1.5 py-0.5 rounded-full bg-emerald-500 text-[8px] sm:text-[9px] font-black text-slate-950 tracking-wider animate-pulse  z-10 whitespace-nowrap">
                  AO VIVO
                </span>
              )}

              <div className="relative z-10 flex items-center justify-center shrink-0">
                <motion.div
                  animate={{ scale: isActive ? 1.1 : 1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                >
                  <Icon
                    className={`w-5 h-5 sm:w-5.5 sm:h-5.5 lg:w-6 lg:h-6 transition-colors ${
                      isActive ? item.accentColor : 'text-slate-400'
                    }`}
                  />
                </motion.div>
              </div>

              <span
                className={`relative z-10 mt-1 sm:mt-0 min-w-0 text-[10px] sm:text-xs lg:text-sm font-semibold tracking-tight text-center leading-tight whitespace-nowrap truncate max-w-full transition-colors ${
                  isActive ? 'text-white font-bold' : 'text-slate-400'
                }`}
              >
                {item.id === 'execucao' ? (
                  <>
                    <span className="hidden md:inline">Execução do Treino</span>
                    <span className="inline md:hidden">Execução</span>
                  </>
                ) : (
                  item.label
                )}
              </span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
};
