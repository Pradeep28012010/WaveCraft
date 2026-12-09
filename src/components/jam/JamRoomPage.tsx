import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useJamStore, getJamInviteUrl } from '../../stores/jamStore';
import { usePlayerStore } from '../../stores/playerStore';
import { jamSyncEngine, type JamSyncTelemetry } from '../../services/jamSyncEngine';
import { searchTracks } from '../../services/youtube';
import { DEFAULT_THUMBNAIL } from '../../utils/constants';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import { useOverlayEscape } from '../ui/dialogStack';
import type { Track } from '../../types';

const QUICK_REACTIONS = ['🔥', '❤️', '🎧', '✨', '🚀'];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function JamRoomPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const roomCode = useJamStore((s) => s.roomCode);
  const isHost = useJamStore((s) => s.isHost);
  const userName = useJamStore((s) => s.userName);
  const hostName = useJamStore((s) => s.hostName);
  const members = useJamStore((s) => s.members);
  const reactions = useJamStore((s) => s.reactions);
  const messages = useJamStore((s) => s.messages);
  const isJoining = useJamStore((s) => s.isJoining);
  const syncError = useJamStore((s) => s.syncError);
  const transportMode = useJamStore((s) => s.transportMode);

  const setUserName = useJamStore((s) => s.setUserName);
  const createRoom = useJamStore((s) => s.createRoom);
  const joinRoom = useJamStore((s) => s.joinRoom);
  const leaveRoom = useJamStore((s) => s.leaveRoom);
  const sendReaction = useJamStore((s) => s.sendReaction);
  const sendMessage = useJamStore((s) => s.sendMessage);
  const addTrackToJam = useJamStore((s) => s.addTrackToJam);
  const playTrackInJam = useJamStore((s) => s.playTrackInJam);
  const togglePlayInJam = useJamStore((s) => s.togglePlayInJam);
  const skipTrackInJam = useJamStore((s) => s.skipTrackInJam);
  const prevTrackInJam = useJamStore((s) => s.prevTrackInJam);
  const seekInJam = useJamStore((s) => s.seekInJam);
  const removeTrackFromJam = useJamStore((s) => s.removeTrackFromJam);
  const syncNow = useJamStore((s) => s.syncNow);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const currentTime = usePlayerStore((s) => s.currentTime);
  const duration = usePlayerStore((s) => s.duration);
  const queue = usePlayerStore((s) => s.queue);

  const [nameInput, setNameInput] = useState(userName);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [songQuery, setSongQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [addedTrackId, setAddedTrackId] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<JamSyncTelemetry>(() => jamSyncEngine.getTelemetry());

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const codeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useOverlayEscape(isChatOpen, () => setIsChatOpen(false));

  useEffect(() => {
    return jamSyncEngine.subscribeTelemetry(setTelemetry);
  }, []);

  // Auto-join from ?jam=CODE deep link
  useEffect(() => {
    const paramCode = searchParams.get('jam');
    if (paramCode && !roomCode) {
      setJoinCodeInput(paramCode.toUpperCase());
      joinRoom(paramCode);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, roomCode, joinRoom, setSearchParams]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (codeTimerRef.current) clearTimeout(codeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isChatOpen && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isChatOpen]);

  const handleCopyInvite = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(getJamInviteUrl(roomCode));
      setCopiedInvite(true);
      triggerAndroidHaptic('light');
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedInvite(false), 2200);
    } catch {}
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      triggerAndroidHaptic('light');
      if (codeTimerRef.current) clearTimeout(codeTimerRef.current);
      codeTimerRef.current = setTimeout(() => setCopiedCode(false), 1800);
    } catch {}
  };

  const handleSearchSongs = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = songQuery.trim();
    if (!q) return;
    setIsSearching(true);
    try {
      const results = await searchTracks(q);
      setSearchResults(results.slice(0, 8));
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean) return;
    setChatInput('');
    await sendMessage(clean);
  };

  // ==================== LOBBY VIEW ====================
  if (!roomCode) {
    return (
      <div className="max-w-xl mx-auto pt-6 sm:pt-10 pb-36 px-2 text-white">
        <div className="relative overflow-hidden rounded-[28px] bg-white/[0.045] backdrop-blur-3xl ring-1 ring-white/[0.12] p-6 sm:p-8 shadow-[0_24px_64px_rgba(0,0,0,0.48)] space-y-6">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
          <div
            className="pointer-events-none absolute -right-20 -top-20 w-72 h-72 rounded-full blur-3xl opacity-20"
            style={{ background: 'radial-gradient(circle, var(--color-accent), transparent 70%)' }}
          />

          <div className="relative z-10 space-y-2 text-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 ring-1 ring-emerald-400/25 text-emerald-300 text-[11px] font-bold tracking-wide uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Live Listening Party</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-[-0.03em]">WaveCraft Jam</h1>
            <p className="text-xs sm:text-sm text-white/60 max-w-md mx-auto leading-relaxed">
              Listen together in real time. Host controls playback while everyone queues tracks, reacts, and chats.
            </p>
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-center gap-2">
            <span className="px-3 py-1 rounded-full bg-white/[0.06] ring-1 ring-white/[0.08] text-[11px] font-semibold text-white/75">
              ⚡ WebRTC P2P Sync
            </span>
            <span className="px-3 py-1 rounded-full bg-white/[0.06] ring-1 ring-white/[0.08] text-[11px] font-semibold text-white/75">
              🎶 Shared Queue
            </span>
            <span className="px-3 py-1 rounded-full bg-white/[0.06] ring-1 ring-white/[0.08] text-[11px] font-semibold text-white/75">
              💬 Live Reactions & Chat
            </span>
          </div>

          {syncError && (
            <div className="relative z-10 p-3 rounded-2xl bg-rose-500/15 ring-1 ring-rose-500/30 text-xs font-semibold text-rose-200 text-center">
              {syncError}
            </div>
          )}

          <div className="relative z-10 space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-white/50">
              Your Display Name
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                setUserName(e.target.value);
              }}
              placeholder="Enter your name..."
              maxLength={24}
              className="w-full h-11 px-4 rounded-2xl bg-white/[0.06] ring-1 ring-white/[0.12] focus:ring-[var(--color-accent)]/60 text-sm text-white placeholder-white/35 focus:outline-none transition-all"
            />
          </div>

          <button
            type="button"
            disabled={isJoining}
            onClick={() => {
              triggerAndroidHaptic('medium');
              createRoom(nameInput);
            }}
            className="relative z-10 w-full h-12 rounded-full glass-button-primary ring-1 ring-white/25 text-sm font-bold text-white cursor-pointer shadow-[0_12px_32px_rgba(250,45,72,0.32)] hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-50"
          >
            {isJoining ? 'Starting Jam Studio...' : 'Start a Jam Session'}
          </button>

          <div className="relative z-10 flex items-center gap-3">
            <div className="h-px flex-1 bg-white/10" />
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">or join with code</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!joinCodeInput.trim()) return;
              triggerAndroidHaptic('medium');
              joinRoom(joinCodeInput, nameInput);
            }}
            className="relative z-10 flex items-center gap-2"
          >
            <input
              type="text"
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              placeholder="WAVE-XXXX"
              className="flex-1 h-11 px-4 rounded-2xl bg-white/[0.06] ring-1 ring-white/[0.12] focus:ring-white/30 text-sm font-mono uppercase tracking-wider text-white placeholder-white/35 focus:outline-none transition-all"
            />
            <button
              type="submit"
              disabled={isJoining || !joinCodeInput.trim()}
              className="h-11 px-6 rounded-full bg-white/[0.1] hover:bg-white/[0.18] ring-1 ring-white/[0.15] text-sm font-bold text-white cursor-pointer disabled:opacity-40 transition-all active:scale-95"
            >
              Join
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==================== ACTIVE JAM STUDIO ====================
  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const transportLabel =
    transportMode === 'webrtc-p2p'
      ? `WebRTC P2P${telemetry.rttMs > 0 ? ` • ${telemetry.rttMs}ms` : ''}`
      : transportMode === 'server-sse'
        ? 'Live SSE'
        : transportMode === 'broadcast'
          ? 'Local Tab Sync'
          : 'Live Relay';
  const recentReactions = reactions.slice(-6);

  return (
    <div className="max-w-6xl mx-auto pt-2 pb-36 px-1 space-y-5 text-white">
      {/* 1. Top Spatial Room Bar */}
      <div className="relative overflow-hidden rounded-[24px] bg-white/[0.045] backdrop-blur-3xl ring-1 ring-white/[0.12] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_16px_40px_rgba(0,0,0,0.35)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />

        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <button
            type="button"
            onClick={handleCopyCode}
            className="px-3 py-1 rounded-full bg-white/[0.09] hover:bg-white/[0.15] ring-1 ring-white/[0.14] font-mono text-xs font-black tracking-wider text-white cursor-pointer transition-all active:scale-95"
            title="Copy Room Code"
          >
            {copiedCode ? '✓ Copied' : roomCode}
          </button>

          <button
            type="button"
            onClick={handleCopyInvite}
            className="px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/[0.1] text-[11px] font-semibold text-white/85 hover:text-white cursor-pointer transition-all active:scale-95"
          >
            {copiedInvite ? '✓ Invite Copied' : 'Share Invite'}
          </button>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 ring-1 ring-emerald-400/20 text-emerald-300 text-[10px] font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{transportLabel}</span>
          </span>

          {!isHost && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] ring-1 ring-white/[0.08] text-[10px] font-mono text-white/65">
              Drift {Math.abs(telemetry.driftMs)}ms
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              triggerAndroidHaptic('light');
              setIsChatOpen(true);
            }}
            className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] ring-1 ring-white/[0.12] text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
          >
            <span>💬</span>
            <span>Chat</span>
            <span className="text-white/50">• {members.length}</span>
            {messages.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[var(--color-accent)] text-[10px] font-black leading-none">
                {messages.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              triggerAndroidHaptic('medium');
              leaveRoom();
            }}
            className="px-3.5 py-1.5 rounded-full bg-rose-500/15 hover:bg-rose-500/30 ring-1 ring-rose-400/25 text-rose-200 text-xs font-bold cursor-pointer transition-all active:scale-95"
          >
            {isHost ? 'End Jam' : 'Leave'}
          </button>
        </div>
      </div>

      {syncError && (
        <div className="px-4 py-2.5 rounded-2xl bg-amber-500/15 ring-1 ring-amber-400/25 text-xs font-medium text-amber-200 flex items-center justify-between gap-2">
          <span>{syncError}</span>
          <button
            type="button"
            onClick={syncNow}
            className="px-2.5 py-1 rounded-full bg-amber-400/20 hover:bg-amber-400/30 text-[11px] font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* 2. Two-Column Spatial Studio Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT STAGE: Now Playing, Interactive Scrubber, Transport & Live Reactions */}
        <div className="lg:col-span-7 relative rounded-[28px] bg-white/[0.045] backdrop-blur-3xl ring-1 ring-white/[0.12] p-5 sm:p-6 shadow-[0_24px_64px_rgba(0,0,0,0.45)] overflow-hidden space-y-5">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent z-20" />

          {/* Blurred Artwork Backdrop */}
          {currentTrack && (
            <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
              <img
                src={currentTrack.thumbnailLarge || currentTrack.thumbnail || DEFAULT_THUMBNAIL}
                alt=""
                className="w-full h-full object-cover blur-3xl opacity-30 scale-125"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/45 to-black/70" />
            </div>
          )}

          {/* Floating Reaction Bursts */}
          <div className="relative z-10 min-h-[28px] flex items-center gap-1.5 flex-wrap">
            <AnimatePresence mode="popLayout">
              {recentReactions.map((r) => (
                <motion.span
                  key={r.id}
                  initial={{ opacity: 0, y: 8, scale: 0.8 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.85 }}
                  transition={{ duration: 0.25 }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.08] ring-1 ring-white/[0.12] text-[11px] font-semibold text-white/90"
                >
                  <span>{r.emoji}</span>
                  <span className="text-white/55">{r.sender}</span>
                </motion.span>
              ))}
            </AnimatePresence>
            {recentReactions.length === 0 && (
              <span className="text-[11px] font-medium text-white/40">
                Tap a reaction below to vibe with the room
              </span>
            )}
          </div>

          <div className="relative z-10 flex flex-col sm:flex-row items-center gap-5">
            <div className="relative w-32 h-32 sm:w-36 sm:h-36 rounded-2xl overflow-hidden shadow-[0_16px_36px_rgba(0,0,0,0.65)] ring-1 ring-white/15 flex-shrink-0 bg-black/40">
              <img
                src={currentTrack?.thumbnailLarge || currentTrack?.thumbnail || DEFAULT_THUMBNAIL}
                alt={currentTrack?.title || 'No track playing'}
                className="w-full h-full object-cover"
              />
              {isPlaying && currentTrack && (
                <div className="absolute bottom-2 left-2 px-2 py-1 rounded-xl bg-black/75 backdrop-blur-md flex items-end gap-1 h-4.5">
                  <span className="w-1 bg-[var(--color-accent)] rounded-full animate-[pulse_0.8s_ease-in-out_infinite] h-full" />
                  <span className="w-1 bg-[var(--color-accent)] rounded-full animate-[pulse_1.1s_ease-in-out_infinite] h-2/3" />
                  <span className="w-1 bg-[var(--color-accent)] rounded-full animate-[pulse_0.6s_ease-in-out_infinite] h-5/6" />
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 w-full text-center sm:text-left space-y-3">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.08] ring-1 ring-white/[0.12] text-[10px] font-bold uppercase tracking-[0.12em] text-white/80 mb-1.5">
                  <span>{isHost ? '👑 Host DJ' : `🎧 Host: ${hostName || 'DJ'}`}</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white truncate tracking-tight">
                  {currentTrack?.title || 'Queue a track to start the party'}
                </h2>
                <p className="text-xs sm:text-sm text-white/65 truncate mt-0.5 font-medium">
                  {currentTrack?.artist || 'Waiting for music...'}
                </p>
              </div>

              {/* Interactive Progress Scrubber (Host can seek; Guest sees synced bar) */}
              <div className="space-y-1.5">
                {isHost && duration > 0 ? (
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={0.5}
                    value={Math.min(currentTime, duration)}
                    onChange={(e) => seekInJam(Number(e.target.value))}
                    className="w-full h-1.5 rounded-full accent-[var(--color-accent)] cursor-pointer bg-white/15"
                    aria-label="Seek Jam playback"
                  />
                ) : (
                  <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--color-accent)] transition-[width] duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                )}
                <div className="flex items-center justify-between text-[10px] font-mono text-white/50">
                  <span>{formatTime(currentTime)}</span>
                  <span>{formatTime(duration)}</span>
                </div>
              </div>

              {/* Playback Controls + Reactions */}
              <div className="flex flex-wrap items-center justify-center sm:justify-between gap-3 pt-1">
                {isHost ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={prevTrackInJam}
                      className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] ring-1 ring-white/[0.12] flex items-center justify-center text-white cursor-pointer active:scale-90 transition-all"
                      title="Previous track"
                    >
                      <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                        <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={togglePlayInJam}
                      className="h-9 px-5 rounded-full glass-button-primary text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shadow-lg active:scale-95 transition-all"
                    >
                      {isPlaying ? (
                        <>
                          <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                            <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                          </svg>
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                          <span>Play</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={skipTrackInJam}
                      className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] ring-1 ring-white/[0.12] flex items-center justify-center text-white cursor-pointer active:scale-90 transition-all"
                      title="Next track"
                    >
                      <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                        <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
                      </svg>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      triggerAndroidHaptic('light');
                      syncNow();
                    }}
                    className="h-9 px-4 rounded-full glass-button-primary text-xs font-bold text-white cursor-pointer active:scale-95 transition-all"
                  >
                    Resync to Host
                  </button>
                )}

                <div className="flex items-center gap-1.5">
                  {QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        triggerAndroidHaptic('light');
                        sendReaction(emoji);
                      }}
                      className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.16] ring-1 ring-white/[0.1] flex items-center justify-center text-sm hover:scale-110 active:scale-90 transition-all cursor-pointer"
                      title={`Send ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Active Listeners Strip */}
          <div className="relative z-10 pt-3 border-t border-white/[0.08] flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/45 mr-1">
              In Room ({members.length})
            </span>
            {members.map((m) => (
              <span
                key={m.id}
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  m.isHost
                    ? 'bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/25'
                    : 'bg-white/[0.07] text-white/80 ring-1 ring-white/[0.08]'
                }`}
              >
                {m.isHost ? '👑 ' : ''}{m.name}
              </span>
            ))}
          </div>
        </div>

        {/* RIGHT STAGE: Collaborative Queue + Song Search */}
        <div className="lg:col-span-5 relative overflow-hidden rounded-[28px] bg-white/[0.045] backdrop-blur-3xl ring-1 ring-white/[0.12] p-5 space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.42)]">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />

          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-white tracking-tight">
                Shared Queue ({queue.length})
              </h3>
              <p className="text-[11px] text-white/50">
                Search and add tracks together in real time
              </p>
            </div>
          </div>

          <form onSubmit={handleSearchSongs} className="flex items-center gap-2">
            <input
              type="text"
              value={songQuery}
              onChange={(e) => setSongQuery(e.target.value)}
              placeholder="Search a song to add..."
              className="flex-1 h-10 px-4 rounded-full bg-white/[0.06] ring-1 ring-white/[0.12] focus:ring-white/30 text-xs text-white placeholder-white/40 focus:outline-none transition-all"
            />
            <button
              type="submit"
              disabled={isSearching || !songQuery.trim()}
              className="h-10 px-4 rounded-full glass-button-primary text-xs font-bold text-white cursor-pointer disabled:opacity-50 active:scale-95 transition-all"
            >
              {isSearching ? '...' : 'Search'}
            </button>
          </form>

          {/* Inline Search Results */}
          {searchResults.length > 0 && (
            <div className="rounded-2xl bg-black/25 ring-1 ring-white/[0.08] p-2 space-y-1 max-h-60 overflow-y-auto">
              <div className="flex items-center justify-between px-2 py-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                  Results
                </span>
                <button
                  type="button"
                  onClick={() => setSearchResults([])}
                  className="text-[10px] font-bold text-white/50 hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              </div>
              {searchResults.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-white/[0.08] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={t.thumbnail || DEFAULT_THUMBNAIL}
                      alt={t.title}
                      className="w-9 h-9 rounded-lg object-cover flex-shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{t.title}</p>
                      <p className="text-[10px] text-white/55 truncate">{t.artist}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        addTrackToJam(t, false);
                        setAddedTrackId(t.id);
                        setTimeout(() => setAddedTrackId((cur) => (cur === t.id ? null : cur)), 1400);
                      }}
                      className="px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-[10px] font-bold text-white cursor-pointer transition-all"
                    >
                      {addedTrackId === t.id ? '✓ Added' : '+ Queue'}
                    </button>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => playTrackInJam(t)}
                        className="px-2.5 py-1 rounded-full glass-button-primary text-[10px] font-bold text-white cursor-pointer"
                      >
                        Play
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Current & Upcoming Queue List */}
          {queue.length === 0 ? (
            <p className="text-xs text-white/45 text-center py-8">
              The shared queue is empty. Search above to add the first track!
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
              {queue.map((t, idx) => {
                const isActive = currentTrack?.id === t.id;
                return (
                  <div
                    key={`${t.id}-${idx}`}
                    onClick={() => {
                      if (isHost) playTrackInJam(t);
                    }}
                    className={`group flex items-center justify-between gap-2.5 p-2 rounded-2xl transition-all ${
                      isActive
                        ? 'bg-[var(--color-accent)]/15 ring-1 ring-[var(--color-accent)]/35'
                        : 'bg-white/[0.03] hover:bg-white/[0.08]'
                    } ${isHost ? 'cursor-pointer' : ''}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[11px] font-mono text-white/40 w-5 text-center flex-shrink-0">
                        {isActive ? '▶' : idx + 1}
                      </span>
                      <img
                        src={t.thumbnail || DEFAULT_THUMBNAIL}
                        alt={t.title}
                        className="w-10 h-10 rounded-xl object-cover flex-shrink-0"
                      />
                      <div className="min-w-0">
                        <p className={`text-xs font-bold truncate ${isActive ? 'text-[var(--color-accent)]' : 'text-white'}`}>
                          {t.title}
                        </p>
                        <p className="text-[11px] text-white/55 truncate">{t.artist}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {isActive ? (
                        <span className="text-[10px] font-bold text-[var(--color-accent)] px-2 py-0.5 rounded-full bg-[var(--color-accent)]/15">
                          Playing
                        </span>
                      ) : (
                        isHost && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeTrackFromJam(t.id);
                            }}
                            className="w-6 h-6 rounded-full bg-white/[0.06] hover:bg-rose-500/30 text-white/50 hover:text-rose-200 text-[10px] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                            title="Remove from queue"
                          >
                            ✕
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 3. Collapsible Live Chat & Members Drawer */}
      <AnimatePresence>
        {isChatOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsChatOpen(false)}
            className="fixed inset-0 z-[9995] bg-black/70 backdrop-blur-sm flex justify-end"
          >
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm h-full bg-[#0b0d14]/90 backdrop-blur-3xl p-4 flex flex-col justify-between border-l border-white/[0.12] shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <h3 className="text-sm font-bold text-white">
                  Room Chat & Listeners ({members.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setIsChatOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-xs text-white/70 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap py-2.5 border-b border-white/10">
                {members.map((m) => (
                  <span
                    key={m.id}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                      m.isHost
                        ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/30'
                        : 'bg-white/10 text-white/80'
                    }`}
                  >
                    {m.isHost ? '👑 ' : ''}{m.name}
                  </span>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto py-3 space-y-2 pr-1">
                {messages.length === 0 ? (
                  <p className="text-xs text-white/45 text-center py-8">
                    No messages yet — say hi!
                  </p>
                ) : (
                  messages.map((msg) => {
                    const isSelf = msg.sender === userName;
                    return (
                      <div
                        key={msg.id}
                        className={`p-2.5 rounded-2xl space-y-0.5 max-w-[85%] ${
                          isSelf
                            ? 'ml-auto bg-[var(--color-accent)]/20 ring-1 ring-[var(--color-accent)]/30'
                            : 'bg-white/[0.06] ring-1 ring-white/[0.08]'
                        }`}
                      >
                        <span className="text-[10px] font-bold text-cyan-300">{msg.sender}</span>
                        <p className="text-xs text-white/90 break-words">{msg.text}</p>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              <form onSubmit={handleSendChat} className="flex items-center gap-2 pt-2 border-t border-white/10">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Send a message..."
                  className="flex-1 h-10 px-3.5 rounded-full bg-white/[0.06] ring-1 ring-white/[0.12] text-xs text-white placeholder-white/40 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  className="h-10 px-4 rounded-full glass-button-primary text-xs font-bold text-white cursor-pointer disabled:opacity-40"
                >
                  Send
                </button>
              </form>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
