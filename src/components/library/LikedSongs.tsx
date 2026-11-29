import { useState, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { motion, LayoutGroup } from 'framer-motion';
import type { Track } from '../../types';
import { useLibraryStore } from '../../stores/libraryStore';
import { usePlayerStore } from '../../stores/playerStore';
import TrackRow from '../ui/TrackRow';
import GlassSelect from '../ui/GlassSelect';
import {
  isPlaylistFullyOffline,
  getPlaylistOfflineCount,
  useOfflineVault
} from '../../services/offlineVault';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import { useDownloadStore } from '../../stores/downloadStore';

export default function LikedSongs() {
  const likedSongs = useLibraryStore((state) => state.likedSongs);
  const playTrack = usePlayerStore((state) => state.playTrack);

  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'date' | 'title' | 'artist'>('date');

  const filteredAndSortedSongs = useMemo(() => {
    let result = likedSongs.filter((t) => t && typeof t === 'object' && (t.title || t.name));

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (track) =>
          (track.title || track.name || '').toLowerCase().includes(q) ||
          (track.artist || '').toLowerCase().includes(q)
      );
    }

    if (sortBy === 'title') {
      result = [...result].sort((a, b) => (a.title || a.name || '').localeCompare(b.title || b.name || ''));
    } else if (sortBy === 'artist') {
      result = [...result].sort((a, b) => (a.artist || '').localeCompare(b.artist || ''));
    }

    return result;
  }, [likedSongs, searchQuery, sortBy]);

  const activeDownloadJob = useDownloadStore((s) => s.activeJob);
  const startBatchDownload = useDownloadStore((s) => s.startBatchDownload);
  const { offlineTracks } = useOfflineVault();

  const isCurrentDownloading = Boolean(
    activeDownloadJob && activeDownloadJob.id === 'liked_songs' && activeDownloadJob.isDownloading
  );

  const isAllOffline = useMemo(
    () => isPlaylistFullyOffline(filteredAndSortedSongs),
    [filteredAndSortedSongs, offlineTracks, activeDownloadJob]
  );
  const offlineCount = useMemo(
    () => getPlaylistOfflineCount(filteredAndSortedSongs),
    [filteredAndSortedSongs, offlineTracks, activeDownloadJob]
  );

  const handleDownloadAll = async () => {
    if (filteredAndSortedSongs.length === 0 || isCurrentDownloading) return;
    triggerAndroidHaptic('light');
    await startBatchDownload('liked_songs', 'Liked Songs', filteredAndSortedSongs);
  };

  const handlePlayAll = useCallback(() => {
    triggerAndroidHaptic('medium');
    if (filteredAndSortedSongs.length > 0) {
      playTrack(filteredAndSortedSongs[0], filteredAndSortedSongs, 0);
    }
  }, [filteredAndSortedSongs, playTrack]);

  const handleShuffleAll = useCallback(() => {
    triggerAndroidHaptic('medium');
    if (filteredAndSortedSongs.length > 0) {
      const shuffled = [...filteredAndSortedSongs].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled, 0);
    }
  }, [filteredAndSortedSongs, playTrack]);

  const handlePlayTrack = useCallback(
    (track: Track) => {
      const idx = filteredAndSortedSongs.findIndex((t) => t.id === track.id);
      playTrack(track, filteredAndSortedSongs, idx >= 0 ? idx : 0);
    },
    [filteredAndSortedSongs, playTrack]
  );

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
        <span className="text-white/80 font-bold">Liked Songs</span>
      </div>

      {/* Editorial Liquid Glass Stage */}
      <div className="relative z-20 rounded-3xl liquid-glass ring-1 ring-white/12 p-5 sm:p-7 mb-6 overflow-visible">
        <div
          className="pointer-events-none absolute -top-16 -left-16 w-64 h-64 rounded-full blur-[110px] opacity-25"
          style={{ background: 'radial-gradient(circle, #f43f5e, transparent 70%)' }}
        />

        <div className="relative z-10 flex flex-col sm:flex-row gap-5 sm:gap-7 items-start sm:items-center">
          <div className="w-36 h-36 sm:w-44 sm:h-44 flex-shrink-0 rounded-3xl shadow-[0_20px_50px_rgba(244,63,94,0.3)] ring-1 ring-white/20 overflow-hidden bg-gradient-to-br from-rose-500 via-pink-600 to-purple-700 flex items-center justify-center relative">
            <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
            <svg className="w-16 h-16 sm:w-20 sm:h-20 text-white drop-shadow-lg" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
            </svg>
          </div>

          <div className="flex flex-col gap-2 flex-grow min-w-0">
            <span className="uppercase text-[10px] font-black tracking-[0.18em] text-rose-300/85">
              Favorites Collection
            </span>
            <h1 className="text-3xl sm:text-5xl font-black tracking-[-0.03em] leading-tight text-white">
              Liked Songs
            </h1>
            <p className="text-xs sm:text-sm text-white/60 font-medium">
              <span className="font-bold text-white">{filteredAndSortedSongs.length}</span>{' '}
              favorite {filteredAndSortedSongs.length === 1 ? 'track' : 'tracks'} • 320kbps Studio HD
            </p>
          </div>
        </div>

        {/* Integrated Action & Filter Bar */}
        <div className="relative z-30 flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-5 mt-5 border-t border-white/[0.08]">
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={handlePlayAll}
              disabled={filteredAndSortedSongs.length === 0}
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
              disabled={filteredAndSortedSongs.length === 0}
              className="h-10 sm:h-11 px-4 rounded-full glass-button text-xs sm:text-sm font-bold text-white/85 hover:text-white flex items-center gap-2 transition-all active:scale-95 disabled:opacity-40 cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
              </svg>
              <span>Shuffle</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadAll}
              disabled={filteredAndSortedSongs.length === 0 || isCurrentDownloading}
              className={`h-10 sm:h-11 px-4 rounded-full text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                isCurrentDownloading
                  ? 'glass-button-cyan text-cyan-200 shadow-[0_0_16px_rgba(6,182,212,0.3)]'
                  : isAllOffline
                  ? 'glass-button-emerald text-emerald-200'
                  : 'glass-button text-white/90 hover:text-white'
              }`}
              title={
                isAllOffline
                  ? 'All favorite songs saved in Offline Audio Vault'
                  : 'Download all liked songs with 1 click for zero-latency offline playback'
              }
            >
              {isCurrentDownloading && activeDownloadJob ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-cyan-300 border-t-transparent rounded-full animate-spin flex-shrink-0" />
                  <span>
                    Downloading {activeDownloadJob.completed}/{activeDownloadJob.total} (
                    {Math.round((activeDownloadJob.completed / Math.max(1, activeDownloadJob.total)) * 100)}%)
                  </span>
                </>
              ) : isAllOffline ? (
                <>
                  <svg className="w-4 h-4 text-emerald-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                  </svg>
                  <span>Offline Ready ({offlineCount})</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 text-cyan-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  <span>Download All ({Math.max(0, filteredAndSortedSongs.length - offlineCount)})</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2.5 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-56">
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
                placeholder="Filter liked songs..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-white/[0.12] rounded-full py-2 pl-9 pr-8 text-xs text-white placeholder:text-white/40 outline-none border border-white/[0.08] focus:border-[var(--color-accent)] transition"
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
            <GlassSelect
              size="sm"
              prefix="Sort:"
              value={sortBy}
              onChange={(val) => setSortBy(val as 'date' | 'title' | 'artist')}
              options={[
                { value: 'date', label: 'Recently Added' },
                { value: 'title', label: 'Title (A–Z)' },
                { value: 'artist', label: 'Artist (A–Z)' }
              ]}
            />
          </div>
        </div>
      </div>

      {/* Tracks */}
      <LayoutGroup id="liked-songs-track-list">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-1.5">
          {filteredAndSortedSongs.length === 0 ? (
            <div className="text-center py-16 text-white/50 liquid-glass rounded-3xl ring-1 ring-white/10">
              <p className="text-lg font-bold text-white">No liked songs yet</p>
              <p className="text-sm mt-1">Tap the heart icon on any track to save it here.</p>
            </div>
          ) : (
            filteredAndSortedSongs.map((track, index) => (
              <TrackRow
                key={track.id}
                track={track}
                tracks={filteredAndSortedSongs}
                index={index + 1}
                onPlay={handlePlayTrack}
              />
            ))
          )}
        </motion.div>
      </LayoutGroup>
    </div>
  );
}
