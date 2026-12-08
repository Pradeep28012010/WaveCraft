import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  getLyricsData,
  getSavedLyricsOffset,
  saveLyricsOffset,
  parseLyrics,
  type LyricsResult,
  type LyricsCandidate
} from '../../services/lyrics';
import { usePlayerStore } from '../../stores/playerStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { romanizeIndicText, containsNonLatinScript } from '../../services/transliterate';
import { formatTime } from '../../utils/formatTime';
import { LiquidGlassSlider } from '../ui/LiquidGlassSlider';
import type { LyricLine } from '../../types';

interface LyricsViewProps {
  artist?: string;
  title?: string;
  isFullScreen?: boolean;
  onShareLyric?: (quote: string) => void;
  onClose?: () => void;
  headerTitle?: string;
}

const formatTimestamp = (seconds: number) => (seconds < 0 || isNaN(seconds) ? '' : formatTime(seconds));

const INITIAL_PILL_STYLE = {
  opacity: 0,
  height: 0,
  transform: 'translate3d(0, 0px, 0)'
} as const;

const LYRICS_MASK_STYLE = {
  WebkitMaskImage:
    'linear-gradient(to bottom, transparent 0px, black 36px, black calc(100% - 48px), transparent 100%)',
  maskImage:
    'linear-gradient(to bottom, transparent 0px, black 36px, black calc(100% - 48px), transparent 100%)'
} as const;

const InterludeBadge = ({ label, active }: { label: string; active: boolean }) => (
  <div
    className={`flex items-center gap-3 px-4 sm:px-5 py-2.5 transition-opacity duration-300 ${
      active ? 'opacity-100' : 'opacity-25'
    }`}
  >
    <div className="inline-flex items-center gap-2.5 px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-md">
      <div className="flex items-end gap-[2.5px] h-3">
        <span
          className={`w-[2.5px] rounded-full bg-gradient-to-t from-[var(--color-accent)] to-white/90 transition-all ${
            active ? 'h-2.5 animate-pulse' : 'h-1.5 opacity-60'
          }`}
        />
        <span
          className={`w-[2.5px] rounded-full bg-gradient-to-t from-[var(--color-accent)] to-white/90 transition-all ${
            active ? 'h-3 animate-pulse [animation-delay:180ms]' : 'h-2.5 opacity-60'
          }`}
        />
        <span
          className={`w-[2.5px] rounded-full bg-gradient-to-t from-[var(--color-accent)] to-white/90 transition-all ${
            active ? 'h-2 animate-pulse [animation-delay:360ms]' : 'h-1 opacity-60'
          }`}
        />
      </div>
      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/75">
        {label}
      </span>
    </div>
    <div className="h-px flex-1 bg-gradient-to-r from-white/[0.12] to-transparent" />
  </div>
);

interface LyricRowProps {
  line: LyricLine;
  nextLineText?: string;
  index: number;
  activeIndex: number;
  nextLineTime: number;
  onSelectLine: (time: number) => void;
  onShareLine?: (quote: string) => void;
  registerRow: (index: number, el: HTMLDivElement | null) => void;
}

/**
 * Memoized Lyric Row
 * Unscaled static layout container so row offsetTop & offsetHeight stay exact across all devices.
 */
