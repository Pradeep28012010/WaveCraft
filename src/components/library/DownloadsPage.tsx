import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, LayoutGroup } from 'framer-motion';
import {
  useOfflineVault,
  getOfflineDetailedStorageBreakdown,
  type DetailedStorageBreakdown
} from '../../services/offlineVault';
import { usePlayerStore } from '../../stores/playerStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { useLibraryStore } from '../../stores/libraryStore';
import { useDownloadStore } from '../../stores/downloadStore';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import { importLocalAudioFiles, computeBitrateBreakdown } from '../../services/localAudio';
import GlassCard from '../ui/GlassCard';
import GlassButton from '../ui/GlassButton';
import GlassSelect from '../ui/GlassSelect';
import GlassModal from '../ui/GlassModal';
import { LiquidGlassToggle } from '../ui/LiquidGlassToggle';
import TrackRow from '../ui/TrackRow';
import { formatTime } from '../../utils/formatTime';

type FilterTab = 'all' | 'manual' | 'auto-cache';
type SortOption = 'recent' | 'title' | 'artist' | 'size';

export default function DownloadsPage() {
  const navigate = useNavigate();
  const {
    offlineTracks,
    clearAllOfflineTracks,
    clearAutoCacheOnly
  } = useOfflineVault();
  const playTrack = usePlayerStore((s) => s.playTrack);
  const setQueue = usePlayerStore((s) => s.setQueue);
  const likedSongs = useLibraryStore((s) => s.likedSongs);
  const startBatchDownload = useDownloadStore((s) => s.startBatchDownload);

  // Settings
  const offlineModeOnly = useSettingsStore((s) => s.offlineModeOnly ?? false);
  const toggleOfflineModeOnly = useSettingsStore((s) => s.toggleOfflineModeOnly);
  const autoCachePlayingTracks = useSettingsStore((s) => s.autoCachePlayingTracks ?? true);
  const toggleAutoCachePlayingTracks = useSettingsStore((s) => s.toggleAutoCachePlayingTracks);
  const maxCacheSizeMb = useSettingsStore((s) => s.maxCacheSizeMb ?? 1024);
  const setMaxCacheSizeMb = useSettingsStore((s) => s.setMaxCacheSizeMb);

  // Local UI State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [searchQuery, setSearchQuery] = useState('');
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showClearCacheConfirm, setShowClearCacheConfirm] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string, durationMs = 3500) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage('');
      toastTimerRef.current = null;
    }, durationMs);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const bitrateBreakdown = useMemo(() => computeBitrateBreakdown(offlineTracks), [offlineTracks]);
  const unCachedLiked = useMemo(() => {
    const offlineSet = new Set(offlineTracks.map((ot) => ot.id));
    return likedSongs.filter((t) => !offlineSet.has(t.id));
  }, [likedSongs, offlineTracks]);

  const [storageBreakdown, setStorageBreakdown] = useState<DetailedStorageBreakdown>({
    totalUsedBytes: 0,
    manualBytes: 0,
    autoCacheBytes: 0,
    quotaBytes: 0,
    availableBytes: 0,
    manualFormatted: '0 MB',
    autoCacheFormatted: '0 MB',
    totalFormatted: '0 MB',
    quotaFormatted: 'Calculating...',
    availableFormatted: 'Calculating...',
    percentUsed: 0,
    manualCount: 0,
    autoCacheCount: 0,
    totalCount: 0
  });

  const refreshStorage = () => {
    getOfflineDetailedStorageBreakdown().then((info) => {
      setStorageBreakdown(info);
    });
  };

  const processFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    triggerAndroidHaptic('medium');
    setIsImporting(true);
    setImportStatus(`Analyzing and importing ${files.length} audio file${files.length === 1 ? '' : 's'}...`);
    try {
      const res = await importLocalAudioFiles(files);
      refreshStorage();
      if (res.imported.length > 0) {
        showToast(`✓ Imported ${res.imported.length} song${res.imported.length === 1 ? '' : 's'} to Offline Vault!`, 4500);
      }
    } finally {
      setIsImporting(false);
      setImportStatus('');
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handleDownloadLikedSongs = async () => {
    if (unCachedLiked.length === 0) {
      showToast('All liked songs are already stored in Offline Vault!', 3000);
      return;
    }
    triggerAndroidHaptic('medium');
    await startBatchDownload('liked_songs', 'Liked Songs', unCachedLiked);
  };

  useEffect(() => {
    refreshStorage();
  }, [offlineTracks.length]);

  // Tab filtering
  const tabFilteredTracks = useMemo(() => {
    if (activeTab === 'manual') {
      return offlineTracks.filter((t) => t.offlineSource !== 'auto-cache');
    }
    if (activeTab === 'auto-cache') {
      return offlineTracks.filter((t) => t.offlineSource === 'auto-cache');
    }
    return offlineTracks;
  }, [offlineTracks, activeTab]);

  // Search filtering
  const searchedTracks = useMemo(() => {
    if (!searchQuery.trim()) return tabFilteredTracks;
    const q = searchQuery.toLowerCase().trim();
    return tabFilteredTracks.filter(
      (t) =>
        (t.title || '').toLowerCase().includes(q) ||
        (t.artist || '').toLowerCase().includes(q) ||
        (t.album && t.album.toLowerCase().includes(q))
    );
  }, [tabFilteredTracks, searchQuery]);

  // Sorting
  const sortedTracks = useMemo(() => {
    const list = [...searchedTracks];
    switch (sortBy) {
      case 'title':
        return list.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
      case 'artist':
        return list.sort((a, b) => (a.artist || '').localeCompare(b.artist || ''));
      case 'size':
        return list.sort((a, b) => (b.fileSizeBytes || 0) - (a.fileSizeBytes || 0));
      case 'recent':
      default:
        return list.sort((a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0));
    }
  }, [searchedTracks, sortBy]);

  const totalDuration = useMemo(() => {
    return sortedTracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  }, [sortedTracks]);

  const handlePlayAll = (shuffle = false) => {
    if (sortedTracks.length === 0) return;
    let list = [...sortedTracks];
    if (shuffle) {
      list = list.sort(() => Math.random() - 0.5);
    }
    setQueue(list);
    playTrack(list[0], list, 0);
  };

  const handleConfirmClearAll = async () => {
    setIsClearing(true);
    try {
      await clearAllOfflineTracks();
      setShowClearConfirm(false);
      refreshStorage();
    } finally {
      setIsClearing(false);
    }
  };

  const handleConfirmClearAutoCache = async () => {
    setIsClearing(true);
    try {
      await clearAutoCacheOnly();
      setShowClearCacheConfirm(false);
      refreshStorage();
    } finally {
      setIsClearing(false);
    }
  };

  const handleExportCatalog = () => {
    if (offlineTracks.length === 0) return;
    const catalog = {
      app: 'WaveCraft Offline Audio Vault',
      exportedAt: new Date().toISOString(),
      trackCount: offlineTracks.length,
      tracks: offlineTracks.map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        duration: t.duration,
        youtubeId: t.youtubeId,
        quality: t.quality,
        fileSizeBytes: t.fileSizeBytes,
        offlineSource: t.offlineSource || 'manual',
        downloadedAt: t.downloadedAt
      }))
    };
    const blob = new Blob([JSON.stringify(catalog, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `WaveCraft_Offline_Catalog_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="pb-44 sm:pb-28 pt-2 text-white min-h-screen">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.flac,.wav,.m4a,.aac,.ogg,.opus,.webm"
        multiple
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Editorial Liquid Glass Header + Single-Row Action Capsule */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 mb-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap mb-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300/85">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Local Device Vault
            </span>
            <span className="text-white/25">•</span>
            <button
              type="button"
              onClick={() => toggleOfflineModeOnly()}
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5 ${
                offlineModeOnly
                  ? 'bg-emerald-500/25 border border-emerald-400/45 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                  : 'bg-white/[0.07] border border-white/15 text-white/65 hover:text-white'
              }`}
              title={
                offlineModeOnly
                  ? 'Offline Playback Only is active'
                  : 'Click to enforce Offline Playback Only'
              }
            >
              <span className={`w-1.5 h-1.5 rounded-full ${offlineModeOnly ? 'bg-emerald-400' : 'bg-white/40'}`} />
              <span>{offlineModeOnly ? 'Offline Only' : 'Online + Vault'}</span>
            </button>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black tracking-[-0.03em] leading-tight text-white">
            Offline Audio Vault
          </h1>
          <p className="text-xs sm:text-sm text-white/55 mt-1 font-medium">
            On-device IndexedDB audio blobs • zero internet required, 0ms buffer delay
          </p>
        </div>

        {/* Single-Row Action Capsule */}
        <div
          className="flex items-center gap-1.5 p-1.5 rounded-full liquid-glass ring-1 ring-white/10 overflow-x-auto no-scrollbar max-w-full flex-shrink-0 self-start xl:self-auto"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          <button
            type="button"
            onClick={() => navigate('/library')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold bg-white/[0.08] hover:bg-white/[0.16] ring-1 ring-white/15 text-white/85 hover:text-white cursor-pointer whitespace-nowrap flex-shrink-0 transition-all active:scale-95"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            <span>Library</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerAndroidHaptic('light');
              fileInputRef.current?.click();
            }}
            disabled={isImporting}
            className="px-3 py-1.5 rounded-full text-xs font-bold glass-button text-white/90 hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50 flex-shrink-0"
            title="Import local MP3, FLAC, WAV, M4A files"
          >
            <span>📁</span>
            <span>Import</span>
          </button>

          {unCachedLiked.length > 0 && (
            <button
              type="button"
              onClick={handleDownloadLikedSongs}
              className="px-3 py-1.5 rounded-full text-xs font-bold glass-button text-rose-300 hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap flex-shrink-0"
              title="Download un-cached liked songs to vault"
            >
              <span>❤️</span>
              <span>Cache Liked ({unCachedLiked.length})</span>
            </button>
          )}

          {offlineTracks.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => handlePlayAll(false)}
                className="px-3.5 py-1.5 rounded-full text-xs font-black glass-button-primary text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap flex-shrink-0 shadow-md"
              >
                <span>▶ Play ({sortedTracks.length})</span>
              </button>
              <button
                type="button"
                onClick={() => handlePlayAll(true)}
                className="px-3 py-1.5 rounded-full text-xs font-bold glass-button text-white/85 hover:text-white cursor-pointer whitespace-nowrap flex-shrink-0"
              >
                🔀 Shuffle
              </button>
              <button
                type="button"
                onClick={handleExportCatalog}
                className="w-8 h-8 rounded-full glass-button text-white/80 hover:text-white text-xs flex items-center justify-center cursor-pointer flex-shrink-0"
                title="Export offline catalog JSON"
                aria-label="Export offline catalog"
              >
                📋
              </button>
              <button
                type="button"
                onClick={() => setShowClearConfirm(true)}
                className="px-3 py-1.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-bold transition cursor-pointer whitespace-nowrap flex-shrink-0"
                title="Free up device storage"
              >
                Purge
              </button>
            </>
          )}
        </div>
      </div>

      {/* Toast Notifications */}
      {toastMessage && (
        <div className="fixed top-20 right-6 z-50 px-4 py-2.5 rounded-2xl bg-emerald-500/90 text-white text-xs font-black shadow-2xl backdrop-blur-md flex items-center gap-2">
          <span>{toastMessage}</span>
        </div>
      )}
      {importStatus && (
        <div className="fixed top-20 right-6 z-50 px-4 py-2.5 rounded-2xl bg-cyan-600/95 text-white text-xs font-black shadow-2xl backdrop-blur-md flex items-center gap-2 animate-pulse">
          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
          <span>{importStatus}</span>
        </div>
      )}

      {/* Bento Storage Telemetry + Drag-and-Drop Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mb-6 items-stretch">
        {/* Left: Storage, Bitrate & Auto-Cache Telemetry (7 cols) */}
        <div className="lg:col-span-7 rounded-3xl liquid-glass ring-1 ring-white/10 p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-black text-white/45 uppercase tracking-[0.16em]">
                Device Storage & Bitrate
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl sm:text-3xl font-black text-white tabular-nums">
                  {storageBreakdown.totalFormatted}
                </span>
                <span className="text-xs text-white/50">
                  of {storageBreakdown.quotaFormatted}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-purple-200">
                <span className="w-2 h-2 rounded-full bg-purple-400" />
                Lossless ({bitrateBreakdown.losslessFormatted})
              </span>
              <span className="inline-flex items-center gap-1.5 text-cyan-200">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                320k ({bitrateBreakdown.studio320Formatted})
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Standard ({bitrateBreakdown.standardFormatted})
              </span>
            </div>
          </div>

          {/* Stacked Bitrate Progress Bar */}
          <div>
            <div className="w-full h-3 rounded-full bg-white/[0.08] overflow-hidden flex p-0.5 shadow-inner">
              <div
                style={{
                  width: `${bitrateBreakdown.totalBytes > 0 ? (bitrateBreakdown.losslessBytes / bitrateBreakdown.totalBytes) * 100 : 0}%`
                }}
                className="h-full bg-gradient-to-r from-purple-500 to-indigo-500 rounded-l-full transition-all duration-500"
              />
              <div
                style={{
                  width: `${bitrateBreakdown.totalBytes > 0 ? (bitrateBreakdown.studio320Bytes / bitrateBreakdown.totalBytes) * 100 : 0}%`
                }}
                className="h-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all duration-500"
              />
              <div
                style={{
                  width: `${bitrateBreakdown.totalBytes > 0 ? (bitrateBreakdown.standardBytes / bitrateBreakdown.totalBytes) * 100 : 0}%`
                }}
                className="h-full bg-emerald-400 rounded-r-full transition-all duration-500"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-3 text-xs">
              <div className="px-3 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
                <p className="text-[10px] text-white/45 font-bold uppercase">Lossless</p>
                <p className="text-sm font-black text-purple-300 mt-0.5 tabular-nums">
                  {bitrateBreakdown.losslessCount}
                </p>
              </div>
              <div className="px-3 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
                <p className="text-[10px] text-white/45 font-bold uppercase">320k Studio</p>
                <p className="text-sm font-black text-cyan-300 mt-0.5 tabular-nums">
                  {bitrateBreakdown.studio320Count}
                </p>
              </div>
              <div className="px-3 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
                <p className="text-[10px] text-white/45 font-bold uppercase">Standard HD</p>
                <p className="text-sm font-black text-emerald-300 mt-0.5 tabular-nums">
                  {bitrateBreakdown.standardCount}
                </p>
              </div>
              <div className="px-3 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
                <p className="text-[10px] text-white/45 font-bold uppercase">Total Time</p>
                <p className="text-sm font-black text-white mt-0.5 tabular-nums">
                  {formatTime(totalDuration)}
                </p>
              </div>
            </div>
          </div>

          {/* Integrated Smart Auto-Cache Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
            <div className="flex items-center gap-2.5">
              <span className="text-base">⚡</span>
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <span>Smart Auto-Cache</span>
                  <LiquidGlassToggle
                    checked={autoCachePlayingTracks}
                    onChange={() => toggleAutoCachePlayingTracks()}
                    activeColor="cyan"
                    size="sm"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <GlassSelect
                size="sm"
                prefix="Quota:"
                value={maxCacheSizeMb}
                onChange={(val) => setMaxCacheSizeMb(Number(val))}
                options={[
                  { value: 500, label: '500 MB' },
                  { value: 1024, label: '1 GB' },
                  { value: 2048, label: '2 GB' },
                  { value: 5120, label: '5 GB' },
                  { value: 0, label: 'Unlimited' }
                ]}
              />
              {storageBreakdown.autoCacheCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowClearCacheConfirm(true)}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-[11px] font-bold text-white/85 transition cursor-pointer"
                  title="Clear temporary auto-cache while keeping saved playlists and liked songs"
                >
                  Clear Cache ({storageBreakdown.autoCacheFormatted})
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Local Audio File Dropzone (5 cols) */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`lg:col-span-5 relative overflow-hidden rounded-3xl p-5 border-2 border-dashed transition-all duration-300 cursor-pointer text-center flex flex-col items-center justify-center gap-3 group ${
            isDraggingOver
              ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 scale-[1.01] shadow-[0_0_32px_rgba(250,45,72,0.3)]'
              : 'liquid-glass border-white/15 hover:border-white/35 hover:bg-white/[0.05]'
          }`}
        >
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500/25 via-cyan-500/20 to-indigo-500/25 ring-1 ring-white/15 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
            {isDraggingOver ? '📥' : '🎵'}
          </div>
          <div>
            <h3 className="text-sm font-black text-white">
              {isDraggingOver ? 'Drop Audio Files to Import' : 'Drop Local Songs Here'}
            </h3>
            <p className="text-xs text-white/55 mt-1 max-w-xs mx-auto leading-relaxed">
              Click or drag MP3, FLAC, WAV, or M4A files to store permanently with full EQ & 3D Spatial DSP.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 text-[10px] font-bold">
              FLAC / WAV
            </span>
            <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 text-[10px] font-bold">
              320k AAC / MP3
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 text-[10px] font-bold">
              Offline Ready
            </span>
          </div>
        </div>
      </div>

      {/* Unified Tabs, Search & Sort Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-6 p-2.5 rounded-2xl liquid-glass ring-1 ring-white/10">
        {/* Category Tabs with Liquid Glass Sliding Pill */}
        <div
          className="flex items-center gap-1 bg-white/[0.05] p-1 rounded-xl overflow-x-auto no-scrollbar relative"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {[
            { id: 'all' as const, label: `All (${offlineTracks.length})` },
            { id: 'manual' as const, label: `Saved (${storageBreakdown.manualCount})` },
            { id: 'auto-cache' as const, label: `Smart Cache (${storageBreakdown.autoCacheCount})` }
          ].map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="relative px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap select-none"
              >
                {isSelected && (
                  <motion.div
                    layoutId="downloads-filter-liquid-pill"
                    layout="position"
                    initial={false}
                    transition={{ type: 'spring', stiffness: 450, damping: 34, mass: 0.5 }}
                    className="absolute inset-0 rounded-lg liquid-sliding-pill -z-0 pointer-events-none"
                  />
                )}
                <span
                  className={`relative z-10 transition-colors duration-150 ${
                    isSelected
                      ? 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Sort & Search Controls */}
        <div className="flex items-center gap-2.5 flex-1 md:flex-initial">
          <div className="relative flex-1 md:w-64">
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
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search offline tracks..."
              className="w-full px-3.5 py-1.5 pl-9 rounded-xl bg-white/[0.06] border border-white/[0.08] focus:border-emerald-400/50 text-white placeholder-white/40 text-xs outline-none transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <GlassSelect
            size="sm"
            prefix="Sort:"
            value={sortBy}
            onChange={(val) => setSortBy(val as SortOption)}
            options={[
              { value: 'recent', label: 'Recently Saved' },
              { value: 'title', label: 'Title (A-Z)' },
              { value: 'artist', label: 'Artist' },
              { value: 'size', label: 'File Size' }
            ]}
          />
        </div>
      </div>

      {/* Main Track List or Empty State */}
      {offlineTracks.length === 0 ? (
        <GlassCard variant="liquid" padding="lg" className="text-center py-16 rounded-3xl ring-1 ring-white/10">
          <div className="w-20 h-20 rounded-3xl bg-emerald-500/15 flex items-center justify-center mx-auto mb-5 text-4xl shadow-xl">
            ⚡
          </div>
          <h2 className="text-2xl font-black text-white mb-2">No Offline Tracks Yet</h2>
          <p className="text-sm text-white/60 max-w-md mx-auto mb-6 leading-relaxed">
            Download entire playlists with 1 tap or let Smart Auto-Cache save your favorite songs in the background. Keep your music playing seamlessly with zero internet connection.
          </p>
          <div className="flex justify-center gap-3">
            <GlassButton variant="primary" onClick={() => navigate('/')}>
              Explore Music
            </GlassButton>
            <GlassButton onClick={() => navigate('/library')}>
              Go to Playlists
            </GlassButton>
          </div>
        </GlassCard>
      ) : sortedTracks.length === 0 ? (
        <div className="text-center py-16 text-white/50 text-sm">
          No downloaded tracks match &ldquo;{searchQuery}&rdquo; in this tab.
        </div>
      ) : (
        <LayoutGroup id="downloads-track-list">
          <div className="space-y-1.5">
            {sortedTracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                tracks={sortedTracks}
                index={idx + 1}
              />
            ))}
          </div>
        </LayoutGroup>
      )}

      {/* Clear Storage Confirmation Modal */}
      <GlassModal
        isOpen={showClearConfirm}
        onClose={() => !isClearing && setShowClearConfirm(false)}
        title="Purge Offline Audio Vault?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-white/75 leading-relaxed">
            This will delete all {offlineTracks.length} downloaded audio files from your device storage ({storageBreakdown.totalFormatted}). Your liked songs, playlists, and listening history will NOT be deleted.
          </p>
          <div className="flex gap-2.5 justify-end pt-1">
            <GlassButton size="sm" onClick={() => setShowClearConfirm(false)} disabled={isClearing}>
              Cancel
            </GlassButton>
            <button
              type="button"
              onClick={handleConfirmClearAll}
              disabled={isClearing}
              className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
            >
              {isClearing ? 'Purging...' : 'Delete All Audio'}
            </button>
          </div>
        </div>
      </GlassModal>

      {/* Clear Auto-Cache Confirmation Modal */}
      <GlassModal
        isOpen={showClearCacheConfirm}
        onClose={() => !isClearing && setShowClearCacheConfirm(false)}
        title="Clear Smart Auto-Cache?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-white/75 leading-relaxed">
            This will remove {storageBreakdown.autoCacheCount} temporarily auto-cached songs ({storageBreakdown.autoCacheFormatted}). All your explicitly downloaded playlists and liked songs will be 100% preserved.
          </p>
          <div className="flex gap-2.5 justify-end pt-1">
            <GlassButton size="sm" onClick={() => setShowClearCacheConfirm(false)} disabled={isClearing}>
              Cancel
            </GlassButton>
            <button
              type="button"
              onClick={handleConfirmClearAutoCache}
              disabled={isClearing}
              className="px-4 py-2 rounded-full bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
            >
              {isClearing ? 'Clearing...' : 'Clear Auto-Cache'}
            </button>
          </div>
        </div>
      </GlassModal>
    </div>
  );
}
