import { useState, useMemo, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { useLibraryStore } from '../../stores/libraryStore';
import { usePlayerStore } from '../../stores/playerStore';
import { useOfflineVault } from '../../services/offlineVault';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import { computeSmartPlaylists, type SmartPlaylistDef } from '../../services/smartPlaylists';
import { exportFullLibraryJSON } from '../../utils/playlistExport';
import PlaylistCard from './PlaylistCard';
import CreatePlaylist from './CreatePlaylist';
import ImportPlaylistModal from './ImportPlaylistModal';
import FolderModal from './FolderModal';
import GlassCard from '../ui/GlassCard';
import GlassButton from '../ui/GlassButton';
import GlassSelect from '../ui/GlassSelect';
import GlassModal from '../ui/GlassModal';
import type { PlaylistFolder, Playlist } from '../../types';

export default function LibraryPage() {
  const navigate = useNavigate();
  const playlists = useLibraryStore((state) => state.playlists);
  const folders = useLibraryStore((state) => state.folders);
  const deleteFolder = useLibraryStore((state) => state.deleteFolder);
  const toggleFolderCollapse = useLibraryStore((state) => state.toggleFolderCollapse);
  const likedSongs = useLibraryStore((state) => state.likedSongs);
  const recentlyPlayed = useLibraryStore((state) => state.recentlyPlayed);
  const playHistory = useLibraryStore((state) => state.playHistory);
  const createPlaylist = useLibraryStore((state) => state.createPlaylist);
  const addTracksToPlaylist = useLibraryStore((state) => state.addTracksToPlaylist);
  const syncAllLivePlaylists = useLibraryStore((state) => state.syncAllLivePlaylists);
  const syncingPlaylistIds = useLibraryStore((state) => state.syncingPlaylistIds);
  const playTrack = usePlayerStore((state) => state.playTrack);
  const { offlineTracks } = useOfflineVault();

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importInitialMode, setImportInitialMode] = useState<'live' | 'url' | 'text' | 'file'>('live');
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<PlaylistFolder | null>(null);
  const [selectedTagFilter, setSelectedTagFilter] = useState<string>('all');
  const [savedBanner, setSavedBanner] = useState('');
  const savedBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchLibraryQuery, setSearchLibraryQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'tracks' | 'sync'>('recent');

  useEffect(() => {
    return () => {
      if (savedBannerTimerRef.current) clearTimeout(savedBannerTimerRef.current);
    };
  }, []);

  const livePlaylistsCount = playlists.filter((p) => p.isLiveSync && p.sourceUrl).length;
  const isAnySyncing = Object.values(syncingPlaylistIds).some(Boolean);

  const smartPlaylists = useMemo(
    () => computeSmartPlaylists(likedSongs, recentlyPlayed, playHistory, playlists),
    [likedSongs, recentlyPlayed, playHistory, playlists]
  );

  // Compute tag counts across all user playlists
  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    playlists.forEach((p) => {
      (p.tags || []).forEach((t) => {
        const norm = t.toLowerCase();
        counts[norm] = (counts[norm] || 0) + 1;
      });
    });
    return counts;
  }, [playlists]);

  const allTags = useMemo(() => Object.keys(tagCounts).sort(), [tagCounts]);

  // Filter helper based on current tag and search query
  const matchesTagAndSearch = (p: Playlist) => {
    if (selectedTagFilter !== 'all') {
      const hasTag = (p.tags || []).some((t) => t.toLowerCase() === selectedTagFilter);
      if (!hasTag) return false;
    }
    if (searchLibraryQuery.trim()) {
      const q = searchLibraryQuery.toLowerCase();
      const matchName = p.name.toLowerCase().includes(q);
      const matchDesc = (p.description || '').toLowerCase().includes(q);
      if (!matchName && !matchDesc) return false;
    }
    return true;
  };

  const filteredPlaylists = useMemo(() => {
    let result = playlists.filter(matchesTagAndSearch);
    if (sortBy === 'name') {
      result = [...result].sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === 'tracks') {
      result = [...result].sort((a, b) => (b.tracks?.length || 0) - (a.tracks?.length || 0));
    } else if (sortBy === 'sync') {
      result = [...result].sort((a, b) => (b.isLiveSync ? 1 : 0) - (a.isLiveSync ? 1 : 0));
    }
    return result;
  }, [playlists, selectedTagFilter, searchLibraryQuery, sortBy]);

  const pinnedPlaylists = useMemo(
    () => filteredPlaylists.filter((p) => p.isPinned),
    [filteredPlaylists]
  );

  const unorganizedPlaylists = useMemo(
    () => filteredPlaylists.filter((p) => !p.folderId),
    [filteredPlaylists]
  );

  const handleSaveSmartPlaylist = (smart: SmartPlaylistDef) => {
    const newPl = createPlaylist(
      smart.name,
      `${smart.description} (Saved from WaveCraft Smart Playlists)`
    );
    addTracksToPlaylist(newPl.id, smart.tracks);
    setSavedBanner(`Saved "${smart.name}" with ${smart.tracks.length} track${smart.tracks.length === 1 ? '' : 's'} to your playlists!`);
    if (savedBannerTimerRef.current) clearTimeout(savedBannerTimerRef.current);
    savedBannerTimerRef.current = setTimeout(() => setSavedBanner(''), 3500);
  };

  const openImportModal = (mode: 'live' | 'url' | 'text' | 'file') => {
    setImportInitialMode(mode);
    setIsImportModalOpen(true);
  };

  const handleOpenCreateFolder = () => {
    setEditingFolder(null);
    setIsFolderModalOpen(true);
  };

  const handleOpenEditFolder = (folder: PlaylistFolder) => {
    setEditingFolder(folder);
    setIsFolderModalOpen(true);
  };

  const [deletingFolder, setDeletingFolder] = useState<PlaylistFolder | null>(null);

  const handleDeleteFolder = (folder: PlaylistFolder) => {
    triggerAndroidHaptic('light');
    setDeletingFolder(folder);
  };

  const confirmDeleteFolder = () => {
    if (deletingFolder) {
      triggerAndroidHaptic('medium');
      deleteFolder(deletingFolder.id);
      setDeletingFolder(null);
    }
  };

  const handlePlayFolder = (folderPlaylists: Playlist[]) => {
    const allTracks = folderPlaylists.flatMap((p) => p.tracks);
    if (allTracks.length > 0) {
      playTrack(allTracks[0], allTracks, 0);
    }
  };

  return (
    <div className="pb-48 sm:pb-32 pt-2 text-white min-h-screen">
      {/* Editorial Liquid Glass Header Stage */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-white/[0.08] via-white/[0.025] to-transparent ring-1 ring-white/15 p-5 sm:p-6 mb-6 shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
        {/* Top specular edge highlight */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
        {/* Subtle ambient accent glow */}
        <div
          className="pointer-events-none absolute -right-16 -top-16 w-64 h-64 rounded-full blur-3xl opacity-20"
          style={{ background: 'radial-gradient(circle, var(--color-accent), transparent 70%)' }}
        />

        <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/[0.06] ring-1 ring-white/12 text-[10px] font-bold uppercase tracking-[0.18em] text-white/65 mb-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-accent)] animate-pulse" />
              <span>Your Collection</span>
              <span className="text-white/25">•</span>
              <span>{playlists.length} {playlists.length === 1 ? 'Mix' : 'Mixes'}</span>
              {folders.length > 0 && (
                <>
                  <span className="text-white/25">•</span>
                  <span>{folders.length} {folders.length === 1 ? 'Folder' : 'Folders'}</span>
                </>
              )}
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-[-0.03em] leading-tight text-white">
              Your Library
            </h1>
            <p className="text-xs sm:text-sm text-white/55 mt-1 font-medium">
              Liked songs, smart shelves, offline vault, and live auto-syncing mixes
            </p>
          </div>

          {/* Unified Single-Row Liquid Glass Action Dock */}
          <div
            className="flex items-center gap-1.5 p-1.5 rounded-full bg-black/25 backdrop-blur-xl ring-1 ring-white/15 shadow-inner overflow-x-auto no-scrollbar max-w-full flex-shrink-0 self-start xl:self-auto"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {livePlaylistsCount > 0 && (
              <button
                type="button"
                onClick={() => syncAllLivePlaylists()}
                disabled={isAnySyncing}
                className="px-3 py-1.5 rounded-full text-xs font-bold glass-button-cyan text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60 flex-shrink-0"
                title="Sync all live playlists now"
              >
                <svg
                  className={`w-3.5 h-3.5 ${isAnySyncing ? 'animate-spin' : ''}`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h5M20 20v-5h-5" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20.49 9A9 9 0 005.64 5.64L4 9m16 6l-1.64 3.36A9 9 0 013.51 15" />
                </svg>
                <span>{isAnySyncing ? 'Syncing...' : `Sync (${livePlaylistsCount})`}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openImportModal('live')}
              className="px-3 py-1.5 rounded-full text-xs font-bold glass-button-emerald text-emerald-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap flex-shrink-0"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-ping" />
              <span>Live Sync</span>
            </button>
            <button
              type="button"
              onClick={() => openImportModal('url')}
              className="px-3 py-1.5 rounded-full text-xs font-bold glass-button text-white/85 hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap flex-shrink-0"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
              </svg>
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={handleOpenCreateFolder}
              className="px-3 py-1.5 rounded-full text-xs font-bold glass-button text-indigo-200 hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap flex-shrink-0"
            >
              <svg className="w-3.5 h-3.5 text-amber-300/90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
              </svg>
              <span>+ Folder</span>
            </button>
            <button
              type="button"
              onClick={() => exportFullLibraryJSON(playlists, likedSongs)}
              className="w-8 h-8 rounded-full text-xs font-bold glass-button text-white/80 hover:text-white flex items-center justify-center cursor-pointer flex-shrink-0"
              title="Export full library backup (playlists & liked songs) to JSON"
              aria-label="Export library backup"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 8v10a2 2 0 01-2 2H5a2 2 0 01-2-2V8m18 0l-2-4H5L3 8m18 0H3m9 4v5m0 0l-2.5-2.5M12 17l2.5-2.5" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              className="px-3.5 py-1.5 rounded-full text-xs font-black glass-button-primary text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap flex-shrink-0 shadow-md"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
              </svg>
              <span>New Playlist</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quick Access Liquid Glass Deck */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-6 sm:mb-7 items-stretch">
        <Link to="/liked" className="group block h-full">
          <div className="relative flex items-center gap-3.5 h-full overflow-hidden p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-white/[0.07] via-white/[0.025] to-transparent backdrop-blur-2xl ring-1 ring-white/15 hover:ring-rose-400/45 hover:bg-white/[0.08] shadow-[0_14px_34px_rgba(0,0,0,0.28)] transition-all">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
            <div
              className="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full blur-2xl opacity-25 group-hover:opacity-50 transition-opacity"
              style={{ background: 'radial-gradient(circle, #f43f5e, transparent 70%)' }}
            />
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-rose-500 via-pink-600 to-purple-700 ring-1 ring-white/25 flex items-center justify-center flex-shrink-0 shadow-lg shadow-rose-500/25 group-hover:scale-105 transition-transform">
              <svg className="w-6 h-6 sm:w-7 sm:h-7 text-white drop-shadow-md" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-rose-300/85 mb-0.5">
                Favorites
              </div>
              <h2 className="text-base font-black truncate text-white">Liked Songs</h2>
              <p className="text-xs text-white/60 truncate mt-0.5 font-medium">
                {likedSongs.length} {likedSongs.length === 1 ? 'track' : 'tracks'}
              </p>
            </div>
            <svg className="w-4 h-4 text-white/30 group-hover:text-white/80 group-hover:translate-x-0.5 transition-all flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </Link>

        <Link to="/recent" className="group block h-full">
          <div className="relative flex items-center gap-3.5 h-full overflow-hidden p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-white/[0.07] via-white/[0.025] to-transparent backdrop-blur-2xl ring-1 ring-white/15 hover:ring-cyan-400/45 hover:bg-white/[0.08] shadow-[0_14px_34px_rgba(0,0,0,0.28)] transition-all">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
            <div
              className="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full blur-2xl opacity-25 group-hover:opacity-50 transition-opacity"
              style={{ background: 'radial-gradient(circle, #38bdf8, transparent 70%)' }}
            />
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-indigo-500 via-blue-600 to-cyan-500 ring-1 ring-white/25 flex items-center justify-center flex-shrink-0 shadow-lg shadow-cyan-500/20 group-hover:scale-105 transition-transform">
              <svg className="w-6 h-6 sm:w-7 sm:h-7 text-white drop-shadow-md" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-cyan-300/85 mb-0.5">
                History
              </div>
              <h2 className="text-base font-black truncate text-white">Recently Played</h2>
              <p className="text-xs text-white/60 truncate mt-0.5 font-medium">
                {recentlyPlayed.length} {recentlyPlayed.length === 1 ? 'track' : 'tracks'}
              </p>
            </div>
            <svg className="w-4 h-4 text-white/30 group-hover:text-white/80 group-hover:translate-x-0.5 transition-all flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </Link>

        <Link to="/downloads" className="group block h-full">
          <div className="relative flex items-center gap-3.5 h-full overflow-hidden p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-white/[0.07] via-white/[0.025] to-transparent backdrop-blur-2xl ring-1 ring-white/15 hover:ring-emerald-400/45 hover:bg-white/[0.08] shadow-[0_14px_34px_rgba(0,0,0,0.28)] transition-all">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
            <div
              className="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full blur-2xl opacity-25 group-hover:opacity-50 transition-opacity"
              style={{ background: 'radial-gradient(circle, #10b981, transparent 70%)' }}
            />
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-emerald-500 via-teal-600 to-cyan-700 ring-1 ring-white/25 flex items-center justify-center flex-shrink-0 shadow-lg shadow-emerald-500/20 group-hover:scale-105 transition-transform">
              <svg className="w-6 h-6 sm:w-7 sm:h-7 text-white drop-shadow-md" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2L4.5 13.5H11l-1 8.5L19.5 10.5H13l0-8.5z" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-black uppercase tracking-widest text-emerald-300/85 mb-0.5">
                Local Cache
              </div>
              <h2 className="text-base font-black truncate text-white">Offline Vault</h2>
              <p className="text-xs text-white/60 truncate mt-0.5 font-medium">
                {offlineTracks.length} {offlineTracks.length === 1 ? 'track' : 'tracks'} • 320k
              </p>
            </div>
            <svg className="w-4 h-4 text-white/30 group-hover:text-white/80 group-hover:translate-x-0.5 transition-all flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </div>
        </Link>
      </div>

      {/* Toast Notification Banner */}
      {savedBanner && (
        <div className="mb-6 p-3.5 rounded-2xl liquid-glass bg-emerald-500/15 ring-1 ring-emerald-400/30 text-emerald-200 text-xs font-bold flex items-center justify-between">
          <span>✨ {savedBanner}</span>
          <button onClick={() => setSavedBanner('')} className="text-white/60 hover:text-white cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Smart Tag Filter Ribbon */}
      {allTags.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-widest text-white/50 flex items-center gap-1.5">
              <span>🏷️</span> Smart Mood Tags
            </span>
            {selectedTagFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedTagFilter('all')}
                className="text-xs text-indigo-300 hover:text-white cursor-pointer font-bold"
              >
                Clear filter
              </button>
            )}
          </div>
          <div
            className="flex items-center gap-2 overflow-x-auto py-3 -my-1 px-1 scrollbar-none no-scrollbar relative"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            <button
              type="button"
              onClick={() => {
                triggerAndroidHaptic('light');
                setSelectedTagFilter('all');
              }}
              className="relative px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer whitespace-nowrap flex items-center gap-1.5 select-none"
            >
              {selectedTagFilter === 'all' && (
                <motion.div
                  layoutId="library-smart-tag-pill"
                  layout="position"
                  initial={false}
                  transition={{ type: 'spring', stiffness: 450, damping: 34, mass: 0.5 }}
                  className="absolute inset-0 rounded-full liquid-sliding-pill -z-0 pointer-events-none"
                />
              )}
              <span
                className={`relative z-10 transition-colors duration-150 ${
                  selectedTagFilter === 'all' ? 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]' : 'text-white/70 hover:text-white'
                }`}
              >
                All Mixes
              </span>
              <span className="relative z-10 px-1.5 py-0.2 rounded-full bg-white/20 text-[10px]">
                {playlists.length}
              </span>
            </button>
            {allTags.map((tag) => {
              const isSelected = selectedTagFilter === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    triggerAndroidHaptic('light');
                    setSelectedTagFilter(selectedTagFilter === tag ? 'all' : tag);
                  }}
                  className="relative px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer whitespace-nowrap flex items-center gap-1.5 select-none"
                >
                  {isSelected && (
                    <motion.div
                      layoutId="library-smart-tag-pill"
                      layout="position"
                      initial={false}
                      transition={{ type: 'spring', stiffness: 450, damping: 34, mass: 0.5 }}
                      className="absolute inset-0 rounded-full liquid-sliding-pill -z-0 pointer-events-none"
                    />
                  )}
                  <span
                    className={`relative z-10 transition-colors duration-150 ${
                      isSelected ? 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]' : 'text-white/80 hover:text-white'
                    }`}
                  >
                    #{tag}
                  </span>
                  <span className="relative z-10 px-1.5 py-0.2 rounded-full bg-white/15 text-[10px] text-white/80">
                    {tagCounts[tag]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Library View Toolbar: Search Filter, Sort, View Toggle */}
      <div className="relative overflow-hidden flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-8 p-2.5 sm:p-3 rounded-2xl bg-gradient-to-r from-white/[0.06] via-white/[0.03] to-white/[0.05] backdrop-blur-2xl ring-1 ring-white/15 shadow-[0_14px_34px_rgba(0,0,0,0.28)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
        {/* Search within Library */}
        <div className="relative flex-1 max-w-md">
          <svg
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-white/45 pointer-events-none"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            value={searchLibraryQuery}
            onChange={(e) => setSearchLibraryQuery(e.target.value)}
            placeholder="Search playlists & folders..."
            className="w-full bg-black/25 hover:bg-black/30 focus:bg-black/35 text-xs text-white placeholder:text-white/40 pl-9 pr-8 py-2.5 rounded-xl outline-none border border-white/10 focus:border-white/30 transition-all"
          />
          {searchLibraryQuery && (
            <button
              onClick={() => setSearchLibraryQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white text-xs cursor-pointer font-bold"
            >
              ×
            </button>
          )}
        </div>

        {/* Right side: Sort + View Mode Segmented Switcher */}
        <div className="flex items-center gap-2 self-end sm:self-auto flex-shrink-0">
          <GlassSelect
            size="sm"
            prefix="Sort:"
            value={sortBy}
            onChange={(val) => setSortBy(val as any)}
            options={[
              { value: 'recent', label: 'Recently Added' },
              { value: 'name', label: 'Alphabetical (A–Z)' },
              { value: 'tracks', label: 'Most Tracks' },
              { value: 'sync', label: 'Live Synced First' }
            ]}
          />

          <div className="inline-flex items-center p-0.5 rounded-xl bg-black/25 ring-1 ring-white/15 relative">
            <button
              type="button"
              onClick={() => {
                triggerAndroidHaptic('light');
                setViewMode('grid');
              }}
              className="relative p-1.5 rounded-lg text-xs font-bold cursor-pointer select-none"
              title="Grid View"
            >
              {viewMode === 'grid' && (
                <motion.div
                  layoutId="library-view-mode-pill"
                  layout="position"
                  initial={false}
                  transition={{ type: 'spring', stiffness: 450, damping: 34, mass: 0.5 }}
                  className="absolute inset-0 rounded-lg liquid-sliding-pill-neutral -z-0 pointer-events-none"
                />
              )}
              <svg
                className={`relative z-10 w-4 h-4 transition-colors duration-150 ${
                  viewMode === 'grid' ? 'text-white' : 'text-white/50 hover:text-white'
                }`}
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <rect x="14" y="14" width="7" height="7" rx="1.5" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerAndroidHaptic('light');
                setViewMode('list');
              }}
              className="relative p-1.5 rounded-lg text-xs font-bold cursor-pointer select-none"
              title="List View"
            >
              {viewMode === 'list' && (
                <motion.div
                  layoutId="library-view-mode-pill"
                  layout="position"
                  initial={false}
                  transition={{ type: 'spring', stiffness: 450, damping: 34, mass: 0.5 }}
                  className="absolute inset-0 rounded-lg liquid-sliding-pill-neutral -z-0 pointer-events-none"
                />
              )}
              <svg
                className={`relative z-10 w-4 h-4 transition-colors duration-150 ${
                  viewMode === 'list' ? 'text-white' : 'text-white/50 hover:text-white'
                }`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              >
                <line x1="4" y1="6" x2="20" y2="6" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="18" x2="20" y2="18" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Smart Dynamic Playlists Shelf */}
      {selectedTagFilter === 'all' && smartPlaylists.length > 0 && (
        <div className="mb-10">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/[0.08] text-[10px] font-extrabold uppercase tracking-widest text-rose-300 mb-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                INTELLIGENT AUTO-CURATION
              </div>
              <h2 className="text-2xl font-black tracking-tight text-white">
                Smart Playlists
              </h2>
            </div>
            <span className="text-xs text-white/50 hidden sm:block font-medium">
              Auto-generated from your listening stream & history
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {smartPlaylists.map((smart) => (
              <GlassCard
                key={smart.id}
                variant="liquid"
                padding="md"
                className="relative overflow-hidden flex flex-col justify-between group transition-all rounded-3xl ring-1 ring-white/10 hover:ring-white/25 hover:scale-[1.01]"
              >
                <div
                  onClick={() => {
                    triggerAndroidHaptic('light');
                    navigate(`/playlist/${smart.id}`);
                  }}
                  className="cursor-pointer"
                  title={`Open ${smart.name}`}
                >
                  <div
                    className={`w-full h-28 rounded-2xl bg-gradient-to-br ${smart.gradient} p-3.5 flex flex-col justify-between shadow-lg relative overflow-hidden group-hover:shadow-[0_12px_28px_rgba(0,0,0,0.55)] transition-all`}
                  >
                    <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
                    <div className="flex items-center justify-between relative z-10">
                      <span className="px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-md text-[9px] font-black uppercase tracking-wider text-white">
                        {smart.badge}
                      </span>
                      <span className="text-xl drop-shadow">{smart.icon}</span>
                    </div>

                    <div className="relative z-10">
                      <h3 className="text-base font-black text-white drop-shadow-md truncate group-hover:underline">
                        {smart.name}
                      </h3>
                      <p className="text-[10px] text-white/85 font-medium truncate drop-shadow">
                        {smart.tagline}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-white/60 mt-3 line-clamp-2 leading-relaxed">
                    {smart.description}
                  </p>
                  <span className="text-[11px] font-bold text-white/45 block mt-1.5">
                    {smart.tracks.length} {smart.tracks.length === 1 ? 'track' : 'tracks'}
                  </span>
                </div>

                <div className="flex items-center gap-2 mt-4 pt-3 border-t border-white/[0.08]">
                  <GlassButton
                    variant="primary"
                    size="sm"
                    className="flex-1 text-xs font-bold"
                    onClick={() => playTrack(smart.tracks[0], smart.tracks, 0)}
                  >
                    ▶ Play
                  </GlassButton>
                  <button
                    type="button"
                    onClick={() => {
                      triggerAndroidHaptic('light');
                      const shuffled = [...smart.tracks].sort(() => Math.random() - 0.5);
                      playTrack(shuffled[0], shuffled, 0);
                    }}
                    className="w-8 h-8 rounded-full glass-button text-xs flex items-center justify-center text-white/80 hover:text-white transition-colors cursor-pointer"
                    title="Shuffle"
                  >
                    🔀
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveSmartPlaylist(smart)}
                    className="px-3 py-2 rounded-full glass-button text-xs font-bold text-white/80 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                    title="Clone into your custom playlists"
                  >
                    + Save
                  </button>
                </div>
              </GlassCard>
            ))}
          </div>
        </div>
      )}

      {/* Pinned Playlists Shelf */}
      {pinnedPlaylists.length > 0 && (
        <div className="mb-10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center gap-2">
              <span>📌</span> Pinned Playlists
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">
                {pinnedPlaylists.length}
              </span>
            </h2>
            <span className="text-xs text-white/50">Quick-access favorites</span>
          </div>

          <div className={viewMode === 'grid' ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5' : 'flex flex-col gap-2'}>
            {pinnedPlaylists.map((playlist) => (
              <PlaylistCard
                key={`pinned-${playlist.id}`}
                playlist={playlist}
                variant={viewMode}
                onPlay={() => {
                  if (playlist.tracks.length > 0) {
                    playTrack(playlist.tracks[0], playlist.tracks, 0);
                  }
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Custom Collapsible Folder Shelves */}
      {folders.map((folder) => {
        const folderPlaylists = filteredPlaylists.filter((p) => p.folderId === folder.id);
        const isCollapsed = Boolean(folder.isCollapsed);
        const folderColor = folder.color || '#6366f1';

        if (selectedTagFilter !== 'all' && folderPlaylists.length === 0) {
          return null;
        }

        return (
          <div key={folder.id} className="mb-10">
            <div
              className="p-3.5 sm:p-4 rounded-2xl liquid-glass ring-1 ring-white/10 transition-all flex items-center justify-between mb-4"
              style={{
                background: `linear-gradient(90deg, ${folderColor}20, rgba(255, 255, 255, 0.02))`
              }}
            >
              <div
                className="flex items-center gap-3 cursor-pointer select-none min-w-0"
                onClick={() => toggleFolderCollapse(folder.id)}
              >
                <button
                  type="button"
                  className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center text-xs font-bold text-white/80 hover:text-white flex-shrink-0 cursor-pointer"
                >
                  {isCollapsed ? '▶' : '▼'}
                </button>
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
                  style={{
                    backgroundColor: `${folderColor}35`,
                    boxShadow: `0 0 14px ${folderColor}40`
                  }}
                >
                  {folder.icon || '📁'}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg sm:text-xl font-extrabold text-white truncate">
                      {folder.name}
                    </h2>
                    <span
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-bold flex-shrink-0"
                      style={{
                        backgroundColor: `${folderColor}25`,
                        color: folderColor
                      }}
                    >
                      {folderPlaylists.length} mix{folderPlaylists.length === 1 ? '' : 'es'}
                    </span>
                  </div>
                  {folder.description && (
                    <p className="text-xs text-white/50 truncate hidden sm:block mt-0.5">
                      {folder.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                {folderPlaylists.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handlePlayFolder(folderPlaylists)}
                    className="px-3 py-1.5 rounded-full glass-button text-xs font-bold text-white hover:scale-105 transition-transform flex items-center gap-1 cursor-pointer"
                    title="Play all tracks in folder"
                  >
                    <span>▶ Play All</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleOpenEditFolder(folder)}
                  className="w-8 h-8 rounded-full glass-button flex items-center justify-center text-xs text-white/70 hover:text-white cursor-pointer"
                  title="Edit Folder"
                >
                  ✎
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteFolder(folder)}
                  className="w-8 h-8 rounded-full glass-button hover:bg-rose-500/20 flex items-center justify-center text-xs text-white/70 hover:text-rose-300 cursor-pointer"
                  title="Delete Folder"
                >
                  🗑
                </button>
              </div>
            </div>

            {!isCollapsed && (
              <>
                {folderPlaylists.length === 0 ? (
                  <div className="p-8 rounded-2xl liquid-glass bg-white/[0.03] text-center text-white/45 text-xs">
                    No playlists in this folder yet. Click &quot;+ New Playlist&quot; or edit an existing playlist to assign it here.
                  </div>
                ) : (
                  <div className={viewMode === 'grid' ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5' : 'flex flex-col gap-2'}>
                    {folderPlaylists.map((playlist) => (
                      <PlaylistCard
                        key={playlist.id}
                        playlist={playlist}
                        showFolderBadge={false}
                        variant={viewMode}
                        onPlay={() => {
                          if (playlist.tracks.length > 0) {
                            playTrack(playlist.tracks[0], playlist.tracks, 0);
                          }
                        }}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        );
      })}

      {/* General / Unorganized Playlists Shelf */}
      <div className="mb-10">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-2xl font-black tracking-tight">
            {folders.length > 0 ? 'General Playlists' : 'Playlists'}
          </h2>
          {livePlaylistsCount > 0 && (
            <span className="text-xs text-emerald-300/90 font-semibold flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {livePlaylistsCount} Live Auto-Syncing Playlist{livePlaylistsCount === 1 ? '' : 's'} Active
            </span>
          )}
        </div>

        {viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5">
            {/* Create Playlist Card */}
            <div
              onClick={() => setIsCreateModalOpen(true)}
              className="text-left group cursor-pointer"
            >
              <GlassCard
                variant="liquid"
                padding="md"
                hover
                className="h-full flex flex-col items-center justify-center rounded-3xl ring-1 ring-white/10 hover:ring-white/25 min-h-[230px]"
              >
                <div className="w-14 h-14 rounded-2xl glass-button flex items-center justify-center mb-3.5 group-hover:scale-110 transition-transform">
                  <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 4v16m8-8H4" />
                  </svg>
                </div>
                <h3 className="font-bold text-base text-white whitespace-nowrap">Create Playlist</h3>
                <p className="text-xs text-white/50 mt-1 text-center">Build a custom mix</p>
              </GlassCard>
            </div>

            {/* Live Auto-Sync Playlist Card */}
            <div
              onClick={() => openImportModal('live')}
              className="text-left group cursor-pointer"
            >
              <GlassCard
                variant="liquid"
                padding="md"
                hover
                className="h-full flex flex-col items-center justify-center rounded-3xl ring-1 ring-emerald-400/20 hover:ring-emerald-400/40 min-h-[230px] relative overflow-hidden"
              >
                <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-emerald-500/20 text-[9px] font-extrabold text-emerald-300 flex items-center gap-1 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  AUTO-SYNC
                </span>
                <div className="w-14 h-14 rounded-2xl glass-button-emerald flex items-center justify-center mb-3.5 group-hover:scale-110 transition-transform">
                  <svg className="w-6 h-6 text-emerald-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </div>
                <h3 className="font-bold text-base text-white whitespace-nowrap">Live Sync Playlist</h3>
                <p className="text-xs text-white/55 mt-1 text-center">
                  Auto-updates when original playlist changes
                </p>
              </GlassCard>
            </div>

            {/* Static Import Playlist Card */}
            <div
              onClick={() => openImportModal('url')}
              className="text-left group cursor-pointer"
            >
              <GlassCard
                variant="liquid"
                padding="md"
                hover
                className="h-full flex flex-col items-center justify-center rounded-3xl ring-1 ring-cyan-400/20 hover:ring-cyan-400/40 min-h-[230px]"
              >
                <div className="w-14 h-14 rounded-2xl glass-button-cyan flex items-center justify-center mb-3.5 group-hover:scale-110 transition-transform">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                </div>
                <h3 className="font-bold text-base text-white whitespace-nowrap">Import Playlist</h3>
                <p className="text-xs text-white/50 mt-1 text-center">One-time URL or song list</p>
              </GlassCard>
            </div>

            {unorganizedPlaylists.map((playlist) => (
              <PlaylistCard
                key={playlist.id}
                playlist={playlist}
                variant="grid"
                onPlay={() => {
                  if (playlist.tracks.length > 0) {
                    playTrack(playlist.tracks[0], playlist.tracks, 0);
                  }
                }}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Quick Creation Ribbon in List View */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(true)}
                className="p-3 rounded-2xl liquid-glass ring-1 ring-white/10 hover:bg-white/10 text-left flex items-center gap-3 cursor-pointer transition-all"
              >
                <div className="w-9 h-9 rounded-xl glass-button flex items-center justify-center flex-shrink-0">
                  <span className="text-base font-bold text-white">+</span>
                </div>
                <div>
                  <div className="font-bold text-xs text-white">Create New Playlist</div>
                  <div className="text-[10px] text-white/50">Build custom mix</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => openImportModal('live')}
                className="p-3 rounded-2xl liquid-glass ring-1 ring-emerald-400/20 hover:bg-white/10 text-left flex items-center gap-3 cursor-pointer transition-all"
              >
                <div className="w-9 h-9 rounded-xl glass-button-emerald flex items-center justify-center flex-shrink-0">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                </div>
                <div>
                  <div className="font-bold text-xs text-white">Connect Live Sync</div>
                  <div className="text-[10px] text-emerald-300/70">Spotify or YouTube link</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => openImportModal('url')}
                className="p-3 rounded-2xl liquid-glass ring-1 ring-cyan-400/20 hover:bg-white/10 text-left flex items-center gap-3 cursor-pointer transition-all"
              >
                <div className="w-9 h-9 rounded-xl glass-button-cyan flex items-center justify-center flex-shrink-0">
                  <span className="text-xs">↓</span>
                </div>
                <div>
                  <div className="font-bold text-xs text-white">Import Songs / URLs</div>
                  <div className="text-[10px] text-cyan-300/70">One-time batch import</div>
                </div>
              </button>
            </div>

            {/* List stack */}
            {unorganizedPlaylists.length === 0 ? (
              <div className="p-8 rounded-2xl liquid-glass bg-white/[0.03] text-center text-white/45 text-xs">
                {searchLibraryQuery
                  ? `No playlists match "${searchLibraryQuery}".`
                  : 'No playlists in this section yet.'}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {unorganizedPlaylists.map((playlist) => (
                  <PlaylistCard
                    key={playlist.id}
                    playlist={playlist}
                    variant="list"
                    onPlay={() => {
                      if (playlist.tracks.length > 0) {
                        playTrack(playlist.tracks[0], playlist.tracks, 0);
                      }
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <CreatePlaylist isOpen={isCreateModalOpen} onClose={() => setIsCreateModalOpen(false)} />
      <ImportPlaylistModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        initialMode={importInitialMode}
      />
      <FolderModal
        isOpen={isFolderModalOpen}
        onClose={() => setIsFolderModalOpen(false)}
        editFolder={editingFolder}
      />

      {/* Custom Liquid Glass Folder Deletion Confirmation Modal */}
      <GlassModal
        isOpen={Boolean(deletingFolder)}
        onClose={() => setDeletingFolder(null)}
        title="Delete Shelf Folder"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
            Are you sure you want to delete folder{' '}
            <span className="font-bold text-white">"{deletingFolder?.name}"</span>?
          </p>
          <div className="p-3 rounded-xl bg-white/[0.04] border-0 text-[11px] text-white/60">
            Playlists inside this shelf will be safely preserved in your general library.
          </div>
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <GlassButton size="sm" onClick={() => setDeletingFolder(null)}>
              Cancel
            </GlassButton>
            <button
              type="button"
              onClick={confirmDeleteFolder}
              className="px-4 py-2 rounded-xl bg-rose-500/80 hover:bg-rose-500 text-white font-bold text-xs transition-all cursor-pointer shadow-lg shadow-rose-500/25 active:scale-95"
            >
              Delete Folder
            </button>
          </div>
        </div>
      </GlassModal>
    </div>
  );
}
