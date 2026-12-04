import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useStudioStore } from '../../stores/studioStore';
import { usePlayerStore } from '../../stores/playerStore';
import { searchTracks } from '../../services/youtube';
import { playTrackWithSmartQueue } from '../../services/recommendationEngine';
import { unlockAudioEngine } from '../player/YouTubeEmbed';
import type { Track } from '../../types';
import { DEFAULT_THUMBNAIL } from '../../utils/constants';
import { useOverlayEscape, useFocusTrap } from '../ui/dialogStack';

interface CommandAction {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  badge?: string;
  icon: string;
  run: () => void;
}

export default function CommandPalette() {
  const isCommandPaletteOpen = useStudioStore((s) => s.isCommandPaletteOpen);
  const setCommandPaletteOpen = useStudioStore((s) => s.setCommandPaletteOpen);

  useOverlayEscape(isCommandPaletteOpen, () => setCommandPaletteOpen(false));

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isCommandPaletteOpen && (
        <CommandPaletteDialog onClose={() => setCommandPaletteOpen(false)} />
      )}
    </AnimatePresence>,
    document.body
  );
}

function CommandPaletteDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const paletteRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsContainerRef = useRef<HTMLDivElement>(null);
  const searchSeqRef = useRef(0);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [trackResults, setTrackResults] = useState<Track[]>([]);
  const [isSearchingTracks, setIsSearchingTracks] = useState(false);

  const fxMode = useStudioStore((s) => s.fxMode);
  const ambientVolumes = useStudioStore((s) => s.ambientVolumes);
  const setCommandPaletteOpen = useStudioStore((s) => s.setCommandPaletteOpen);
  const setStudioModalOpen = useStudioStore((s) => s.setStudioModalOpen);
  const setNightstandOpen = useStudioStore((s) => s.setNightstandOpen);
  const setSmartDJOpen = useStudioStore((s) => s.setSmartDJOpen);
  const setFxMode = useStudioStore((s) => s.setFxMode);
  const resetToOriginal = useStudioStore((s) => s.resetToOriginal);
  const setAmbientVolume = useStudioStore((s) => s.setAmbientVolume);
  const stopAllAmbient = useStudioStore((s) => s.stopAllAmbient);
  const startPomodoro = useStudioStore((s) => s.startPomodoro);

  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const nextTrack = usePlayerStore((s) => s.nextTrack);

  useFocusTrap(true, paletteRef, inputRef);

  // Live song search when typing >= 2 chars (with stale-response guard)
  useEffect(() => {
    const trimmed = query.trim();
    const seqId = ++searchSeqRef.current;

    if (trimmed.length < 2) {
      setTrackResults([]);
      setIsSearchingTracks(false);
      return;
    }

    let cancelled = false;
    setIsSearchingTracks(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchTracks(trimmed);
        if (!cancelled && seqId === searchSeqRef.current) {
          setTrackResults(res.slice(0, 4));
        }
      } catch {
        if (!cancelled && seqId === searchSeqRef.current) {
          setTrackResults([]);
        }
      } finally {
        if (!cancelled && seqId === searchSeqRef.current) {
          setIsSearchingTracks(false);
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const actions: CommandAction[] = useMemo(
    () => [
      {
        id: 'fx-8d',
        category: 'Studio Audio FX',
        title: 'Activate 3D Spatial Audio Orbit',
        subtitle: '360° circular stereo panner orbiting around your headphones',
        badge: fxMode === '8d-orbit' ? 'ACTIVE' : '360° ORBIT',
        icon: '🪐',
        run: () => setFxMode(fxMode === '8d-orbit' ? 'normal' : '8d-orbit')
      },
      {
        id: 'fx-live',
        category: 'Studio Audio FX',
        title: 'Activate Live Concert Arena',
        subtitle: 'Expansive live stadium concert reflections and arena crowd presence',
        badge: fxMode === 'arena-live' ? 'ACTIVE' : 'LIVE ARENA',
        icon: '🏟️',
        run: () => setFxMode(fxMode === 'arena-live' ? 'normal' : 'arena-live')
      },
      {
        id: 'fx-normal',
        category: 'Studio Audio FX',
        title: 'Reset Audio to Original Master',
        subtitle: 'Restore bit-accurate flat 1.0x studio playback with zero effects',
        badge: fxMode === 'normal' ? 'ACTIVE' : 'ORIGINAL',
        icon: '↺',
        run: () => resetToOriginal()
      },
      {
        id: 'amb-rain',
        category: 'Ambient Soundscapes',
        title: 'Toggle Midnight Rain Layer',
        subtitle: 'Layer soothing window rainfall underneath your music',
        badge: ambientVolumes.rain > 0 ? 'ON' : 'AMBIENT',
        icon: '🌧️',
        run: () => setAmbientVolume('rain', ambientVolumes.rain > 0 ? 0 : 0.45)
      },
      {
        id: 'amb-vinyl',
        category: 'Ambient Soundscapes',
        title: 'Toggle Warm Vinyl Needle Crackle',
        subtitle: 'Add cozy analog vinyl dust underneath any track',
        badge: ambientVolumes.vinyl > 0 ? 'ON' : 'ANALOG',
        icon: '💿',
        run: () => setAmbientVolume('vinyl', ambientVolumes.vinyl > 0 ? 0 : 0.4)
      },
      {
        id: 'amb-focus',
        category: 'Ambient Soundscapes',
        title: 'Toggle 40Hz Deep Focus Binaural Drone',
        subtitle: 'Pure stereo gamma study pad for coding & reading',
        badge: ambientVolumes.binaural > 0 ? 'ON' : '40Hz GAMMA',
        icon: '🧠',
        run: () => setAmbientVolume('binaural', ambientVolumes.binaural > 0 ? 0 : 0.4)
      },
      {
        id: 'amb-mute',
        category: 'Ambient Soundscapes',
        title: 'Mute All Ambient Soundscape Layers',
        subtitle: 'Turn off rain, vinyl crackle, ocean surf, and focus pad',
        icon: '🔇',
        run: () => stopAllAmbient()
      },
      {
        id: 'focus-pomodoro',
        category: 'Focus & Workstation',
        title: 'Start 25-Minute Focus Pomodoro Timer',
        subtitle: 'Launch a deep-work countdown in the top bar',
        badge: '25:00',
        icon: '⏱️',
        run: () => startPomodoro('focus')
      },
      {
        id: 'open-studio-hub',
        category: 'Focus & Workstation',
        title: 'Open Studio FX, Ambient Mixer & Focus Hub',
        subtitle: 'Full control deck for DSP FX, soundscapes & sleep timer',
        badge: 'STUDIO',
        icon: '🎛️',
        run: () => setStudioModalOpen(true)
      },
      {
        id: 'open-smart-dj',
        category: 'Focus & Workstation',
        title: 'Open Smart DJ Console & Harmonic Automix',
        subtitle: 'Camelot Wheel key-matching, live vinyl platter, scratch & filter sweeps',
        badge: 'SMART DJ',
        icon: '🎧',
        run: () => setSmartDJOpen(true)
      },
      {
        id: 'open-nightstand',
        category: 'Focus & Workstation',
        title: 'Open OLED Bedside Nightstand Mode',
        subtitle: 'Minimalist clock, ambient audio glow, bedtime sleep timer & burn-in dimmer',
        badge: 'OLED CLOCK',
        icon: '🌙',
        run: () => setNightstandOpen(true)
      },
      {
        id: 'nav-galaxy',
        category: 'Navigation',
        title: 'Explore Sonic Galaxy Taste Constellation Map',
        subtitle: '120fps interactive star map of your Liked Songs, Recent Orbit & AI Taste Predictions',
        badge: 'GALAXY',
        icon: '🌌',
        run: () => navigate('/galaxy')
      },
      {
        id: 'nav-vault',
        category: 'Navigation',
        title: 'Open Offline 320kbps Audio Vault',
        subtitle: 'View and play locally cached zero-internet tracks in Your Library',
        badge: 'OFFLINE',
        icon: '⚡',
        run: () => navigate('/library')
      },
      {
        id: 'nav-jam',
        category: 'Navigation',
        title: 'Go to Live Jam Room',
        subtitle: 'Host or join a synchronized listening room with friends',
        badge: 'SYNC',
        icon: '📡',
        run: () => navigate('/jam')
      },
      {
        id: 'nav-stats',
        category: 'Navigation',
        title: 'Open WaveCraft Wrapped Passport & Badges',
        subtitle: 'View your listener aura, unlockable badges & downloadable poster',
        badge: 'WRAPPED',
        icon: '🏆',
        run: () => navigate('/stats')
      },
      {
        id: 'player-toggle',
        category: 'Playback',
        title: 'Play / Pause Current Track',
        subtitle: 'Toggle active studio playback',
        icon: '⏯️',
        run: () => togglePlay()
      },
      {
        id: 'player-next',
        category: 'Playback',
        title: 'Skip to Next Track in Queue',
        subtitle: 'Jump to the next preloaded song',
        icon: '⏭️',
        run: () => nextTrack()
      }
    ],
    [
      fxMode,
      ambientVolumes,
      setFxMode,
      setAmbientVolume,
      stopAllAmbient,
      startPomodoro,
      setStudioModalOpen,
      navigate,
      togglePlay,
      nextTrack
    ]
  );

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.subtitle?.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [actions, query]);

  const totalItems = trackResults.length + filteredActions.length;

  useEffect(() => {
    setSelectedIndex((prev) => {
      if (totalItems <= 0) return 0;
      return Math.min(prev, totalItems - 1);
    });
  }, [totalItems]);

  useEffect(() => {
    const container = resultsContainerRef.current;
    if (!container) return;
    const el = container.querySelector<HTMLElement>(`[data-cmd-idx="${selectedIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, totalItems]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (totalItems > 0 ? (prev + 1) % totalItems : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (totalItems > 0 ? (prev - 1 + totalItems) % totalItems : 0));
    } else if (e.key === 'Enter' && totalItems > 0) {
      e.preventDefault();
      const clampedIdx = Math.max(0, Math.min(selectedIndex, totalItems - 1));
      if (clampedIdx < trackResults.length) {
        const chosenTrack = trackResults[clampedIdx];
        unlockAudioEngine();
        playTrackWithSmartQueue(chosenTrack);
        setCommandPaletteOpen(false);
      } else {
        const action = filteredActions[clampedIdx - trackResults.length];
        if (action) {
          action.run();
          setCommandPaletteOpen(false);
        }
      }
    }
  };

  return (
    <motion.div
      key="command-palette-portal-wrapper"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, pointerEvents: 'none' }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-[9997] pointer-events-none flex items-start justify-center pt-[11vh] px-4 select-none"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        onClick={onClose}
        className="absolute inset-0 pointer-events-auto modal-backdrop-blur backdrop-blur-xl backdrop-saturate-150"
      />
      <motion.div
        ref={paletteRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        tabIndex={-1}
        initial={{ opacity: 0, scale: 0.96, y: -10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: -10 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 pointer-events-auto w-full max-w-2xl rounded-[28px] bg-[#0b0d18]/92 backdrop-blur-3xl backdrop-saturate-150 border border-white/[0.15] shadow-[0_32px_96px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.18)] overflow-hidden text-white focus:outline-none"
      >
        {/* Top Specular Rim */}
        <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />

        {/* Search Input Header */}
        <div className="flex items-center gap-3.5 px-5 py-4 border-b border-white/[0.08] bg-white/[0.03]">
          <div className="w-8 h-8 rounded-xl bg-white/[0.07] border border-white/[0.1] flex items-center justify-center flex-shrink-0">
            <svg
              className="w-4 h-4 text-white/75"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Type 'ai [vibe]' to summon AI DJ, search songs, or toggle 8D Orbit..."
            className="flex-1 bg-transparent text-sm sm:text-base font-medium text-white placeholder-white/40 focus:outline-none"
          />
          {isSearchingTracks && (
            <div className="w-4 h-4 border-2 border-white/20 border-t-white/80 rounded-full animate-spin flex-shrink-0" />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.12] text-[10px] font-semibold tracking-wider text-white/60 hover:text-white transition cursor-pointer flex-shrink-0"
          >
            ESC
          </button>
        </div>

        {/* Results List */}
        <div ref={resultsContainerRef} className="max-h-[58vh] overflow-y-auto p-3 no-scrollbar space-y-3.5">
          {/* Instant Playable Song Matches */}
          {trackResults.length > 0 && (
            <div>
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">
                Instant Play • 320kbps Studio Tracks
              </div>
              <div className="space-y-1 mt-1">
                {trackResults.map((track, idx) => {
                  const active = selectedIndex === idx;
                  return (
                    <div
                      key={track.id}
                      data-cmd-idx={idx}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        unlockAudioEngine();
                        playTrackWithSmartQueue(track);
                        setCommandPaletteOpen(false);
                      }}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl cursor-pointer transition-all ${
                        active
                          ? 'bg-white/[0.13] ring-1 ring-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                          : 'hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={track.thumbnail || DEFAULT_THUMBNAIL}
                          alt={track.title}
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = DEFAULT_THUMBNAIL;
                          }}
                          className="w-10 h-10 rounded-xl object-cover flex-shrink-0 ring-1 ring-white/15"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {track.title}
                          </div>
                          <div className="text-xs text-white/55 truncate">{track.artist}</div>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider flex-shrink-0 border transition ${
                          active
                            ? 'bg-white text-black border-white'
                            : 'bg-white/[0.08] text-white/80 border-white/[0.12]'
                        }`}
                      >
                        ▶ Play Now
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Studio Commands & Quick Actions */}
          {filteredActions.length > 0 && (
            <div>
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">
                Studio Actions & Audio FX
              </div>
              <div className="space-y-1 mt-1">
                {filteredActions.map((action, i) => {
                  const globalIdx = trackResults.length + i;
                  const active = selectedIndex === globalIdx;
                  const isActiveBadge = action.badge === 'ACTIVE' || action.badge === 'ON';
                  return (
                    <div
                      key={action.id}
                      data-cmd-idx={globalIdx}
                      onMouseEnter={() => setSelectedIndex(globalIdx)}
                      onClick={() => {
                        action.run();
                        setCommandPaletteOpen(false);
                      }}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl cursor-pointer transition-all ${
                        active
                          ? 'bg-white/[0.13] ring-1 ring-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                          : 'hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center text-base flex-shrink-0 border transition ${
                            active
                              ? 'bg-white/[0.14] border-white/25'
                              : 'bg-white/[0.06] border-white/[0.08]'
                          }`}
                        >
                          {action.icon}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {action.title}
                          </div>
                          <div className="text-xs text-white/50 truncate">
                            {action.subtitle}
                          </div>
                        </div>
                      </div>
                      {action.badge && (
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider flex-shrink-0 border ${
                            isActiveBadge
                              ? 'bg-emerald-400/15 text-emerald-300 border-emerald-400/35'
                              : active
                                ? 'bg-white/[0.14] text-white border-white/25'
                                : 'bg-white/[0.06] text-white/65 border-white/[0.1]'
                          }`}
                        >
                          {action.badge}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {totalItems === 0 && !isSearchingTracks && (
            <div className="py-10 text-center text-sm text-white/45">
              No matching commands or songs found for "{query}".
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-5 py-3 border-t border-white/[0.08] bg-white/[0.02] flex items-center justify-between text-[11px] text-white/50">
          <div className="flex items-center gap-3.5">
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded-md bg-white/[0.08] border border-white/[0.12] text-[10px] font-sans text-white/75">↑↓</kbd>
              <span>Navigate</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded-md bg-white/[0.08] border border-white/[0.12] text-[10px] font-sans text-white/75">↵</kbd>
              <span>Execute / Play</span>
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded-md bg-white/[0.08] border border-white/[0.12] text-[10px] font-sans text-white/75">ESC</kbd>
              <span>Close</span>
            </span>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.1] text-[10px] font-semibold tracking-wide text-white/65">
            WaveCraft Spotlight • Ctrl+K
          </span>
        </div>
      </motion.div>
    </motion.div>
  );
}
