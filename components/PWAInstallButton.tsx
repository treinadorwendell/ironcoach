'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { useMounted } from '@/hooks/useMounted';
import { Download, Share2, X, Smartphone } from 'lucide-react';

interface PWAInstallButtonProps {
  onOverlayOpenChange?: (isOpen: boolean) => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  onOverlayOpenChange,
}) => {
  const isMounted = useMounted();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    onOverlayOpenChange?.(showIOSGuide);
    return () => {
      if (showIOSGuide) {
        onOverlayOpenChange?.(false);
      }
    };
  }, [showIOSGuide, onOverlayOpenChange]);

  // Avoid hydration mismatch by waiting until mounted
  if (!isMounted) {
    return null;
  }

  // If already running as an installed PWA, hide the button
  if (isInstalled) {
    return null;
  }

  // Chromium / Android / Desktop flow
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        aria-label="Instalar aplicativo"
        className="flex items-center justify-center gap-1.5 sm:gap-2 h-9 sm:h-10 lg:h-[42px] rounded-xl bg-emerald-600 px-2.5 sm:px-4 text-xs sm:text-sm font-semibold text-white active:scale-95 transition-all whitespace-nowrap shrink-0 cursor-pointer"
        title="Instalar App no celular ou tablet para uso 100% Offline"
      >
        <Download className="w-4 h-4 text-emerald-200 shrink-0" />
        <span className="hidden sm:inline">Instalar PWA</span>
        <span className="hidden min-[430px]:inline sm:hidden">Instalar</span>
      </button>
    );
  }

  // iOS Safari flow
  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Instalar no iPhone ou iPad"
          className="flex items-center justify-center gap-1.5 h-9 sm:h-10 lg:h-[42px] rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 sm:px-4 text-xs sm:text-sm font-medium text-slate-200 hover:bg-slate-700 transition active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
          title="Instalar no iPhone / iPad"
        >
          <Share2 className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="hidden sm:inline">Instalar no iOS</span>
          <span className="hidden min-[430px]:inline sm:hidden">Instalar</span>
        </button>

        {showIOSGuide &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 pt-[max(1rem,var(--sat))] pb-[max(1rem,var(--sab))] animate-in fade-in duration-200"
              onClick={() => setShowIOSGuide(false)}
            >
              <div
                className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-6"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-bold text-white">Instalar no iPad / iOS</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide(false)}
                    className="w-9 h-9 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition cursor-pointer"
                    aria-label="Fechar guia"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="mt-4 space-y-3 text-sm text-slate-300">
                  <div className="flex items-start gap-3 p-2.5 rounded-xl bg-slate-800/50">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-xs flex items-center justify-center">1</span>
                    <p>Toque no botão <strong className="text-white">Compartilhar</strong> (ícone com quadrado e seta) no Safari.</p>
                  </div>
                  <div className="flex items-start gap-3 p-2.5 rounded-xl bg-slate-800/50">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-xs flex items-center justify-center">2</span>
                    <p>Role para baixo e selecione <strong className="text-white">Adicionar à Tela de Início</strong>.</p>
                  </div>
                  <div className="flex items-start gap-3 p-2.5 rounded-xl bg-slate-800/50">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-xs flex items-center justify-center">3</span>
                    <p>O IronCoach funcionará em tela cheia com resposta tátil instantânea!</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="mt-5 w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white active:scale-95 transition flex items-center justify-center cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }

  return null;
};
