import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';

import { useLibraryStore } from '../../stores/libraryStore';
import { usePlayerStore } from '../../stores/playerStore';
import type { Track } from '../../types';
import TrackRow from '../ui/TrackRow';
import { GlassBreadcrumb } from '../ui/GlassBreadcrumb';
import GlassButton from '../ui/GlassButton';
import GlassModal from '../ui/GlassModal';
import CreatePlaylist from './CreatePlaylist';
import { PlaylistArtwork } from './PlaylistCard';
import { exportToM3U8, exportToJSON } from '../../utils/playlistExport';
import {
  isPlaylistFullyOffline,
  getPlaylistOfflineCount,
  useOfflineVault
} from '../../services/offlineVault';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import { useDownloadStore } from '../../stores/downloadStore';
import { getSmartPlaylistById } from '../../services/smartPlaylists';

export default function PlaylistView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const playlists = useLibraryStore((state) => state.playlists);
  const likedSongs = useLibraryStore((state) => state.likedSongs);
  const recentlyPlayed = useLibraryStore((state) => state.recentlyPlayed);
  const playHistory = useLibraryStore((state) => state.playHistory);
  const createPlaylist = useLibraryStore((state) => state.createPlaylist);
  const addTracksToPlaylist = useLibraryStore((state) => state.addTracksToPlaylist);
  const isLoading = useLibraryStore((state) => state.isLoading);
  const folders = useLibraryStore((state) => state.folders);
  const removeFromPlaylist = useLibraryStore((state) => state.removeFromPlaylist);
  const deletePlaylist = useLibraryStore((state) => state.deletePlaylist);
  const updatePlaylist = useLibraryStore((state) => state.updatePlaylist);
  const syncLivePlaylist = useLibraryStore((state) => state.syncLivePlaylist);
  const syncingPlaylistIds = useLibraryStore((state) => state.syncingPlaylistIds);
  const togglePin = useLibraryStore((state) => state.togglePinPlaylist);
  const movePlaylistToFolder = useLibraryStore((state) => state.movePlaylistToFolder);
  const addPlaylistTag = useLibraryStore((state) => state.addPlaylistTag);
  const removePlaylistTag = useLibraryStore((state) => state.removePlaylistTag);
  const playTrack = usePlayerStore((state) => state.playTrack);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [syncStatusText, setSyncStatusText] = useState('');
  const [syncProgressPct, setSyncProgressPct] = useState(0);
  const [syncResultBanner, setSyncResultBanner] = useState('');
  const [attachUrlInput, setAttachUrlInput] = useState('');
  const [showAttachSource, setShowAttachSource] = useState(false);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [saveSmartSuccess, setSaveSmartSuccess] = useState(false);
  const activeDownloadJob = useDownloadStore((s) => s.activeJob);
  const startBatchDownload = useDownloadStore((s) => s.startBatchDownload);
  const [isAddingTag, setIsAddingTag] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
  const [showFolderDropdown, setShowFolderDropdown] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const folderDropdownRef = useRef<HTMLDivElement>(null);
  const optionsMenuRef = useRef<HTMLDivElement>(null);
  const smartSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attachSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (smartSaveTimerRef.current) clearTimeout(smartSaveTimerRef.current);
      if (copyFeedbackTimerRef.current) clearTimeout(copyFeedbackTimerRef.current);
      if (attachSyncTimerRef.current) clearTimeout(attachSyncTimerRef.current);
    };
  }, []);

  // Close folder dropdown on click outside or Escape
  useEffect(() => {
    if (!showFolderDropdown) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (folderDropdownRef.current && !folderDropdownRef.current.contains(e.target as Node)) {
        setShowFolderDropdown(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowFolderDropdown(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showFolderDropdown]);

  // Close options menu on click outside or Escape
  useEffect(() => {
    if (!showOptionsMenu) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(e.target as Node)) {
        setShowOptionsMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowOptionsMenu(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showOptionsMenu]);

  // Close attach source modal on Escape
  useEffect(() => {
    if (!showAttachSource) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAttachSource(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showAttachSource]);

  const isSmartId = Boolean(id?.startsWith('smart-'));
  const smartMatch = useMemo(
    () => (isSmartId && id ? getSmartPlaylistById(id, likedSongs, recentlyPlayed, playHistory, playlists) : undefined),
    [isSmartId, id, likedSongs, recentlyPlayed, playHistory, playlists]
  );
  const playlist = smartMatch || playlists.find((p) => p.id === id);

  const currentFolder = playlist?.folderId ? folders.find((f) => f.id === playlist.folderId) : undefined;
  const isSyncing = Boolean(id && syncingPlaylistIds[id]);

  const tracks = useMemo(() => (Array.isArray(playlist?.tracks) ? playlist.tracks : []), [playlist?.tracks]);

  const handleSaveSmartToLibrary = () => {
    if (!smartMatch) return;
    triggerAndroidHaptic('medium');
    const newPl = createPlaylist(
      smartMatch.name,
      `${smartMatch.description} (Saved from WaveCraft Smart Playlists)`
    );
    addTracksToPlaylist(newPl.id, smartMatch.tracks);
    setSaveSmartSuccess(true);
    if (smartSaveTimerRef.current) clearTimeout(smartSaveTimerRef.current);
    smartSaveTimerRef.current = setTimeout(() => {
      setSaveSmartSuccess(false);
      navigate(`/playlist/${newPl.id}`);
    }, 1200);
  };

  const isCurrentDownloading = Boolean(
    activeDownloadJob && activeDownloadJob.id === playlist?.id && activeDownloadJob.isDownloading
  );

  const { offlineTracks } = useOfflineVault();

  const isAllOffline = useMemo(() => {
    void offlineTracks.length;
    return playlist ? isPlaylistFullyOffline(tracks) : false;
  }, [playlist, tracks, activeDownloadJob, offlineTracks]);

  const offlineCount = useMemo(() => {
    void offlineTracks.length;
    return playlist ? getPlaylistOfflineCount(tracks) : 0;
  }, [playlist, tracks, activeDownloadJob, offlineTracks]);

  const handleDownloadAll = async () => {
    if (!playlist || tracks.length === 0 || isCurrentDownloading) return;
    triggerAndroidHaptic('light');
    await startBatchDownload(playlist.id, playlist.name, tracks);
  };

  const handleCopyTrackList = () => {
    if (!playlist || !tracks.length) return;
    const text = tracks
      .map((t, idx) => `${idx + 1}. ${t.artist} - ${t.title}`)
      .join('\n');
    try {
      navigator.clipboard?.writeText(text)?.catch(() => {});
    } catch {}
    setCopyFeedback(true);
    if (copyFeedbackTimerRef.current) clearTimeout(copyFeedbackTimerRef.current);
    copyFeedbackTimerRef.current = setTimeout(() => setCopyFeedback(false), 2200);
  };

  // Auto-sync on mount & interval if Live Sync is enabled
  useEffect(() => {
    if (!playlist || isSmartId || !playlist.isLiveSync || !playlist.sourceUrl) return;

    let isCancelled = false;
    const intervalMs = Math.max(5, playlist.syncIntervalMinutes || 15) * 60 * 1000;
    const elapsed = Date.now() - (playlist.lastSyncedAt || 0);

    if (elapsed > intervalMs) {
      syncLivePlaylist(playlist.id, (status, pct) => {
        if (!isCancelled) {
          setSyncStatusText(status);
          setSyncProgressPct(pct);
        }
      }).then((res) => {
        if (!isCancelled) {
          setSyncStatusText('');
          setSyncProgressPct(0);
          if (res.added > 0 || res.removed > 0) {
            setSyncResultBanner(
              `Live Sync complete: +${res.added} new song${res.added === 1 ? '' : 's'} added${
                res.removed > 0 ? `, ${res.removed} removed` : ''
              }`
            );
          }
        }
      });
    }

    const timer = setInterval(() => {
      syncLivePlaylist(playlist.id);
    }, intervalMs);

    return () => {
      isCancelled = true;
      clearInterval(timer);
    };
  }, [playlist?.id, playlist?.isLiveSync, playlist?.sourceUrl, playlist?.syncIntervalMinutes, isSmartId]);

  const handlePlayAll = useCallback(() => {
    triggerAndroidHaptic('medium');
    if (tracks.length > 0) {
      playTrack(tracks[0], tracks, 0);
    }
  }, [tracks, playTrack]);

  const handleShuffleAll = useCallback(() => {
    triggerAndroidHaptic('medium');
    if (tracks.length > 0) {
      const shuffled = [...tracks].sort(() => Math.random() - 0.5);
      playTrack(shuffled[0], shuffled, 0);
    }
  }, [tracks, playTrack]);

  const handlePlayTrack = useCallback(
    (track: Track) => {
      const idx = tracks.findIndex((t) => t.id === track.id);
      playTrack(track, tracks, idx >= 0 ? idx : 0);
    },
    [tracks, playTrack]
  );

  const handleRemoveTrack = useCallback(
    (track: Track) => {
      if (!playlist || isSmartId) return;
      removeFromPlaylist(playlist.id, track.id);
    },
    [playlist?.id, isSmartId, removeFromPlaylist]
  );

  const totalDuration = tracks.reduce((acc, track) => acc + (track?.duration || 0), 0);
  const formattedPlaylistDuration = useMemo(() => {
    if (!totalDuration) return '0 min';
    const hrs = Math.floor(totalDuration / 3600);
    const mins = Math.floor((totalDuration % 3600) / 60);
    if (hrs > 0) {
      return `${hrs} hr ${mins} min`;
    }
    return `${mins} min`;
  }, [totalDuration]);

  if (!playlist) {
    if (isLoading) {
      return (
        <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-white/50">
          <div className="w-8 h-8 border-2 border-white/20 border-t-[var(--color-accent)] rounded-full animate-spin" />
          <p className="text-xs font-semibold text-white/40">Loading playlist...</p>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center justify-center py-20 text-white/50">
        <svg className="w-16 h-16 mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <p className="text-lg mb-2">Playlist not found</p>
        <p className="text-xs text-white/40 mb-4 max-w-sm text-center">
          This playlist may have been moved, removed, or has not generated enough listening history yet.
        </p>
        <GlassButton onClick={() => navigate('/library')}>Back to Library</GlassButton>
      </div>
    );
  }

  const handleManualSync = async () => {
    if (isSmartId || !playlist.sourceUrl || isSyncing) return;
    setSyncResultBanner('');
    const res = await syncLivePlaylist(playlist.id, (status, pct) => {
      setSyncStatusText(status);
      setSyncProgressPct(pct);
    });
    setSyncStatusText('');
    setSyncProgressPct(0);
    if (res.added > 0 || res.removed > 0) {
      setSyncResultBanner(
        `Synced with source! +${res.added} new track${res.added === 1 ? '' : 's'} added${
          res.removed > 0 ? ` • ${res.removed} removed` : ''
        } (${res.total} total)`
      );
    } else {
      setSyncResultBanner('Up to date — matches original source playlist.');
    }
  };

  const handleAttachLiveSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSmartId || !attachUrlInput.trim()) return;
    updatePlaylist(playlist.id, {
      isLiveSync: true,
      sourceUrl: attachUrlInput.trim(),
      syncStrategy: 'append',
      syncIntervalMinutes: 15
    });
    setShowAttachSource(false);
    setAttachUrlInput('');
    if (attachSyncTimerRef.current) clearTimeout(attachSyncTimerRef.current);
    attachSyncTimerRef.current = setTimeout(() => {
      syncLivePlaylist(playlist.id, (status, pct) => {
        setSyncStatusText(status);
        setSyncProgressPct(pct);
      }).then((res) => {
        setSyncStatusText('');
        setSyncProgressPct(0);
        setSyncResultBanner(
          `Connected Live Sync! +${res.added} track${res.added === 1 ? '' : 's'} synchronized.`
        );
      });
    }, 100);
  };

  const handleDelete = () => {
    if (isSmartId) return;
    triggerAndroidHaptic('light');
    setShowDeleteConfirm(true);
  };

  const confirmDeletePlaylist = () => {
    if (!playlist || isSmartId) return;
    triggerAndroidHaptic('medium');
    deletePlaylist(playlist.id);
    setShowDeleteConfirm(false);
    navigate('/library');
  };

  const lastSyncFormatted = smartMatch
    ? 'Intelligent Auto-Curation'
    : playlist.lastSyncedAt
    ? new Date(playlist.lastSyncedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit'
      })
    : 'Never';

  return (
    <div className="relative pb-44 sm:pb-24 pt-4 text-white min-h-screen">
      {/* Save Smart Playlist Toast */}
      {saveSmartSuccess && (
        <div className="fixed top-20 right-6 z-50 px-4 py-2.5 rounded-2xl bg-emerald-500/90 text-white text-xs font-black shadow-2xl backdrop-blur-md animate-bounce flex items-center gap-2">
          <span>✓</span> Saved to your Library Playlists!
        </div>
      )}

      {/* Navigation Breadcrumb */}
      <div className="relative z-10 mb-5">
        <GlassBreadcrumb
          current={playlist.name}
          middle={
            smartMatch ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/30">
                <span>🧠</span>
                <span>Smart Dynamic</span>
              </span>
            ) : currentFolder ? (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ring-1 ring-white/15"
                style={{
                  backgroundColor: `${currentFolder.color || '#6366f1'}25`,
                  color: currentFolder.color || '#a5b4fc'
                }}
              >
                <span>{currentFolder.icon || '📁'}</span>
                <span>{currentFolder.name}</span>
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-white/55">General</span>
            )
          }
        />
      </div>

      {/* Editorial VisionOS Spatial Playlist Stage */}
      <div className="relative z-20 rounded-[28px] bg-white/[0.045] backdrop-blur-3xl ring-1 ring-white/[0.12] p-5 sm:p-7 mb-6 overflow-visible shadow-[0_24px_64px_rgba(0,0,0,0.45)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
        <div
          className="pointer-events-none absolute -top-16 -left-16 w-64 h-64 rounded-full blur-[110px] opacity-25"
          style={{
            background: playlist.isLiveSync
              ? 'radial-gradient(circle, #10b981, transparent 70%)'
              : 'radial-gradient(circle, var(--color-accent, #fa2d48), transparent 70%)'
          }}
        />

        <div className="relative z-10 flex flex-col sm:flex-row gap-5 sm:gap-7 items-start sm:items-center">
          {/* Compact Squircle Cover Artwork with Specular Sheen */}
          {smartMatch ? (
            <div className={`relative w-36 h-36 sm:w-44 sm:h-44 flex-shrink-0 rounded-3xl overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.75)] ring-1 ring-white/15 bg-gradient-to-br ${smartMatch.gradient} p-4 sm:p-5 flex flex-col justify-between select-none`}>
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-0.5 rounded-full bg-black/50 text-[10px] font-black uppercase tracking-wider text-white">
                  {smartMatch.badge}
                </span>
                <span className="text-2xl sm:text-3xl drop-shadow">{smartMatch.icon}</span>
              </div>
              <div>
                <span className="text-xs sm:text-sm font-extrabold text-white drop-shadow line-clamp-1">{smartMatch.tagline}</span>
                <span className="text-[11px] text-white/75 block mt-0.5 font-bold">
                  {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
                </span>
              </div>
            </div>
          ) : (
            <div className="relative w-36 h-36 sm:w-44 sm:h-44 flex-shrink-0 rounded-3xl overflow-hidden shadow-[0_20px_48px_rgba(0,0,0,0.65)] ring-1 ring-white/15 bg-white/10 group/cover">
              <PlaylistArtwork
                playlist={playlist}
                imgClassName="group-hover/cover:scale-105 transition-transform duration-700"
              />
              <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />

              {playlist.isLiveSync && (
                <div className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-emerald-400/35 flex items-center gap-1.5 shadow-lg">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-[9px] font-black text-emerald-300 tracking-wider whitespace-nowrap">
                    LIVE SYNC
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2 flex-grow min-w-0 w-full">
            <div className="flex flex-wrap items-center gap-2">
              <span className="uppercase text-[10px] font-black tracking-[0.18em] text-white/55 whitespace-nowrap">
                {smartMatch ? '🧠 Smart Dynamic Playlist' : playlist.isLiveSync ? 'Live Synced Playlist' : 'Playlist'}
              </span>
              {smartMatch && (
                <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-extrabold border border-rose-500/30 flex items-center gap-1 whitespace-nowrap">
                  <span>{smartMatch.icon}</span> {smartMatch.badge}
                </span>
              )}
              {playlist.sourcePlatform && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#1ed760]/15 text-[#1ed760] border border-[#1ed760]/25 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1ed760] animate-pulse" />
                  {playlist.sourcePlatform}
                </span>
              )}
              {playlist.isPinned && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/30 flex items-center gap-1 whitespace-nowrap">
                  <span>📌</span> Pinned
                </span>
              )}
              {!isSmartId && (
                <div ref={folderDropdownRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setShowFolderDropdown(!showFolderDropdown)}
                    className="px-2.5 py-0.5 rounded-full glass-button text-white/80 hover:text-white text-[10px] font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                  >
                    <span>{currentFolder ? currentFolder.icon || '📁' : '📁'}</span>
                    <span>{currentFolder ? currentFolder.name : 'Folder'}</span>
                    <span className="text-[9px] opacity-60">▼</span>
                  </button>

                  {showFolderDropdown && (
                    <div className="absolute top-full left-0 mt-1.5 w-60 rounded-2xl bg-[#0b0d18]/92 backdrop-blur-3xl backdrop-saturate-200 border border-white/15 p-1.5 shadow-[0_24px_64px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.22)] z-50 space-y-0.5">
                      <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-white/45">
                        Select Folder
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          movePlaylistToFolder(playlist.id, undefined);
                          setShowFolderDropdown(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition-all ${
                          !playlist.folderId
                            ? 'bg-white/[0.14] ring-1 ring-white/25 text-white shadow-sm'
                            : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                        }`}
                      >
                        <svg className="w-3.5 h-3.5 text-amber-300/90 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
                        </svg>
                        <span>None (Unorganized)</span>
                      </button>
                      {folders.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            movePlaylistToFolder(playlist.id, f.id);
                            setShowFolderDropdown(false);
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer transition-all ${
                            playlist.folderId === f.id
                              ? 'bg-white/[0.14] ring-1 ring-white/25 text-white shadow-sm'
                              : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          <span className="flex-shrink-0">{f.icon || '📁'}</span> <span className="truncate">{f.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <h1
              className={`text-3xl sm:text-5xl font-black tracking-[-0.03em] leading-tight text-white transition-colors truncate ${
                isSmartId ? '' : 'cursor-pointer hover:text-[var(--color-accent)]'
              }`}
              onClick={isSmartId ? undefined : () => setIsEditModalOpen(true)}
              title={isSmartId ? undefined : 'Click to edit playlist'}
            >
              {playlist.name}
            </h1>

            {playlist.description && (
              <p className="text-white/60 text-xs sm:text-sm max-w-2xl font-medium leading-relaxed line-clamp-2">
                {playlist.description}
              </p>
            )}

            {/* Stats, Live Sync Status & Mood Tags */}
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-white/60 font-medium pt-0.5">
              <span className="font-bold text-white whitespace-nowrap">
                {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
              </span>
              <span className="text-white/30">•</span>
              <span className="whitespace-nowrap">{formattedPlaylistDuration}</span>
              {playlist.sourceUrl && (
                <>
                  <span className="text-white/30">•</span>
                  <button
                    type="button"
                    onClick={handleManualSync}
                    disabled={isSyncing}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 transition-all cursor-pointer disabled:opacity-60"
                    title={`Live Synced with ${playlist.sourcePlatform || 'Source'}. Click to sync now.`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full bg-emerald-400 ${
                        isSyncing ? 'animate-spin' : 'animate-pulse'
                      }`}
                    />
                    <span>{isSyncing ? 'Syncing...' : `Synced ${lastSyncFormatted}`}</span>
                    <span className="text-[11px] opacity-75">↻</span>
                  </button>
                </>
              )}
            </div>

            {!isSmartId && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {(playlist.tags || []).map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/25 text-indigo-200 text-[11px] font-medium"
                  >
                    #{t}
                    <button
                      type="button"
                      onClick={() => removePlaylistTag(playlist.id, t)}
                      className="hover:text-white ml-0.5 cursor-pointer text-indigo-300 text-xs"
                      title="Remove tag"
                    >
                      ×
                    </button>
                  </span>
                ))}

                {isAddingTag ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (newTagInput.trim()) {
                        addPlaylistTag(playlist.id, newTagInput);
                        setNewTagInput('');
                      }
                      setIsAddingTag(false);
                    }}
                    className="inline-flex items-center gap-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      placeholder="tag name..."
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onBlur={() => {
                        if (newTagInput.trim()) {
                          addPlaylistTag(playlist.id, newTagInput);
                          setNewTagInput('');
                        }
                        setIsAddingTag(false);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setIsAddingTag(false);
                        }
                      }}
                      className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/40 w-24 outline-none"
                    />
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAddingTag(true)}
                    className="px-2.5 py-0.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] font-bold text-white/65 hover:text-white cursor-pointer transition-all"
                  >
                    + Add Tag
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Integrated Liquid Glass Action Bar */}
        <div className="relative z-30 flex flex-wrap items-center gap-2.5 sm:gap-3 pt-5 mt-5 border-t border-white/[0.08]">
          {/* Play Pill */}
          <button
            type="button"
            onClick={handlePlayAll}
            disabled={tracks.length === 0}
            className="h-10 sm:h-11 px-5 sm:px-6 rounded-full glass-button-primary text-white text-xs sm:text-sm font-black flex items-center gap-2 hover:scale-[1.03] active:scale-95 shadow-[0_8px_24px_rgba(250,45,72,0.35)] transition-all disabled:opacity-40 disabled:hover:scale-100 cursor-pointer flex-shrink-0"
            title="Play All"
          >
            <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z" />
            </svg>
            <span>Play</span>
          </button>

          {/* Shuffle Pill */}
          <button
            type="button"
            onClick={handleShuffleAll}
            disabled={tracks.length === 0}
            className="h-10 sm:h-11 px-4 rounded-full flex items-center gap-2 glass-button text-xs sm:text-sm font-bold text-white/85 hover:text-white transition-all cursor-pointer active:scale-95 disabled:opacity-40 flex-shrink-0"
            title="Shuffle"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
            </svg>
            <span>Shuffle</span>
          </button>

          {/* 1-Click Batch Playlist Download to Offline Vault */}
          <button
            type="button"
            onClick={handleDownloadAll}
            disabled={tracks.length === 0 || isCurrentDownloading}
            className={`h-10 sm:h-11 px-4 rounded-full text-xs font-bold transition-all flex items-center gap-2 cursor-pointer flex-shrink-0 ${
              isCurrentDownloading
                ? 'glass-button text-cyan-200 shadow-[0_0_16px_rgba(6,182,212,0.3)]'
                : isAllOffline
                ? 'glass-button-emerald text-emerald-200'
                : 'glass-button text-white/85 hover:text-white'
            }`}
            title={
              isAllOffline
                ? 'All songs downloaded in Offline Audio Vault'
                : 'Download entire playlist with 1 click for zero-latency offline playback'
            }
          >
            {isCurrentDownloading && activeDownloadJob ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-cyan-300 border-t-transparent rounded-full animate-spin flex-shrink-0" />
                <span>
                  Downloading {activeDownloadJob.completed}/{activeDownloadJob.total} (
                  {Math.round(
                    (activeDownloadJob.completed / Math.max(1, activeDownloadJob.total)) * 100
                  )}
                  %)
                </span>
              </>
            ) : isAllOffline ? (
              <>
                <svg
                  className="w-4 h-4 text-emerald-300 flex-shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                <span>
                  <span className="hidden sm:inline">Offline Ready </span>({offlineCount})
                </span>
              </>
            ) : (
              <>
                <svg
                  className="w-4 h-4 text-cyan-300 flex-shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                  />
                </svg>
                <span>
                  <span className="hidden sm:inline">Download All </span>({Math.max(0, tracks.length - offlineCount)})
                </span>
              </>
            )}
          </button>

          {/* Toggle Pin to Top Button */}
          {!isSmartId && (
            <button
              type="button"
              onClick={() => togglePin(playlist.id)}
              className={`h-10 sm:h-11 px-3.5 rounded-full flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer flex-shrink-0 ${
                playlist.isPinned
                  ? 'glass-button-primary text-amber-200'
                  : 'glass-button text-white/75 hover:text-white'
              }`}
              title={playlist.isPinned ? 'Unpin from top' : 'Pin to top of library'}
            >
              <span>📌</span>
              <span className="hidden md:inline">{playlist.isPinned ? 'Pinned' : 'Pin'}</span>
            </button>
          )}

          {smartMatch && (
            <button
              type="button"
              onClick={handleSaveSmartToLibrary}
              className="h-10 sm:h-11 px-4 rounded-full text-xs font-black glass-button-primary text-white flex items-center gap-1.5 cursor-pointer flex-shrink-0 hover:scale-105 active:scale-95 transition-all shadow-lg"
              title="Duplicate this dynamic mix into your permanent playlists"
            >
              <span>+ Save to Library</span>
            </button>
          )}

          <div className="flex-grow" />

        {/* Unified More Options (•••) Dropdown */}
        <div ref={optionsMenuRef} className="relative z-40 flex-shrink-0">
          <button
            onClick={() => setShowOptionsMenu((v) => !v)}
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center glass-button text-white/75 hover:text-white transition-all cursor-pointer active:scale-90"
            title="More options"
          >
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
              <circle cx="12" cy="5" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="12" cy="19" r="2" />
            </svg>
          </button>

          <AnimatePresence>
            {showOptionsMenu && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.94, filter: 'blur(10px)' }}
                animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -4, scale: 0.96, filter: 'blur(8px)' }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="absolute right-0 top-12 z-50 w-72 rounded-2xl bg-[#0b0d18]/92 backdrop-blur-3xl backdrop-saturate-200 border border-white/15 p-2 shadow-[0_24px_64px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.22)] space-y-0.5 text-xs"
                onClick={() => setShowOptionsMenu(false)}
              >
                {/* Live Sync Management in Menu (User playlists only) */}
                {!isSmartId && (
                  playlist.sourceUrl ? (
                    <>
                      <button
                        type="button"
                        onClick={handleManualSync}
                        disabled={isSyncing}
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/[0.09] text-emerald-300 flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <span className="w-7 h-7 rounded-xl bg-emerald-500/15 ring-1 ring-emerald-400/25 flex items-center justify-center flex-shrink-0">
                          <svg className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h5M20 20v-5h-5" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M20.49 9A9 9 0 005.64 5.64L4 9m16 6l-1.64 3.36A9 9 0 013.51 15" />
                          </svg>
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold">{isSyncing ? 'Syncing Now...' : 'Sync Live Now'}</div>
                          <div className="text-[10px] text-emerald-300/65">Pull updates from source</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updatePlaylist(playlist.id, {
                            syncStrategy: playlist.syncStrategy === 'mirror' ? 'append' : 'mirror'
                          })
                        }
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/[0.09] text-white/90 hover:text-white flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <span className="w-7 h-7 rounded-xl bg-cyan-500/15 ring-1 ring-cyan-400/25 flex items-center justify-center text-cyan-300 flex-shrink-0">
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M17 1l4 4-4 4M3 11V9a4 4 0 014-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 01-4 4H3" />
                          </svg>
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold">
                            Mode: {playlist.syncStrategy === 'mirror' ? 'Exact Mirror' : 'Auto-Append'}
                          </div>
                          <div className="text-[10px] text-white/50">
                            {playlist.syncStrategy === 'mirror'
                              ? 'Removes songs not in source'
                              : 'Preserves local, only appends'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updatePlaylist(playlist.id, {
                            isLiveSync: !playlist.isLiveSync
                          })
                        }
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/[0.09] text-white/90 hover:text-white flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <span className={`w-7 h-7 rounded-xl ring-1 flex items-center justify-center flex-shrink-0 ${playlist.isLiveSync ? 'bg-emerald-500/15 ring-emerald-400/25' : 'bg-white/[0.06] ring-white/12'}`}>
                          <span className={`w-2 h-2 rounded-full ${playlist.isLiveSync ? 'bg-emerald-400 animate-pulse' : 'bg-white/40'}`} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold">
                            Auto-Sync: {playlist.isLiveSync ? 'Enabled' : 'Paused'}
                          </div>
                          <div className="text-[10px] text-white/50">Auto-checks on playlist open</div>
                        </div>
                      </button>

                      <div className="h-[1px] bg-white/10 my-1" />
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowAttachSource(true)}
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/[0.09] text-emerald-300 flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <span className="w-7 h-7 rounded-xl bg-emerald-500/15 ring-1 ring-emerald-400/25 flex items-center justify-center flex-shrink-0">
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" />
                          </svg>
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold">Connect Live Sync URL</div>
                          <div className="text-[10px] text-emerald-300/65">Link Spotify or YouTube playlist</div>
                        </div>
                      </button>
                      <div className="h-[1px] bg-white/10 my-1" />
                    </>
                  )
                )}

                {!isSmartId && (
                  <button
                    type="button"
                    onClick={() => setIsEditModalOpen(true)}
                    className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/[0.09] text-white/90 hover:text-white flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <span className="w-7 h-7 rounded-xl bg-white/[0.06] ring-1 ring-white/12 flex items-center justify-center text-white/80 flex-shrink-0">
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                      </svg>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold">Edit Details</div>
                      <div className="text-[10px] text-white/50">Change title & description</div>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => exportToM3U8(playlist)}
                  className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/[0.09] text-white/90 hover:text-white flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <span className="w-7 h-7 rounded-xl bg-indigo-500/15 ring-1 ring-indigo-400/25 flex items-center justify-center text-indigo-300 flex-shrink-0">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 18V5l12-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zm12-2a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">M3U8 Playlist (.m3u8)</div>
                    <div className="text-[10px] text-white/50">For Apple, VLC & players</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => exportToJSON(playlist)}
                  className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/[0.09] text-white/90 hover:text-white flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <span className="w-7 h-7 rounded-xl bg-purple-500/15 ring-1 ring-purple-400/25 flex items-center justify-center text-purple-300 flex-shrink-0">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 8v10a2 2 0 01-2 2H5a2 2 0 01-2-2V8m18 0l-2-4H5L3 8m18 0H3m9 4v5m0 0l-2.5-2.5M12 17l2.5-2.5" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">WaveCraft JSON (.json)</div>
                    <div className="text-[10px] text-white/50">Full backup with metadata</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleCopyTrackList}
                  className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-white/[0.09] text-white/90 hover:text-white flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <span className="w-7 h-7 rounded-xl bg-white/[0.06] ring-1 ring-white/12 flex items-center justify-center text-white/80 flex-shrink-0">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <rect x="9" y="9" width="13" height="13" rx="2" />
                      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">
                      {copyFeedback ? 'Copied to Clipboard!' : 'Copy Track List'}
                    </div>
                    <div className="text-[10px] text-white/50">Plain text song names</div>
                  </div>
                </button>

                {!isSmartId && (
                  <>
                    <div className="h-[1px] bg-white/10 my-1" />

                    <button
                      type="button"
                      onClick={handleDelete}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-rose-500/20 text-rose-300 flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <span className="w-7 h-7 rounded-xl bg-rose-500/15 ring-1 ring-rose-400/25 flex items-center justify-center text-rose-300 flex-shrink-0">
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                          <polyline points="3 6 5 6 21 6" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                        </svg>
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold">Delete Playlist</div>
                        <div className="text-[10px] text-rose-300/65">Remove from library</div>
                      </div>
                    </button>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        </div>
      </div>

      {/* Sync Status Banner Feedback */}
      {syncResultBanner && (
        <div className="relative z-10 mb-3 px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center justify-between shadow-sm animate-in fade-in duration-200">
          <span>{syncResultBanner}</span>
          <button
            onClick={() => setSyncResultBanner('')}
            className="text-emerald-300/70 hover:text-white ml-2 cursor-pointer font-bold text-sm"
          >
            ×
          </button>
        </div>
      )}

      {/* Syncing Progress Bar */}
      {isSyncing && (
        <div className="relative z-10 mb-3 space-y-1">
          <div className="flex justify-between text-[11px] font-bold text-emerald-300">
            <span>{syncStatusText || 'Synchronizing with source...'}</span>
            <span className="tabular-nums">{syncProgressPct}%</span>
          </div>
          <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-300"
              style={{ width: `${Math.max(10, syncProgressPct)}%` }}
            />
          </div>
        </div>
      )}

      {/* Connect Live Sync Modal Overlay */}
      {showAttachSource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200 cursor-pointer"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAttachSource(false);
          }}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-[#12131e] border border-white/10 p-6 shadow-2xl space-y-4 cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <span>🔗</span> Connect Live Sync URL
              </h3>
              <button
                onClick={() => setShowAttachSource(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
              >
                ×
              </button>
            </div>
            <p className="text-xs text-white/60">
              Paste a Spotify or YouTube playlist URL. WaveCraft will keep this playlist automatically synchronized whenever the source updates.
            </p>
            <form onSubmit={handleAttachLiveSource} className="space-y-3">
              <input
                type="url"
                required
                value={attachUrlInput}
                onChange={(e) => setAttachUrlInput(e.target.value)}
                placeholder="https://open.spotify.com/playlist/... or YouTube playlist URL"
                className="w-full bg-white/[0.06] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-white/40 outline-none focus:border-[var(--color-accent)]"
              />
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAttachSource(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white/70 hover:text-white hover:bg-white/[0.08] transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[var(--color-accent)] text-white hover:brightness-110 active:scale-95 transition-all cursor-pointer shadow-md"
                >
                  Connect & Sync Now
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Desktop Tracklist Column Headers */}
      {tracks.length > 0 && (
        <div className="relative z-10 hidden sm:flex items-center px-3 sm:px-4 py-2 border-b border-white/[0.08] text-[11px] font-black uppercase tracking-wider text-white/40 mb-2">
          <span className="w-7 text-center">#</span>
          <span className="flex-1 ml-3">Title, Artist &amp; Album</span>
          <span className="w-28 text-right pr-11">Duration</span>
        </div>
      )}

      {/* Tracks */}
      <LayoutGroup id="playlist-track-list">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-1.5">
          {tracks.length === 0 ? (
            <div className="text-center py-12 text-white/50 border-0 bg-white/[0.03] rounded-2xl">
              <p className="text-lg">This playlist is empty.</p>
              <p className="text-sm mt-1">
                {isSmartId
                  ? 'Play or like more songs to populate this dynamic mix.'
                  : 'Search for songs and add them here.'}
              </p>
              <GlassButton className="mt-4" onClick={() => navigate('/search')}>
                Search Songs
              </GlassButton>
            </div>
          ) : (
            tracks.map((track, index) => (
              <TrackRow
                key={track?.id ? `${track.id}-${index}` : `track-${index}`}
                track={track}
                tracks={tracks}
                index={index + 1}
                onPlay={handlePlayTrack}
                onRemove={isSmartId ? undefined : handleRemoveTrack}
              />
            ))
          )}
        </motion.div>
      </LayoutGroup>

      {!isSmartId && (
        <>
          <CreatePlaylist
            isOpen={isEditModalOpen}
            onClose={() => setIsEditModalOpen(false)}
            editPlaylist={playlist}
          />

          {/* Custom Liquid Glass Playlist Deletion Confirmation Modal */}
          <GlassModal
            isOpen={showDeleteConfirm}
            onClose={() => setShowDeleteConfirm(false)}
            title="Delete Playlist"
            size="sm"
          >
            <div className="space-y-4">
              <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                Are you sure you want to delete playlist{' '}
                <span className="font-bold text-white">"{playlist?.name}"</span>?
              </p>
              <div className="p-3 rounded-xl bg-white/[0.04] border-0 text-[11px] text-white/60">
                This action cannot be undone. Saved songs will remain in your general library and liked songs.
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <GlassButton size="sm" onClick={() => setShowDeleteConfirm(false)}>
                  Cancel
                </GlassButton>
                <button
                  type="button"
                  onClick={confirmDeletePlaylist}
                  className="px-4 py-2 rounded-xl bg-rose-500/80 hover:bg-rose-500 text-white font-bold text-xs transition-all cursor-pointer shadow-lg shadow-rose-500/25 active:scale-95"
                >
                  Delete Playlist
                </button>
              </div>
            </div>
          </GlassModal>
        </>
      )}
    </div>
  );
}
