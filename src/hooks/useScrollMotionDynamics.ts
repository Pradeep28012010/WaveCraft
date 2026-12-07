import { useEffect, useRef } from 'react';
import { useSettingsStore } from '../stores/settingsStore';
import type { ScrollMotionMode, ScrollMotionIntensity } from '../types';

interface IntensityFactors {
  maxSkew: number;
  skewFactor: number;
  maxBlur: number;
  blurFactor: number;
  maxGlassBlur: number;
  glassBlurFactor: number;
  maxGlassSat: number;
  glassSatFactor: number;
  maxScale: number;
  scaleFactor: number;
}

const INTENSITY_CONFIGS: Record<ScrollMotionIntensity, IntensityFactors> = {
  subtle: {
    maxSkew: 1.5,
    skewFactor: 0.35,
    maxBlur: 1.5,
    blurFactor: 0.45,
    maxGlassBlur: 10,
    glassBlurFactor: 2.2,
    maxGlassSat: 40,
    glassSatFactor: 8.0,
    maxScale: 1.012,
    scaleFactor: 0.002
  },
  balanced: {
    maxSkew: 3.0,
    skewFactor: 0.65,
    maxBlur: 3.0,
    blurFactor: 0.85,
    maxGlassBlur: 18,
    glassBlurFactor: 3.8,
    maxGlassSat: 75,
    glassSatFactor: 14.0,
    maxScale: 1.022,
    scaleFactor: 0.0038
  },
  intense: {
    maxSkew: 4.8,
    skewFactor: 1.0,
    maxBlur: 5.0,
    blurFactor: 1.4,
    maxGlassBlur: 28,
    glassBlurFactor: 5.5,
    maxGlassSat: 110,
    glassSatFactor: 22.0,
    maxScale: 1.036,
    scaleFactor: 0.006
  }
};

const clamp = (min: number, val: number, max: number): number =>
  Math.max(min, Math.min(max, val));

/**
 * High-performance 120fps Scroll Velocity & Motion Blur Engine.
 * Dynamically computes momentum skew, directional velocity blur, and glass pulse
 * without triggering React re-renders on scroll frames.
 */
export function useScrollMotionDynamics(containerRef: React.RefObject<HTMLElement | null>) {
  const scrollMotionMode = useSettingsStore((s) => s.scrollMotionMode ?? 'all');
  const scrollMotionIntensity = useSettingsStore((s) => s.scrollMotionIntensity ?? 'balanced');

  const modeRef = useRef<ScrollMotionMode>(scrollMotionMode);
  modeRef.current = scrollMotionMode;

  const intensityRef = useRef<ScrollMotionIntensity>(scrollMotionIntensity);
  intensityRef.current = scrollMotionIntensity;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return;

    // Accessibility check: instantly honor prefers-reduced-motion
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotionQuery.matches || modeRef.current === 'off') {
      cleanupVars(el);
      return;
    }

    let lastScrollTop = el.scrollTop;
    let lastTime = performance.now();
    let currentVelocity = 0;
    let targetVelocity = 0;
    let rafId: number | null = null;
    let isScrolling = false;

    function cleanupVars(targetEl?: HTMLElement | null) {
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--scroll-skew', '0deg');
      rootStyle.setProperty('--scroll-blur', '0px');
      rootStyle.setProperty('--scroll-glass-blur', '0px');
      rootStyle.setProperty('--scroll-glass-sat', '0%');
      rootStyle.setProperty('--scroll-scale-y', '1');
      document.documentElement.removeAttribute('data-scrolling');
      if (targetEl) {
        targetEl.removeAttribute('data-scrolling');
      }
    }

    function tick() {
      // Damped spring momentum interpolation
      currentVelocity += (targetVelocity - currentVelocity) * 0.26;
      targetVelocity *= 0.84;

      const mode = modeRef.current;
      const intensity = intensityRef.current;
      const cfg = INTENSITY_CONFIGS[intensity] || INTENSITY_CONFIGS.balanced;

      const hasSkew = mode === 'momentum' || mode === 'all';
      const hasBlur = mode === 'cinematic' || mode === 'artwork' || mode === 'all';
      const hasGlass = mode === 'glass' || mode === 'all';

      const skewDeg = hasSkew
        ? clamp(-cfg.maxSkew, currentVelocity * cfg.skewFactor, cfg.maxSkew)
        : 0;

      const blurPx = hasBlur
        ? clamp(0, Math.abs(currentVelocity) * cfg.blurFactor, cfg.maxBlur)
        : 0;

      const glassBlurPx = hasGlass
        ? clamp(0, Math.abs(currentVelocity) * cfg.glassBlurFactor, cfg.maxGlassBlur)
        : 0;

      const glassSatPct = hasGlass
        ? clamp(0, Math.abs(currentVelocity) * cfg.glassSatFactor, cfg.maxGlassSat)
        : 0;

      const scaleY = hasSkew
        ? 1 + clamp(0, Math.abs(currentVelocity) * cfg.scaleFactor, cfg.maxScale - 1)
        : 1;

      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--scroll-skew', `${skewDeg.toFixed(3)}deg`);
      rootStyle.setProperty('--scroll-blur', `${blurPx.toFixed(2)}px`);
      rootStyle.setProperty('--scroll-glass-blur', `${glassBlurPx.toFixed(1)}px`);
      rootStyle.setProperty('--scroll-glass-sat', `${glassSatPct.toFixed(1)}%`);
      rootStyle.setProperty('--scroll-scale-y', `${scaleY.toFixed(4)}`);

      // Idle cutoff: settle to absolute rest and sleep rAF
      if (Math.abs(currentVelocity) < 0.006 && Math.abs(targetVelocity) < 0.006) {
        cleanupVars(el);
        isScrolling = false;
        rafId = null;
        return;
      }

      rafId = requestAnimationFrame(tick);
    }

    function onScroll() {
      if (modeRef.current === 'off' || !el) return;

      const now = performance.now();
      const currentScrollTop = el.scrollTop;
      const rawDeltaTime = now - lastTime;
      const deltaY = currentScrollTop - lastScrollTop;

      lastScrollTop = currentScrollTop;
      lastTime = now;

      // Normalize initial scroll burst deltaTime so the very first wheel/touch notch triggers dynamics cleanly
      const effectiveDt = rawDeltaTime > 160 ? 24 : Math.max(8, rawDeltaTime);

      // Compute instantaneous velocity (px/ms) safely clamped
      const v = clamp(-16, deltaY / effectiveDt, 16);
      targetVelocity = targetVelocity * 0.35 + v * 0.65;

      if (!isScrolling) {
        isScrolling = true;
        document.documentElement.setAttribute('data-scrolling', 'true');
        el.setAttribute('data-scrolling', 'true');
        if (rafId === null) {
          rafId = requestAnimationFrame(tick);
        }
      }
    }

    el.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      el.removeEventListener('scroll', onScroll);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      cleanupVars(el);
    };
  }, [containerRef, scrollMotionMode, scrollMotionIntensity]);
}
