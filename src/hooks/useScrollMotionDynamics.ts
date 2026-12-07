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
    maxSkew: 1.0,
    skewFactor: 0.18,
    maxBlur: 0.9,
    blurFactor: 0.22,
    maxGlassBlur: 8,
    glassBlurFactor: 1.5,
    maxGlassSat: 30,
    glassSatFactor: 5.5,
    maxScale: 1.008,
    scaleFactor: 0.0012
  },
  balanced: {
    maxSkew: 1.9,
    skewFactor: 0.34,
    maxBlur: 1.7,
    blurFactor: 0.4,
    maxGlassBlur: 14,
    glassBlurFactor: 2.6,
    maxGlassSat: 55,
    glassSatFactor: 9.5,
    maxScale: 1.014,
    scaleFactor: 0.0022
  },
  intense: {
    maxSkew: 3.0,
    skewFactor: 0.52,
    maxBlur: 2.6,
    blurFactor: 0.62,
    maxGlassBlur: 22,
    glassBlurFactor: 4.0,
    maxGlassSat: 85,
    glassSatFactor: 15.0,
    maxScale: 1.022,
    scaleFactor: 0.0035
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
    let lastEventTime = 0;
    let currentVelocity = 0;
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

    function applyVelocityVars(vel: number) {
      const mode = modeRef.current;
      const intensity = intensityRef.current;
      const cfg = INTENSITY_CONFIGS[intensity] || INTENSITY_CONFIGS.balanced;

      const hasSkew = mode === 'momentum' || mode === 'all';
      const hasBlur = mode === 'cinematic' || mode === 'artwork' || mode === 'all';
      const hasGlass = mode === 'glass' || mode === 'all';

      const absV = Math.abs(vel);
      const blurEffectiveV = Math.max(0, absV - 0.35);
      const skewEffectiveV = Math.max(0, absV - 0.25) * Math.sign(vel);
      const glassEffectiveV = Math.max(0, absV - 0.25);

      const skewDeg = hasSkew
        ? clamp(-cfg.maxSkew, skewEffectiveV * cfg.skewFactor, cfg.maxSkew)
        : 0;

      const blurPx = hasBlur
        ? clamp(0, blurEffectiveV * cfg.blurFactor, cfg.maxBlur)
        : 0;

      const glassBlurPx = hasGlass
        ? clamp(0, glassEffectiveV * cfg.glassBlurFactor, cfg.maxGlassBlur)
        : 0;

      const glassSatPct = hasGlass
        ? clamp(0, glassEffectiveV * cfg.glassSatFactor, cfg.maxGlassSat)
        : 0;

      const scaleY = hasSkew
        ? 1 + clamp(0, Math.abs(skewEffectiveV) * cfg.scaleFactor, cfg.maxScale - 1)
        : 1;

      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--scroll-skew', `${skewDeg.toFixed(3)}deg`);
      rootStyle.setProperty('--scroll-blur', `${blurPx.toFixed(2)}px`);
      rootStyle.setProperty('--scroll-glass-blur', `${glassBlurPx.toFixed(1)}px`);
      rootStyle.setProperty('--scroll-glass-sat', `${glassSatPct.toFixed(1)}%`);
      rootStyle.setProperty('--scroll-scale-y', `${scaleY.toFixed(4)}`);
    }

    function tick() {
      const now = performance.now();
      const idleMs = now - lastEventTime;

      // Once scroll input pauses (>40ms), decay rapidly to zero so blur disappears right as scrolling stops
      const decay = idleMs > 40 ? 0.42 : 0.72;
      currentVelocity *= decay;

      if (Math.abs(currentVelocity) < 0.08) {
        currentVelocity = 0;
        cleanupVars(el);
        isScrolling = false;
        rafId = null;
        return;
      }

      applyVelocityVars(currentVelocity);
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
      lastEventTime = now;

      if (Math.abs(deltaY) < 1) return;
      const effectiveDt = rawDeltaTime > 120 ? 16 : Math.max(8, rawDeltaTime);
      const instantV = clamp(-10, deltaY / effectiveDt, 10);

      // Zero-lag rise: jump immediately toward faster scroll velocity so blur happens DURING scroll
      if (Math.abs(instantV) >= Math.abs(currentVelocity) || Math.sign(instantV) !== Math.sign(currentVelocity)) {
        currentVelocity = instantV;
      } else {
        currentVelocity = currentVelocity * 0.55 + instantV * 0.45;
      }

      if (!isScrolling) {
        isScrolling = true;
        document.documentElement.setAttribute('data-scrolling', 'true');
        el.setAttribute('data-scrolling', 'true');
      }

      // Apply synchronously on scroll event so frame 1 blurs immediately
      applyVelocityVars(currentVelocity);

      if (rafId === null) {
        rafId = requestAnimationFrame(tick);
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
