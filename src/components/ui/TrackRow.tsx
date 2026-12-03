import { useState, useRef, useEffect, useId, memo } from 'react';
import { motion } from 'framer-motion';
import type { Track } from '../../types';
import { usePlayerStore } from '../../stores/playerStore';
import { useJamStore } from '../../stores/jamStore';
import { useLibraryStore } from '../../stores/libraryStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { playTrackWithSmartQueue } from '../../services/recommendationEngine';
import { useTrackOfflineStatus } from '../../services/offlineVault';
import { stopChorusPreview } from '../../services/chorusPreview';
import { DEFAULT_THUMBNAIL } from '../../utils/constants';
import { useDevicePreset } from '../../hooks/useDevicePreset';
import { useContextMenuStore } from '../../stores/contextMenuStore';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import HeartBurstButton from './HeartBurstButton';

// Shared module-level hover coordinator so moving the cursor from one TrackRow
// to another TrackRow bridges the 6px row gap and smoothly glides a single
// 120fps spring highlight pill from track to track with O(1) listener notifications.
let activeHoveredRowId: string | null = null;
let hoverLeaveTimer: ReturnType<typeof setTimeout> | null = null;
const hoverListeners = new Map<string, (hovered: boolean) => void>();

function setSharedHoveredRow(id: string | null) {
  if (id === null && hoverLeaveTimer) {
    clearTimeout(hoverLeaveTimer);
    hoverLeaveTimer = null;
  }
  if (activeHoveredRowId === id) return;
  activeHoveredRowId = id;
  hoverListeners.forEach((listener, listenerId) => {
    listener(listenerId === id);
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('blur', () => setSharedHoveredRow(null));
  window.addEventListener('scroll', () => setSharedHoveredRow(null), { capture: true, passive: true });
  document.addEventListener('mouseleave', () => setSharedHoveredRow(null));
}

function useSharedTrackHover(rowId: string): {
  isHovered: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
} {
  const [isHovered, setIsHovered] = useState(() => activeHoveredRowId === rowId);

  useEffect(() => {
    hoverListeners.set(rowId, setIsHovered);
    return () => {
      hoverListeners.delete(rowId);
      if (activeHoveredRowId === rowId) {
        setSharedHoveredRow(null);
      }
    };
  }, [rowId]);

  const onMouseEnter = () => {
    if (hoverLeaveTimer) {
      clearTimeout(hoverLeaveTimer);
      hoverLeaveTimer = null;
    }
    setSharedHoveredRow(rowId);
  };

  const onMouseLeave = () => {
    if (hoverLeaveTimer) clearTimeout(hoverLeaveTimer);
    // 130ms bridge across gaps between adjacent track rows so the
    // shared layoutId pill glides directly from row A -> row B without blinking
    hoverLeaveTimer = setTimeout(() => {
      if (activeHoveredRowId === rowId) {
        setSharedHoveredRow(null);
      }
    }, 130);
  };

  return { isHovered, onMouseEnter, onMouseLeave };
}

export function evaluateRowDrag(offsetX: number, velocityX: number): 'open' | 'close' {
  if (offsetX < -45 || velocityX < -280) {
    return 'open';
  } else if (offsetX > 30 || velocityX > 200) {
    return 'close';
  }
  return 'close';
}

export function getPlaylistOptions(playlists?: Array<{ id: string; name: string }>) {
  if (!playlists || playlists.length === 0) {
    return [{ id: 'new', label: '+ Create Playlist & Add' }];
  }
  return playlists.map((p) => ({ id: p.id, label: p.name }));
}

interface TrackRowProps {
  track: Track;
  tracks?: Track[];
  index?: number;
  isPlaying?: boolean;
  isActive?: boolean;
  showAlbumArt?: boolean;
  showIndex?: boolean;
  onPlay?: (track: Track) => void;
  onClick?: (track: Track) => void;
  onAddToQueue?: (track: Track) => void;
  onToggleLike?: (track: Track) => void;
  onRemove?: (track: Track) => void;
  isLiked?: boolean;
  onContextMenu?: (e: React.SyntheticEvent, track: Track) => void;
}

const formatDuration = (seconds: number) => {
  if (!seconds || isNaN(seconds)) return '3:30';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const EqualizerIcon = () => (
  <div className="flex items-end gap-[2.5px] h-4 w-4 justify-center">
    <span className="w-[3px] bg-[var(--color-accent)] rounded-full animate-eq-1" />
    <span className="w-[3px] bg-[var(--color-accent)] rounded-full animate-eq-2" />
    <span className="w-[3px] bg-[var(--color-accent)] rounded-full animate-eq-3" />
  </div>
);

const TrackRow = memo(({
  track,
  tracks,
  index,
  isPlaying: propIsPlaying,
  isActive: propIsActive,
  showAlbumArt = true,
  showIndex = true,
  onPlay,
  onClick,
  onAddToQueue: _onAddToQueue,
  onToggleLike,
  onRemove,
  isLiked: propIsLiked,
  onContextMenu
}: TrackRowProps) => {
  const rowId = useId();
  const { isPhone } = useDevicePreset();
  const { isHovered, onMouseEnter, onMouseLeave } = useSharedTrackHover(rowId);

  const isCurrentTrack = usePlayerStore((s) =>
    propIsActive !== undefined ? propIsActive : s.currentTrack?.id === track.id
  );
  const isTrackPlaying = usePlayerStore((s) =>
    propIsPlaying !== undefined ? propIsPlaying : s.currentTrack?.id === track.id && s.isPlaying
  );
  const liked = useLibraryStore((s) =>
    propIsLiked !== undefined ? propIsLiked : Boolean(s.likedIds[track.id])
  );
  const doubleClickToPlay = useSettingsStore((s) => s.doubleClickToPlay);
  const showTrackNumbers = useSettingsStore((s) => s.showTrackNumbers);
  const { trackIsOffline } = useTrackOfflineStatus(track.id);

  const touchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartPos = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef(false);

  useEffect(() => {
    return () => {
      if (touchTimerRef.current) {
        clearTimeout(touchTimerRef.current);
        touchTimerRef.current = null;
      }
      if (longPressResetTimerRef.current) {
        clearTimeout(longPressResetTimerRef.current);
        longPressResetTimerRef.current = null;
      }
    };
  }, []);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!isPhone) return;
    if (longPressResetTimerRef.current) {
      clearTimeout(longPressResetTimerRef.current);
      longPressResetTimerRef.current = null;
    }
    didLongPressRef.current = false;
    const touch = e.touches[0];
    const clientX = touch.clientX;
    const clientY = touch.clientY;
    touchStartPos.current = { x: clientX, y: clientY };
    touchTimerRef.current = setTimeout(() => {
      didLongPressRef.current = true;
      touchTimerRef.current = null;
      triggerAndroidHaptic('medium');
      if (onContextMenu) {
        onContextMenu(e, track);
      } else {
        useContextMenuStore.getState().openTrackMenu(
          { clientX, clientY },
          track,
          tracks,
          onRemove ? () => onRemove(track) : undefined
        );
      }
    }, 450);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchTimerRef.current || !touchStartPos.current) return;
    const touch = e.touches[0];
    const dx = Math.abs(touch.clientX - touchStartPos.current.x);
    const dy = Math.abs(touch.clientY - touchStartPos.current.y);
    if (dx > 10 || dy > 10) {
      clearTimeout(touchTimerRef.current);
      touchTimerRef.current = null;
    }
  };

  const handleTouchEnd = () => {
    if (touchTimerRef.current) {
      clearTimeout(touchTimerRef.current);
      touchTimerRef.current = null;
    }
    touchStartPos.current = null;
    if (didLongPressRef.current) {
      if (longPressResetTimerRef.current) {
        clearTimeout(longPressResetTimerRef.current);
      }
      longPressResetTimerRef.current = setTimeout(() => {
        didLongPressRef.current = false;
        longPressResetTimerRef.current = null;
      }, 600);
    }
  };

  const handleTriggerPlay = () => {
    if (didLongPressRef.current) {
      didLongPressRef.current = false;
      if (longPressResetTimerRef.current) {
        clearTimeout(longPressResetTimerRef.current);
        longPressResetTimerRef.current = null;
      }
      return;
    }
    triggerAndroidHaptic('light');
    stopChorusPreview(false);
    const jam = useJamStore.getState();
    if (jam.roomCode && !jam.isHost) {
      jam.addTrackToJam(track, false);
      return;
    }
    const player = usePlayerStore.getState();
    if (isCurrentTrack) {
      player.togglePlay();
      return;
    }
    if (onPlay) {
      onPlay(track);
    } else if (onClick) {
      onClick(track);
    } else if (tracks && tracks.length > 1) {
      const idx = tracks.findIndex((t) => t.id === track.id);
      player.playTrack(track, tracks, idx >= 0 ? idx : 0);
    } else {
      playTrackWithSmartQueue(track);
    }
  };

  const handleLike = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerAndroidHaptic('light');
    if (onToggleLike) onToggleLike(track);
    else useLibraryStore.getState().toggleLike(track);
  };

  const handleOpenMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerAndroidHaptic('light');
    if (onContextMenu) {
      onContextMenu(e, track);
    } else {
      const menuStore = useContextMenuStore.getState();
      if (menuStore.isOpen && menuStore.track?.id === track.id) {
        menuStore.closeMenu();
        return;
      }
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      menuStore.openTrackMenu(
        { clientX: rect.right - 240, clientY: rect.bottom + 4 },
        track,
        tracks,
        onRemove ? () => onRemove(track) : undefined
      );
    }
  };

  const handleContextMenu = (e: React.SyntheticEvent) => {
    if ((e as React.MouseEvent).shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (didLongPressRef.current) {
      return;
    }
    triggerAndroidHaptic('medium');
    if (onContextMenu) {
      onContextMenu(e, track);
    } else {
      const mouseEvent = e as React.MouseEvent;
      const clientX = mouseEvent.clientX ?? 100;
      const clientY = mouseEvent.clientY ?? 100;
      useContextMenuStore.getState().openTrackMenu(
        { clientX, clientY },
        track,
        tracks,
        onRemove ? () => onRemove(track) : undefined
      );
    }
  };

  const activeVisual = isHovered && !isPhone;
  const requireDoubleClick = !isPhone && doubleClickToPlay;

  return (
    <div
      className="relative rounded-2xl group/row select-none contain-track-row"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {/* Shared 120fps Spring-Gliding Liquid Glass Hover Backdrop Pill */}
      {activeVisual && (
        <motion.div
          layoutId="wavecraft-track-liquid-glass-pill"
          layout
          initial={false}
          transition={{
            type: 'spring',
            stiffness: 440,
            damping: 32,
            mass: 0.55
          }}
          className="absolute inset-0 track-liquid-glass-pill pointer-events-none z-0"
        >
          {/* Top Specular Rim Reflection - Liquid Glass Refraction Highlight */}
          <div className="absolute inset-x-3 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/80 to-transparent pointer-events-none" />
          {/* Bottom Refraction Rim Hairline */}
          <div className="absolute inset-x-6 bottom-0 h-[1px] bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none" />
          {/* Soft Liquid Glass Ambient Bloom */}
          <div
            className="absolute inset-0 pointer-events-none opacity-60"
            style={{
              background: 'radial-gradient(ellipse 90% 70% at 50% 40%, rgba(255, 255, 255, 0.16) 0%, transparent 80%)'
            }}
          />
        </motion.div>
      )}

      {/* Single, Unified Track Row Surface */}
      <div
        onClick={requireDoubleClick ? undefined : handleTriggerPlay}
        onDoubleClick={requireDoubleClick ? handleTriggerPlay : undefined}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onContextMenu={handleContextMenu}
        className={`relative flex items-center gap-3 sm:gap-4 px-3 sm:px-4 py-2.5 rounded-2xl cursor-pointer select-none transition-all duration-200 z-10 overflow-hidden ${
          isCurrentTrack
            ? 'bg-white/[0.09] ring-1 ring-white/25 backdrop-blur-xl shadow-[0_10px_28px_rgba(0,0,0,0.32)]'
            : activeVisual
            ? 'bg-transparent ring-1 ring-transparent'
            : 'bg-white/[0.02] hover:bg-white/[0.04] ring-1 ring-white/[0.05] active:scale-[0.99]'
        }`}
      >
        {isCurrentTrack && (
          <>
            <div className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent" />
            <div
              className="pointer-events-none absolute -left-8 top-1/2 -translate-y-1/2 w-32 h-16 rounded-full blur-2xl opacity-25"
              style={{ background: 'radial-gradient(circle, var(--color-accent), transparent 70%)' }}
            />
          </>
        )}

        {/* Left: Index / Equalizer / Play on Hover */}
        {showIndex && showTrackNumbers && (
          <div className="relative z-10 w-6 sm:w-7 flex justify-center items-center text-xs sm:text-sm text-white/45 font-semibold tabular-nums flex-shrink-0">
            {isTrackPlaying ? (
              <div className="relative w-5 h-5 flex items-center justify-center">
                <span
                  className={`transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    activeVisual ? 'opacity-0 scale-75' : 'opacity-100 scale-100'
                  }`}
                >
                  <EqualizerIcon />
                </span>
                <span
                  className={`absolute inset-0 flex items-center justify-center text-white transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    activeVisual ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
                  }`}
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <rect x="6" y="4" width="3.5" height="16" rx="1" />
                    <rect x="14.5" y="4" width="3.5" height="16" rx="1" />
                  </svg>
                </span>
              </div>
            ) : (
              <div className="relative w-5 h-5 flex items-center justify-center">
                <span
                  className={`transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    activeVisual ? 'opacity-0 scale-75' : 'opacity-100 scale-100'
                  } ${isCurrentTrack ? 'text-white font-bold' : ''}`}
                >
                  {index !== undefined ? index : '•'}
                </span>
                <span
                  className={`absolute inset-0 flex items-center justify-center text-white transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    activeVisual ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
                  }`}
                >
                  <svg className="w-4 h-4 fill-current ml-0.5" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </span>
              </div>
            )}
          </div>
        )}

        {/* Album Art */}
        {showAlbumArt && (
          <div className={`relative z-10 w-10 h-10 sm:w-11 sm:h-11 rounded-xl overflow-hidden flex-shrink-0 bg-white/10 ring-1 shadow-[0_6px_16px_rgba(0,0,0,0.35)] ${
            isCurrentTrack ? 'ring-white/35' : 'ring-white/15'
          }`}>
            <img
              src={track.thumbnail || track.thumbnailUrl || track.albumArt || DEFAULT_THUMBNAIL}
              alt={track.title || 'Track'}
              loading="eager"
              decoding="async"
              onError={(e) => {
                (e.target as HTMLImageElement).src = DEFAULT_THUMBNAIL;
              }}
              className={`w-full h-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                activeVisual ? 'scale-[1.06]' : 'scale-100'
              }`}
            />
          </div>
        )}

        {/* Primary Metadata: Title & Artist */}
        <div
          className={`relative z-10 flex-1 min-w-0 flex flex-col pr-2 transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            activeVisual ? 'translate-x-0.5' : 'translate-x-0'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {isCurrentTrack && (
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-accent)] flex-shrink-0 shadow-[0_0_8px_var(--color-accent)]" />
            )}
            <span
              className={`text-[14px] sm:text-[14.5px] font-semibold tracking-[-0.01em] truncate transition-colors duration-200 ${
                isCurrentTrack
                  ? 'text-white font-bold'
                  : activeVisual
                  ? 'text-white'
                  : 'text-white/90'
              }`}
            >
              {track.title || track.name || 'Unknown Track'}
            </span>
          </div>
          <span className="text-xs text-white/55 truncate mt-0.5 font-medium">
            {track.artist || track.subtitle || 'Unknown Artist'}
            {track.album && track.album !== 'Single' && (
              <span className="md:hidden text-white/40"> • {track.album}</span>
            )}
          </span>
        </div>

        {/* Dedicated Album Column on Desktop (Uses available horizontal space cleanly) */}
        <div className="relative z-10 hidden md:flex items-center w-40 lg:w-56 xl:w-64 flex-shrink-0 pr-2">
          <span className="text-xs text-white/45 truncate font-medium">
            {track.album && track.album !== 'Single' ? track.album : '—'}
          </span>
        </div>

        {/* Right: Aligned Status Badge + Controls (Offline Pill, Like, Duration, More •••) */}
        <div className="relative z-10 flex items-center gap-2 sm:gap-3 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          {/* Aligned Offline Badge */}
          <div className="hidden sm:flex items-center justify-end w-[74px] flex-shrink-0">
            {trackIsOffline && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25 whitespace-nowrap">
                <svg className="w-2.5 h-2.5 text-emerald-300" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M13 2L4.5 13.5H11l-1 8.5L19.5 10.5H13l0-8.5z" />
                </svg>
                <span>Offline</span>
              </span>
            )}
          </div>

          {/* 1. Like Button with HeartBurst physics */}
          <div
            className={`transition-all duration-200 flex-shrink-0 ${
              liked
                ? 'opacity-100'
                : activeVisual || isPhone
                ? 'opacity-100'
                : 'opacity-65 hover:opacity-100'
            }`}
          >
            <HeartBurstButton
              isLiked={liked}
              onToggle={handleLike}
              size="sm"
              title={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
            />
          </div>

          {/* 2. Duration (Fixed width, tabular-nums) */}
          <div className="text-xs font-medium text-white/45 w-11 text-right tabular-nums whitespace-nowrap flex-shrink-0 select-none">
            {formatDuration(track.duration)}
          </div>

          {/* 3. More Actions Button ••• */}
          <button
            type="button"
            onClick={handleOpenMenu}
            title="More actions"
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer active:scale-95 flex-shrink-0 ${
              isPhone
                ? 'bg-white/[0.06] ring-1 ring-white/10 text-white/75 hover:text-white'
                : activeVisual
                ? 'bg-white/[0.08] ring-1 ring-white/15 text-white/85 hover:text-white opacity-100'
                : 'bg-transparent hover:bg-white/[0.08] text-white/45 hover:text-white opacity-70 hover:opacity-100'
            }`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="5" cy="12" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
});

TrackRow.displayName = 'TrackRow';

export default TrackRow;
