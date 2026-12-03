import { useLayoutEffect, useRef, useState, useCallback, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';

export interface LiquidTabItem<T extends string = string> {
  id: T;
  label: string;
  shortLabel?: string;
  icon?: ReactNode;
  badge?: string | null;
  dot?: boolean;
  pillClassName?: string;
}

interface LiquidTabBarProps<T extends string> {
  tabs: LiquidTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  className?: string;
  pillClassName?: string;
}

/**
 * Pure-horizontal 120fps Liquid Glass segmented tab bar.
 * Measures button offsetLeft/offsetWidth locally inside its own container so
 * parent modal re-centering or height transitions never cause vertical glitching.
 */
export function LiquidTabBar<T extends string>({
  tabs,
  activeId,
  onChange,
  className = '',
  pillClassName = 'liquid-sliding-pill'
}: LiquidTabBarProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [rect, setRect] = useState<{ left: number; width: number } | null>(null);

  const measure = useCallback(() => {
    const activeBtn = btnRefs.current[activeId];
    if (!activeBtn) return;
    const left = activeBtn.offsetLeft;
    const width = activeBtn.offsetWidth;
    if (width > 0) {
      setRect((prev) =>
        prev && prev.left === left && prev.width === width ? prev : { left, width }
      );
    }
  }, [activeId]);

  useLayoutEffect(() => {
    measure();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    return () => ro.disconnect();
  }, [measure, tabs]);

  const activeTab = tabs.find((t) => t.id === activeId);
  const activePillClass = activeTab?.pillClassName || pillClassName;

  return (
    <div
      ref={containerRef}
      className={`relative flex items-center p-1.5 rounded-2xl bg-black/25 ring-1 ring-white/15 gap-1 overflow-x-auto no-scrollbar max-w-full ${className}`}
    >
      {rect && (
        <motion.div
          aria-hidden="true"
          initial={false}
          animate={{ x: rect.left - 6, width: rect.width }}
          transition={{ type: 'spring', stiffness: 480, damping: 38, mass: 0.5 }}
          className={`absolute top-1.5 bottom-1.5 left-1.5 rounded-xl pointer-events-none z-0 ${activePillClass}`}
        />
      )}

      {tabs.map((tab) => {
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              btnRefs.current[tab.id] = el;
            }}
            type="button"
            onClick={() => {
              triggerAndroidHaptic('light');
              onChange(tab.id);
            }}
            className={`relative z-10 flex-1 py-2 px-3 sm:px-3.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 flex-shrink-0 whitespace-nowrap select-none ${
              isActive
                ? 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]'
                : 'text-white/60 hover:text-white'
            }`}
          >
            {tab.dot && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
            )}
            {tab.icon && <span className="text-xs flex-shrink-0">{tab.icon}</span>}
            <span className="text-[11px] sm:text-xs font-bold whitespace-nowrap">
              {tab.shortLabel ? (
                <>
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </>
              ) : (
                tab.label
              )}
            </span>
            {tab.badge && (
              <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black bg-cyan-400 text-black flex-shrink-0">
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
