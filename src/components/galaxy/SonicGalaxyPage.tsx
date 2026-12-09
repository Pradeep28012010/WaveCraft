import { useState, useEffect, useRef, useMemo } from 'react';
import { usePlayerStore } from '../../stores/playerStore';
import { useLibraryStore } from '../../stores/libraryStore';
import { playTrackWithSmartQueue } from '../../services/recommendationEngine';
import { searchTracks } from '../../services/youtube';
import { unlockAudioEngine, getAudioFrequencyData } from '../player/YouTubeEmbed';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import { loadGalaxyPrefs, saveGalaxyPrefs } from '../../services/storage';
import WaveCardModal from '../player/WaveCardModal';
import GalaxyHud from './GalaxyHud';
import GalaxyTooltip from './GalaxyTooltip';
import type { Track } from '../../types';
import type {
  SonicDNA,
  StarNode3D,
  ProjectedStar,
  BackgroundParticle,
  Shockwave,
  PolarJetParticle,
  ConstellationFilament,
  FilamentPacket
} from './galaxyTypes';
import {
  CLUSTERS,
  hashString,
  clamp,
  analyzeTrackSonicDNA,
  computeDnaCosineSimilarity,
  getCachedAlbumImage
} from './galaxyAnalysis';

function getInitialGalaxyLayout(): 'quadrants' | 'rings' | 'spiral' {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem('wavecraft_galaxy_prefs');
      if (raw) {
        const p = JSON.parse(raw);
        if (p?.layout === 'quadrants' || p?.layout === 'rings' || p?.layout === 'spiral') {
          return p.layout;
        }
      }
    }
  } catch {}
  return 'quadrants';
}

const getThemeForCluster = (clusterIndex: number) => {
  switch (clusterIndex) {
    case 0:
      return 'galaxy';
    case 1:
      return 'crimson';
    case 2:
      return 'violet';
    case 3:
      return 'gold';
    case 4:
      return 'aurora';
    case 5:
      return 'cyberpunk';
    case 6:
      return 'emerald';
    case 7:
      return 'crimson';
    default:
      return 'galaxy';
  }
};







