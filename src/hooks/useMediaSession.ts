import { useEffect } from 'react';
import { usePlayerStore } from '../stores/playerStore';
import { useJamStore } from '../stores/jamStore';
import { unlockAudioEngine, resumeAudioContextIfNeeded } from '../services/audioEngine';
import {
  updateAndroidPlaybackState,
  startAndroidBackgroundAudio,
  stopAndroidBackgroundAudio
} from '../services/nativeAndroid';

function decodeTitle(text?: string): string {
  if (!text) return '';
  return text
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

export function buildMediaSessionArtwork(track: {
  thumbnail?: string;
  thumbnailLarge?: string;
  thumbnailUrl?: string;
  youtubeId?: string;
  id?: string;
}): MediaImage[] {
  const images: MediaImage[] = [];
  const added = new Set<string>();

  const add = (url: string | undefined, sizes: string, type = 'image/jpeg') => {
    if (!url || typeof url !== 'string') return;
    const trimmed = url.trim();
    if (!trimmed || added.has(trimmed)) return;
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('data:image/')) return;
    added.add(trimmed);
    images.push({ src: trimmed, sizes, type });
  };

  const ytId = track.youtubeId || (track.id?.startsWith('yt_') ? track.id.replace('yt_', '') : null);

  const upgradeArtworkUrl = (url: string): string => {
    let out = url.trim();
    // JioSaavn: upgrade 50x50 or 150x150 to 500x500 max resolution
    if (out.includes('saavncdn.com')) {
      out = out.replace(/-(?:50x50|150x150)\.jpg/gi, '-500x500.jpg');
    }
    // Apple iTunes: upgrade to 1200x1200bb master artwork
    if (out.includes('mzstatic.com')) {
      out = out.replace(/\/\d+x\d+bb\./g, '/1200x1200bb.');
    }
    // Google / YouTube Music CDN (lh3.googleusercontent.com / yt3.ggpht.com): upgrade =w120-h120 / =s120 -> 1200px
    if (out.includes('googleusercontent.com') || out.includes('ggpht.com')) {
      out = out
        .replace(/=w\d+-h\d+[^&\s]*/gi, '=w1200-h1200-l90-rj')
        .replace(/=s\d+[^&\s]*/gi, '=s1200');
    }
    // YouTube i.ytimg.com: upgrade low-res default/mq/hq to maxresdefault
    if (out.includes('i.ytimg.com/vi/')) {
      out = out.replace(/\/(?:default|mqdefault|hqdefault)\.jpg(?:\?.*)?$/i, '/maxresdefault.jpg');
    }
    return out;
  };

  // 1. Highest-resolution primary covers first so Android/iOS lock screens pick crisp HD art
  const rawLarge = track.thumbnailLarge || track.thumbnail || track.thumbnailUrl;
  if (rawLarge) {
    const enhanced = upgradeArtworkUrl(rawLarge);
    if (enhanced.includes('1200x1200') || enhanced.includes('w1200-h1200') || enhanced.includes('=s1200')) {
      add(enhanced, '1200x1200', 'image/jpeg');
      add(enhanced, '512x512', 'image/jpeg');
    } else if (enhanced.includes('maxresdefault')) {
      add(enhanced, '1280x720', 'image/jpeg');
    } else if (enhanced.includes('500x500')) {
      add(enhanced, '500x500', 'image/jpeg');
      add(enhanced, '512x512', 'image/jpeg');
    } else {
      add(enhanced, '512x512', 'image/jpeg');
    }
  }

  // 2. YouTube multi-tier fallback cascade:
  // maxresdefault (1280x720) -> sddefault (640x480) -> hqdefault (480x360)
  if (ytId) {
    add(`https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`, '1280x720', 'image/jpeg');
    add(`https://i.ytimg.com/vi/${ytId}/sddefault.jpg`, '640x480', 'image/jpeg');
    add(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`, '480x360', 'image/jpeg');
  }

  // 3. Secondary / standard thumbnail fallbacks (upgraded where possible)
  if (track.thumbnail) {
    add(upgradeArtworkUrl(track.thumbnail), '512x512', 'image/jpeg');
  }
  if (track.thumbnailUrl) {
    add(upgradeArtworkUrl(track.thumbnailUrl), '512x512', 'image/jpeg');
  }

  // 4. Guaranteed fallback
  if (images.length === 0) {
    add('https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=512&q=80', '512x512', 'image/jpeg');
  }

  return images;
}

export function updateMediaSessionMetadata(track: {
  title?: string;
  artist?: string;
  album?: string;
  thumbnail?: string;
  thumbnailLarge?: string;
  thumbnailUrl?: string;
  youtubeId?: string;
  id?: string;
} | null): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !track) return;

  try {
    const artwork = buildMediaSessionArtwork(track);
    const title = decodeTitle(track.title) || 'WaveCraft Music';
    const artist = decodeTitle(track.artist) || 'WaveCraft Studio';
    const album = decodeTitle(track.album) || 'WaveCraft Studio';

    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      album,
      artwork
    });
  } catch {
    // Ignore metadata errors
  }
}

export function useMediaSession() {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  // Register hardware media key & lock-screen action handlers once
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    const isJamGuest = () => {
      const jam = useJamStore.getState();
      return Boolean(jam.roomCode && !jam.isHost);
    };

    const actions: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      [
        'play',
        () => {
          if (isJamGuest()) return;
          unlockAudioEngine();
          resumeAudioContextIfNeeded();
          navigator.mediaSession.playbackState = 'playing';
          usePlayerStore.getState().resume();
        }
      ],
      [
        'pause',
        () => {
          if (isJamGuest()) return;
          navigator.mediaSession.playbackState = 'paused';
          usePlayerStore.getState().pause();
        }
      ],
      [
        'previoustrack',
        () => {
          if (isJamGuest()) return;
          unlockAudioEngine();
          resumeAudioContextIfNeeded();
          usePlayerStore.getState().prevTrack();
        }
      ],
      [
        'nexttrack',
        () => {
          if (isJamGuest()) return;
          unlockAudioEngine();
          resumeAudioContextIfNeeded();
          usePlayerStore.getState().nextTrack();
        }
      ],
      [
        'seekto',
        (details) => {
          if (isJamGuest()) return;
          if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
            usePlayerStore.getState().seekTo(Math.max(0, details.seekTime));
          }
        }
      ],
      [
        'seekforward',
        (details) => {
          if (isJamGuest()) return;
          const offset = details.seekOffset || 10;
          const st = usePlayerStore.getState();
          st.seekTo(Math.min(st.duration || 300, st.currentTime + offset));
        }
      ],
      [
        'seekbackward',
        (details) => {
          if (isJamGuest()) return;
          const offset = details.seekOffset || 10;
          const st = usePlayerStore.getState();
          st.seekTo(Math.max(0, st.currentTime - offset));
        }
      ]
    ];

    for (const [action, handler] of actions) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported actions on older browsers
      }
    }

    return () => {
      for (const [action] of actions) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {}
      }
    };
  }, []);

  // Update lock-screen / OS media overlay metadata and native Android foreground notification when track changes
  useEffect(() => {
    updateMediaSessionMetadata(currentTrack);
    if (currentTrack) {
      const state = usePlayerStore.getState();
      startAndroidBackgroundAudio(
        currentTrack.title,
        currentTrack.artist,
        currentTrack.thumbnailLarge || currentTrack.thumbnail,
        state.isPlaying,
        0,
        currentTrack.duration || state.duration || 0
      );
    } else {
      stopAndroidBackgroundAudio();
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.metadata = null;
        } catch {}
      }
    }
  }, [currentTrack]);

  // Keep OS playbackState synced so AirPods / Keyboard / Lock Screen buttons toggle properly
  useEffect(() => {
    if (currentTrack) {
      const state = usePlayerStore.getState();
      updateAndroidPlaybackState(isPlaying, state.currentTime || 0, state.duration || 0);
    }
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = currentTrack
      ? isPlaying
        ? 'playing'
        : 'paused'
      : 'none';
  }, [isPlaying, currentTrack]);

  // Sync lock-screen scrub bar position state via passive store subscription
  // Only updates on explicit seeks, track switches, duration/speed changes, or play-state toggles.
  useEffect(() => {
    let lastTime = -1;
    let lastDuration = -1;
    let lastSpeed = -1;
    let lastPlaying: boolean | null = null;
    let lastTrackId: string | null = null;

    const syncPosition = (
      currentTime: number,
      duration: number,
      playbackSpeed: number,
      playing: boolean,
      trackId: string | null
    ) => {
      if (trackId !== lastTrackId) {
        lastTrackId = trackId;
        lastTime = -1;
      }
      if (duration <= 0 || !isFinite(duration)) return;
      const jumped =
        lastTime < 0 ||
        Math.abs(currentTime - lastTime) > 1.25 ||
        currentTime < lastTime - 0.15;
      const metaChanged = duration !== lastDuration || playbackSpeed !== lastSpeed;
      const playChanged = lastPlaying !== null && lastPlaying !== playing;

      if (!jumped && !metaChanged && !playChanged && lastPlaying !== null) {
        lastTime = currentTime;
        return;
      }

      lastTime = currentTime;
      lastDuration = duration;
      lastSpeed = playbackSpeed;
      lastPlaying = playing;

      updateAndroidPlaybackState(playing, currentTime, duration);

      if (
        'mediaSession' in navigator &&
        typeof navigator.mediaSession.setPositionState === 'function'
      ) {
        try {
          navigator.mediaSession.setPositionState({
            duration,
            // W3C Media Session spec requires playbackRate > 0; passing 0 throws a TypeError in browser engines!
            playbackRate: Math.max(0.1, Number.isFinite(playbackSpeed) ? playbackSpeed : 1),
            position: Math.max(0, Math.min(duration, currentTime || 0))
          });
        } catch {
          // Ignore transient position errors
        }
      }
    };

    const init = usePlayerStore.getState();
    syncPosition(
      init.currentTime,
      init.duration,
      init.playbackSpeed,
      init.isPlaying,
      init.currentTrack?.id || null
    );

    return usePlayerStore.subscribe((state) => {
      syncPosition(
        state.currentTime,
        state.duration,
        state.playbackSpeed,
        state.isPlaying,
        state.currentTrack?.id || null
      );
    });
  }, []);
}
