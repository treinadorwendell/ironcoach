'use client';

import { useEffect, useState } from 'react';

export type IPhoneCutoutType = 'dynamic-island' | 'notch' | 'standard-mobile' | 'none';

export interface IPhoneSafeAreaMetrics {
  cutoutType: IPhoneCutoutType;
  modelLabel: string;
  topInsetPx: number;
  bottomInsetPx: number;
  leftInsetPx: number;
  rightInsetPx: number;
  isPortrait: boolean;
  isIPhoneViewport: boolean;
}

interface IPhoneProfileSpec {
  width: number;
  height: number;
  cutout: 'notch' | 'dynamic-island';
  topInset: number;
  bottomInset: number;
  label: string;
}

/**
 * Perfis oficiais de viewport CSS (pontos lógicos) do iPhone 11 em diante:
 * - Notch: iPhone 11, 11 Pro, 11 Pro Max, 12 mini, 12, 12 Pro, 12 Pro Max, 13 mini, 13, 13 Pro, 13 Pro Max, 14, 14 Plus
 * - Dynamic Island: iPhone 14 Pro, 14 Pro Max, 15, 15 Plus, 15 Pro, 15 Pro Max, 16, 16 Plus, 16 Pro, 16 Pro Max
 */
const IPHONE_11_PLUS_PROFILES: IPhoneProfileSpec[] = [
  // Dynamic Island models (iPhone 14 Pro -> iPhone 16 Pro Max)
  {
    width: 393,
    height: 852,
    cutout: 'dynamic-island',
    topInset: 59,
    bottomInset: 34,
    label: 'iPhone 14 Pro / 15 / 15 Pro / 16 (Dynamic Island)',
  },
  {
    width: 430,
    height: 932,
    cutout: 'dynamic-island',
    topInset: 59,
    bottomInset: 34,
    label: 'iPhone 14 Pro Max / 15 Plus / 15 Pro Max / 16 Plus (Dynamic Island)',
  },
  {
    width: 402,
    height: 874,
    cutout: 'dynamic-island',
    topInset: 62,
    bottomInset: 34,
    label: 'iPhone 16 Pro (Dynamic Island)',
  },
  {
    width: 440,
    height: 956,
    cutout: 'dynamic-island',
    topInset: 62,
    bottomInset: 34,
    label: 'iPhone 16 Pro Max (Dynamic Island)',
  },
  // Notch models (iPhone 11 -> iPhone 14 Plus)
  {
    width: 375,
    height: 812,
    cutout: 'notch',
    topInset: 47,
    bottomInset: 34,
    label: 'iPhone 11 Pro / 12 mini / 13 mini (Notch)',
  },
  {
    width: 414,
    height: 896,
    cutout: 'notch',
    topInset: 48,
    bottomInset: 34,
    label: 'iPhone 11 / 11 Pro Max / XR (Notch)',
  },
  {
    width: 390,
    height: 844,
    cutout: 'notch',
    topInset: 47,
    bottomInset: 34,
    label: 'iPhone 12 / 12 Pro / 13 / 13 Pro / 14 (Notch)',
  },
  {
    width: 428,
    height: 926,
    cutout: 'notch',
    topInset: 47,
    bottomInset: 34,
    label: 'iPhone 12 Pro Max / 13 Pro Max / 14 Plus (Notch)',
  },
];

/**
 * Mede o valor real de env(safe-area-inset-*) reportado pelo WebKit/Blink quando disponível.
 */
function probeNativeSafeAreaInsets(): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  if (typeof document === 'undefined') {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }

  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding-top:env(safe-area-inset-top,0px);' +
    'padding-bottom:env(safe-area-inset-bottom,0px);' +
    'padding-left:env(safe-area-inset-left,0px);' +
    'padding-right:env(safe-area-inset-right,0px);';

  document.body.appendChild(probe);
  const computed = window.getComputedStyle(probe);
  const top = parseFloat(computed.paddingTop) || 0;
  const bottom = parseFloat(computed.paddingBottom) || 0;
  const left = parseFloat(computed.paddingLeft) || 0;
  const right = parseFloat(computed.paddingRight) || 0;
  document.body.removeChild(probe);

  return { top, bottom, left, right };
}

function isGenuineIPhoneStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  const isIPhoneUA = /iPhone/i.test(ua);
  const navWithStandalone = navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    Boolean(navWithStandalone.standalone) ||
    window.matchMedia('(display-mode: standalone)').matches;
  return isIPhoneUA && isStandalone;
}

