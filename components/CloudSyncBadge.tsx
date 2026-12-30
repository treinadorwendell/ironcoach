'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Cloud,
  RefreshCw,
  LogIn,
  LogOut,
  ShieldCheck,
  AlertCircle,
  User as UserIcon,
  X,
} from 'lucide-react';
import { auth, logoutUser, cloudSync } from '@/lib/firebase';
import { storage } from '@/lib/storage';
import { onAuthStateChanged, User } from 'firebase/auth';
import { AuthScreen } from './AuthScreen';

interface CloudSyncBadgeProps {
  onManualSyncTrigger?: () => void;
  onOverlayOpenChange?: (isOpen: boolean) => void;
}

export const CloudSyncBadge: React.FC<CloudSyncBadgeProps> = ({
  onManualSyncTrigger,
  onOverlayOpenChange,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'syncing' | 'offline' | 'unauthenticated'>(
    'unauthenticated'
  );
  const [isOpen, setIsOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingQueueCount, setPendingQueueCount] = useState(0);

  useEffect(() => {
    onOverlayOpenChange?.(isOpen || isAuthModalOpen);
    return () => {
      if (isOpen || isAuthModalOpen) {
        onOverlayOpenChange?.(false);
      }
    };
  }, [isOpen, isAuthModalOpen, onOverlayOpenChange]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setSyncStatus('unauthenticated');
      } else {
        setSyncStatus('syncing');
      }
    });

    const updateQueueCount = () => {
      setPendingQueueCount(cloudSync.getPendingQueueCount());
    };
    updateQueueCount();

    const handleDataSynced = () => {
      setSyncStatus('synced');
      updateQueueCount();
    };
    window.addEventListener('ironcoach:data-synced', handleDataSynced);
    window.addEventListener('ironcoach:sync-queue-updated', updateQueueCount);

    return () => {
      unsub();
      window.removeEventListener('ironcoach:data-synced', handleDataSynced);
      window.removeEventListener('ironcoach:sync-queue-updated', updateQueueCount);
    };
  }, []);

  const handleOpenAuth = () => {
    setIsAuthModalOpen(true);
  };

  const handleLogout = async () => {
    setIsBusy(true);
    try {
      cloudSync.unsubscribe();
      storage.saveStudentSession(null);
      storage.setActiveAccountScope(null);
      await logoutUser();
      setIsOpen(false);
    } catch (err) {
      console.error(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleForceSyncFromCloud = async () => {
    if (!user) return;
    setIsBusy(true);
    setErrorMessage(null);
    try {
      await cloudSync.processPendingQueue();
      const res = await cloudSync.forceSync();
      if (onManualSyncTrigger) onManualSyncTrigger();
      if (res.success) {
        setSyncStatus('synced');
      } else {
        setSyncStatus('offline');
        setErrorMessage(res.error || 'Não foi possível sincronizar agora.');
      }
    } catch (err) {
      console.error(err);
      setSyncStatus('offline');
      setErrorMessage('Falha ao sincronizar com a nuvem.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleForceSeed = async () => {
    if (!user) return;
    if (cloudSync.isQuotaExhausted()) {
      setSyncStatus('offline');
      setErrorMessage('Cota diária gratuita do Firestore atingida. Dados seguros localmente.');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncStatus('offline');
      setErrorMessage('Sem conexão com a internet. Os dados serão enviados quando a rede voltar.');
      return;
    }
    setIsBusy(true);
    setErrorMessage(null);
    try {
      await cloudSync.processPendingQueue();
      await cloudSync.seedLocalToCloud(user.uid);
      if (onManualSyncTrigger) onManualSyncTrigger();
      setSyncStatus('synced');
    } catch (err) {
      console.error(err);
      setSyncStatus('offline');
      setErrorMessage('Não foi possível enviar os dados agora.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <>
      <div className="relative">
        {user ? (
          <button
            onClick={() => {
              setErrorMessage(null);
              setIsOpen(!isOpen);
            }}
            className={`flex items-center justify-center h-9 sm:h-10 lg:h-[42px] px-2 min-[380px]:px-2.5 sm:px-3.5 rounded-xl border transition active:scale-95 cursor-pointer shrink-0 ${
              pendingQueueCount > 0
                ? 'border-slate-800 bg-amber-950/40 hover:bg-amber-900/50 text-amber-300'
                : 'border-slate-800 bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300'
            }`}
            title={
              pendingQueueCount > 0
                ? `${pendingQueueCount} operação(ões) na fila offline aguardando sincronização`
                : `${user.displayName || user.email || 'Conta conectada'} • Sincronização em nuvem ativa`
            }
            aria-label="Sincronização em nuvem"
          >
            <span className="relative flex h-2 w-2 mr-1.5">
              <span
                className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  pendingQueueCount > 0 ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
              ></span>
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  pendingQueueCount > 0 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
              ></span>
            </span>
            <Cloud
              className={`w-4 h-4 sm:w-[18px] sm:h-[18px] ${
                pendingQueueCount > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            />
            {pendingQueueCount > 0 && (
              <span className="ml-1.5 px-1.5 py-0.5 rounded-md bg-amber-500/20 text-[10px] font-black text-amber-300">
                {pendingQueueCount}
              </span>
            )}
          </button>
        ) : (
          <button
            onClick={handleOpenAuth}
            disabled={isBusy}
            className="flex items-center justify-center gap-1.5 h-9 sm:h-10 lg:h-[42px] px-2.5 sm:px-4 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-emerald-200 text-xs sm:text-sm font-extrabold transition active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
            title="Entrar ou Cadastrar com E-mail e Senha para sincronizar dados no Firebase"
          >
            <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" />
            <span className="hidden sm:inline">Entrar / Cadastrar</span>
            <span className="sm:hidden">Entrar</span>
          </button>
        )}

      </div>

      {/* Cloud Sync Modal / Dropdown rendered in body portal so Header overflow-hidden never clips it */}
      {isOpen &&
        user &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[85] bg-black/45 backdrop-blur-xs"
              onClick={() => setIsOpen(false)}
            />
            <div className="fixed top-[calc(max(var(--sat),env(safe-area-inset-top,0px))+4.25rem)] right-3 sm:right-5 w-[min(20rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-var(--sat)-var(--sab)-5.25rem)] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 p-4 z-[90] text-slate-100 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-sm shrink-0">
                    {user.email?.charAt(0).toUpperCase() || 'U'}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-white truncate max-w-[140px]">
                      {user.displayName || user.email}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate max-w-[140px]">
                      {user.email}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-slate-800">
                    Data Persist
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition active:scale-95 cursor-pointer"
                    title="Fechar modal"
                    aria-label="Fechar modal"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="py-3 space-y-2 text-xs">
                <div className="flex items-start gap-2 text-slate-300 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-[11px] leading-relaxed">
                    <strong>Data Persist & Fila Offline:</strong> Sessões de treino e histórico ficam gravados localmente de forma independente e sincronizam automaticamente quando a rede está disponível.
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-400">
                    Operações na Fila Offline:
                  </span>
                  <span
                    className={`text-xs font-extrabold px-2 py-0.5 rounded-lg ${
                      pendingQueueCount > 0
                        ? 'bg-amber-500/20 text-amber-300 border border-slate-800'
                        : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                  >
                    {pendingQueueCount === 0
                      ? '0 pendentes (Sincronizado)'
                      : `${pendingQueueCount} pendente(s)`}
                  </span>
                </div>

                {errorMessage && (
                  <div className="p-2 rounded-xl bg-rose-950/60 border border-slate-800 text-rose-300 text-[11px] flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleForceSyncFromCloud}
                  disabled={isBusy}
                  className="w-full h-10 flex items-center justify-center gap-2 px-3 rounded-xl bg-emerald-950/70 hover:bg-emerald-900/80 border border-slate-800 text-emerald-300 text-xs font-bold transition active:scale-95 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${isBusy ? 'animate-spin' : ''}`} />
                  <span>
                    {pendingQueueCount > 0
                      ? `Sincronizar Fila (${pendingQueueCount}) e Histórico`
                      : 'Atualizar Histórico e PSE da Nuvem'}
                  </span>
                </button>

                {!storage.getStudentSession() && (
                  <button
                    type="button"
                    onClick={handleForceSeed}
                    disabled={isBusy}
                    className="w-full h-10 flex items-center justify-center gap-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition active:scale-95 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isBusy ? 'animate-spin' : ''}`} />
                    <span>Enviar dados deste tablet para a nuvem</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isBusy}
                  className="w-full h-10 flex items-center justify-center gap-2 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-slate-800 text-rose-300 text-xs font-semibold transition active:scale-95 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-400" />
                  <span>Sair da Conta (Logout)</span>
                </button>
              </div>
            </div>
          </>,
          document.body
        )}

      {/* Tela de Login e Cadastro Modal */}
      {isAuthModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <AuthScreen
            isOpen={isAuthModalOpen}
            onClose={() => setIsAuthModalOpen(false)}
            onSuccess={() => {
              setIsAuthModalOpen(false);
              if (onManualSyncTrigger) onManualSyncTrigger();
            }}
          />,
          document.body
        )}
    </>
  );
};