const LyricRow = memo(
  ({
    line,
    nextLineText,
    index,
    activeIndex,
    nextLineTime,
    onSelectLine,
    onShareLine,
    registerRow
  }: LyricRowProps) => {
    const localRowRef = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
      registerRow(index, localRowRef.current);
      return () => registerRow(index, null);
    }, [index, registerRow]);

    const isCurrent = index === activeIndex;
    const isPast = index < activeIndex;
    const distance = activeIndex === -1 ? Math.min(index, 4) : Math.min(Math.abs(index - activeIndex), 4);

    const targetOpacity = isCurrent
      ? 1
      : distance === 1
      ? isPast
        ? 0.44
        : 0.72
      : distance === 2
      ? isPast
        ? 0.26
        : 0.46
      : isPast
      ? 0.14
      : 0.24;

    const hasBridgeGap = line.time >= 0 && nextLineTime - line.time >= 6;

    return (
      <div className="flex flex-col">
        <div
          ref={localRowRef}
          onClick={() => onSelectLine(line.time)}
          className={`group relative z-10 py-3 px-4 sm:px-5 rounded-2xl cursor-pointer select-text transition-colors duration-250 ease-out ${
            isCurrent ? '' : 'hover:bg-white/[0.04]'
          }`}
        >
          <div
            style={{ opacity: targetOpacity }}
            className="flex items-center justify-between gap-4 transition-opacity duration-300 ease-out"
          >
            <div className="min-w-0 flex-1">
              <p
                className={`text-lg sm:text-2xl md:text-[26px] font-extrabold leading-snug tracking-tight transition-colors duration-300 ${
                  isCurrent
                    ? 'text-white drop-shadow-[0_2px_14px_rgba(255,255,255,0.35)]'
                    : 'text-white/80 group-hover:text-white'
                }`}
              >
                {line.text}
              </p>
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              {onShareLine && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onShareLine(nextLineText ? `${line.text}\n${nextLineText}` : line.text);
                  }}
                  title="Create 1080×1920 Story Poster with this lyric line"
                  className="opacity-0 group-hover:opacity-100 h-6 px-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] hover:border-white/25 text-[10px] font-semibold text-white/85 hover:text-white transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap flex-shrink-0"
                >
                  <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="3" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <polyline points="21 15 16 10 5 21" />
                  </svg>
                  <span className="hidden sm:inline">Card</span>
                </button>
              )}

              {line.time >= 0 && (
                <span
                  className={`h-6 inline-flex items-center text-[11px] font-semibold tabular-nums px-2.5 rounded-full flex-shrink-0 transition-opacity duration-200 ${
                    isCurrent
                      ? 'opacity-95 bg-white/[0.12] border border-white/[0.12] text-white/90'
                      : 'opacity-0 group-hover:opacity-75 bg-white/[0.06] border border-white/[0.08] text-white/65'
                  }`}
                >
                  {formatTimestamp(line.time)}
                </span>
              )}
            </div>
          </div>
        </div>

        {hasBridgeGap && <InterludeBadge label="Musical Interlude" active={isCurrent} />}
      </div>
    );
  },
  (prev, next) => {
    if (
      prev.line !== next.line ||
      prev.index !== next.index ||
      prev.nextLineText !== next.nextLineText ||
      prev.nextLineTime !== next.nextLineTime ||
      prev.registerRow !== next.registerRow
    ) {
      return false;
    }
    if (prev.activeIndex === next.activeIndex) return true;
    const prevDist = Math.min(Math.abs(prev.index - prev.activeIndex), 3);
    const nextDist = Math.min(Math.abs(next.index - next.activeIndex), 3);
    const prevPast = prev.index < prev.activeIndex;
    const nextPast = next.index < next.activeIndex;
    return prevDist === nextDist && prevPast === nextPast;
  }
);
LyricRow.displayName = 'LyricRow';