export function detectIPhoneSafeArea(): IPhoneSafeAreaMetrics {
  if (typeof window === 'undefined') {
    return {
      cutoutType: 'none',
      modelLabel: 'Desktop / SSR',
      topInsetPx: 0,
      bottomInsetPx: 0,
      leftInsetPx: 0,
      rightInsetPx: 0,
      isPortrait: true,
      isIPhoneViewport: false,
    };
  }

  const vw = Math.round(window.innerWidth);
  const vh = Math.round(window.innerHeight);
  const screenW = Math.round(window.screen?.width || vw);
  const screenH = Math.round(window.screen?.height || vh);

  const isPortrait = vh >= vw;
  const shortEdge = Math.min(vw, vh);
  const longEdge = Math.max(vw, vh);
  const screenShort = Math.min(screenW, screenH);
  const screenLong = Math.max(screenW, screenH);

  const nativeInsets = probeNativeSafeAreaInsets();
  const roundedTop = Math.round(nativeInsets.top);
  const roundedBottom = Math.round(nativeInsets.bottom);
  const roundedLeft = Math.round(nativeInsets.left);
  const roundedRight = Math.round(nativeInsets.right);
  const hasNativeInsets =
    roundedTop > 0 || roundedBottom > 0 || roundedLeft > 0 || roundedRight > 0;

  // 1. Sempre respeitar os insets reais reportados pelo dispositivo (iPhone, Android, dobráveis, tablets)
  if (hasNativeInsets) {
    const cutoutType: IPhoneCutoutType =
      roundedTop >= 51 || roundedLeft >= 51 || roundedRight >= 51
        ? 'dynamic-island'
        : roundedTop >= 38 || roundedLeft >= 38 || roundedRight >= 38
          ? 'notch'
          : shortEdge <= 500
            ? 'standard-mobile'
            : 'none';

    return {
      cutoutType,
      modelLabel:
        cutoutType === 'dynamic-island'
          ? 'Dynamic Island / Recorte Nativo'
          : cutoutType === 'notch'
            ? 'Notch Nativo'
            : 'Smartphone Nativo',
      topInsetPx: roundedTop,
      bottomInsetPx: roundedBottom,
      leftInsetPx: roundedLeft,
      rightInsetPx: roundedRight,
      isPortrait,
      isIPhoneViewport: cutoutType === 'dynamic-island' || cutoutType === 'notch',
    };
  }

  // 2. Fallback por resolução APENAS para iPhone real rodando em PWA standalone quando o WebKit ainda reporta 0
  if (isGenuineIPhoneStandalone()) {
    const exactMatch =
      IPHONE_11_PLUS_PROFILES.find(
        (p) => Math.abs(p.width - shortEdge) <= 2 && Math.abs(p.height - longEdge) <= 140
      ) ||
      IPHONE_11_PLUS_PROFILES.find(
        (p) => Math.abs(p.width - screenShort) <= 2 && Math.abs(p.height - screenLong) <= 20
      );

    if (exactMatch) {
      return {
        cutoutType: exactMatch.cutout,
        modelLabel: exactMatch.label,
        topInsetPx: isPortrait ? exactMatch.topInset : 0,
        bottomInsetPx: isPortrait ? exactMatch.bottomInset : 21,
        leftInsetPx: !isPortrait ? exactMatch.topInset : 0,
        rightInsetPx: !isPortrait ? exactMatch.topInset : 0,
        isPortrait,
        isIPhoneViewport: true,
      };
    }
  }

  // 3. Qualquer Android, iPhone em navegador comum, dobrável, tablet ou desktop sem recorte invasivo
  return {
    cutoutType: 'none',
    modelLabel: shortEdge <= 500 ? 'Smartphone Padrão' : 'Tablet / Desktop',
    topInsetPx: 0,
    bottomInsetPx: 0,
    leftInsetPx: 0,
    rightInsetPx: 0,
    isPortrait,
    isIPhoneViewport: false,
  };
}

export function useIPhoneSafeArea(): IPhoneSafeAreaMetrics {
  const [metrics, setMetrics] = useState<IPhoneSafeAreaMetrics>(() => ({
    cutoutType: 'none',
    modelLabel: 'SSR',
    topInsetPx: 0,
    bottomInsetPx: 0,
    leftInsetPx: 0,
    rightInsetPx: 0,
    isPortrait: true,
    isIPhoneViewport: false,
  }));

  useEffect(() => {
    const applyMetrics = () => {
      const detected = detectIPhoneSafeArea();
      setMetrics(detected);

      const root = document.documentElement;
      root.style.setProperty('--sat', `${detected.topInsetPx}px`);
      root.style.setProperty('--sab', `${detected.bottomInsetPx}px`);
      root.style.setProperty('--sal', `${detected.leftInsetPx}px`);
      root.style.setProperty('--sar', `${detected.rightInsetPx}px`);
      root.dataset.iphoneCutout = detected.cutoutType;
      root.dataset.iphoneViewport = detected.isIPhoneViewport ? 'true' : 'false';
    };

    applyMetrics();

    window.addEventListener('resize', applyMetrics);
    window.addEventListener('orientationchange', applyMetrics);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', applyMetrics);
    }

    return () => {
      window.removeEventListener('resize', applyMetrics);
      window.removeEventListener('orientationchange', applyMetrics);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', applyMetrics);
      }
    };
  }, []);

  return metrics;
}
