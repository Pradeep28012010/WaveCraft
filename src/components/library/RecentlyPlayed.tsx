import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion, LayoutGroup } from 'framer-motion';
import { useLibraryStore } from '../../stores/libraryStore';
import { usePlayerStore } from '../../stores/playerStore';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import TrackRow from '../ui/TrackRow';
import type { Track } from '../../types';

export default function RecentlyPlayed() {
  const recentlyPlayed = useLibraryStore((state) => state.recentlyPlayed);
  const clearHistory = useLibraryStore((state) => state.clearHistory);
  const playTrack = usePlayerStore((state) => state.playTrack);
  const [searchQuery, setSearchQuery] = useState('');

  const formatRelativeTime = (timestamp: number) => {
    const diff = Math.floor((Date.now() - timestamp) / 1000);
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  const extractTrack = (item: { track?: Track; playedAt?: number } | Track): Track | null => {
    if (!item) return null;
    if ('track' in item && item.track) return item.track;
    if ('id' in item && ('title' in item || 'name' in item)) return item as unknown as Track;
    return null;
  };

  const dedupedItems = useMemo(() => {
    const seen = new Set<string>();
    const out: Array<{ track: Track; playedAt: number }> = [];
    for (const item of recentlyPlayed) {
      const track = extractTrack(item);
      if (!track || seen.has(track.id)) continue;
      seen.add(track.id);
      const playedAt =
        'playedAt' in item && typeof item.playedAt === 'number' ? item.playedAt : Date.now();
      out.push({ track, playedAt });
    }
    return out;
  }, [recentlyPlayed]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dedupedItems;
    return dedupedItems.filter(
      ({ track }) =>
        (track.title || track.name || '').toLowerCase().includes(q) ||
        (track.artist || '').toLowerCase().includes(q)
    );
  }, [dedupedItems, searchQuery]);

  const allRecentTracks = useMemo(() => filteredItems.map((entry) => entry.track), [filteredItems]);

  const handlePlayAll = () => {
    if (allRecentTracks.length === 0) return;
    triggerAndroidHaptic('medium');
    playTrack(allRecentTracks[0], allRecentTracks, 0);
  };

  const handleShuffleAll = () => {
    if (allRecentTracks.length === 0) return;
    triggerAndroidHaptic('medium');
    const shuffled = [...allRecentTracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0], shuffled, 0);
  };

  return (
    <div className="pb-44 sm:pb-24 pt-2 text-white min-h-screen">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-white/50 mb-4 font-medium">
        <Link
          to="/library"
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full glass-button text-white/75 hover:text-white transition"
        >
          <span>‹</span>
          <span>Library</span>
        </Link>
        <span className="text-white/20">/</span>
        <span className="text-white/80 font-bold">Recently Played</span>
      </div>

      {/* Editorial Liquid Glass Stage */}
      <div className="relative z-20 rounded-3xl liquid-glass ring-1 ring-white/12 p-5 sm:p-7 mb-6 overflow-hidden">
        <div
          className="pointer-events-none absolute -top-16 -left-16 w-64 h-64 rounded-full blur-[110px] opacity-25"
          style={{ background: 'radial-gradient(circle, #38bdf8, transparent 70%)' }}
        />

        <div className="relative z-10 flex flex-col sm:flex-row gap-5 sm:gap-7 items-start sm:items-center">
          <div className="w-36 h-36 sm:w-44 sm:h-44 flex-shrink-0 rounded-3xl shadow-[0_20px_50px_rgba(56,189,248,0.25)] ring-1 ring-white/20 overflow-hidden bg-gradient-to-br from-indigo-500 via-blue-600 to-cyan-500 flex items-center justify-center relative">
            <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
            <svg className="w-16 h-16 sm:w-20 sm:h-20 text-white drop-shadow-lg" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>

          <div className="flex flex-col gap-2 flex-grow min-w-0">
            <span className="uppercase text-[10px] font-black tracking-[0.18em] text-cyan-300/85">
              Listening Timeline
            </span>
            <h1 className="text-3xl sm:text-5xl font-black tracking-[-0.03em] leading-tight text-white">
              Recently Played
            </h1>
            <p className="text-xs sm:text-sm text-white/60 font-medium">
              <span className="font-bold text-white">{filteredItems.length}</span>{' '}
              recent {filteredItems.length === 1 ? 'track' : 'tracks'} in your session history
            </p>
          </div>
        </div>

        {/* Integrated Action & Search Bar */}
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-5 mt-5 border-t border-white/[0.08]">
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={handlePlayAll}
              disabled={allRecentTracks.length === 0}
              className="h-10 sm:h-11 px-5 sm:px-6 rounded-full glass-button-primary text-white font-black text-xs sm:text-sm flex items-center gap-2 hover:scale-[1.03] active:scale-95 transition-all shadow-[0_8px_24px_rgba(250,45,72,0.35)] disabled:opacity-40 cursor-pointer"
            >
              <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
              <span>Play All</span>
            </button>

            <button
              type="button"
              onClick={handleShuffleAll}
              disabled={allRecentTracks.length === 0}
              className="h-10 sm:h-11 px-4 rounded-full glass-button text-xs sm:text-sm font-bold text-white/85 hover:text-white flex items-center gap-2 transition-all active:scale-95 disabled:opacity-40 cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
              </svg>
              <span>Shuffle</span>
            </button>

            {recentlyPlayed.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  triggerAndroidHaptic('light');
                  clearHistory();
                }}
                className="h-10 sm:h-11 px-4 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-bold transition cursor-pointer"
              >
                Clear History
              </button>
            )}
          </div>

          <div className="relative w-full sm:w-60">
            <svg
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              placeholder="Filter history..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.12] rounded-full py-2 pl-9 pr-8 text-xs text-white placeholder:text-white/40 outline-none border border-white/[0.08] focus:border-cyan-400/50 transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/45 hover:text-white text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      <LayoutGroup id="recently-played-tracks">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-1.5">
          {filteredItems.length === 0 ? (
            <div className="text-center py-20 text-white/50 liquid-glass rounded-3xl ring-1 ring-white/10">
              <p className="text-lg font-bold text-white">
                {searchQuery ? `No history matches "${searchQuery}"` : 'No listening history yet'}
              </p>
              <p className="text-sm mt-1">Play any track to start building your history.</p>
            </div>
          ) : (
            filteredItems.map(({ track, playedAt }, i) => (
              <div key={`${track.id}-${playedAt}`} className="flex items-center gap-3">
                <div className="flex-grow min-w-0">
                  <TrackRow
                    track={track}
                    tracks={allRecentTracks}
                    index={i + 1}
                    onPlay={(t) => playTrack(t, allRecentTracks, i)}
                  />
                </div>
                <div className="text-xs text-white/45 w-16 text-right whitespace-nowrap hidden sm:block font-medium tabular-nums">
                  {formatRelativeTime(playedAt)}
                </div>
              </div>
            ))
          )}
        </motion.div>
      </LayoutGroup>
    </div>
  );
}
