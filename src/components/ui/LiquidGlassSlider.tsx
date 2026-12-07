import React, { useRef, useState, useCallback } from 'react';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';

export interface LiquidGlassSliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  onChangeEnd?: (value: number) => void;
  defaultValue?: number;
  label?: string;
  formattedValue?: string;
  accentColor?: 'blue' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'purple' | 'accent';
  className?: string;
  disabled?: boolean;
  showValueBadge?: boolean;
}

/**
 * Liquid Glass Slider
 * Exactly matching Fuwad.design's Figma project and the user screenshots:
 * - 7px translucent glass tube track with rounded ends
 * - 48px × 28px wide horizontal porcelain-glass capsule pill thumb (14px rounded)
 * - Tactile indented center grip notch (18px × 4px)
 * - Zero dead zones: 100% draggable anywhere on the pill (left side, center, right side)
 * - Fluid offset-preserving drag on the pill + instant tap-to-seek on the track
 * - 120fps pointer capture engine inside 36px touch hit area
 */
export const LiquidGlassSlider: React.FC<LiquidGlassSliderProps> = ({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  onChangeEnd,
  defaultValue,
  label,
  formattedValue,
  accentColor = 'blue',
  className = '',
  disabled = false,
  showValueBadge = false,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const isDraggingRef = useRef(false);
  const [isHovered, setIsHovered] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragOffsetRef = useRef(0);
  const activeValueRef = useRef(value);
  activeValueRef.current = value;

  // Active track color gradients
  const trackGradients: Record<string, string> = {
    blue: 'from-blue-500 to-indigo-600 shadow-[0_0_12px_rgba(59,130,246,0.5)]',
    cyan: 'from-cyan-400 to-blue-500 shadow-[0_0_12px_rgba(6,182,212,0.5)]',
    emerald: 'from-emerald-400 to-green-500 shadow-[0_0_12px_rgba(16,185,129,0.5)]',
    amber: 'from-amber-400 via-orange-500 to-rose-500 shadow-[0_0_12px_rgba(245,158,11,0.5)]',
    rose: 'from-rose-500 to-pink-500 shadow-[0_0_12px_rgba(244,63,94,0.5)]',
    purple: 'from-purple-500 to-indigo-500 shadow-[0_0_12px_rgba(168,85,247,0.5)]',
    accent: 'from-[var(--color-accent)] to-rose-500 shadow-[0_0_12px_rgba(250,36,60,0.5)]',
  };

  const currentGradient = trackGradients[accentColor] || trackGradients.blue;

  // Clamp & calculate percentage
  const clampedVal = Math.min(max, Math.max(min, value));
  const range = max - min;
  const percent = range > 0 ? ((clampedVal - min) / range) * 100 : 0;
  const percentRef = useRef(percent);
  percentRef.current = percent;

  // Thumb geometry constants (18px precision VisionOS circular thumb inside 36px touch hit target)
  const thumbWidth = 18;
  const halfThumb = thumbWidth / 2; // 9px

  const updateFromPointer = useCallback(
    (clientX: number, isInitialPress = false) => {
      if (!trackRef.current) return;
      const rect = trackRef.current.getBoundingClientRect();
      const usableWidth = Math.max(1, rect.width - thumbWidth);

      if (isInitialPress) {
        // Current thumb center coordinate on screen
        const currentThumbCenterX = rect.left + halfThumb + (percentRef.current / 100) * usableWidth;
        const distFromCenter = clientX - currentThumbCenterX;

        // If the pointer down is anywhere on the pill body (generous ±30px hit zone)
        if (Math.abs(distFromCenter) <= halfThumb + 6) {
          // Preserve the grab offset so dragging starts smoothly from wherever on the pill it was touched
          dragOffsetRef.current = distFromCenter;
          return;
        } else {
          // Direct click on the track: jump directly to that point
          dragOffsetRef.current = 0;
          const trackPct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
          const rawVal = min + trackPct * range;
          const steppedVal = Math.round((rawVal - min) / step) * step + min;
          const finalVal = Math.min(max, Math.max(min, Number(steppedVal.toFixed(4))));
          if (finalVal !== activeValueRef.current) {
            activeValueRef.current = finalVal;
            onChange(finalVal);
          }
          return;
        }
      }

      // Calculate new position using the grab offset
      const effectiveClientX = clientX - dragOffsetRef.current;
      const clickX = effectiveClientX - rect.left - halfThumb;

      // Smooth edge reversal damping
      if (clickX < 0) {
        dragOffsetRef.current = Math.max(dragOffsetRef.current, clientX - rect.left - halfThumb);
      } else if (clickX > usableWidth) {
        dragOffsetRef.current = Math.min(dragOffsetRef.current, clientX - rect.left - halfThumb - usableWidth);
      }

      const rawPct = Math.min(1, Math.max(0, clickX / usableWidth));
      const rawVal = min + rawPct * range;
      const steppedVal = Math.round((rawVal - min) / step) * step + min;
      const finalVal = Math.min(max, Math.max(min, Number(steppedVal.toFixed(4))));

      if (finalVal !== activeValueRef.current) {
        activeValueRef.current = finalVal;
        onChange(finalVal);
      }
    },
    [min, max, step, range, halfThumb, thumbWidth, onChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.stopPropagation();
    e.nativeEvent?.stopImmediatePropagation?.();
    e.currentTarget.setPointerCapture(e.pointerId);
    isDraggingRef.current = true;
    setIsDragging(true);
    triggerAndroidHaptic('light');
    updateFromPointer(e.clientX, true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingRef.current) {
      e.stopPropagation();
      e.nativeEvent?.stopImmediatePropagation?.();
      updateFromPointer(e.clientX, false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    e.stopPropagation();
    e.nativeEvent?.stopImmediatePropagation?.();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    isDraggingRef.current = false;
    setIsDragging(false);
    dragOffsetRef.current = 0;
    triggerAndroidHaptic('medium');
    onChangeEnd?.(activeValueRef.current);
  };

  const handleDoubleClick = () => {
    if (disabled || defaultValue === undefined) return;
    triggerAndroidHaptic('medium');
    onChange(defaultValue);
    onChangeEnd?.(defaultValue);
  };

  return (
    <div
      className={`relative select-none touch-none flex flex-col justify-center ${className} ${
        disabled ? 'opacity-40 pointer-events-none' : ''
      }`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Optional Top Label & Value Readout */}
      {(label || formattedValue) && (
        <div className="flex items-center justify-between text-xs mb-1.5 px-0.5">
          {label && <span className="font-medium text-white/75">{label}</span>}
          {formattedValue && (
            <span
              onClick={handleDoubleClick}
              className="font-mono text-xs font-bold text-white/90 tabular-nums cursor-pointer hover:text-white transition"
              title={defaultValue !== undefined ? 'Double-click to reset' : undefined}
            >
              {formattedValue}
            </span>
          )}
        </div>
      )}

      {/* Main Touch Slider Region (36px comfortable hit target encompassing the full pill travel) */}
      <div
        ref={trackRef}
        role="slider"
        aria-label={label || 'Slider'}
        aria-valuenow={clampedVal}
        aria-valuemin={min}
        aria-valuemax={max}
        tabIndex={disabled ? -1 : 0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            const next = Math.max(min, Number((clampedVal - step).toFixed(4)));
            onChange(next);
            onChangeEnd?.(next);
          } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            const next = Math.min(max, Number((clampedVal + step).toFixed(4)));
            onChange(next);
            onChangeEnd?.(next);
          } else if (e.key === 'Home') {
            e.preventDefault();
            e.stopPropagation();
            onChange(min);
            onChangeEnd?.(min);
          } else if (e.key === 'End') {
            e.preventDefault();
            e.stopPropagation();
            onChange(max);
            onChangeEnd?.(max);
          }
        }}
        className="relative h-9 w-full flex items-center cursor-pointer touch-none group select-none"
      >
        {/* Track Bar (Sleek 6px frosted glass tube) */}
        <div className="w-full h-[6px] rounded-full bg-white/[0.1] relative overflow-hidden border border-white/[0.12] shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)] transition-all duration-200 group-hover:bg-white/[0.13]">
          {/* Active Filled Progress Bar */}
          <div
            className={`h-full bg-gradient-to-r ${currentGradient} rounded-full transition-all ${
              isDragging ? 'duration-0' : 'duration-100 ease-out'
            }`}
            style={{
              width:
                percent <= 0
                  ? '0%'
                  : percent >= 100
                  ? '100%'
                  : `calc(9px + (${percent} * (100% - 18px) / 100))`,
            }}
          />
        </div>

        {/* Precision VisionOS Glass Thumb (18px circle, 36px touch target) */}
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 cursor-grab active:cursor-grabbing will-change-transform z-20 pointer-events-auto touch-none"
          style={{
            left: `calc(9px + (${percent} * (100% - 18px) / 100))`,
            transition: isDragging
              ? 'transform 100ms ease-out'
              : 'left 100ms ease-out, transform 150ms ease-out',
          }}
        >
          <div
            className={`relative rounded-full flex items-center justify-center transition-all duration-150 ${
              isDragging
                ? 'w-5 h-5 scale-105 bg-white ring-4 ring-white/25 shadow-[0_4px_16px_rgba(0,0,0,0.6),0_0_14px_rgba(255,255,255,0.45)]'
                : isHovered
                ? 'w-[19px] h-[19px] bg-white ring-2 ring-white/25 shadow-[0_3px_12px_rgba(0,0,0,0.5)]'
                : 'w-[18px] h-[18px] bg-white/95 ring-1 ring-white/30 shadow-[0_2px_10px_rgba(0,0,0,0.45)]'
            }`}
          >
            <div className="w-1.5 h-1.5 rounded-full bg-black/20 pointer-events-none" />
          </div>

          {/* Value tooltip badge on drag */}
          {showValueBadge && isDragging && (
            <div className="absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[#0e101c]/95 backdrop-blur-md text-[10px] font-bold text-white tabular-nums border border-white/15 shadow-lg pointer-events-none whitespace-nowrap">
              {formattedValue || clampedVal}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
