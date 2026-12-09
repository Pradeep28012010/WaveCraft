import { create } from 'zustand';
import type { Track } from '../types';
import { usePlayerStore } from './playerStore';
import { apiUrl, getShareBaseUrl } from '../services/apiConfig';
import { unlockAudioEngine } from '../services/audioEngine';
import { jamSyncEngine, type JamAudioAnchor, type JamTransportMode } from '../services/jamSyncEngine';
import { jamWebRtc, type WebRtcSignalPayload } from '../services/jamWebRtc';
import { registerJamGuard } from '../services/jamAuthority';

export interface JamReaction {
  id: string;
  emoji: string;
  sender: string;
  createdAt: number;
}

export interface JamMember {
  id: string;
  name: string;
  lastSeen: number;
  isHost?: boolean;
}

export interface JamMessage {
  id: string;
  sender: string;
  text: string;
  createdAt: number;
}

interface CompactTrack {
  id: string;
  title: string;
  artist: string;
  thumbnail?: string;
  duration?: number;
}

interface ServerRoomSnapshot {
  roomCode: string;
  hostId?: string;
  hostName?: string;
  hostSecret?: string;
  hostToken?: string;
  currentTrack?: Track | null;
  isPlaying?: boolean;
  position?: number;
  queue?: Track[];
  updatedAt?: number;
  serverTimestamp?: number;
  syncAnchor?: JamAudioAnchor | null;
  members?: JamMember[];
  reactions?: JamReaction[];
  messages?: JamMessage[];
  eventType?: string;
  signal?: WebRtcSignalPayload;
  pingId?: string;
  t0?: number;
  t1?: number;
  targetUserId?: string;
  userId?: string;
  member?: JamMember;
  reaction?: JamReaction;
  message?: JamMessage;
  track?: Track;
}

export interface JamStore {
  roomCode: string | null;
  isHost: boolean;
  userId: string;
  userName: string;
  hostName: string;
  members: JamMember[];
  reactions: JamReaction[];
  messages: JamMessage[];
  isConnected: boolean;
  isJoining: boolean;
  syncError: string | null;
  transportMode: JamTransportMode;
  lastSyncedAt: number | null;
  setUserName: (name: string) => void;
  createRoom: (customName?: string) => Promise<string>;
  joinRoom: (code: string, customName?: string) => Promise<void>;
  leaveRoom: () => void;
  sendReaction: (emoji: string) => Promise<void>;
  sendMessage: (text: string) => Promise<void>;
  pushHostState: () => Promise<void>;
  addTrackToJam: (track: Track, playNow?: boolean) => Promise<void>;
  playTrackInJam: (track: Track) => Promise<void>;
  togglePlayInJam: () => Promise<void>;
  skipTrackInJam: () => Promise<void>;
  prevTrackInJam: () => Promise<void>;
  seekInJam: (seconds: number) => Promise<void>;
  removeTrackFromJam: (trackId: string) => Promise<void>;
  syncNow: () => void;
}

const USER_ID_KEY = 'wavecraft_jam_uid';
const USER_NAME_KEY = 'wavecraft_jam_uname';
const RELAY_BASE = 'https://ntfy.sh';

function relayTopic(roomCode: string): string {
  return `wavecraft-jam-v2-${roomCode.trim().toLowerCase().replace(/[^a-z0-9-]/g, '')}`;
}

function compactTrack(t: Track | null | undefined): CompactTrack | null {
  if (!t || !t.id) return null;
  return {
    id: t.id,
    title: (t.title || 'Unknown').slice(0, 80),
    artist: (t.artist || 'Unknown').slice(0, 60),
    thumbnail: t.thumbnail || t.thumbnailLarge || '',
    duration: t.duration || 0
  };
}

