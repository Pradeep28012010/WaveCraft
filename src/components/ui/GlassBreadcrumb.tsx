import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';

interface GlassBreadcrumbProps {
  backTo?: string;
  backLabel?: string;
  middle?: ReactNode;
  current: string;
  className?: string;
}

/**
 * Unified Apple VisionOS Liquid Glass Breadcrumb Capsule.
 * Keeps navigation hierarchy crisp, translucent, and consistent across library & playlist pages.
 */
export function GlassBreadcrumb({
  backTo = '/library',
  backLabel = 'Library',
  middle,
  current,
  className = ''
}: GlassBreadcrumbProps) {
  return (
    <nav
      aria-label="Breadcrumb"
      className={`inline-flex items-center gap-1.5 p-1 pr-3.5 rounded-full bg-white/[0.06] ring-1 ring-white/15 backdrop-blur-2xl shadow-[0_8px_24px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.2)] max-w-full ${className}`}
    >
      <Link
        to={backTo}
        onClick={() => triggerAndroidHaptic('light')}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.09] hover:bg-white/[0.18] ring-1 ring-white/15 text-[11px] font-bold text-white/90 hover:text-white transition-all active:scale-95 flex-shrink-0"
      >
        <svg
          className="w-3 h-3 text-white/80"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="15 18 9 12 15 6" />
        </svg>
        <span>{backLabel}</span>
      </Link>

      {middle && (
        <>
          <svg
            className="w-3 h-3 text-white/30 flex-shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
          <div className="flex items-center flex-shrink-0">{middle}</div>
        </>
      )}

      <svg
        className="w-3 h-3 text-white/30 flex-shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polyline points="9 18 15 12 9 6" />
      </svg>

      <span className="text-[11px] sm:text-xs font-bold text-white/90 truncate max-w-[190px] sm:max-w-md">
        {current}
      </span>
    </nav>
  );
}
