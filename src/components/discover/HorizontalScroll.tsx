import React, { useRef, memo } from 'react';
import { useDevicePreset } from '../../hooks/useDevicePreset';

interface HorizontalScrollProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  actionButton?: React.ReactNode;
}

export const HorizontalScroll = memo(({
  children,
  title,
  subtitle,
  actionButton
}: HorizontalScrollProps) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { isPhone } = useDevicePreset();

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const { current } = scrollRef;
      const scrollAmount = current.clientWidth * 0.75;
      current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth'
      });
    }
  };

  return (
    <section className="mb-9 sm:mb-12">
      <div className="flex items-end justify-between mb-3 px-1 gap-3">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-[22px] font-bold text-white tracking-[-0.02em] leading-tight truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-white/50 mt-0.5 font-medium truncate">
              {subtitle}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {actionButton}
          {!isPhone && (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => scroll('left')}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/[0.1] text-white/75 hover:text-white cursor-pointer active:scale-90 transition-all"
                title="Scroll left"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => scroll('right')}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/[0.1] text-white/75 hover:text-white cursor-pointer active:scale-90 transition-all"
                title="Scroll right"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
          )}
        </div>
      </div>
      <div
        ref={scrollRef}
        className="flex gap-3.5 sm:gap-5 overflow-x-auto overflow-y-hidden overscroll-y-auto no-scrollbar scroll-smooth snap-x snap-mandatory scroll-px-4 sm:scroll-px-5 pt-3 pb-12 -mb-7 px-4 sm:px-5 -mx-3 sm:-mx-4"
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        {children}
      </div>
    </section>
  );
});

HorizontalScroll.displayName = 'HorizontalScroll';
export default HorizontalScroll;