function getOrCreateUserId(): string {
  try {
    const existing = localStorage.getItem(USER_ID_KEY);
    if (existing) return existing;
    const next = `u_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(USER_ID_KEY, next);
    return next;
  } catch {
    return `u_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function getSavedUserName(): string {
  try {
    return localStorage.getItem(USER_NAME_KEY) || 'Listener';
  } catch {
    return 'Listener';
  }
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `WAVE-${suffix}`;
}

let hostSecret: string | null = null;
let relaySseSource: EventSource | null = null;
let serverSseSource: EventSource | null = null;
let broadcastChannel: BroadcastChannel | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let driftSyncTimer: ReturnType<typeof setInterval> | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let hostSyncSeq = 0;
let isApplyingRemoteState = false;
let lastAppliedTrackId: string | null = null;
let lastHostSyncPushAt = 0;
let playerUnsub: (() => void) | null = null;
const seenRelayEventIds = new Set<string>();

function postBroadcast(payload: Record<string, unknown>) {
  if (!broadcastChannel) return;
  try {
    broadcastChannel.postMessage(payload);
  } catch {}
}

async function publishRelay(roomCode: string, payload: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await fetch(`${RELAY_BASE}/${relayTopic(roomCode)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000)
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function pollRelayRoomState(roomCode: string): Promise<ServerRoomSnapshot | null> {
  try {
    const res = await fetch(`${RELAY_BASE}/${relayTopic(roomCode)}/json?poll=1&since=30m`, {
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) return null;
    const text = await res.text();
    const lines = text.trim().split('\n').filter(Boolean);
    let latestState: ServerRoomSnapshot | null = null;
    for (const line of lines) {
      try {
        const wrapper = JSON.parse(line) as { event?: string; message?: string };
        if (wrapper.event === 'message' && wrapper.message) {
          const parsed = JSON.parse(wrapper.message) as ServerRoomSnapshot;
          if (parsed?.roomCode === roomCode) {
            if (parsed.eventType === 'room-ended') {
              latestState = null;
            } else if (!parsed.eventType || parsed.eventType === 'room-state') {
              latestState = parsed;
            }
          }
        }
      } catch {}
    }
    return latestState;
  } catch {
    return null;
  }
}

function stopConnections() {
  if (relaySseSource) {
    try {
      relaySseSource.close();
    } catch {}
    relaySseSource = null;
  }
  if (serverSseSource) {
    try {
      serverSseSource.close();
    } catch {}
    serverSseSource = null;
  }
  if (broadcastChannel) {
    try {
      broadcastChannel.close();
    } catch {}
    broadcastChannel = null;
  }
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (driftSyncTimer) {
    clearInterval(driftSyncTimer);
    driftSyncTimer = null;
  }
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  if (playerUnsub) {
    playerUnsub();
    playerUnsub = null;
  }
  seenRelayEventIds.clear();
  jamWebRtc.cleanup();
  jamSyncEngine.reset();
}

function buildHostAnchor(): JamAudioAnchor | null {
  const player = usePlayerStore.getState();
  if (!player.currentTrack) return null;
  return {
    trackId: player.currentTrack.id,
    isPlaying: player.isPlaying,
    anchorPositionSec: player.currentTime || 0,
    anchorHostEpochMs: Date.now(),
    playbackSpeed: player.playbackSpeed || 1,
    sequence: ++hostSyncSeq
  };
}

function buildHostSnapshotPayload(state: JamStore): Record<string, unknown> {
  const player = usePlayerStore.getState();
  const anchor = buildHostAnchor();
  return {
    eventType: 'room-state',
    roomCode: state.roomCode,
    userId: state.userId,
    hostId: state.userId,
    hostName: state.hostName || state.userName,
    currentTrack: compactTrack(player.currentTrack),
    isPlaying: player.isPlaying,
    position: player.currentTime || 0,
    queue: player.queue.slice(0, 20).map(compactTrack).filter(Boolean),
    members: state.members,
    reactions: state.reactions.slice(-10),
    messages: state.messages.slice(-20),
    syncAnchor: anchor,
    serverTimestamp: Date.now()
  };
}

async function postJamOp(
  op: string,
  roomCode: string,
  body: Record<string, unknown>
): Promise<{ status: number; data: ServerRoomSnapshot | null }> {
  try {
    const res = await fetch(
      apiUrl(`/api/music?action=jam&op=${encodeURIComponent(op)}&room=${encodeURIComponent(roomCode)}`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(4500)
      }
    );
    const data = (await res.json().catch(() => null)) as ServerRoomSnapshot | null;
    return { status: res.status, data };
  } catch {
    return { status: 0, data: null };
  }
}

function applyRemoteSnapshot(
  snapshot: ServerRoomSnapshot,
  set: (partial: Partial<JamStore>) => void,
  get: () => JamStore
) {
  const state = get();
  if (!state.roomCode || snapshot.roomCode !== state.roomCode) return;
  if (snapshot.userId && snapshot.userId === state.userId && snapshot.eventType !== 'room-state') {
    return;
  }

  // Handle WebRTC signaling packets
  if (snapshot.eventType === 'webrtc-signal' && snapshot.signal) {
    jamWebRtc.handleRemoteSignal(snapshot.signal);
    return;
  }

  // Handle clock ping/pong
  if (snapshot.eventType === 'sync-ping' && state.isHost && snapshot.t0) {
    const pong = {
      eventType: 'sync-pong',
      roomCode: state.roomCode,
      userId: state.userId,
      pingId: snapshot.pingId,
      t0: snapshot.t0,
      t1: Date.now(),
      targetUserId: snapshot.userId
    };
    if (jamWebRtc.isConnected()) jamWebRtc.send(pong);
    postBroadcast(pong);
    publishRelay(state.roomCode, pong);
    return;
  }

  if (snapshot.eventType === 'sync-pong' && !state.isHost && snapshot.t0 && snapshot.t1) {
    if (!snapshot.targetUserId || snapshot.targetUserId === state.userId) {
      jamSyncEngine.handlePingPongResponse(snapshot.t0, snapshot.t1, Date.now());
    }
    return;
  }

  // Handle reaction
  if (snapshot.eventType === 'reaction' && snapshot.reaction) {
    const incoming = snapshot.reaction;
    if (!state.reactions.some((r) => r.id === incoming.id)) {
      set({ reactions: [...state.reactions.slice(-24), incoming] });
    }
    return;
  }

  // Handle chat
  if (snapshot.eventType === 'chat' && snapshot.message) {
    const incoming = snapshot.message;
    if (!state.messages.some((m) => m.id === incoming.id)) {
      set({ messages: [...state.messages.slice(-79), incoming] });
    }
    return;
  }

  // Handle guest add-track on Host
  if (snapshot.eventType === 'add-track' && state.isHost && snapshot.track) {
    const player = usePlayerStore.getState();
    if (!player.queue.some((t) => t.id === snapshot.track!.id)) {
      const nextQueue = [...player.queue, snapshot.track];
      usePlayerStore.setState({ queue: nextQueue, originalQueue: nextQueue });
      state.pushHostState();
    }
    return;
  }

  // Handle guest join-probe / heartbeat on Host
  if ((snapshot.eventType === 'join-probe' || snapshot.eventType === 'heartbeat-member') && state.isHost) {
    const incomingMember = snapshot.member;
    const now = Date.now();
    let nextMembers = state.members.filter((m) => m.isHost || now - m.lastSeen < 50000);
    if (incomingMember && incomingMember.id !== state.userId) {
      const idx = nextMembers.findIndex((m) => m.id === incomingMember.id);
      const updatedMember: JamMember = { ...incomingMember, lastSeen: now, isHost: false };
      if (idx >= 0) {
        nextMembers[idx] = updatedMember;
      } else {
        nextMembers = [...nextMembers, updatedMember];
      }
    }
    set({ members: nextMembers });
    const fullState = buildHostSnapshotPayload({ ...get(), members: nextMembers });
    if (jamWebRtc.isConnected()) jamWebRtc.send(fullState);
    postBroadcast(fullState);
    publishRelay(state.roomCode, fullState);
    return;
  }

  if (snapshot.eventType === 'room-ended' && !state.isHost) {
    set({ syncError: 'Host ended the Jam session.' });
    return;
  }

  // Apply authoritative room-state snapshot
  const patch: Partial<JamStore> = {
    lastSyncedAt: Date.now(),
    isConnected: true,
    syncError: null
  };
  if (snapshot.hostName) patch.hostName = snapshot.hostName;
  if (Array.isArray(snapshot.members) && snapshot.members.length > 0) {
    patch.members = snapshot.members;
  }
  if (Array.isArray(snapshot.reactions) && snapshot.reactions.length > 0) {
    const merged = [...state.reactions];
    for (const r of snapshot.reactions) {
      if (!merged.some((x) => x.id === r.id)) merged.push(r);
    }
    patch.reactions = merged.slice(-25);
  }
  if (Array.isArray(snapshot.messages) && snapshot.messages.length > 0) {
    const merged = [...state.messages];
    for (const m of snapshot.messages) {
      if (!merged.some((x) => x.id === m.id)) merged.push(m);
    }
    patch.messages = merged.slice(-80);
  }
  set(patch);

  // Sync queue to playerStore for guests (and host if server had extra tracks)
  const player = usePlayerStore.getState();
  if (Array.isArray(snapshot.queue) && snapshot.queue.length > 0) {
    const curIds = player.queue.map((t) => t.id).join(',');
    const nextIds = snapshot.queue.map((t) => t.id).join(',');
    if (curIds !== nextIds && !state.isHost) {
      isApplyingRemoteState = true;
      usePlayerStore.setState({
        queue: snapshot.queue,
        originalQueue: snapshot.queue
      });
      isApplyingRemoteState = false;
    }
  }

  // Only guests follow host playback state
  if (state.isHost) return;

  if (snapshot.syncAnchor) {
    jamSyncEngine.updateAnchor(snapshot.syncAnchor);
  } else if (snapshot.currentTrack) {
    jamSyncEngine.updateAnchor({
      trackId: snapshot.currentTrack.id,
      isPlaying: Boolean(snapshot.isPlaying),
      anchorPositionSec: snapshot.position || 0,
      anchorHostEpochMs: snapshot.serverTimestamp || Date.now(),
      playbackSpeed: 1,
      sequence: snapshot.updatedAt || Date.now()
    });
  }

  const remoteTrack = snapshot.currentTrack || null;
  if (!remoteTrack) return;

  const expectedPos = jamSyncEngine.getExpectedPositionSec();
  isApplyingRemoteState = true;
  try {
    if (!player.currentTrack || player.currentTrack.id !== remoteTrack.id) {
      lastAppliedTrackId = remoteTrack.id;
      const queueList =
        Array.isArray(snapshot.queue) && snapshot.queue.length > 0
          ? snapshot.queue
          : [remoteTrack];
      const idx = Math.max(0, queueList.findIndex((t) => t.id === remoteTrack.id));
      player.playTrack(remoteTrack, queueList, idx);
      if (!snapshot.isPlaying) {
        setTimeout(() => usePlayerStore.getState().pause(), 120);
      } else if (expectedPos > 1.5) {
        setTimeout(() => usePlayerStore.getState().seekTo(expectedPos), 350);
      }
    } else {
      if (snapshot.isPlaying && !player.isPlaying) {
        player.resume();
      } else if (!snapshot.isPlaying && player.isPlaying) {
        player.pause();
      }
      const driftSec = Math.abs((player.currentTime || 0) - expectedPos);
      jamSyncEngine.recordDrift(player.currentTime || 0, expectedPos);
      if (driftSec > 1.6 && lastAppliedTrackId === remoteTrack.id) {
        player.seekTo(expectedPos);
      }
      lastAppliedTrackId = remoteTrack.id;
    }
  } finally {
    setTimeout(() => {
      isApplyingRemoteState = false;
    }, 180);
  }
}

function startRoomConnections(
  roomCode: string,
  isHost: boolean,
  userId: string,
  set: (partial: Partial<JamStore>) => void,
  get: () => JamStore
) {
  stopConnections();

  // 1. WebRTC P2P DataChannel + Relay Signaling
  jamWebRtc.init(
    userId,
    isHost,
    (msg: unknown) => {
      if (msg && typeof msg === 'object') {
        applyRemoteSnapshot(msg as ServerRoomSnapshot, set, get);
      }
    },
    (status) => {
      if (status === 'connected') {
        jamSyncEngine.setTransport('webrtc-p2p');
        set({ transportMode: 'webrtc-p2p', isConnected: true });
        if (!isHost) {
          jamWebRtc.send({
            eventType: 'sync-ping',
            roomCode,
            userId,
            pingId: `${Date.now()}`,
            t0: Date.now()
          });
        }
      } else if (relaySseSource && relaySseSource.readyState === EventSource.OPEN) {
        jamSyncEngine.setTransport('server-sse');
        set({ transportMode: 'server-sse' });
      }
    },
    (signal: WebRtcSignalPayload) => {
      const sigPkt = { eventType: 'webrtc-signal', roomCode, userId, signal };
      publishRelay(roomCode, sigPkt);
      postBroadcast(sigPkt);
      postJamOp('webrtc-signal', roomCode, { userId, signal });
    }
  );

  // 2. Same-Device BroadcastChannel (0ms latency across tabs)
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      broadcastChannel = new BroadcastChannel('wavecraft_jam_sync');
      broadcastChannel.onmessage = (ev) => {
        const msg = ev.data as ServerRoomSnapshot | null;
        if (msg && msg.roomCode === roomCode && msg.userId !== userId) {
          if (jamSyncEngine.getTransport() === 'offline') {
            jamSyncEngine.setTransport('broadcast');
            set({ transportMode: 'broadcast', isConnected: true });
          }
          applyRemoteSnapshot(msg, set, get);
        }
      };
    } catch {}
  }

  // 3. Global Real-Time SSE Pub/Sub Relay (works across all devices & serverless hosts)
  if (typeof EventSource !== 'undefined') {
    const relayUrl = `${RELAY_BASE}/${relayTopic(roomCode)}/sse?since=10m`;
    relaySseSource = new EventSource(relayUrl);
    relaySseSource.onopen = () => {
      if (!jamWebRtc.isConnected()) {
        jamSyncEngine.setTransport('server-sse');
        set({ transportMode: 'server-sse', isConnected: true, syncError: null });
      }
      if (!isHost) {
        const cur = get();
        publishRelay(roomCode, {
          eventType: 'join-probe',
          roomCode,
          userId,
          member: { id: userId, name: cur.userName, lastSeen: Date.now(), isHost: false }
        });
      }
    };
    relaySseSource.onmessage = (ev) => {
      try {
        const wrapper = JSON.parse(ev.data) as { id?: string; event?: string; message?: string };
        if (wrapper.id && seenRelayEventIds.has(wrapper.id)) return;
        if (wrapper.id) seenRelayEventIds.add(wrapper.id);
        if (wrapper.event === 'message' && wrapper.message) {
          const parsed = JSON.parse(wrapper.message) as ServerRoomSnapshot;
          if (parsed && parsed.roomCode === roomCode) {
            applyRemoteSnapshot(parsed, set, get);
          }
        }
      } catch {}
    };
  }

  // 4. Optional Backend SSE (when single-node backend is available)
  if (typeof EventSource !== 'undefined') {
    const sseUrl = apiUrl(
      `/api/music?action=jam&op=sse&room=${encodeURIComponent(roomCode)}&userId=${encodeURIComponent(userId)}`
    );
    serverSseSource = new EventSource(sseUrl);
    serverSseSource.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as ServerRoomSnapshot;
        if (data && data.roomCode) {
          applyRemoteSnapshot(data, set, get);
        }
      } catch {}
    };
  }

  // 5. Heartbeat every 10s (keeps members alive & syncs state)
  heartbeatTimer = setInterval(async () => {
    const cur = get();
    if (!cur.roomCode) return;
    if (cur.isHost) {
      const now = Date.now();
      const activeMembers = cur.members.filter((m) => m.isHost || now - m.lastSeen < 50000);
      if (activeMembers.length !== cur.members.length) {
        set({ members: activeMembers });
      }
      const pkt = buildHostSnapshotPayload({ ...cur, members: activeMembers });
      if (jamWebRtc.isConnected()) jamWebRtc.send(pkt);
      postBroadcast(pkt);
      publishRelay(cur.roomCode, pkt);
    } else {
      const hb = {
        eventType: 'heartbeat-member',
        roomCode: cur.roomCode,
        userId: cur.userId,
        member: { id: cur.userId, name: cur.userName, lastSeen: Date.now(), isHost: false }
      };
      if (jamWebRtc.isConnected()) jamWebRtc.send(hb);
      postBroadcast(hb);
      publishRelay(cur.roomCode, hb);
    }
  }, 10000);

  // 6. Continuous guest drift correction (every 2s) & clock calibration ping (every 8s)
  if (!isHost) {
    driftSyncTimer = setInterval(() => {
      const cur = get();
      if (!cur.roomCode || cur.isHost || isApplyingRemoteState) return;
      const anchor = jamSyncEngine.getActiveAnchor();
      const player = usePlayerStore.getState();
      if (!anchor || !anchor.isPlaying || !player.currentTrack || player.currentTrack.id !== anchor.trackId) {
        return;
      }
      const expected = jamSyncEngine.getExpectedPositionSec(anchor);
      const local = player.currentTime || 0;
      const driftSec = Math.abs(local - expected);
      jamSyncEngine.recordDrift(local, expected);
      if (driftSec > 1.4 && expected >= 0) {
        isApplyingRemoteState = true;
        player.seekTo(expected);
        setTimeout(() => {
          isApplyingRemoteState = false;
        }, 120);
      }
    }, 2000);

    pingTimer = setInterval(() => {
      const cur = get();
      if (!cur.roomCode || cur.isHost) return;
      const ping = {
        eventType: 'sync-ping',
        roomCode: cur.roomCode,
        userId: cur.userId,
        pingId: `${Date.now()}`,
        t0: Date.now()
      };
      if (jamWebRtc.isConnected()) jamWebRtc.send(ping);
      postBroadcast(ping);
    }, 8000);
  }

  // 7. Host playerStore subscription: auto-push track/play/pause/seek changes
  if (isHost) {
    playerUnsub = usePlayerStore.subscribe((next, prev) => {
      if (isApplyingRemoteState) return;
      const cur = get();
      if (!cur.roomCode || !cur.isHost) return;
      const trackChanged = next.currentTrack?.id !== prev.currentTrack?.id;
      const playChanged = next.isPlaying !== prev.isPlaying;
      const seekJumped = Math.abs((next.currentTime || 0) - (prev.currentTime || 0)) > 2.2;
      if (trackChanged || playChanged || seekJumped) {
        const now = Date.now();
        if (trackChanged || playChanged || now - lastHostSyncPushAt > 450) {
          lastHostSyncPushAt = now;
          cur.pushHostState();
        }
      }
    });
  }
}

export const useJamStore = create<JamStore>((set, get) => ({
  roomCode: null,
  isHost: false,
  userId: getOrCreateUserId(),
  userName: getSavedUserName(),
  hostName: '',
  members: [],
  reactions: [],
  messages: [],
  isConnected: false,
  isJoining: false,
  syncError: null,
  transportMode: 'offline',
  lastSyncedAt: null,

  setUserName: (name: string) => {
    const clean = name.trim().slice(0, 24) || 'Listener';
    try {
      localStorage.setItem(USER_NAME_KEY, clean);
    } catch {}
    set({ userName: clean });
  },

  createRoom: async (customName?: string) => {
    unlockAudioEngine();
    const code = generateRoomCode();
    const state = get();
    const cleanName = (customName || state.userName || 'Host DJ').trim().slice(0, 24) || 'Host DJ';
    hostSecret = null;
    lastAppliedTrackId = null;

    const hostMember: JamMember = {
      id: state.userId,
      name: cleanName,
      lastSeen: Date.now(),
      isHost: true
    };

    set({
      roomCode: code,
      isHost: true,
      userName: cleanName,
      hostName: cleanName,
      members: [hostMember],
      reactions: [],
      messages: [],
      isConnected: true,
      isJoining: false,
      syncError: null,
      transportMode: 'server-sse'
    });

    startRoomConnections(code, true, state.userId, set, get);

    const hostPayload = buildHostSnapshotPayload(get());
    await publishRelay(code, hostPayload);
    postBroadcast(hostPayload);
    postJamOp('sync', code, {
      ...hostPayload,
      userName: cleanName,
      isHost: true
    }).then(({ data }) => {
      if (data?.hostSecret || data?.hostToken) {
        hostSecret = data.hostSecret || data.hostToken || null;
      }
    });

    return code;
  },

  joinRoom: async (code: string, customName?: string) => {
    unlockAudioEngine();
    const normalized = code.trim().toUpperCase();
    if (!normalized) return;
    const state = get();
    const cleanName = (customName || state.userName || 'Listener').trim().slice(0, 24) || 'Listener';
    hostSecret = null;
    lastAppliedTrackId = null;

    set({
      roomCode: normalized,
      isHost: false,
      userName: cleanName,
      isJoining: true,
      syncError: null
    });

    // Check global relay history, backend API, and local BroadcastChannel in parallel
    const [relaySnapshot, apiRes, localSnapshot] = await Promise.all([
      pollRelayRoomState(normalized),
      postJamOp('join', normalized, {
        userId: state.userId,
        userName: cleanName,
        isHost: false
      }),
      new Promise<ServerRoomSnapshot | null>((resolve) => {
        if (typeof BroadcastChannel === 'undefined') {
          resolve(null);
          return;
        }
        let resolved = false;
        const probeChannel = new BroadcastChannel('wavecraft_jam_sync');
        const timeout = setTimeout(() => {
          if (!resolved) {
            resolved = true;
            try { probeChannel.close(); } catch {}
            resolve(null);
          }
        }, 350);
        probeChannel.onmessage = (ev) => {
          const msg = ev.data as ServerRoomSnapshot | null;
          if (!resolved && msg && msg.roomCode === normalized && msg.eventType === 'room-state') {
            resolved = true;
            clearTimeout(timeout);
            try { probeChannel.close(); } catch {}
            resolve(msg);
          }
        };
        probeChannel.postMessage({
          eventType: 'join-probe',
          roomCode: normalized,
          userId: state.userId,
          member: { id: state.userId, name: cleanName, lastSeen: Date.now(), isHost: false }
        });
      })
    ]);

    const initialSnapshot = localSnapshot || relaySnapshot || (apiRes.data?.roomCode ? apiRes.data : null);

    if (!initialSnapshot) {
      set({
        roomCode: null,
        isHost: false,
        isJoining: false,
        isConnected: false,
        syncError: 'Jam room not found or expired. Check the room code and ask the Host to confirm the room is active.'
      });
      return;
    }

    set({
      isJoining: false,
      isConnected: true,
      transportMode: localSnapshot ? 'broadcast' : 'server-sse',
      syncError: null
    });

    applyRemoteSnapshot(initialSnapshot, set, get);
    startRoomConnections(normalized, false, state.userId, set, get);

    // Announce presence to Host immediately
    const joinProbe = {
      eventType: 'join-probe',
      roomCode: normalized,
      userId: state.userId,
      member: { id: state.userId, name: cleanName, lastSeen: Date.now(), isHost: false }
    };
    publishRelay(normalized, joinProbe);
    postBroadcast(joinProbe);
  },

  leaveRoom: () => {
    const state = get();
    const oldCode = state.roomCode;
    if (oldCode) {
      if (state.isHost) {
        const endPkt = { eventType: 'room-ended', roomCode: oldCode, userId: state.userId };
        publishRelay(oldCode, endPkt);
        postBroadcast(endPkt);
      }
      postJamOp('leave', oldCode, {
        userId: state.userId,
        isHost: state.isHost,
        hostSecret
      });
    }
    hostSecret = null;
    lastAppliedTrackId = null;
    stopConnections();
    set({
      roomCode: null,
      isHost: false,
      hostName: '',
      members: [],
      reactions: [],
      messages: [],
      isConnected: false,
      isJoining: false,
      syncError: null,
      transportMode: 'offline',
      lastSyncedAt: null
    });
  },

  pushHostState: async () => {
    const state = get();
    if (!state.roomCode || !state.isHost) return;
    const pkt = buildHostSnapshotPayload(state);
    if (jamWebRtc.isConnected()) {
      jamWebRtc.send(pkt);
    }
    postBroadcast(pkt);
    await publishRelay(state.roomCode, pkt);
    set({ lastSyncedAt: Date.now(), isConnected: true, syncError: null });

    postJamOp('sync', state.roomCode, {
      ...pkt,
      userName: state.userName,
      isHost: true,
      hostSecret
    }).then(({ data }) => {
      if (data?.hostSecret || data?.hostToken) {
        hostSecret = data.hostSecret || data.hostToken || null;
      }
    });
  },

  sendReaction: async (emoji: string) => {
    const state = get();
    if (!state.roomCode) return;
    const reaction: JamReaction = {
      id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      emoji,
      sender: state.userName,
      createdAt: Date.now()
    };
    set({ reactions: [...state.reactions.slice(-24), reaction] });
    const pkt = { eventType: 'reaction', roomCode: state.roomCode, userId: state.userId, reaction };
    if (jamWebRtc.isConnected()) jamWebRtc.send(pkt);
    postBroadcast(pkt);
    publishRelay(state.roomCode, pkt);
  },

  sendMessage: async (text: string) => {
    const state = get();
    const clean = text.trim();
    if (!state.roomCode || !clean) return;
    const message: JamMessage = {
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sender: state.userName,
      text: clean,
      createdAt: Date.now()
    };
    set({ messages: [...state.messages.slice(-79), message] });
    const pkt = { eventType: 'chat', roomCode: state.roomCode, userId: state.userId, message };
    if (jamWebRtc.isConnected()) jamWebRtc.send(pkt);
    postBroadcast(pkt);
    publishRelay(state.roomCode, pkt);
  },

  addTrackToJam: async (track: Track, playNow = false) => {
    const state = get();
    if (!state.roomCode) return;
    if (playNow && state.isHost) {
      await state.playTrackInJam(track);
      return;
    }
    const player = usePlayerStore.getState();
    if (!player.queue.some((t) => t.id === track.id)) {
      const nextQueue = [...player.queue, track];
      isApplyingRemoteState = true;
      usePlayerStore.setState({ queue: nextQueue, originalQueue: nextQueue });
      isApplyingRemoteState = false;
    }
    if (state.isHost) {
      await state.pushHostState();
    } else {
      const pkt = {
        eventType: 'add-track',
        roomCode: state.roomCode,
        userId: state.userId,
        track: compactTrack(track)
      };
      if (jamWebRtc.isConnected()) jamWebRtc.send(pkt);
      postBroadcast(pkt);
      await publishRelay(state.roomCode, pkt);
    }
  },

  playTrackInJam: async (track: Track) => {
    const state = get();
    if (!state.roomCode || !state.isHost) return;
    unlockAudioEngine();
    const player = usePlayerStore.getState();
    const existingIdx = player.queue.findIndex((t) => t.id === track.id);
    const nextQueue = existingIdx >= 0 ? player.queue : [...player.queue, track];
    const targetIdx = existingIdx >= 0 ? existingIdx : nextQueue.length - 1;
    player.playTrack(track, nextQueue, targetIdx);
    await get().pushHostState();
  },

  togglePlayInJam: async () => {
    const state = get();
    if (!state.roomCode || !state.isHost) return;
    unlockAudioEngine();
    usePlayerStore.getState().togglePlay();
    await get().pushHostState();
  },

  skipTrackInJam: async () => {
    const state = get();
    if (!state.roomCode || !state.isHost) return;
    usePlayerStore.getState().nextTrack();
    setTimeout(() => {
      get().pushHostState();
    }, 60);
  },

  prevTrackInJam: async () => {
    const state = get();
    if (!state.roomCode || !state.isHost) return;
    usePlayerStore.getState().prevTrack();
    setTimeout(() => {
      get().pushHostState();
    }, 60);
  },

  seekInJam: async (seconds: number) => {
    const state = get();
    if (!state.roomCode || !state.isHost) return;
    usePlayerStore.getState().seekTo(seconds);
    setTimeout(() => {
      get().pushHostState();
    }, 40);
  },

  removeTrackFromJam: async (trackId: string) => {
    const state = get();
    if (!state.roomCode || !state.isHost) return;
    const player = usePlayerStore.getState();
    if (player.currentTrack?.id === trackId) return;
    const nextQueue = player.queue.filter((t) => t.id !== trackId);
    usePlayerStore.setState({ queue: nextQueue, originalQueue: nextQueue });
    await get().pushHostState();
  },

  syncNow: () => {
    unlockAudioEngine();
    const state = get();
    if (!state.roomCode) return;
    if (state.isHost) {
      state.pushHostState();
      return;
    }
    const expected = jamSyncEngine.getExpectedPositionSec();
    const player = usePlayerStore.getState();
    if (player.currentTrack && expected >= 0) {
      isApplyingRemoteState = true;
      player.seekTo(expected);
      if (jamSyncEngine.getActiveAnchor()?.isPlaying && !player.isPlaying) {
        player.resume();
      }
      setTimeout(() => {
        isApplyingRemoteState = false;
      }, 150);
    }
    pollRelayRoomState(state.roomCode).then((snap) => {
      if (snap?.roomCode) applyRemoteSnapshot(snap, set, get);
    });
  }
}));

export function getJamInviteUrl(code: string): string {
  return `${getShareBaseUrl()}/jam?jam=${encodeURIComponent(code)}`;
}

// Wire jamAuthority guard so guests stay locked to Host playback and clicking tracks auto-queues to Jam
registerJamGuard({
  isGuestBlocked: () => {
    const s = useJamStore.getState();
    return Boolean(s.roomCode && !s.isHost);
  },
  onGuestPlayTrack: (track: Track) => {
    const s = useJamStore.getState();
    if (s.roomCode && !s.isHost) {
      s.addTrackToJam(track, false);
      return true;
    }
    return false;
  },
  isRemoteApplying: () => isApplyingRemoteState
});