export default function LyricsView({ artist, title, onShareLyric, onClose, headerTitle }: LyricsViewProps) {
  const [result, setResult] = useState<LyricsResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [userScrolling, setUserScrolling] = useState(false);
  const [userOffset, setUserOffset] = useState<number>(0);
  const [autoCalibrationDisabled, setAutoCalibrationDisabled] = useState(false);
  const [showSyncDrawer, setShowSyncDrawer] = useState(false);
  const [showSearchDrawer, setShowSearchDrawer] = useState(false);
  const [manualQuery, setManualQuery] = useState('');
  const [isSearchingManual, setIsSearchingManual] = useState(false);
  const [pastedPlainLyrics, setPastedPlainLyrics] = useState('');
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [searchError, setSearchError] = useState('');

  const handleManualSearch = async (queryText?: string) => {
    const q = (queryText !== undefined ? queryText : manualQuery || `${title || ''} ${artist || ''}`).trim();
    if (!q) return;
    setIsSearchingManual(true);
    setSearchError('');
    try {
      const data = await getLyricsData(artist || '', q, activeDuration);
      if (data && data.lines && data.lines.length > 0) {
        setResult(data);
        setShowSearchDrawer(false);
      } else {
        setSearchError('No synchronized lyrics found. Try another search term or paste plain lyrics.');
      }
    } catch {
      setSearchError('Lyrics search request failed.');
    } finally {
      setIsSearchingManual(false);
    }
  };

  const handleApplyPlainLyrics = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const parsedLines = parseLyrics(trimmed, activeDuration);
    setResult({
      synced: false,
      lyrics: trimmed,
      lines: parsedLines,
      source: 'Custom Plain Lyrics',
      candidates: []
    });
    setShowPasteModal(false);
    setShowSearchDrawer(false);
  };

  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const userScrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isProgrammaticScrollRef = useRef(false);

  const currentTrackDuration = usePlayerStore((s) => s.currentTrack?.duration);
  const duration = usePlayerStore((s) => s.duration);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const activeDuration = duration || currentTrackDuration || 210;
  const activeDurationRef = useRef(activeDuration);
  activeDurationRef.current = activeDuration;

  // Load saved per-song offset whenever track changes
  useEffect(() => {
    if (artist && title) {
      setUserOffset(getSavedLyricsOffset(artist, title));
    } else {
      setUserOffset(0);
    }
  }, [artist, title]);

  useEffect(() => {
    lineRefs.current.clear();
    motionStateRef.current.initialized = false;
    let isMounted = true;
    const fetchLyrics = async () => {
      if (!artist || !title) {
        setResult(null);
        return;
      }

      setIsLoading(true);
      try {
        const data = await getLyricsData(artist, title, activeDurationRef.current);
        if (isMounted) {
          setAutoCalibrationDisabled(false);
          setResult(data);
        }
      } catch {
        if (isMounted) setResult(null);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchLyrics();
    return () => {
      isMounted = false;
    };
  }, [artist, title]);

  const lyricsShowRomanization = useSettingsStore((s) => s.lyricsShowRomanization ?? true);
  const setLyricsShowRomanization = useSettingsStore((s) => s.setLyricsShowRomanization);

  // Script preference is persisted across closes/reopens via settingsStore
  const scriptPreference: 'romanized' | 'native' = lyricsShowRomanization ? 'romanized' : 'native';

  // Automatically switch to Latin candidate if user has romanized preference enabled
  useEffect(() => {
    if (lyricsShowRomanization && result?.candidates && result.candidates.length > 1) {
      const latinCandidate = result.candidates.find((c) => c.scriptType === 'Latin');
      if (latinCandidate && String(result.activeCandidateId) !== String(latinCandidate.id)) {
        handleSwitchCandidate(latinCandidate);
      }
    }
  }, [result?.activeCandidateId, lyricsShowRomanization]);


  const hasNonLatinLyrics = useMemo(() => {
    return (
      (result?.lines || []).some((l) => containsNonLatinScript(l.text)) ||
      (result?.candidates || []).some((c) => c.scriptType !== 'Latin')
    );
  }, [result]);

  const lines = useMemo(() => {
    const rawLines = result?.lines || [];
    if (rawLines.length === 0) return [];

    let baseLines = rawLines;
    if (!result?.synced) {
      const usableDuration = Math.max(45, activeDuration * 0.9);
      const introOffset = Math.min(6, activeDuration * 0.04);
      const step = usableDuration / rawLines.length;
      baseLines = rawLines.map((line, idx) => ({
        text: line.text,
        time: introOffset + idx * step
      }));
    }

    if (scriptPreference === 'romanized') {
      return baseLines.map((line) => ({
        ...line,
        text: containsNonLatinScript(line.text) ? romanizeIndicText(line.text) : line.text
      }));
    }

    return baseLines;
  }, [result, activeDuration, scriptPreference]);

  // Intelligent auto-offset calibration for YouTube streaming vs studio master LRC
  // When userOffset === 0 (user hasn't manually adjusted), compare candidate duration with active YouTube duration
  const autoOffset = useMemo(() => {
    if (userOffset !== 0 || autoCalibrationDisabled) return 0;
    const activeCand = result?.candidates?.find(
      (c) => String(c.id) === String(result.activeCandidateId)
    ) || result?.candidates?.[0];

    if (activeCand && activeCand.duration && activeDuration > 30 && activeCand.duration > 30) {
      const diff = activeDuration - activeCand.duration;
      // If YouTube track duration is 1.5s to 12s longer than studio master,
      // it typically has an intro preamble/logo delay.
      if (diff >= 1.5 && diff <= 12) {
        return -Math.round(diff * 0.45 * 10) / 10;
      } else if (diff <= -1.5 && diff >= -12) {
        return Math.round(Math.abs(diff) * 0.45 * 10) / 10;
      }
    }
    return 0;
  }, [result, activeDuration, userOffset, autoCalibrationDisabled]);

  const effectiveOffset = userOffset !== 0 ? userOffset : autoOffset;

  // Subscribe ONLY to the computed `activeIndex` integer incorporating real-time effectiveOffset!
  const activeIndex = usePlayerStore(
    useCallback(
      (s) => {
        if (lines.length === 0) return -1;
        const syncTime = s.currentTime + effectiveOffset + 0.20;
        let idx = -1;
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].time >= 0 && syncTime >= lines[i].time) {
            idx = i;
          } else {
            break;
          }
        }
        return idx;
      },
      [lines, effectiveOffset]
    )
  );

  const listContainerRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);

  const registerRow = useCallback((index: number, el: HTMLDivElement | null) => {
    if (el) lineRefs.current.set(index, el);
    else lineRefs.current.delete(index);
  }, []);

  const handleSelectLine = useCallback(
    (time: number) => {
      if (time >= 0) {
        setUserScrolling(false);
        seekTo(time);
      }
    },
    [seekTo]
  );

  // Real-time offset adjustment & persistence
  const handleAdjustOffset = useCallback(
    (delta: number) => {
      setUserOffset((prev) => {
        const next = Math.round((prev + delta) * 10) / 10;
        const clamped = Math.max(-30, Math.min(30, next));
        saveLyricsOffset(artist || '', title || '', clamped);
        return clamped;
      });
    },
    [artist, title]
  );

  const handleSetOffset = useCallback(
    (val: number) => {
      const clamped = Math.max(-30, Math.min(30, Math.round(val * 10) / 10));
      setAutoCalibrationDisabled(false);
      setUserOffset(clamped);
      saveLyricsOffset(artist || '', title || '', clamped);
    },
    [artist, title]
  );

  const handleResetOffset = useCallback(() => {
    setUserOffset(0);
    setAutoCalibrationDisabled(true);
    saveLyricsOffset(artist || '', title || '', 0);
  }, [artist, title]);

  // Switch between candidates (e.g. Devanagari script vs Romanized album cut)
  const handleSwitchCandidate = useCallback((cand: LyricsCandidate) => {
    setResult((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        synced: cand.synced,
        lyrics: cand.lyrics,
        lines: cand.lines,
        source: cand.source,
        activeCandidateId: cand.id
      };
    });
  }, []);

  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const userScrollingRef = useRef(userScrolling);
  userScrollingRef.current = userScrolling;
  const isLoadingRef = useRef(isLoading);
  isLoadingRef.current = isLoading;
  const linesCountRef = useRef(lines.length);
  linesCountRef.current = lines.length;

  const motionStateRef = useRef({
    top: 0,
    height: 0,
    scroll: 0,
    initialized: false,
    rafId: 0
  });

  // Single unified 120fps animation engine driving BOTH the Liquid Glass pill and viewport scroll in exact lockstep
  const syncLyricsMotion = useCallback((instantSnap = false) => {
    const ms = motionStateRef.current;
    cancelAnimationFrame(ms.rafId);

    const container = containerRef.current;
    const listEl = listContainerRef.current;
    const pill = pillRef.current;

    if (!container || !listEl || isLoadingRef.current || linesCountRef.current === 0) {
      if (pill) pill.style.opacity = '0';
      return;
    }

    const activeIdx = activeIndexRef.current;
    const targetIdx = activeIdx >= 0 ? activeIdx : 0;
    const activeEl = lineRefs.current.get(targetIdx);
    if (!activeEl || container.clientHeight === 0) {
      if (pill) pill.style.opacity = '0';
      return;
    }

    const readTargets = () => {
      const idx = activeIndexRef.current >= 0 ? activeIndexRef.current : 0;
      const el = lineRefs.current.get(idx);
      if (!el) return null;
      const top = el.offsetTop;
      const height = el.offsetHeight;
      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      const rowOffsetInViewport = listEl.offsetTop + top;
      const idealScroll = rowOffsetInViewport - container.clientHeight * 0.34;
      const scroll = Math.min(maxScroll, Math.max(0, idealScroll));
      return { top, height, scroll };
    };

    const initial = readTargets();
    if (!initial || initial.height <= 0) return;

    // Snap immediately on first render or explicit reset so the pill never flies in from top or bottom
    if (!ms.initialized || instantSnap) {
      ms.top = initial.top;
      ms.height = initial.height;
      ms.scroll = userScrollingRef.current ? container.scrollTop : initial.scroll;
      ms.initialized = true;
      if (pill) {
        pill.style.transform = `translate3d(0, ${initial.top.toFixed(2)}px, 0)`;
        pill.style.height = `${initial.height.toFixed(2)}px`;
        pill.style.opacity = activeIndexRef.current >= 0 ? '1' : '0';
      }
      if (!userScrollingRef.current) {
        isProgrammaticScrollRef.current = true;
        container.scrollTop = initial.scroll;
        requestAnimationFrame(() => {
          isProgrammaticScrollRef.current = false;
        });
      }
      return;
    }

    // Seed float scroll accumulator from live DOM position and ensure pill holds its current transform synchronously
    ms.scroll = container.scrollTop;
    if (pill) {
      pill.style.transform = `translate3d(0, ${ms.top.toFixed(2)}px, 0)`;
      pill.style.height = `${ms.height.toFixed(2)}px`;
      pill.style.opacity = activeIndexRef.current >= 0 ? '1' : '0';
    }
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const t = readTargets();
      if (!t || t.height <= 0) {
        isProgrammaticScrollRef.current = false;
        ms.rafId = 0;
        return;
      }

      // Unified silky critically-damped ease: pill & float-accumulated scroll move in exact lockstep
      const ease = 1 - Math.exp(-7.5 * dt);
      ms.top += (t.top - ms.top) * ease;
      ms.height += (t.height - ms.height) * ease;

      if (pill) {
        pill.style.transform = `translate3d(0, ${ms.top.toFixed(2)}px, 0)`;
        pill.style.height = `${ms.height.toFixed(2)}px`;
        pill.style.opacity = activeIndexRef.current >= 0 ? '1' : '0';
      }

      let scrollPending = false;
      if (!userScrollingRef.current) {
        const diffScroll = t.scroll - ms.scroll;
        if (Math.abs(diffScroll) >= 0.5) {
          ms.scroll += diffScroll * ease;
          isProgrammaticScrollRef.current = true;
          container.scrollTop = ms.scroll;
          scrollPending = true;
        } else {
          ms.scroll = t.scroll;
          isProgrammaticScrollRef.current = true;
          container.scrollTop = t.scroll;
        }
      }

      const pillPending = Math.abs(t.top - ms.top) >= 0.3 || Math.abs(t.height - ms.height) >= 0.3;
      if (pillPending || scrollPending) {
        ms.rafId = requestAnimationFrame(step);
      } else {
        ms.top = t.top;
        ms.height = t.height;
        if (pill) {
          pill.style.transform = `translate3d(0, ${t.top.toFixed(2)}px, 0)`;
          pill.style.height = `${t.height.toFixed(2)}px`;
          pill.style.opacity = activeIndexRef.current >= 0 ? '1' : '0';
        }
        isProgrammaticScrollRef.current = false;
        ms.rafId = 0;
      }
    };

    ms.rafId = requestAnimationFrame(step);
  }, []);

  useLayoutEffect(() => {
    syncLyricsMotion(false);
    return () => {
      cancelAnimationFrame(motionStateRef.current.rafId);
      isProgrammaticScrollRef.current = false;
    };
  }, [activeIndex, lines.length, isLoading, userScrolling, lyricsShowRomanization, result, syncLyricsMotion]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    let prevW = container.clientWidth;
    let prevH = container.clientHeight;
    const ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === prevW && h === prevH) return;
      prevW = w;
      prevH = h;
      syncLyricsMotion(true);
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [syncLyricsMotion]);

  const handleUserScrollInteraction = useCallback(() => {
    if (isProgrammaticScrollRef.current) return;
    setUserScrolling(true);
    if (userScrollTimeoutRef.current) {
      clearTimeout(userScrollTimeoutRef.current);
    }
    userScrollTimeoutRef.current = setTimeout(() => {
      setUserScrolling(false);
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(motionStateRef.current.rafId);
      if (userScrollTimeoutRef.current) clearTimeout(userScrollTimeoutRef.current);
    };
  }, []);

  return (
    <div className="relative w-full h-full flex flex-col liquid-glass rounded-3xl overflow-hidden border-0 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
      {/* Clean Lyrics Header */}
      <div className="min-h-12 sm:min-h-14 py-2 px-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-2 flex-shrink-0 z-20">
        <div className="flex items-center gap-2 min-w-0">
          {headerTitle ? (
            <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-[var(--color-accent)] flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-accent)] animate-pulse flex-shrink-0" />
              <span className="truncate">{headerTitle}</span>
            </span>
          ) : (
            <h3 className="text-xs sm:text-sm font-extrabold text-white tracking-wide whitespace-nowrap">
              Lyrics
            </h3>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end flex-shrink-0 max-w-full">
          {/* 1-Tap Translation & Script Toggle (Romanized vs Native Script) */}
          {hasNonLatinLyrics && (
            <button
              type="button"
              onClick={() => {
                const nextPref = scriptPreference === 'romanized' ? 'native' : 'romanized';
                setLyricsShowRomanization(nextPref === 'romanized');
                if (result?.candidates && result.candidates.length > 1) {
                  const match = result.candidates.find((c) =>
                    nextPref === 'romanized' ? c.scriptType === 'Latin' : c.scriptType !== 'Latin'
                  );
                  if (match) handleSwitchCandidate(match);
                }
              }}
              className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide transition-all cursor-pointer flex items-center gap-1.5 backdrop-blur-xl flex-shrink-0 whitespace-nowrap ${
                scriptPreference === 'romanized'
                  ? 'bg-white/[0.1] hover:bg-white/[0.16] ring-1 ring-white/20 text-white shadow-sm'
                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 ring-1 ring-emerald-400/30 text-emerald-200'
              }`}
              title="Toggle between Romanized phonetics and original native script"
            >
              <svg
                className={`w-3 h-3 flex-shrink-0 ${scriptPreference === 'romanized' ? 'text-cyan-300' : 'text-emerald-300'}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.1}
              >
                {scriptPreference === 'romanized' ? (
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6" />
                ) : (
                  <>
                    <circle cx="12" cy="12" r="9" />
                    <path strokeLinecap="round" d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 010 18M12 3a14 14 0 000 18" />
                  </>
                )}
              </svg>
              <span>{scriptPreference === 'romanized' ? 'Romanized' : 'Native'}</span>
            </button>
          )}

          {(userOffset !== 0 || autoOffset !== 0) && (
            <span
              onClick={() => {
                setShowSearchDrawer(true);
                setShowSyncDrawer(true);
              }}
              className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border-0 cursor-pointer hover:bg-amber-500/30 transition-colors flex-shrink-0 whitespace-nowrap"
              title="Lyrics sync timing offset (Click to calibrate)"
            >
              {userOffset !== 0 ? (
                `${userOffset > 0 ? '+' : ''}${userOffset.toFixed(1)}s`
              ) : (
                <>
                  ⚡ <span className="hidden sm:inline">Auto </span>
                  {`${autoOffset > 0 ? '+' : ''}${autoOffset.toFixed(1)}s`}
                </>
              )}
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              if (showSearchDrawer || showSyncDrawer) {
                setShowSearchDrawer(false);
                setShowSyncDrawer(false);
              } else {
                setShowSearchDrawer(true);
                setShowSyncDrawer(true);
              }
            }}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer flex-shrink-0 ${
              showSearchDrawer || showSyncDrawer
                ? 'glass-button-primary text-white shadow-[0_0_12px_rgba(255,255,255,0.2)]'
                : 'glass-button text-white/70 hover:text-white'
            }`}
            title="Lyrics Options & Tools (Timing Offset, Search, Plain Lyrics)"
            aria-label="Lyrics options and tools"
          >
            <svg
              className="w-3.5 h-3.5 flex-shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="4" y1="21" x2="4" y2="14" />
              <line x1="4" y1="10" x2="4" y2="3" />
              <line x1="12" y1="21" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12" y2="3" />
              <line x1="20" y1="21" x2="20" y2="16" />
              <line x1="20" y1="12" x2="20" y2="3" />
              <line x1="1" y1="14" x2="7" y2="14" />
              <line x1="9" y1="8" x2="15" y2="8" />
              <line x1="17" y1="16" x2="23" y2="16" />
            </svg>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-full text-[10px] font-bold glass-button text-white/80 hover:text-white cursor-pointer active:scale-95 flex items-center gap-1"
            >
              <span>Show Art</span>
              <span>✕</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Lyrics Sync Timing & Version Switcher Drawer */}
      <AnimatePresence>
        {showSyncDrawer && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="overflow-hidden flex-shrink-0 z-15 px-3 sm:px-5 py-1.5"
          >
            <div className="relative rounded-2xl bg-white/[0.05] border border-white/12 backdrop-blur-2xl p-3.5 sm:p-4 flex flex-col gap-3 text-xs overflow-hidden">
              <div className="absolute inset-x-6 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none" />

              {/* Top Row: Current Timing status & Segmented Stepper Capsule */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-black uppercase tracking-wider text-white/85 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                    Sync Calibration
                  </span>
                  <span
                    className={`font-mono font-bold px-2.5 py-0.5 rounded-full tabular-nums text-[11px] ring-1 ${
                      userOffset !== 0
                        ? userOffset > 0
                          ? 'bg-amber-500/20 text-amber-200 ring-amber-400/35'
                          : 'bg-cyan-500/20 text-cyan-200 ring-cyan-400/35'
                        : autoOffset !== 0
                        ? 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/35'
                        : 'bg-white/[0.08] text-white/80 ring-white/15'
                    }`}
                  >
                    {userOffset !== 0
                      ? `${userOffset > 0 ? '+' : ''}${userOffset.toFixed(1)}s • Manual`
                      : autoOffset !== 0
                      ? `⚡ ${autoOffset > 0 ? '+' : ''}${autoOffset.toFixed(1)}s • Auto`
                      : '0.0s • In Sync'}
                  </span>
                  <span className="text-[10px] text-white/45 hidden md:inline">
                    Hover any line & tap &ldquo;Sync Here&rdquo; to snap
                  </span>
                </div>

                {/* Unified Segmented Stepper Capsule */}
                <div className="inline-flex items-center p-0.5 rounded-xl bg-black/35 ring-1 ring-white/10 gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleAdjustOffset(-1.0)}
                    className="px-2.5 py-1 rounded-lg hover:bg-white/10 text-[11px] font-bold text-white/80 hover:text-white transition-colors cursor-pointer"
                    title="Delay lyrics by 1.0 second"
                  >
                    -1s
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustOffset(-0.5)}
                    className="px-2.5 py-1 rounded-lg hover:bg-white/10 text-[11px] font-bold text-white/80 hover:text-white transition-colors cursor-pointer"
                    title="Delay lyrics by 0.5 second"
                  >
                    -0.5s
                  </button>
                  <button
                    type="button"
                    onClick={handleResetOffset}
                    disabled={userOffset === 0 && autoOffset === 0}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/15 text-[11px] font-bold text-white/85 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    title="Reset manual & auto sync offset to 0.0s"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustOffset(0.5)}
                    className="px-2.5 py-1 rounded-lg hover:bg-white/10 text-[11px] font-bold text-white/80 hover:text-white transition-colors cursor-pointer"
                    title="Advance lyrics by 0.5 second (show earlier)"
                  >
                    +0.5s
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustOffset(1.0)}
                    className="px-2.5 py-1 rounded-lg hover:bg-white/10 text-[11px] font-bold text-white/80 hover:text-white transition-colors cursor-pointer"
                    title="Advance lyrics by 1.0 second (show earlier)"
                  >
                    +1s
                  </button>
                </div>
              </div>

              {/* Middle Row: Quick Presets & Liquid Glass Fine Calibration Slider */}
              <div className="flex flex-wrap items-center gap-3 justify-between pt-1 border-t border-white/[0.06]">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] uppercase font-bold text-white/45 tracking-widest mr-1">
                    Presets
                  </span>
                  {[-8, -5, -3, -1, 1, 3, 5, 8].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => handleSetOffset(sec)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                        userOffset === sec
                          ? 'bg-cyan-500/25 ring-1 ring-cyan-400/50 text-cyan-200 shadow-sm'
                          : 'bg-white/[0.05] hover:bg-white/[0.12] text-white/70 hover:text-white'
                      }`}
                    >
                      {sec > 0 ? `+${sec}s` : `${sec}s`}
                    </button>
                  ))}
                </div>

                {/* Liquid Glass Fine Timing Offset Slider */}
                <div className="flex items-center gap-2.5 w-full sm:w-64">
                  <span className="text-[10px] text-white/40 font-mono select-none">-15s</span>
                  <LiquidGlassSlider
                    value={userOffset}
                    min={-15}
                    max={15}
                    step={0.1}
                    defaultValue={0}
                    accentColor="cyan"
                    formattedValue={`${userOffset > 0 ? '+' : ''}${userOffset.toFixed(1)}s`}
                    onChange={(val) => handleSetOffset(val)}
                    className="flex-1"
                  />
                  <span className="text-[10px] text-white/40 font-mono select-none">+15s</span>
                </div>
              </div>

              {/* Bottom Row: Version & Script Switcher (Devanagari vs Romanized vs Album cut) */}
              {result?.candidates && result.candidates.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                  <span className="text-[10px] uppercase font-bold text-white/45 tracking-widest">
                    Versions
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {result.candidates.map((cand) => {
                      const isCandActive =
                        String(cand.id) === String(result.activeCandidateId);
                      return (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => {
                            handleSwitchCandidate(cand);
                            if (cand.scriptType === 'Latin') {
                              setLyricsShowRomanization(true);
                            } else {
                              setLyricsShowRomanization(false);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-tight transition-all cursor-pointer flex items-center gap-1.5 ${
                            isCandActive
                              ? 'glass-button-primary text-white ring-1 ring-white/30 shadow-sm'
                              : 'bg-white/[0.06] hover:bg-white/[0.14] text-white/75 hover:text-white'
                          }`}
                          title={`${cand.trackName} by ${cand.artistName} (${cand.duration ? `${cand.duration}s` : 'Unknown duration'})`}
                        >
                          <span>
                            {cand.languageLabel ||
                              (cand.scriptType === 'Devanagari'
                                ? '🇮🇳 Devanagari'
                                : cand.scriptType === 'Native'
                                ? '🌐 Native'
                                : '🔤 Romanized')}
                          </span>
                          {cand.duration ? (
                            <span className="opacity-60 tabular-nums">
                              {formatTime(cand.duration)}
                            </span>
                          ) : null}
                          {cand.durationDiff !== undefined && cand.durationDiff <= 5 && (
                            <span className="px-1 py-0.2 rounded bg-emerald-500/30 text-emerald-200 text-[9px] font-black">
                              Match
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Expandable Manual Lyrics Search & Plain Lyrics Importer Drawer */}
      <AnimatePresence>
        {showSearchDrawer && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="overflow-hidden flex-shrink-0 z-15 px-3 sm:px-5 py-1.5"
          >
            <div className="relative rounded-2xl bg-white/[0.05] border border-white/12 backdrop-blur-2xl p-3 flex flex-col gap-2.5 text-xs">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleManualSearch();
                }}
                className="flex flex-wrap sm:flex-nowrap items-center gap-2"
              >
                <div className="relative flex-1 min-w-[180px]">
                  <input
                    type="text"
                    value={manualQuery}
                    onChange={(e) => setManualQuery(e.target.value)}
                    placeholder={`Search lyrics (e.g. "${title || 'Song'} ${artist || ''}")`}
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-black/30 ring-1 ring-white/10 focus:ring-cyan-400/70 text-xs text-white placeholder-white/40 focus:outline-none transition-all"
                  />
                  <svg className="w-3.5 h-3.5 absolute left-3 top-2.5 text-white/45" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="submit"
                    disabled={isSearchingManual}
                    className="px-4 h-9 rounded-xl glass-button-primary text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSearchingManual ? 'Searching...' : 'Find'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPasteModal((v) => !v)}
                    className={`px-3.5 h-9 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      showPasteModal
                        ? 'bg-white/20 ring-1 ring-white/30 text-white'
                        : 'bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/10 text-white/80 hover:text-white'
                    }`}
                    title="Paste plain lyrics directly"
                  >
                    Paste
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSyncDrawer((v) => !v)}
                    className={`px-3.5 h-9 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      showSyncDrawer
                        ? 'glass-button-primary text-white ring-1 ring-white/25'
                        : 'bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/10 text-white/80 hover:text-white'
                    }`}
                    title="Calibrate lyrics sync timing offset and versions"
                  >
                    ⏱️ Timing {userOffset !== 0 ? `(${userOffset > 0 ? '+' : ''}${userOffset.toFixed(1)}s)` : ''}
                  </button>
                </div>
              </form>

              {searchError && (
                <p className="text-[11px] text-amber-300 font-medium">{searchError}</p>
              )}

              {showPasteModal && (
                <div className="flex flex-col gap-2 pt-2 border-t border-white/[0.06]">
                  <textarea
                    rows={4}
                    value={pastedPlainLyrics}
                    onChange={(e) => setPastedPlainLyrics(e.target.value)}
                    placeholder="Paste plain lyrics text here..."
                    className="w-full p-3 rounded-xl bg-black/30 ring-1 ring-white/10 focus:ring-cyan-400/70 text-xs text-white/90 placeholder-white/40 focus:outline-none font-mono resize-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPasteModal(false)}
                      className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-white/70 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPlainLyrics(pastedPlainLyrics)}
                      disabled={!pastedPlainLyrics.trim()}
                      className="px-4 py-1.5 rounded-lg glass-button-primary text-[11px] font-bold text-white disabled:opacity-40 cursor-pointer"
                    >
                      Apply Plain Lyrics
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Scrollable Spatial Lyrics Viewport with True Alpha Feather Mask */}
      <div
        ref={containerRef}
        onWheel={handleUserScrollInteraction}
        onTouchMove={handleUserScrollInteraction}
        style={LYRICS_MASK_STYLE}
        className="flex-1 overflow-y-auto px-6 sm:px-10 py-10 no-scrollbar relative"
      >
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-white/60">
            <div className="relative w-10 h-10 flex items-center justify-center">
              <div className="absolute inset-0 border-2 border-white/15 border-t-[var(--color-accent)] rounded-full animate-spin" />
              <div className="w-3 h-3 rounded-full bg-[var(--color-accent)] animate-pulse" />
            </div>
            <p className="text-sm font-semibold tracking-wide text-white/75">
              Syncing studio lyrics & timecodes...
            </p>
          </div>
        ) : lines.length > 0 ? (
          <div ref={listContainerRef} className="relative flex flex-col gap-3.5 pb-40 pt-8">
            <div
              ref={pillRef}
              aria-hidden="true"
              style={INITIAL_PILL_STYLE}
              className="absolute inset-x-0 top-0 rounded-2xl bg-gradient-to-r from-white/[0.15] via-white/[0.07] to-white/[0.025] ring-1 ring-white/22 shadow-[0_14px_38px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] pointer-events-none z-0 overflow-hidden will-change-transform transition-opacity duration-200"
            >
              <div className="absolute left-0 top-3 bottom-3 w-1 rounded-r-full bg-[var(--color-accent)] shadow-[0_0_12px_var(--color-accent)]" />
            </div>
            {activeIndex === -1 && lines[0]?.time > 3.5 && (
              <InterludeBadge label="Instrumental Intro" active />
            )}

            {lines.map((line, index) => {
              const nextLineTime =
                index + 1 < lines.length
                  ? lines[index + 1].time
                  : Math.max(line.time + 5, activeDuration);
              return (
                <LyricRow
                  key={index}
                  line={line}
                  nextLineText={lines[index + 1]?.text}
                  index={index}
                  activeIndex={activeIndex}
                  nextLineTime={nextLineTime}
                  onSelectLine={handleSelectLine}
                  onShareLine={onShareLyric}
                  registerRow={registerRow}
                />
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-center px-6 text-white/50 max-w-sm mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border-0 flex items-center justify-center text-xl mb-3 shadow-md">
              🎵
            </div>
            <p className="text-base font-bold text-white/85">{title}</p>
            <p className="text-xs text-white/55 mt-1">{artist}</p>
            <p className="text-xs text-white/40 mt-3 mb-5 leading-relaxed">
              No synchronized lyrics found automatically. Search the global lyrics database or paste plain lyrics:
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
              <button
                type="button"
                onClick={() => {
                  setShowSearchDrawer(true);
                  handleManualSearch(`${title || ''} ${artist || ''}`);
                }}
                className="flex-1 min-w-[140px] py-2 px-3.5 rounded-xl glass-button-primary text-xs font-bold text-white cursor-pointer"
              >
                🔍 Search Lyrics
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSearchDrawer(true);
                  setShowPasteModal(true);
                }}
                className="py-2 px-3.5 rounded-xl glass-button text-xs font-bold text-white/80 hover:text-white cursor-pointer"
              >
                Paste Plain Lyrics
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Floating "Resume Live Sync" Pill when user scrolls manually */}
      <AnimatePresence>
        {userScrolling && activeIndex >= 0 && (
          <motion.button
            initial={{ opacity: 0, y: 16, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 360, damping: 26 }}
            onClick={() => {
              setUserScrolling(false);
              syncLyricsMotion(false);
            }}
            className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-full glass-button-primary text-white text-xs font-extrabold tracking-wide flex items-center gap-2 cursor-pointer hover:scale-105 active:scale-95 transition-transform whitespace-nowrap"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
            Resume Live Sync
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