export default function SonicGalaxyPage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlay = usePlayerStore((s) => s.togglePlay);

  const likedSongs = useLibraryStore((s) => s.likedSongs);
  const recentlyPlayed = useLibraryStore((s) => s.recentlyPlayed);
  const playHistory = useLibraryStore((s) => s.playHistory);
  const playlists = useLibraryStore((s) => s.playlists);

  const [wormholeTracks, setWormholeTracks] = useState<Track[] | null>(null);
  const [activeWormholeLabel, setActiveWormholeLabel] = useState('🌌 My Taste Universe');
  const [warpQuery, setWarpQuery] = useState('');
  const [isWarping, setIsWarping] = useState(false);

  const [selectedStar, setSelectedStar] = useState<StarNode3D | null>(null);
  const [hoveredStarId, setHoveredStarId] = useState<string | null>(null);
  const [activeClusterFilter, setActiveClusterFilter] = useState<number | null>(null);
  const [galaxyLayout, setGalaxyLayout] = useState<'quadrants' | 'rings' | 'spiral'>(getInitialGalaxyLayout);
  const [rosterSearch, setRosterSearch] = useState('');
  const [zoom, setZoom] = useState(1.05);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [isCinematicTour, setIsCinematicTour] = useState(false);
  const [showCoordinateGrid, setShowCoordinateGrid] = useState(false);
  const [showConstellationFilaments, setShowConstellationFilaments] = useState(true);
  const [audioReactivityMode, setAudioReactivityMode] = useState<'dynamic' | 'ambient' | 'off'>('dynamic');
  const [isOrbitLocked, setIsOrbitLocked] = useState(false);
  const [showStoryModal, setShowStoryModal] = useState(false);
  const tooltipRef = useRef<HTMLDivElement>(null);

  // Load and hydrate persisted galaxy layout & audio reactivity settings across cache sweeps
  useEffect(() => {
    loadGalaxyPrefs().then((p) => {
      if (p.layout) setGalaxyLayout(p.layout);
      if (p.audioReactivityMode) setAudioReactivityMode(p.audioReactivityMode);
      if (typeof p.showCoordinateGrid === 'boolean') setShowCoordinateGrid(p.showCoordinateGrid);
      if (typeof p.showConstellationFilaments === 'boolean') setShowConstellationFilaments(p.showConstellationFilaments);
      if (typeof p.autoOrbit === 'boolean') setAutoOrbit(p.autoOrbit);
      if (typeof p.zoom === 'number') setZoom(p.zoom);
    });
  }, []);

  // 3D Camera Rotation, Target Focus Coordinates & Pinch-to-Zoom Refs
  const cameraRef = useRef({
    yaw: 0.25,
    pitch: 0.22,
    targetYaw: 0.25,
    targetPitch: 0.22,
    velYaw: 0,
    velPitch: 0,
    focusX: 0,
    focusY: 0,
    focusZ: 0,
    targetFocusX: 0,
    targetFocusY: 0,
    targetFocusZ: 0,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    pointerMoved: false,
    warpBoost: 0,
    initialPinchDist: 0,
    initialPinchZoom: 1.05
  });
  const shockwavesRef = useRef<Shockwave[]>([]);
  const polarJetsRef = useRef<PolarJetParticle[]>([]);
  const energyPacketsRef = useRef<FilamentPacket[]>([]);
  const warpRequestIdRef = useRef<number>(0);
  const warpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (warpTimerRef.current) clearTimeout(warpTimerRef.current);
    };
  }, []);

  const handleLayoutChange = (layout: 'quadrants' | 'rings' | 'spiral') => {
    setGalaxyLayout(layout);
    saveGalaxyPrefs({ layout });
  };

  // Reset Camera smoothly to galactic core nucleus
  const resetToNucleus = () => {
    triggerAndroidHaptic('light');
    cameraRef.current.targetFocusX = 0;
    cameraRef.current.targetFocusY = 0;
    cameraRef.current.targetFocusZ = 0;
    cameraRef.current.yaw = 0.25;
    cameraRef.current.pitch = 0.22;
    cameraRef.current.velYaw = 0;
    cameraRef.current.velPitch = 0;
    setZoom(1.05);
    setIsOrbitLocked(false);
  };

  // Do not inject unplayed global pop songs into the user's personal universe automatically

  // Trigger a Hyperjump Warp into an artist/vibe or return to universe
  const triggerWormholeWarp = async (query: string, label?: string) => {
    const reqId = ++warpRequestIdRef.current;
    if (warpTimerRef.current) {
      clearTimeout(warpTimerRef.current);
      warpTimerRef.current = null;
    }

    triggerAndroidHaptic('medium');
    setIsWarping(true);
    cameraRef.current.warpBoost = 1.0;

    if (!query.trim()) {
      setWormholeTracks(null);
      setActiveWormholeLabel('🌌 My Taste Universe');
      warpTimerRef.current = setTimeout(() => {
        if (reqId === warpRequestIdRef.current) {
          setIsWarping(false);
        }
      }, 650);
      return;
    }

    setActiveWormholeLabel(label || `🚀 ${query}`);
    try {
      const results = await searchTracks(query.trim());
      if (reqId !== warpRequestIdRef.current) return;
      if (results.length > 0) {
        setWormholeTracks(results.slice(0, 28));
      }
    } finally {
      if (reqId === warpRequestIdRef.current) {
        warpTimerRef.current = setTimeout(() => {
          if (reqId === warpRequestIdRef.current) {
            setIsWarping(false);
          }
        }, 750);
      }
    }
  };

  // Build Real User Taste Profile (Artist Affinity Map + Centroid 4D DNA)
  const userTasteProfile = useMemo(() => {
    const artistCounts = new Map<string, number>();
    const likedIds = new Set<string>();
    const recentIds = new Set<string>();
    const dnaSamples: SonicDNA[] = [];

    const addArtistSignal = (artistStr: string | undefined, weight: number) => {
      if (!artistStr) return;
      artistStr
        .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)
        .map((a) => a.trim().toLowerCase())
        .filter((a) => a.length > 1)
        .forEach((a) => {
          artistCounts.set(a, (artistCounts.get(a) || 0) + weight);
        });
    };

    for (const t of likedSongs) {
      if (!t?.id) continue;
      likedIds.add(t.id);
      addArtistSignal(t.artist, 3);
      dnaSamples.push(analyzeTrackSonicDNA(t).dna);
    }

    for (const r of recentlyPlayed) {
      const t = r?.track;
      if (!t?.id) continue;
      recentIds.add(t.id);
      addArtistSignal(t.artist, 2);
      dnaSamples.push(analyzeTrackSonicDNA(t).dna);
    }

    for (const p of playHistory) {
      if (p?.artist) addArtistSignal(p.artist, 1);
    }

    for (const pl of playlists) {
      for (const t of pl.tracks || []) {
        if (t?.artist) addArtistSignal(t.artist, 1);
      }
    }

    if (currentTrack) {
      addArtistSignal(currentTrack.artist, 3);
      dnaSamples.push(analyzeTrackSonicDNA(currentTrack).dna);
    }

    const userDna: SonicDNA =
      dnaSamples.length > 0
        ? {
            energy: Math.round(dnaSamples.reduce((s, d) => s + d.energy, 0) / dnaSamples.length),
            bass: Math.round(dnaSamples.reduce((s, d) => s + d.bass, 0) / dnaSamples.length),
            vocal: Math.round(dnaSamples.reduce((s, d) => s + d.vocal, 0) / dnaSamples.length),
            euphoria: Math.round(dnaSamples.reduce((s, d) => s + d.euphoria, 0) / dnaSamples.length)
          }
        : { energy: 76, bass: 74, vocal: 78, euphoria: 80 };

    return { artistCounts, likedIds, recentIds, userDna, hasHistory: dnaSamples.length > 0 };
  }, [likedSongs, recentlyPlayed, playHistory, playlists, currentTrack?.id]);

  // Build 3D StarNodes based on chosen formation: Quadrants, Radar Rings, or Spiral Galaxy
  const stars: StarNode3D[] = useMemo(() => {
    const map = new Map<string, { track: Track; source: StarNode3D['sourceLabel'] }>();

    if (wormholeTracks && wormholeTracks.length > 0) {
      for (const t of wormholeTracks) {
        if (t?.id) map.set(t.id, { track: t, source: 'Wormhole Discovery' });
      }
    } else {
      for (const t of likedSongs) {
        if (t?.id) map.set(t.id, { track: t, source: 'Liked Core' });
      }
      for (const r of recentlyPlayed) {
        const t = r?.track;
        if (t?.id && !map.has(t.id)) {
          map.set(t.id, { track: t, source: 'Recent Orbit' });
        }
      }
      for (const pl of playlists) {
        for (const t of pl.tracks || []) {
          if (t?.id && !map.has(t.id)) {
            map.set(t.id, { track: t, source: 'Recent Orbit' });
          }
        }
      }
      if (currentTrack?.id && !map.has(currentTrack.id)) {
        map.set(currentTrack.id, { track: currentTrack, source: 'Recent Orbit' });
      }
    }

    const entries = Array.from(map.values());
    const clusterBuckets: number[] = new Array(CLUSTERS.length).fill(0);
    const maxPerSector = Math.max(2, Math.ceil(entries.length / CLUSTERS.length));

    const rawNodes = entries.map(({ track, source }, idx) => {
      getCachedAlbumImage(track.thumbnail || track.thumbnailUrl);

      const { dna, clusterIndex: primaryCluster } = analyzeTrackSonicDNA(track);
      let clusterIndex = primaryCluster;
      if (entries.length >= CLUSTERS.length && clusterBuckets[primaryCluster] >= maxPerSector) {
        const rankedSectors = CLUSTERS.map((c, i) => ({
          i,
          score: computeDnaCosineSimilarity(dna, c.centroidDna)
        })).sort((a, b) => b.score - a.score);
        const available = rankedSectors.find((s) => clusterBuckets[s.i] < maxPerSector);
        if (available) clusterIndex = available.i;
      }
      const cluster = CLUSTERS[clusterIndex];
      const rankInCluster = clusterBuckets[clusterIndex]++;

      const sonicSimilarityPct = computeDnaCosineSimilarity(dna, userTasteProfile.userDna);

      const trackArtists = (track.artist || '')
        .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)
        .map((a) => a.trim().toLowerCase())
        .filter(Boolean);

      let artistPlayCount = 0;
      for (const a of trackArtists) {
        artistPlayCount += userTasteProfile.artistCounts.get(a) || 0;
      }

      const isLiked = userTasteProfile.likedIds.has(track.id);
      const isRecent = userTasteProfile.recentIds.has(track.id);

      const artistAffinityPct =
        artistPlayCount > 0
          ? clamp(72 + Math.min(27, artistPlayCount * 6), 72, 99)
          : clamp(sonicSimilarityPct - 8, 55, 84);

      const vibeSynergyPct = computeDnaCosineSimilarity(dna, cluster.centroidDna);

      let affinityScore = Math.round(
        sonicSimilarityPct * 0.48 +
          artistAffinityPct * 0.32 +
          vibeSynergyPct * 0.2 +
          (isLiked ? 7 : isRecent ? 4 : 0)
      );
      affinityScore = clamp(affinityScore, 58, 99);

      let reason = '';
      if (isLiked) {
        reason = `Saved in Liked Songs • ${sonicSimilarityPct}% 4D Cosine DNA resonance`;
      } else if (isRecent) {
        reason = `In Recent Rotation • ${sonicSimilarityPct}% Sonic DNA alignment`;
      } else if (artistPlayCount >= 2) {
        reason = `Artist appears ${artistPlayCount}× in library • ${sonicSimilarityPct}% DNA match`;
      } else if (artistPlayCount === 1) {
        reason = `Familiar artist • ${vibeSynergyPct}% ${cluster.shortName} sector synergy`;
      } else {
        reason = `Discovery Star • ${sonicSimilarityPct}% Cosine DNA match to your taste`;
      }

      const h = hashString(track.id + track.title);

      // Distinct 3D positions based on 8-sector galaxyLayout formation
      let x = 0;
      let y = 0;
      let z = 0;

      if (galaxyLayout === 'rings') {
        // Concentric Radar Rings evenly distributed across 0.28..1.12 so stars never clump in the core
        const ringT = (idx + 0.5) / Math.max(1, entries.length);
        const normalizedDist = 0.28 + Math.sqrt(ringT) * 0.84;
        const angle = idx * 2.39996 + clusterIndex * (Math.PI / 4);
        x = Math.cos(angle) * normalizedDist;
        z = Math.sin(angle) * normalizedDist;
        y = (((h % 100) / 100) - 0.5) * 0.34;
      } else if (galaxyLayout === 'spiral') {
        // Majestic Logarithmic 8-Arm Spiral Galaxy
        const armOffset = clusterIndex * (Math.PI / 4);
        const spiralProgress = (rankInCluster + 1) / Math.max(2, entries.length / CLUSTERS.length);
        const armAngle = armOffset + spiralProgress * Math.PI * 2.3;
        const radius = 0.24 + Math.sqrt(spiralProgress) * 0.92;
        const spreadJitter = (((h % 100) / 100) - 0.5) * 0.14;
        x = Math.cos(armAngle) * (radius + spreadJitter);
        z = Math.sin(armAngle) * (radius + spreadJitter);
        // Galactic disk thickness tapers outward
        const diskThickness = 0.24 * (1 - Math.min(0.8, radius * 0.55)) + 0.05;
        y = (((h >> 4) % 100) / 100 - 0.5) * diskThickness;
      } else {
        // 8-Sector Constellations: wide golden-angle spiral around expanded sector centroids
        const goldenAngle = rankInCluster * 2.39996 + clusterIndex * 0.785;
        const ringStep = 0.14 + Math.sqrt(rankInCluster + 1) * 0.09;
        const spreadZ = (((h >> 4) % 100) / 100 - 0.5) * 0.42;
        x = cluster.cx * 1.45 + Math.cos(goldenAngle) * Math.min(0.46, ringStep);
        y = cluster.cy * 1.45 + Math.sin(goldenAngle) * Math.min(0.42, ringStep);
        z = cluster.cz * 1.3 + spreadZ;
      }

      // High-affinity stars (> 90%) or core favorites earn planetary rings
      const hasPlanetaryRing = affinityScore >= 91 || isLiked;
      const parsecDistance = +(1.2 + ((100 - affinityScore) / 42) * 27.3).toFixed(1);

      return {
        id: track.id,
        track,
        clusterIndex,
        clusterName: cluster.name,
        color: cluster.color,
        secondaryColor: cluster.secondary,
        x,
        y,
        z,
        baseRadius: isLiked ? 11.5 : isRecent ? 10.2 : 9.0,
        orbitSpeed: 0.1 + (h % 8) * 0.015,
        phase: (h % 628) / 100,
        affinityScore,
        dna,
        matchBreakdown: {
          sonicSimilarityPct,
          artistAffinityPct,
          vibeSynergyPct,
          artistPlayCount,
          isLiked,
          isRecent,
          reason
        },
        sourceLabel: source,
        hasPlanetaryRing,
        parsecDistance
      };
    });

    return rawNodes.sort((a, b) => b.affinityScore - a.affinityScore);
  }, [wormholeTracks, likedSongs, recentlyPlayed, playlists, currentTrack, userTasteProfile, galaxyLayout]);

  useEffect(() => {
    if (stars.length === 0) return;
    if (currentTrack) {
      const playingNode = stars.find((s) => s.id === currentTrack.id);
      if (playingNode) {
        setSelectedStar(playingNode);
        return;
      }
    }
    if (!selectedStar || !stars.some((s) => s.id === selectedStar.id)) {
      setSelectedStar(stars[0]);
    } else {
      const updated = stars.find((s) => s.id === selectedStar.id);
      if (updated) setSelectedStar(updated);
    }
  }, [stars, currentTrack?.id]);

  // Harmonic resonance filaments linking stars with > 80% Sonic DNA Cosine Similarity
  const constellationFilaments = useMemo<ConstellationFilament[]>(() => {
    const list: ConstellationFilament[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < stars.length; i++) {
      const a = stars[i];
      const matches = stars
        .filter((b) => b.id !== a.id)
        .map((b) => ({ b, sim: computeDnaCosineSimilarity(a.dna, b.dna) }))
        .filter((m) => m.sim >= 88)
        .sort((x, y) => y.sim - x.sim)
        .slice(0, 1);

      for (const m of matches) {
        const key = a.id < m.b.id ? `${a.id}_${m.b.id}` : `${m.b.id}_${a.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push({ aId: a.id, bId: m.b.id, sim: m.sim, color: a.color });
        }
      }
    }
    return list;
  }, [stars]);

  // Synchronized state refs for 120fps canvas rendering loop
  const starsRef = useRef<StarNode3D[]>(stars);
  const selectedStarRef = useRef<StarNode3D | null>(selectedStar);
  const hoveredStarIdRef = useRef<string | null>(hoveredStarId);
  const activeClusterFilterRef = useRef<number | null>(activeClusterFilter);
  const rosterSearchRef = useRef<string>(rosterSearch);
  const galaxyLayoutRef = useRef<'quadrants' | 'rings' | 'spiral'>(galaxyLayout);
  const zoomRef = useRef<number>(zoom);
  const autoOrbitRef = useRef<boolean>(autoOrbit);
  const currentTrackIdRef = useRef<string | undefined>(currentTrack?.id);
  const isCinematicTourRef = useRef<boolean>(isCinematicTour);
  const showCoordinateGridRef = useRef<boolean>(showCoordinateGrid);
  const showConstellationFilamentsRef = useRef<boolean>(showConstellationFilaments);
  const audioReactivityModeRef = useRef<'dynamic' | 'ambient' | 'off'>(audioReactivityMode);
  const isOrbitLockedRef = useRef<boolean>(isOrbitLocked);
  const constellationFilamentsRef = useRef<ConstellationFilament[]>(constellationFilaments);

  starsRef.current = stars;
  selectedStarRef.current = selectedStar;
  hoveredStarIdRef.current = hoveredStarId;
  activeClusterFilterRef.current = activeClusterFilter;
  rosterSearchRef.current = rosterSearch;
  galaxyLayoutRef.current = galaxyLayout;
  zoomRef.current = zoom;
  autoOrbitRef.current = autoOrbit;
  currentTrackIdRef.current = currentTrack?.id;
  isCinematicTourRef.current = isCinematicTour;
  showCoordinateGridRef.current = showCoordinateGrid;
  showConstellationFilamentsRef.current = showConstellationFilaments;
  audioReactivityModeRef.current = audioReactivityMode;
  isOrbitLockedRef.current = isOrbitLocked;
  constellationFilamentsRef.current = constellationFilaments;

  // Cinematic Tour autonomous step effect
  useEffect(() => {
    if (!isCinematicTour || stars.length === 0) return;
    const interval = setInterval(() => {
      const curId = selectedStarRef.current?.id;
      const curIdx = stars.findIndex((s) => s.id === curId);
      const nextIdx = (curIdx + 1) % stars.length;
      const nextStar = stars[nextIdx];
      if (!nextStar) return;

      const angle = Math.atan2(nextStar.z, nextStar.x);
      cameraRef.current.targetYaw = angle;
      cameraRef.current.targetPitch = nextStar.y * 0.8;
      cameraRef.current.targetFocusX = nextStar.x;
      cameraRef.current.targetFocusY = nextStar.y;
      cameraRef.current.targetFocusZ = nextStar.z;
      selectedStarRef.current = nextStar;
      setSelectedStar(nextStar);
      unlockAudioEngine();
      playTrackWithSmartQueue(nextStar.track);
    }, 7000);
    return () => clearInterval(interval);
  }, [isCinematicTour, stars]);

  // 120fps 3D Audio-Reactive Canvas Universe Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let time = 0;
    let lastNow = performance.now();
    let lastFrameTime = performance.now();
    let smoothZoom = zoomRef.current;
    const isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 768 || /Mobi|Android|iPhone/i.test(navigator.userAgent));
    const projectedMap = new Map<string, ProjectedStar>();
    const hoverMixMap = new Map<string, number>();
    const selectMixMap = new Map<string, number>();
    let pointerX = -9999;
    let pointerY = -9999;
    const freqBins = new Uint8Array(64);

    // Initial background deep-space particles (throttled on mobile for battery preservation)
    const particleCount = isMobile ? 65 : 160;
    const bgParticles: BackgroundParticle[] = Array.from({ length: particleCount }, (_, i) => {
      const palette = ['#ffffff', '#f43f5e', '#a855f7', '#06b6d4', '#f59e0b', '#38bdf8'];
      return {
        x: (Math.random() - 0.5) * 3.0,
        y: (Math.random() - 0.5) * 2.4,
        z: Math.random() * 2.4 - 1.2,
        size: 0.6 + Math.random() * 1.9,
        color: palette[i % palette.length],
        twinklePhase: Math.random() * Math.PI * 2,
        speedZ: 0.02 + Math.random() * 0.04
      };
    });

    // Relativistic polar jet particles for galactic black hole core
    polarJetsRef.current = Array.from({ length: 36 }, (_, i) => ({
      y: (i % 2 === 0 ? 1 : -1) * (0.05 + Math.random() * 0.45),
      xOffset: (Math.random() - 0.5) * 0.03,
      zOffset: (Math.random() - 0.5) * 0.03,
      speed: 0.15 + Math.random() * 0.35,
      size: 0.8 + Math.random() * 1.6,
      alpha: 0.2 + Math.random() * 0.7,
      color: i % 2 === 0 ? '#38bdf8' : '#c084fc'
    }));

    // Traveling harmonic energy quantum packets
    energyPacketsRef.current = Array.from({ length: 28 }, (_, i) => ({
      filamentIdx: i % Math.max(1, constellationFilamentsRef.current.length),
      progress: Math.random(),
      speed: 0.16 + Math.random() * 0.28,
      size: 1.4 + Math.random() * 1.6,
      color: ['#6ee7b7', '#38bdf8', '#c084fc', '#f43f5e', '#facc15'][i % 5]
    }));

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvas.width = Math.floor(rect.width * dpr);
        canvas.height = Math.floor(rect.height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    resize();
    window.addEventListener('resize', resize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
    if (resizeObserver) {
      resizeObserver.observe(canvas);
    }

    // Pointer & Gesture Listeners (with multi-pointer pinch-to-zoom & origin safety)
    const activePointers = new Map<number, { x: number; y: number }>();
    let dragOriginOnCanvas = false;

    const resetGestureState = () => {
      cameraRef.current.isDragging = false;
      cameraRef.current.initialPinchDist = 0;
      dragOriginOnCanvas = false;
      canvas.style.cursor = hoveredStarIdRef.current ? 'pointer' : 'grab';
    };

    const onPointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        cameraRef.current.initialPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        cameraRef.current.initialPinchZoom = zoomRef.current;
        cameraRef.current.isDragging = false;
        cameraRef.current.pointerMoved = true;
        return;
      }
      if (activePointers.size === 1) {
        dragOriginOnCanvas = true;
        cameraRef.current.isDragging = true;
        cameraRef.current.pointerMoved = false;
        cameraRef.current.dragStartX = e.clientX;
        cameraRef.current.dragStartY = e.clientY;
        canvas.style.cursor = 'grabbing';
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (activePointers.size >= 2 && cameraRef.current.initialPinchDist > 0) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const scale = dist / cameraRef.current.initialPinchDist;
        const nextZoom = Math.max(
          0.55,
          Math.min(3.6, +(cameraRef.current.initialPinchZoom * scale).toFixed(2))
        );
        setZoom(nextZoom);
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      pointerX = mx;
      pointerY = my;

      if (cameraRef.current.isDragging && dragOriginOnCanvas) {
        const dx = e.clientX - cameraRef.current.dragStartX;
        const dy = e.clientY - cameraRef.current.dragStartY;
        if (Math.hypot(dx, dy) > 4) {
          cameraRef.current.pointerMoved = true;
        }
        cameraRef.current.yaw += dx * 0.0055;
        cameraRef.current.pitch = Math.max(
          -0.85,
          Math.min(0.85, cameraRef.current.pitch + dy * 0.0045)
        );
        cameraRef.current.velYaw = dx * 0.0008;
        cameraRef.current.velPitch = dy * 0.0006;
        cameraRef.current.dragStartX = e.clientX;
        cameraRef.current.dragStartY = e.clientY;
        return;
      }

      let found: string | null = null;
      let minDist = Infinity;
      for (const p of projectedMap.values()) {
        const dx = mx - p.sx;
        const dy = my - p.sy;
        const dist = Math.hypot(dx, dy);
        const hitR = p.drawR + 14;
        if (dist <= hitR && dist < minDist) {
          minDist = dist;
          found = p.node.id;
        }
      }
      canvas.style.cursor = found ? 'pointer' : 'grab';
      if (hoveredStarIdRef.current !== found) {
        hoveredStarIdRef.current = found;
        setHoveredStarId(found);
      }
    };

    const onPointerLeave = () => {
      pointerX = -9999;
      pointerY = -9999;
      if (hoveredStarIdRef.current !== null) {
        hoveredStarIdRef.current = null;
        setHoveredStarId(null);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) {
        cameraRef.current.initialPinchDist = 0;
      }
      if (activePointers.size === 0) {
        resetGestureState();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) {
        cameraRef.current.initialPinchDist = 0;
      }
      const hadCanvasOrigin = dragOriginOnCanvas;
      const wasDragging = cameraRef.current.pointerMoved;
      if (activePointers.size === 0) {
        resetGestureState();
      }

      if (!hadCanvasOrigin || wasDragging || activePointers.size > 0) return;

      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const sorted = Array.from(projectedMap.values()).sort((a, b) => a.depthZ - b.depthZ);
      for (const p of sorted) {
        const dx = mx - p.sx;
        const dy = my - p.sy;
        if (dx * dx + dy * dy <= (p.drawR + 14) * (p.drawR + 14)) {
          triggerAndroidHaptic('light');
          shockwavesRef.current.push({
            x: p.sx,
            y: p.sy,
            radius: p.drawR,
            maxRadius: p.drawR * 5.8,
            color: p.node.color,
            alpha: 0.95
          });

          if (selectedStarRef.current?.id === p.node.id) {
            unlockAudioEngine();
            playTrackWithSmartQueue(p.node.track);
          } else {
            selectedStarRef.current = p.node;
            setSelectedStar(p.node);
          }
          return;
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.12 : -0.12;
      setZoom((z) => Math.max(0.55, Math.min(3.6, +(z + delta).toFixed(2))));
    };

    const onDblClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const sorted = Array.from(projectedMap.values()).sort((a, b) => a.depthZ - b.depthZ);
      let hit = false;
      for (const p of sorted) {
        const dx = mx - p.sx;
        const dy = my - p.sy;
        if (dx * dx + dy * dy <= (p.drawR + 16) * (p.drawR + 16)) {
          hit = true;
          triggerAndroidHaptic('medium');
          setSelectedStar(p.node);
          cameraRef.current.targetFocusX = p.node.x;
          cameraRef.current.targetFocusY = p.node.y;
          cameraRef.current.targetFocusZ = p.node.z;
          setZoom(1.35);
          setIsOrbitLocked(true);
          break;
        }
      }
      if (!hit) {
        resetToNucleus();
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', onDblClick);

    // 3D Perspective Projection Math with Camera Focus Translation
    const project3D = (
      x: number,
      y: number,
      z: number,
      cx: number,
      cy: number,
      baseScale: number
    ) => {
      const { yaw, pitch, focusX, focusY, focusZ } = cameraRef.current;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);

      const dx = x - focusX;
      const dy = y - focusY;
      const dz = z - focusZ;

      const rx = dx * cosY - dz * sinY;
      const rz1 = dx * sinY + dz * cosY;

      const ry = dy * cosP - rz1 * sinP;
      const rz = dy * sinP + rz1 * cosP;

      const fov = 1.95;
      const perspective = fov / Math.max(0.35, fov + rz);
      return {
        sx: cx + rx * baseScale * perspective,
        sy: cy + ry * baseScale * perspective,
        scale: perspective,
        depthZ: rz
      };
    };

    let lastFftSampleTime = 0;
    let cachedHasLiveAudio = false;
    let cachedBassEnergy = 0;
    let cachedMidEnergy = 0;
    let cachedTrebleEnergy = 0;

    const render = (now: number) => {
      // 1. Tab Inactive / Hidden Optimization: Completely stop animation loop when tab is backgrounded
      if (document.hidden) {
        rafId = 0;
        return;
      }

      // 2. Battery & Thermal Optimization: Adaptive frame limiter (35 FPS on mobile, 65 FPS on desktop)
      const minInterval = isMobile ? 1000 / 38 : 1000 / 68;
      if (now - lastFrameTime < minInterval) {
        rafId = requestAnimationFrame(render);
        return;
      }
      lastFrameTime = now;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      time += dt;

      smoothZoom += (zoomRef.current - smoothZoom) * Math.min(1, dt * 12);

      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width <= 0 || height <= 0) {
        rafId = requestAnimationFrame(render);
        return;
      }
      const cx = width / 2;
      const cy = height / 2;
      const baseScale = Math.min(width, height) * 0.54 * smoothZoom;

      const currentStars = starsRef.current;
      const currentSelected = selectedStarRef.current;
      const currentHoveredId = hoveredStarIdRef.current;
      const clusterFilter = activeClusterFilterRef.current;
      const layoutMode = galaxyLayoutRef.current;
      const playingTrackId = currentTrackIdRef.current;
      const isTour = isCinematicTourRef.current;
      const showGrid = showCoordinateGridRef.current;

      // Smooth focus target interpolation for cinematic flythrough
      const focusLerp = Math.min(1, dt * 3.8);
      cameraRef.current.focusX += (cameraRef.current.targetFocusX - cameraRef.current.focusX) * focusLerp;
      cameraRef.current.focusY += (cameraRef.current.targetFocusY - cameraRef.current.focusY) * focusLerp;
      cameraRef.current.focusZ += (cameraRef.current.targetFocusZ - cameraRef.current.focusZ) * focusLerp;

      let bassEnergy = 0;
      let midEnergy = 0;
      let trebleEnergy = 0;
      const fxMode = audioReactivityModeRef.current;
      const playerSnapshot = usePlayerStore.getState();
      const isAudiblyPlaying =
        playerSnapshot.isPlaying && !playerSnapshot.isMuted && playerSnapshot.volume > 0.02;

      if (fxMode === 'dynamic') {
        if (time - lastFftSampleTime >= 0.032) {
          lastFftSampleTime = time;
          cachedHasLiveAudio = isAudiblyPlaying && getAudioFrequencyData(freqBins);
          if (cachedHasLiveAudio) {
            let bSum = 0;
            for (let i = 0; i < 10; i++) bSum += freqBins[i];
            const rawBass = bSum / (10 * 255);
            cachedBassEnergy = Math.pow(rawBass, 1.25) * 1.2;

            let mSum = 0;
            for (let i = 10; i < 32; i++) mSum += freqBins[i];
            const rawMid = mSum / (22 * 255);
            cachedMidEnergy = Math.pow(rawMid, 1.15) * 1.1;

            let tSum = 0;
            for (let i = 32; i < 60; i++) tSum += freqBins[i];
            const rawTreble = tSum / (28 * 255);
            cachedTrebleEnergy = Math.pow(rawTreble, 1.15) * 1.1;
          } else if (isAudiblyPlaying) {
            cachedBassEnergy = 0.28 + Math.pow(Math.sin(time * 3.8) * 0.5 + 0.5, 2) * 0.35;
            cachedMidEnergy = 0.22 + Math.sin(time * 5.2) * 0.15;
            cachedTrebleEnergy = 0.18 + Math.cos(time * 4.4) * 0.14;
          } else {
            cachedBassEnergy = 0;
            cachedMidEnergy = 0;
            cachedTrebleEnergy = 0;
          }
        }
        bassEnergy = cachedBassEnergy;
        midEnergy = cachedMidEnergy;
        trebleEnergy = cachedTrebleEnergy;
      } else if (fxMode === 'ambient') {
        cachedHasLiveAudio = false;
        bassEnergy = 0.14 + Math.sin(time * 1.8) * 0.08;
        midEnergy = 0.12 + Math.cos(time * 2.2) * 0.06;
        trebleEnergy = 0.1 + Math.sin(time * 2.6) * 0.05;
      } else {
        cachedHasLiveAudio = false;
        bassEnergy = 0;
        midEnergy = 0;
        trebleEnergy = 0;
      }

      // Camera Orbit & Glide Mechanics
      if (!cameraRef.current.isDragging) {
        if (isTour) {
          cameraRef.current.yaw += (cameraRef.current.targetYaw - cameraRef.current.yaw) * dt * 1.5;
          cameraRef.current.pitch += (cameraRef.current.targetPitch - cameraRef.current.pitch) * dt * 1.5;
        } else if (autoOrbitRef.current) {
          const hoverBrake = currentHoveredId ? 0.1 : 1.0;
          cameraRef.current.yaw += dt * (0.075 + bassEnergy * 0.05) * hoverBrake;
        } else {
          cameraRef.current.yaw += cameraRef.current.velYaw;
          cameraRef.current.pitch = Math.max(
            -0.85,
            Math.min(0.85, cameraRef.current.pitch + cameraRef.current.velPitch)
          );
          cameraRef.current.velYaw *= 0.93;
          cameraRef.current.velPitch *= 0.93;
        }
      }

      if (cameraRef.current.warpBoost > 0.01) {
        cameraRef.current.warpBoost *= 0.91;
      }

      // Deep-Space Realism Backdrop + Faint Milky Way Dust Band
      const bgGrad = ctx.createRadialGradient(
        cx,
        cy,
        8,
        cx,
        cy,
        Math.max(width, height) * 0.85
      );
      bgGrad.addColorStop(0, '#070912');
      bgGrad.addColorStop(0.45, '#030409');
      bgGrad.addColorStop(1, '#010103');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle diagonal Milky Way dust band
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.42 + cameraRef.current.yaw * 0.08);
      const milkyGrad = ctx.createLinearGradient(0, -height * 0.28, 0, height * 0.28);
      milkyGrad.addColorStop(0, 'rgba(15, 23, 42, 0)');
      milkyGrad.addColorStop(0.5, `rgba(148, 163, 184, ${0.045 + bassEnergy * 0.015})`);
      milkyGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = milkyGrad;
      ctx.fillRect(-width, -height * 0.28, width * 2, height * 0.56);
      ctx.restore();

      // 1. Draw 3D Astrolabe Celestial Coordinate Grid (Elevation & Azimuth - Minimalist)
      if (showGrid) {
        ctx.save();
        const gridRings = [0.35, 0.65];
        gridRings.forEach((r, idx) => {
          ctx.beginPath();
          const segments = 48;
          for (let i = 0; i <= segments; i++) {
            const ang = (i / segments) * Math.PI * 2;
            const px = Math.cos(ang) * r;
            const pz = Math.sin(ang) * r;
            const proj = project3D(px, 0, pz, cx, cy, baseScale);
            if (i === 0) ctx.moveTo(proj.sx, proj.sy);
            else ctx.lineTo(proj.sx, proj.sy);
          }
          ctx.strokeStyle =
            layoutMode === 'rings'
              ? `rgba(56, 189, 248, ${0.06 - idx * 0.02})`
              : `rgba(255, 255, 255, ${0.03 + idx * 0.01})`;
          ctx.lineWidth = 0.75;
          ctx.stroke();

          // Minimal Subtle Markers
          if (idx === 1) {
            const angles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
            const labels = ['00h', '06h', '12h', '18h'];
            angles.forEach((ang, aIdx) => {
              const proj = project3D(Math.cos(ang) * r, 0, Math.sin(ang) * r, cx, cy, baseScale);
              ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
              ctx.font = '600 7px Inter, monospace';
              ctx.textAlign = 'center';
              ctx.fillText(labels[aIdx], proj.sx, proj.sy - 3);
            });
          }
        });
        ctx.restore();
      }

      // 2. Draw Galactic Accretion Core & Supermassive Quasar at (0, 0, 0) - Modern & Clean
      const coreProj = project3D(0, 0, 0, cx, cy, baseScale);
      const isCoreVisible = coreProj.depthZ > -1.5;

      if (isCoreVisible) {
        ctx.save();
        const coreBaseRadius = 18 + bassEnergy * 15;
        const coreRadius = coreBaseRadius * coreProj.scale;

        // Outer Gravitational Lensing & Accretion Flare Glow
        const outerGlowRadius = coreRadius * (4.2 + bassEnergy * 1.2);
        const diskGrad = ctx.createRadialGradient(
          coreProj.sx,
          coreProj.sy,
          coreRadius * 0.35,
          coreProj.sx,
          coreProj.sy,
          outerGlowRadius
        );
        diskGrad.addColorStop(0, 'rgba(236, 72, 153, 0.75)'); // Quasar magenta
        diskGrad.addColorStop(0.22, 'rgba(168, 85, 247, 0.55)'); // Andromeda violet
        diskGrad.addColorStop(0.48, 'rgba(56, 189, 248, 0.25)'); // Cyber cyan
        diskGrad.addColorStop(0.78, 'rgba(245, 158, 11, 0.08)'); // Solaris gold
        diskGrad.addColorStop(1, 'transparent');
        ctx.fillStyle = diskGrad;
        ctx.beginPath();
        ctx.arc(coreProj.sx, coreProj.sy, outerGlowRadius, 0, Math.PI * 2);
        ctx.fill();

        // Minimal Modern Accretion Disk (Soft Ethereal Plasma without Wireframe Clutter)
        const diskAngle = cameraRef.current.pitch * 0.65 + 0.32;
        const diskMajor = coreRadius * 2.8;
        const diskMinor = coreRadius * 0.95;

        ctx.save();
        ctx.translate(coreProj.sx, coreProj.sy);
        ctx.rotate(diskAngle);

        const accretionGrad = ctx.createRadialGradient(0, 0, coreRadius * 0.85, 0, 0, diskMajor);
        accretionGrad.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
        accretionGrad.addColorStop(0.35, 'rgba(103, 232, 249, 0.20)');
        accretionGrad.addColorStop(0.70, 'rgba(168, 85, 247, 0.08)');
        accretionGrad.addColorStop(1, 'transparent');

        ctx.fillStyle = accretionGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, diskMajor, diskMinor, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Innermost Stable Circular Orbit (ISCO) Photon Sphere Ring
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4 + bassEnergy * 1.5;
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 18 + bassEnergy * 16;
        ctx.beginPath();
        ctx.arc(coreProj.sx, coreProj.sy, coreRadius * 0.98, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Pure Pitch-Black Event Horizon Void
        ctx.fillStyle = '#010103';
        ctx.beginPath();
        ctx.arc(coreProj.sx, coreProj.sy, coreRadius * 0.88, 0, Math.PI * 2);
        ctx.fill();

        // Gravitational Lensing Chromatic Ring
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.75)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(coreProj.sx, coreProj.sy, coreRadius * 0.92, 0, Math.PI * 2);
        ctx.stroke();

        // Relativistic Polar Jets with Helical Particle Swirl
        for (const jet of polarJetsRef.current) {
          jet.y += jet.speed * dt * (1 + bassEnergy * 1.8) * (jet.y > 0 ? 1 : -1);
          if (Math.abs(jet.y) > 0.8) {
            jet.y = (jet.y > 0 ? 1 : -1) * (0.04 + Math.random() * 0.08);
          }
          const swirlAngle = time * 7.5 + jet.y * 12;
          const swirlRadius = 0.018 * (1 + Math.abs(jet.y) * 1.5);
          const jx = jet.xOffset + Math.cos(swirlAngle) * swirlRadius;
          const jz = jet.zOffset + Math.sin(swirlAngle) * swirlRadius;

          const jProj = project3D(jx, jet.y, jz, cx, cy, baseScale);
          const jetAlpha = jet.alpha * (1 - Math.abs(jet.y) / 0.8) * (0.5 + bassEnergy * 0.5);

          ctx.fillStyle = jet.color;
          ctx.globalAlpha = Math.max(0, Math.min(1, jetAlpha));
          ctx.beginPath();
          ctx.arc(jProj.sx, jProj.sy, jet.size * jProj.scale * (1 + bassEnergy * 0.6), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.restore();
      }

      // 3. Draw 3D Deep-Space Starfield & Hyperjump Warp Streaks
      const warp = cameraRef.current.warpBoost;
      for (const pt of bgParticles) {
        const proj = project3D(pt.x, pt.y, pt.z, cx, cy, baseScale * 1.15);
        const twinkle = 0.35 + 0.65 * Math.sin(time * 2.4 + pt.twinklePhase);
        const r = pt.size * proj.scale * (1 + trebleEnergy * 0.45);

        if (warp > 0.05) {
          const dirX = proj.sx - cx;
          const dirY = proj.sy - cy;
          ctx.strokeStyle = pt.color;
          ctx.globalAlpha = Math.min(1, twinkle * 0.85);
          ctx.lineWidth = Math.max(1, r);
          ctx.beginPath();
          ctx.moveTo(proj.sx, proj.sy);
          ctx.lineTo(proj.sx + dirX * warp * 0.42, proj.sy + dirY * warp * 0.42);
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.globalAlpha = twinkle * 0.65;
          ctx.beginPath();
          ctx.arc(proj.sx, proj.sy, Math.max(0.5, r), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // 4. Volumetric Nebula Clouds in Quadrants Mode
      if (layoutMode === 'quadrants') {
        CLUSTERS.forEach((cluster, idx) => {
          if (clusterFilter !== null && clusterFilter !== idx) return;
          const proj = project3D(cluster.cx, cluster.cy, cluster.cz, cx, cy, baseScale);
          const nebulaR = (150 + bassEnergy * 42) * proj.scale * smoothZoom;

          const grad = ctx.createRadialGradient(proj.sx, proj.sy, 4, proj.sx, proj.sy, nebulaR);
          grad.addColorStop(0, `${cluster.color}38`);
          grad.addColorStop(0.45, `${cluster.secondary}14`);
          grad.addColorStop(1, 'transparent');

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(proj.sx, proj.sy, nebulaR, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = `${cluster.secondary}55`;
          ctx.font = '700 9px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`✦ ${cluster.name.toUpperCase()}`, proj.sx, proj.sy - nebulaR * 0.65);
        });
      }

      // 5. Project all visible 3D StarNodes (filtering by active sector & search query)
      projectedMap.clear();
      const searchQ = rosterSearchRef.current.trim().toLowerCase();
      const visibleNodes = currentStars.filter((s) => {
        if (clusterFilter !== null && s.clusterIndex !== clusterFilter) return false;
        if (searchQ) {
          const title = (s.track.title || '').toLowerCase();
          const artist = (s.track.artist || '').toLowerCase();
          const sector = (s.clusterName || '').toLowerCase();
          if (!title.includes(searchQ) && !artist.includes(searchQ) && !sector.includes(searchQ)) return false;
        }
        return true;
      });

      const lerpSpeed = Math.min(1, dt * 14);
      for (const node of visibleNodes) {
        const targetHover = currentHoveredId === node.id ? 1 : 0;
        const prevHover = hoverMixMap.get(node.id) ?? 0;
        const nextHover = prevHover + (targetHover - prevHover) * lerpSpeed;
        hoverMixMap.set(node.id, nextHover);

        const targetSelect = currentSelected?.id === node.id ? 1 : 0;
        const prevSelect = selectMixMap.get(node.id) ?? 0;
        const nextSelect = prevSelect + (targetSelect - prevSelect) * lerpSpeed;
        selectMixMap.set(node.id, nextSelect);

        const orbitAngle = time * node.orbitSpeed + node.phase;
        const wobbleScale = 1 - nextHover * 0.85;
        const ox = node.x + Math.cos(orbitAngle) * 0.016 * wobbleScale;
        const oy = node.y + Math.sin(orbitAngle * 1.3) * 0.016 * wobbleScale;
        const oz = node.z + Math.sin(orbitAngle) * 0.016 * wobbleScale;

        const proj = project3D(ox, oy, oz, cx, cy, baseScale);

        const magX = nextHover > 0.01 && pointerX > 0 ? (pointerX - proj.sx) * 0.18 * nextHover : 0;
        const magY = nextHover > 0.01 && pointerY > 0 ? (pointerY - proj.sy) * 0.18 * nextHover : 0;

        const drawR = node.baseRadius * proj.scale * Math.sqrt(smoothZoom);
        projectedMap.set(node.id, {
          node,
          sx: proj.sx + magX,
          sy: proj.sy + magY,
          scale: proj.scale,
          depthZ: proj.depthZ,
          drawR
        });
      }

      const backToFront = Array.from(projectedMap.values()).sort((a, b) => {
        // Active hovered star must always render on top in the foreground so its artwork is fully visible
        if (a.node.id === currentHoveredId) return 1;
        if (b.node.id === currentHoveredId) return -1;
        // Selected star renders right below hovered star, but above background stars
        if (a.node.id === currentSelected?.id) return 1;
        if (b.node.id === currentSelected?.id) return -1;
        // Standard 3D depth sort (far to near)
        return b.depthZ - a.depthZ;
      });

      // 6. Draw Harmonic Resonance Constellation Filaments (Delicate & Minimal Starlight Threads)
      const showFilaments = showConstellationFilamentsRef.current;
      const focusId = currentHoveredId || currentSelected?.id;
      const focusProj = focusId ? projectedMap.get(focusId) : null;

      if (showFilaments) {
        ctx.save();
        const filList = constellationFilamentsRef.current;
        const maxFilaments = isMobile ? Math.min(filList.length, 36) : filList.length;
        for (let i = 0; i < maxFilaments; i++) {
          const fil = filList[i];
          const a = projectedMap.get(fil.aId);
          const b = projectedMap.get(fil.bId);
          if (!a || !b) continue;

          // Parsec distance and depth fade
          const avgDepth = (a.depthZ + b.depthZ) / 2;
          const depthAlpha = Math.max(0.06, Math.min(1, 1 - avgDepth * 0.42));
          const simAlpha = Math.min(0.4, (fil.sim - 80) / 40);
          const filamentAlpha = simAlpha * depthAlpha * (0.16 + midEnergy * 0.12);

          const grad = ctx.createLinearGradient(a.sx, a.sy, b.sx, b.sy);
          grad.addColorStop(0, `${a.node.color}${Math.round(filamentAlpha * 255).toString(16).padStart(2, '0')}`);
          grad.addColorStop(0.5, `rgba(255, 255, 255, ${filamentAlpha * 0.35})`);
          grad.addColorStop(1, `${b.node.color}${Math.round(filamentAlpha * 255).toString(16).padStart(2, '0')}`);

          ctx.strokeStyle = grad;
          ctx.lineWidth = (0.7 + trebleEnergy * 0.3) * Math.min(a.scale, b.scale);
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
          ctx.stroke();
        }

        // Render Subtle Stardust Packets along Active Filaments
        if (filList.length > 0) {
          for (const pkt of energyPacketsRef.current) {
            if (pkt.filamentIdx >= filList.length) {
              pkt.filamentIdx = Math.floor(Math.random() * filList.length);
            }
            const fil = filList[pkt.filamentIdx];
            if (!fil) continue;
            const a = projectedMap.get(fil.aId);
            const b = projectedMap.get(fil.bId);
            if (!a || !b) continue;

            pkt.progress += pkt.speed * dt * (1 + trebleEnergy * 1.6);
            if (pkt.progress >= 1) {
              pkt.progress = 0;
              pkt.filamentIdx = Math.floor(Math.random() * filList.length);
            }

            const curX = a.sx + (b.sx - a.sx) * pkt.progress;
            const curY = a.sy + (b.sy - a.sy) * pkt.progress;
            const curScale = a.scale + (b.scale - a.scale) * pkt.progress;

            ctx.fillStyle = pkt.color;
            ctx.shadowColor = pkt.color;
            ctx.shadowBlur = 6;
            ctx.beginPath();
            ctx.arc(curX, curY, pkt.size * 0.8 * curScale * (1 + midEnergy * 0.4), 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
          }
        }
        ctx.restore();
      }

      // Draw Subtle Harmonic Gradient Connectors from Selected Star (Clean & Non-Dashed)
      if (focusProj) {
        const topRelatives = backToFront
          .filter((p) => p.node.id !== focusProj.node.id)
          .map((p) => ({
            p,
            sim: computeDnaCosineSimilarity(focusProj.node.dna, p.node.dna)
          }))
          .filter((item) => item.sim >= 75)
          .sort((a, b) => b.sim - a.sim)
          .slice(0, 2);

        if (topRelatives.length > 0) {
          ctx.save();
          for (const { p } of topRelatives) {
            const grad = ctx.createLinearGradient(focusProj.sx, focusProj.sy, p.sx, p.sy);
            grad.addColorStop(0, `${focusProj.node.color}b3`);
            grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.35)');
            grad.addColorStop(1, `${p.node.color}66`);

            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.0 * Math.min(focusProj.scale, p.scale);
            ctx.beginPath();
            ctx.moveTo(focusProj.sx, focusProj.sy);
            ctx.lineTo(p.sx, p.sy);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 7. Supernova Expanding Shockwaves
      shockwavesRef.current = shockwavesRef.current.filter((sw) => sw.alpha > 0.02);
      for (const sw of shockwavesRef.current) {
        sw.radius += dt * 220;
        sw.alpha *= 0.92;
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = sw.alpha;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // 8. Draw 3D Planetary Star Nodes
      for (const { sx, sy, scale, depthZ, drawR, node } of backToFront) {
        const hoverMix = hoverMixMap.get(node.id) ?? 0;
        const selectMix = selectMixMap.get(node.id) ?? 0;
        const activeMix = Math.max(hoverMix, selectMix);
        const isPlayingNow = playingTrackId === node.id;

        const depthAlpha = Math.max(
          0.38,
          Math.min(1, 1.15 - (depthZ + 0.6) * 0.45 + activeMix * 0.4)
        );
        ctx.save();
        ctx.globalAlpha = depthAlpha;

        const idlePulse = Math.sin(time * 2.6 + node.phase) * 0.045;
        const smoothScale =
          1 +
          idlePulse +
          activeMix * (0.42 + midEnergy * 0.12) +
          (isPlayingNow ? 0.28 + bassEnergy * 0.42 : 0);

        const r = drawR * smoothScale;

        // Glowing Audio-Reactive Corona
        const coronaRadius = r * (2.6 + hoverMix * 1.4);
        const corona = ctx.createRadialGradient(sx, sy, r * 0.25, sx, sy, coronaRadius);
        corona.addColorStop(0, isPlayingNow ? '#10b981cc' : `${node.color}aa`);
        corona.addColorStop(0.5, `${node.secondaryColor}33`);
        corona.addColorStop(1, 'transparent');
        ctx.fillStyle = corona;
        ctx.beginPath();
        ctx.arc(sx, sy, coronaRadius, 0, Math.PI * 2);
        ctx.fill();

        // Modern Minimal Sonic Breathing Wave for Active / Playing Stars (Clean & Attractive)
        if (activeMix > 0.04 || isPlayingNow) {
          const pulseIntensity = isPlayingNow ? 1 : activeMix;
          ctx.save();

          // Outer Soft Sonic Ripple Pulse Wave
          const pulsePhase = (time * (isPlayingNow ? 2.4 : 1.4) + node.phase * 0.2) % 1;
          const rippleR = r + 4 + pulsePhase * (isPlayingNow ? 18 + bassEnergy * 16 : 9);
          const rippleAlpha = (1 - pulsePhase) * 0.45 * pulseIntensity * depthAlpha;

          ctx.strokeStyle = isPlayingNow ? '#34d399' : node.color;
          ctx.lineWidth = Math.max(0.8, (1.8 - pulsePhase * 1.2) * scale);
          ctx.globalAlpha = rippleAlpha;
          ctx.beginPath();
          ctx.arc(sx, sy, rippleR, 0, Math.PI * 2);
          ctx.stroke();

          // Luminous Inner Accent Ring
          const innerRingR = r + 2.5 + (isPlayingNow ? Math.sin(time * 3.5) * 1.2 + bassEnergy * 2.5 : 0);
          ctx.strokeStyle = isPlayingNow ? '#10b981' : node.secondaryColor;
          ctx.lineWidth = (isPlayingNow ? 2.0 : 1.2) * scale;
          ctx.globalAlpha = 0.85 * pulseIntensity * depthAlpha;
          ctx.beginPath();
          ctx.arc(sx, sy, innerRingR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.restore();
        }

        // Circular High-Res Album Art Image Disc
        const albumImg = getCachedAlbumImage(
          node.track.thumbnail || node.track.thumbnailUrl
        );
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();

        if (albumImg) {
          ctx.drawImage(albumImg, sx - r, sy - r, r * 2, r * 2);
        } else {
          const orbGrad = ctx.createRadialGradient(
            sx - r * 0.3,
            sy - r * 0.3,
            r * 0.1,
            sx,
            sy,
            r
          );
          orbGrad.addColorStop(0, '#ffffff');
          orbGrad.addColorStop(0.5, node.secondaryColor);
          orbGrad.addColorStop(1, node.color);
          ctx.fillStyle = orbGrad;
          ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
        }
        ctx.restore();

        // Star Specular Fresnel Rim
        ctx.strokeStyle = isPlayingNow
          ? '#10b981'
          : activeMix > 0.3
          ? '#ffffff'
          : `${node.secondaryColor}88`;
        ctx.lineWidth = 1.4 + activeMix * 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.stroke();

        // Floating Title Pill - Minimal & Realistic (only hovered or currently playing star when not selected)
        if (
          (hoverMix > 0.15 || isPlayingNow) &&
          currentSelected?.id !== node.id
        ) {
          const shortTitle =
            node.track.title.length > 20
              ? node.track.title.slice(0, 18) + '…'
              : node.track.title;

          ctx.font =
            activeMix > 0.3 || isPlayingNow
              ? '800 11px Inter, sans-serif'
              : '600 10px Inter, sans-serif';
          const labelText = `${shortTitle} • ${node.affinityScore}%`;
          const textWidth = ctx.measureText(labelText).width;
          const pillW = textWidth + 20;
          const pillH = 22;
          const pillX = sx - pillW / 2;
          const pillY = sy + r + 8;

          ctx.fillStyle =
            activeMix > 0.25 || isPlayingNow
              ? 'rgba(10, 15, 30, 0.94)'
              : 'rgba(10, 10, 20, 0.85)';
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, 11);
          ctx.fill();

          ctx.strokeStyle = isPlayingNow
            ? '#10b981'
            : activeMix > 0.25
            ? node.color
            : 'rgba(255, 255, 255, 0.16)';
          ctx.lineWidth = activeMix > 0.25 || isPlayingNow ? 1.4 : 0.8;
          ctx.stroke();

          ctx.fillStyle =
            activeMix > 0.25 || isPlayingNow
              ? '#ffffff'
              : 'rgba(255,255,255,0.92)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(labelText, sx, pillY + pillH / 2);
        }

        ctx.restore();
      }

      // 9. Floating Celestial Compass / Minimap Radar
      // Positioned cleanly on the right, dynamically adapting if a star card is selected to prevent overlap
      const mmR = 24;
      const mmX = width - mmR - 16;
      const mmY = currentSelected ? Math.max(76, height - mmR - 140) : height - mmR - 58;

      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(mmX, mmY, mmR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Quadrant dividers in minimap
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      ctx.moveTo(mmX - mmR, mmY);
      ctx.lineTo(mmX + mmR, mmY);
      ctx.moveTo(mmX, mmY - mmR);
      ctx.lineTo(mmX, mmY + mmR);
      ctx.stroke();

      // Camera Yaw Orientation Arrow
      const arrowAng = cameraRef.current.yaw;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mmX, mmY);
      ctx.lineTo(mmX + Math.cos(arrowAng) * (mmR - 4), mmY + Math.sin(arrowAng) * (mmR - 4));
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 7px Inter, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('N', mmX, mmY - mmR + 8);
      ctx.restore();

      // 10. Subtle Audio Spectrum Visualizer Ribbon
      if (fxMode === 'dynamic' && (cachedHasLiveAudio || isAudiblyPlaying)) {
        ctx.save();
        const specBars = 32;
        const totalW = Math.min(width * 0.45, 290);
        const barW = (totalW / specBars) * 0.65;
        const barGap = totalW / specBars;
        const startX = (width - totalW) / 2;
        const bottomY = height - 14;

        for (let b = 0; b < specBars; b++) {
          const val = cachedHasLiveAudio
            ? freqBins[b * 2] / 255
            : 0.18 + 0.38 * Math.pow(Math.sin(time * 4.6 + b * 0.35), 2);
          const barH = Math.max(2, val * 26);
          const bx = startX + b * barGap;

          const clusterIdx = Math.floor((b / specBars) * CLUSTERS.length);
          const col = CLUSTERS[clusterIdx]?.color || '#38bdf8';

          ctx.fillStyle = col;
          ctx.globalAlpha = 0.4 + val * 0.55;
          ctx.beginPath();
          ctx.roundRect(bx, bottomY - barH, barW, barH, 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Sync inline Liquid Glass tooltip position directly at 60fps without React re-renders
      if (tooltipRef.current) {
        const selProj = currentSelected ? projectedMap.get(currentSelected.id) : null;
        if (selProj) {
          const tipW = 256;
          const tipH = 112;
          const tx = Math.max(12, Math.min(width - tipW - 12, selProj.sx + selProj.drawR + 14));
          const ty = Math.max(64, Math.min(height - tipH - 76, selProj.sy - tipH / 2));
          tooltipRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
        } else {
          tooltipRef.current.style.transform = 'translate3d(-9999px, -9999px, 0)';
        }
      }

      rafId = requestAnimationFrame(render);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        if (!rafId) {
          lastNow = performance.now();
          lastFrameTime = performance.now();
          rafId = requestAnimationFrame(render);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    rafId = requestAnimationFrame(render);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDblClick);
    };
  }, []);

  const handleSupernovaShuffle = () => {
    if (stars.length === 0) return;
    triggerAndroidHaptic('medium');
    const randomStar = stars[Math.floor(Math.random() * stars.length)];
    setSelectedStar(randomStar);
    cameraRef.current.warpBoost = 0.8;
    unlockAudioEngine();
    playTrackWithSmartQueue(randomStar.track);
  };

  const handlePlayStar = (star: StarNode3D) => {
    unlockAudioEngine();
    if (currentTrack?.id === star.track.id) {
      togglePlay();
    } else {
      playTrack(
        star.track,
        stars.map((s) => s.track),
        Math.max(0, stars.findIndex((s) => s.id === star.id))
      );
    }
  };

  return (
    <div className="relative w-full h-[calc(100vh-8.5rem)] min-h-[540px] rounded-3xl overflow-hidden border border-white/10 shadow-2xl bg-[#020307] select-none">
      <canvas
        ref={canvasRef}
        className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
      />

      <GalaxyHud
        galaxyLayout={galaxyLayout}
        onChangeLayout={handleLayoutChange}
        rosterSearch={rosterSearch}
        onSearchChange={setRosterSearch}
        activeClusterFilter={activeClusterFilter}
        onClusterFilterChange={setActiveClusterFilter}
        isCinematicTour={isCinematicTour}
        onToggleTour={() => setIsCinematicTour((prev) => !prev)}
        autoOrbit={autoOrbit}
        onToggleAutoOrbit={() => {
          setAutoOrbit((prev) => {
            const next = !prev;
            saveGalaxyPrefs({ autoOrbit: next });
            return next;
          });
        }}
        onResetCamera={resetToNucleus}
        onSupernovaShuffle={handleSupernovaShuffle}
        isWarping={isWarping}
        activeWormholeLabel={activeWormholeLabel}
        warpQuery={warpQuery}
        onWarpQueryChange={setWarpQuery}
        onTriggerWormhole={triggerWormholeWarp}
        starCount={stars.length}
      />

      {stars.length === 0 && !isWarping && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-4">
          <div className="pointer-events-auto max-w-sm w-full rounded-[28px] bg-[#0a0c14]/80 backdrop-blur-3xl ring-1 ring-white/[0.14] p-6 text-center space-y-3 shadow-2xl">
            <h2 className="text-lg font-black text-white tracking-tight">Your Galaxy is Empty</h2>
            <p className="text-xs text-white/60 leading-relaxed">
              Play or like a few songs to map your personal listening universe, or warp into global discovery stars.
            </p>
            <button
              type="button"
              onClick={() => triggerWormholeWarp('Top Global Hits', '✨ Discovery Preview')}
              className="px-5 py-2.5 rounded-full glass-button-primary text-xs font-bold text-white cursor-pointer hover:scale-[1.03] active:scale-95 transition-all"
            >
              Explore Discovery Stars
            </button>
          </div>
        </div>
      )}

      <GalaxyTooltip
        selectedStar={selectedStar}
        isCurrentTrackPlaying={Boolean(
          selectedStar && currentTrack?.id === selectedStar.track.id && isPlaying
        )}
        tooltipRef={tooltipRef}
        onPlay={handlePlayStar}
        onOpenPoster={() => setShowStoryModal(true)}
        onClose={() => setSelectedStar(null)}
      />

      {selectedStar && (
        <WaveCardModal
          isOpen={showStoryModal}
          onClose={() => setShowStoryModal(false)}
          track={selectedStar.track}
          initialQuote={
            selectedStar.matchBreakdown?.reason ||
            `Cosmic taste match in the ${selectedStar.clusterName} sector ?`
          }
          sectorName={selectedStar.clusterName}
          matchScore={selectedStar.affinityScore}
          initialThemeId={getThemeForCluster(selectedStar.clusterIndex)}
        />
      )}
    </div>
  );
}
