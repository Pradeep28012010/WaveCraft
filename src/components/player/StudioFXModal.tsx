import { useEffect, useRef, useState, useMemo, Component, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  useStudioStore,
  STUDIO_FX_MODES,
  AMBIENT_LAYERS,
  type StudioFXMode,
  type AmbientLayerId
} from '../../stores/studioStore';
import { usePlayerStore } from '../../stores/playerStore';
import { useSleepTimer } from '../../hooks/useSleepTimer';
import {
  getAudioFrequencyData,
  setLiveSpatialManualPosition,
  subscribeLiveSpatial,
  getLiveSpatialState,
  unlockAudioEngine,
  resumeAudioContextIfNeeded
} from '../../services/audioEngine';
import InteractiveEQ from './InteractiveEQ';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import { LiquidGlassToggle } from '../ui/LiquidGlassToggle';

type StudioTab = 'eq' | 'spatial' | 'mastering' | 'atmosphere' | 'ambient';

interface MoodPreset {
  id: string;
  name: string;
  icon: string;
  description: string;
  blend: Partial<Record<AmbientLayerId, number>>;
}

const MOOD_PRESETS: MoodPreset[] = [
  {
    id: 'rainy-lofi',
    name: 'Rainy Lo-Fi',
    icon: '🌧️',
    description: 'Window rain & vinyl dust',
    blend: { rain: 0.65, vinyl: 0.35 }
  },
  {
    id: 'midnight-cafe',
    name: 'Midnight Café',
    icon: '☕',
    description: 'Warm cafe room & soft rain',
    blend: { cafe: 0.7, rain: 0.3 }
  },
  {
    id: 'hearth-fire',
    name: 'Cozy Hearth',
    icon: '🔥',
    description: 'Crackling wood & vinyl warmth',
    blend: { campfire: 0.8, vinyl: 0.25 }
  },
  {
    id: 'ocean-slumber',
    name: 'Ocean Slumber',
    icon: '🌊',
    description: 'Rhythmic surf & binaural wave',
    blend: { waves: 0.75, binaural: 0.25 }
  },
  {
    id: 'deep-focus',
    name: 'Deep Focus',
    icon: '🧠',
    description: '40Hz gamma pad & rainfall',
    blend: { binaural: 0.6, rain: 0.4 }
  },
  {
    id: 'cosmic-calm',
    name: 'Cosmic Calm',
    icon: '🌌',
    description: 'Ocean, focus tone & crackle',
    blend: { waves: 0.45, binaural: 0.45, vinyl: 0.2 }
  }
];

/**
 * Minimalist Apple-Grade Fluid Gesture Slider
 * Pill-shaped track with filled gradient, elevated white thumb, and formatted readout.
 */
function AppleFluidSlider({
  label,
  value,
  min,
  max,
  step = 0.01,
  formattedValue,
  accentColor = 'cyan',
  onChange,
  onReset
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  formattedValue: string;
  accentColor?: 'cyan' | 'amber' | 'indigo' | 'pink' | 'emerald';
  onChange: (val: number) => void;
  onReset?: () => void;
}) {
  const [isDragging, setIsDragging] = useState(false);
  const isDraggingRef = useRef(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragOffsetRef = useRef(0);
  const activeValueRef = useRef(value);
  activeValueRef.current = value;

  const range = max - min;
  const percent = range > 0 ? Math.max(0, Math.min(100, ((value - min) / range) * 100)) : 0;
  const percentRef = useRef(percent);
  percentRef.current = percent;

  const accentGradients = {
    cyan: 'from-cyan-500 via-sky-400 to-blue-500',
    amber: 'from-amber-400 via-orange-400 to-rose-500',
    indigo: 'from-indigo-500 via-purple-500 to-pink-500',
    pink: 'from-pink-500 via-rose-500 to-red-500',
    emerald: 'from-emerald-400 via-teal-400 to-cyan-500'
  };

  const thumbWidth = 44;
  const halfThumb = thumbWidth / 2; // 22px

  const updateFromPointer = (clientX: number, isInitialPress = false) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const usableWidth = Math.max(1, rect.width - thumbWidth);

    if (isInitialPress) {
      const currentThumbCenterX = rect.left + halfThumb + (percentRef.current / 100) * usableWidth;
      const distFromCenter = clientX - currentThumbCenterX;

      // If touched anywhere on the pill body (±28px hit zone)
      if (Math.abs(distFromCenter) <= halfThumb + 6) {
        dragOffsetRef.current = distFromCenter;
        return;
      } else {
        // Direct click on the track: jump directly to that point
        dragOffsetRef.current = 0;
        const trackPct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        const rawVal = min + trackPct * range;
        const stepped = Math.round((rawVal - min) / step) * step + min;
        const clamped = Math.max(min, Math.min(max, stepped));
        const finalVal = Number(clamped.toFixed(4));
        if (finalVal !== activeValueRef.current) {
          activeValueRef.current = finalVal;
          onChange(finalVal);
        }
        return;
      }
    }

    const effectiveClientX = clientX - dragOffsetRef.current;
    const clickX = effectiveClientX - rect.left - halfThumb;

    // Edge reversal damping
    if (clickX < 0) {
      dragOffsetRef.current = Math.max(dragOffsetRef.current, clientX - rect.left - halfThumb);
    } else if (clickX > usableWidth) {
      dragOffsetRef.current = Math.min(dragOffsetRef.current, clientX - rect.left - halfThumb - usableWidth);
    }

    const ratio = Math.max(0, Math.min(1, clickX / usableWidth));
    const rawVal = min + ratio * range;
    const stepped = Math.round((rawVal - min) / step) * step + min;
    const clamped = Math.max(min, Math.min(max, stepped));
    const finalVal = Number(clamped.toFixed(4));
    if (finalVal !== activeValueRef.current) {
      activeValueRef.current = finalVal;
      onChange(finalVal);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.nativeEvent?.stopImmediatePropagation?.();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    isDraggingRef.current = true;
    setIsDragging(true);
    triggerAndroidHaptic('light');
    updateFromPointer(e.clientX, true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingRef.current) {
      e.stopPropagation();
      e.nativeEvent?.stopImmediatePropagation?.();
      updateFromPointer(e.clientX, false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingRef.current) {
      e.stopPropagation();
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      isDraggingRef.current = false;
      setIsDragging(false);
      dragOffsetRef.current = 0;
      triggerAndroidHaptic('medium');
    }
  };

  return (
    <div className="space-y-1.5 select-none group touch-none">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-white/80 group-hover:text-white transition-colors">
          {label}
        </span>
        <button
          type="button"
          onClick={onReset}
          className="font-mono text-xs font-bold text-white/90 hover:text-white transition cursor-pointer"
          title={onReset ? 'Click to reset' : undefined}
        >
          {formattedValue}
        </button>
      </div>

      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-8 -my-1 flex items-center cursor-pointer touch-none select-none"
        role="slider"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            onChange(Math.max(min, Number((value - step).toFixed(4))));
          } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            onChange(Math.min(max, Number((value + step).toFixed(4))));
          }
        }}
      >
        {/* Track Bar (Sleek 7px glass tube with subtle translucent border and inner groove) */}
        <div className="w-full h-[7px] rounded-full bg-white/[0.08] dark:bg-white/[0.06] backdrop-blur-md relative overflow-hidden border border-white/[0.14] shadow-[inset_0_1px_2px_rgba(0,0,0,0.35)]">
          <div
            className={`h-full bg-gradient-to-r ${accentGradients[accentColor]} ${isDragging ? 'transition-none' : 'transition-all duration-75'}`}
            style={{
              width:
                percent <= 0
                  ? '0%'
                  : percent >= 100
                  ? '100%'
                  : `calc(${halfThumb}px + (${percent} * (100% - ${thumbWidth}px) / 100))`
            }}
          />
        </div>

        {/* Liquid Glass Capsule Thumb (Fuwad design: 44px × 26px with center grip notch - 100% draggable anywhere) */}
        <div
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 cursor-grab active:cursor-grabbing will-change-transform z-20 pointer-events-auto touch-none"
          style={{
            left: `calc(${halfThumb}px + (${percent} * (100% - ${thumbWidth}px) / 100))`,
            transition: isDragging ? 'transform 100ms ease-out' : 'left 75ms ease-out, transform 150ms ease-out'
          }}
        >
          <div
            style={{
              width: isDragging ? '48px' : '44px',
              height: '26px',
              borderRadius: '13px',
              background: 'linear-gradient(180deg, #FFFFFF 0%, #EDF0F5 50%, #D2D7E3 100%)',
              border: '1px solid rgba(255, 255, 255, 0.95)',
              boxShadow: isDragging
                ? '0 6px 18px rgba(0, 0, 0, 0.45), 0 2px 4px rgba(0, 0, 0, 0.2), inset 0 1.5px 2px #FFFFFF, inset 0 -1.5px 2px rgba(0, 0, 0, 0.08)'
                : '0 4px 14px rgba(0, 0, 0, 0.35), 0 1px 3px rgba(0, 0, 0, 0.15), inset 0 1.5px 2px #FFFFFF, inset 0 -1.5px 2px rgba(0, 0, 0, 0.08)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              transform: isDragging ? 'scale(1.04)' : 'scale(1)',
              transition: 'width 150ms ease-out, transform 150ms ease-out, box-shadow 150ms ease-out'
            }}
            className="relative flex items-center justify-center overflow-hidden"
          >
            {/* Top Specular Arc Line */}
            <div className="absolute top-[1.5px] inset-x-2.5 h-[1.5px] rounded-full bg-gradient-to-r from-transparent via-white to-transparent opacity-95 pointer-events-none" />
            {/* Tactile Center Grip Notch */}
            <div
              style={{
                width: '16px',
                height: '3.5px',
                borderRadius: '9999px',
                backgroundColor: 'rgba(255, 255, 255, 0.9)',
                boxShadow: 'inset 0 1px 1px rgba(0, 0, 0, 0.12), 0 1px 1px rgba(255, 255, 255, 0.7)'
              }}
              className="pointer-events-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function StudioFXModalContent({ onClose }: { onClose: () => void }) {
  const {
    fxMode,
    spatialOrbitAuto,
    spatialOrbitSpeed,
    spatialRoomSize,
    spatialManualPos,
    subBassBoost,
    harmonicDrive,
    stereoWidth,
    reverbMix,
    trebleAir,
    ambientVolumes,
    pomodoroActive,
    pomodoroMode,
    pomodoroSeconds,
    completedSessions,
    setFxMode,
    setSpatialOrbitAuto,
    setSpatialOrbitSpeed,
    setSpatialRoomSize,
    setSpatialManualPos,
    setSubBassBoost,
    setHarmonicDrive,
    setStereoWidth,
    setReverbMix,
    setTrebleAir,
    resetMasteringRack,
    resetToOriginal,
    setAmbientVolume,
    applyAmbientPreset,
    stopAllAmbient,
    startPomodoro,
    stopPomodoro
  } = useStudioStore();

  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const {
    isActive: sleepActive,
    timeRemaining: sleepRemaining,
    endAtTrack: sleepEndAtTrack,
    startTimer: startSleepTimer,
    stopTimer: stopSleepTimer,
    setEndAtTrack
  } = useSleepTimer();

  // Active tab state
  const studioActiveTab = useStudioStore((s) => s.studioActiveTab);
  const [activeTab, setActiveTab] = useState<StudioTab>(() => {
    if (studioActiveTab === 'ambient' || studioActiveTab === 'atmosphere') return 'atmosphere';
    if (studioActiveTab === 'spatial' || studioActiveTab === 'mastering' || studioActiveTab === 'eq') {
      return studioActiveTab;
    }
    if (fxMode === '8d-orbit' || fxMode === 'arena-live') return 'spatial';
    return 'eq';
  });

  useEffect(() => {
    if (studioActiveTab === 'ambient' || studioActiveTab === 'atmosphere') {
      setActiveTab('atmosphere');
    } else if (studioActiveTab === 'spatial' || studioActiveTab === 'mastering' || studioActiveTab === 'eq') {
      setActiveTab(studioActiveTab);
    }
  }, [studioActiveTab]);

  // Permanently unlock AudioContext on mount
  useEffect(() => {
    unlockAudioEngine();
    resumeAudioContextIfNeeded();
  }, []);

  const radarRef = useRef<HTMLDivElement>(null);
  const orbDotRef = useRef<HTMLDivElement>(null);
  const stageZoneRef = useRef<HTMLDivElement>(null);
  const azimuthRef = useRef<HTMLDivElement>(null);
  const distanceRef = useRef<HTMLDivElement>(null);
  const leftEarRef = useRef<HTMLDivElement>(null);
  const rightEarRef = useRef<HTMLDivElement>(null);
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);

  const prevVisualsRef = useRef({ az: '', dist: '', l: '', r: '', zone: '' });

  // Update radar visuals without triggering React re-renders
  const updateRadarVisuals = (
    x: number,
    z: number,
    spatialState?: ReturnType<typeof getLiveSpatialState>
  ) => {
    if (orbDotRef.current) {
      orbDotRef.current.style.transform = `translate(${x * 68}px, ${z * 68}px)`;
    }
    const state = spatialState || getLiveSpatialState();
    const azStr = `${state.azimuthDeg}°`;
    const distStr = `${(state.distanceMeters || 0).toFixed(2)} m`;
    const lStr = `${state.leftEarPct}%`;
    const rStr = `${state.rightEarPct}%`;
    const zoneStr = state.stageZone || '';

    const p = prevVisualsRef.current;
    if (p.az !== azStr && azimuthRef.current) {
      p.az = azStr;
      azimuthRef.current.textContent = azStr;
    }
    if (p.dist !== distStr && distanceRef.current) {
      p.dist = distStr;
      distanceRef.current.textContent = distStr;
    }
    if (p.l !== lStr && leftEarRef.current) {
      p.l = lStr;
      leftEarRef.current.textContent = lStr;
    }
    if (p.r !== rStr && rightEarRef.current) {
      p.r = rStr;
      rightEarRef.current.textContent = rStr;
    }
    if (p.zone !== zoneStr && stageZoneRef.current) {
      p.zone = zoneStr;
      stageZoneRef.current.textContent = zoneStr;
    }
  };

  // Real-time 60fps 32-Band Spectrum Analyzer Canvas (pauses when paused or hidden)
  useEffect(() => {
    const canvas = spectrumCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let isMounted = true;
    const freqData = new Uint8Array(64);
    const peakBars = new Float32Array(32).fill(0.06);
    let raf = 0;
    let phase = 0;

    let cachedH = 0;
    let cachedGrad: CanvasGradient | null = null;

    const renderSpectrum = () => {
      if (!isMounted) return;
      if (typeof document !== 'undefined' && document.hidden) {
        raf = 0;
        return;
      }

      phase += 0.04;
      const hasLive = isPlaying && getAudioFrequencyData(freqData);
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (!cachedGrad || cachedH !== h) {
        cachedH = h;
        const grad = ctx.createLinearGradient(0, h, 0, 0);
        grad.addColorStop(0, 'rgba(6, 182, 212, 0.85)');
        grad.addColorStop(0.55, 'rgba(168, 85, 247, 0.95)');
        grad.addColorStop(1, 'rgba(250, 45, 72, 1)');
        cachedGrad = grad;
      }

      // Subtle horizontal dB reference grid
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      [-12, -24, -36].forEach((db) => {
        const y = h * (1 - (db + 48) / 48);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      });

      const barCount = 32;
      const gap = 3;
      const barW = (w - gap * (barCount - 1)) / barCount;
      let anySettling = false;

      for (let i = 0; i < barCount; i++) {
        let norm = 0.06;
        if (hasLive) {
          const bin = Math.min(freqData.length - 1, Math.floor((i / barCount) * 44));
          norm = Math.max(0.06, freqData[bin] / 255);
        } else if (isPlaying) {
          norm =
            0.12 +
            0.35 * Math.abs(Math.sin(phase + i * 0.25)) * Math.cos(phase * 0.7 - i * 0.15);
        }

        if (norm > peakBars[i]) {
          peakBars[i] = norm;
        } else {
          peakBars[i] = Math.max(0.06, peakBars[i] - 0.015);
        }
        if (peakBars[i] > 0.065) {
          anySettling = true;
        }

        const barH = Math.max(3, norm * (h - 4));
        const x = i * (barW + gap);
        const y = h - barH;

        ctx.fillStyle = cachedGrad;
        ctx.beginPath();
        if ('roundRect' in ctx && typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, barW, barH, 2);
        } else {
          ctx.rect(x, y, barW, barH);
        }
        ctx.fill();

        // Glowing peak hold dot
        const peakY = h - Math.max(3, peakBars[i] * (h - 4));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, Math.max(0, peakY - 2), barW, 2);
      }

      if (isPlaying || anySettling) {
        raf = requestAnimationFrame(renderSpectrum);
      } else {
        raf = 0;
      }
    };

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden && isPlaying && !raf) {
        raf = requestAnimationFrame(renderSpectrum);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    raf = requestAnimationFrame(renderSpectrum);
    return () => {
      isMounted = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [isPlaying]);

  // Subscribe to live spatial engine
  useEffect(() => {
    if (fxMode !== '8d-orbit') return;
    const unsubscribe = subscribeLiveSpatial((state) => {
      updateRadarVisuals(state.x, state.z, state);
    });
    return unsubscribe;
  }, [fxMode]);

  // Sync manual position changes to global engine
  useEffect(() => {
    if (fxMode === '8d-orbit' && !spatialOrbitAuto) {
      const ox = spatialManualPos?.x ?? 0;
      const oz = spatialManualPos?.z ?? 0;
      setLiveSpatialManualPosition(ox, oz);
      updateRadarVisuals(ox, oz);
    }
  }, [spatialManualPos, spatialOrbitAuto, fxMode]);

  // Sync manual radar drag to audio engine
  const updateRadarPosFromPointer = (clientX: number, clientY: number) => {
    if (!radarRef.current) return;
    const rect = radarRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2 - 14;
    let dx = (clientX - cx) / radius;
    let dz = (clientY - cy) / radius;
    const dist = Math.hypot(dx, dz);
    if (dist > 1) {
      dx /= dist;
      dz /= dist;
    }
    if (fxMode !== '8d-orbit') {
      setFxMode('8d-orbit');
    }
    if (spatialOrbitAuto) {
      setSpatialOrbitAuto(false);
    }
    setSpatialManualPos({ x: dx, z: dz });
    setLiveSpatialManualPosition(dx, dz);
    updateRadarVisuals(dx, dz);
  };

  const initialSpatial = getLiveSpatialState();
  const initialOrbX = initialSpatial.x;
  const initialOrbZ = initialSpatial.z;
  const initialAzimuthDeg = initialSpatial.azimuthDeg;
  const initialDistanceMeters = initialSpatial.distanceMeters.toFixed(2);
  const initialLeftEarLevel = initialSpatial.leftEarPct;
  const initialRightEarLevel = initialSpatial.rightEarPct;
  const initialStageZoneLabel = initialSpatial.stageZone;

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const safeAmbientVolumes = useMemo(() => {
    return ambientVolumes || {
      rain: 0,
      vinyl: 0,
      waves: 0,
      binaural: 0,
      campfire: 0,
      cafe: 0
    };
  }, [ambientVolumes]);

  const hasCustomDSP = useMemo(() => {
    return (
      fxMode !== 'normal' ||
      subBassBoost > 0 ||
      harmonicDrive > 0 ||
      stereoWidth > 0 ||
      reverbMix > 0 ||
      trebleAir !== 0 ||
      Object.values(safeAmbientVolumes).some((v) => v > 0)
    );
  }, [fxMode, subBassBoost, harmonicDrive, stereoWidth, reverbMix, trebleAir, safeAmbientVolumes]);

  const activeAmbientCount = useMemo(() => {
    return Object.values(safeAmbientVolumes).filter((v) => v > 0.02).length;
  }, [safeAmbientVolumes]);

  const lastAmbientWeightsRef = useRef<Partial<Record<AmbientLayerId, number>>>({});
  const isRadarDraggingRef = useRef(false);

  useEffect(() => {
    if (activeAmbientCount > 0) {
      const snapshot: Partial<Record<AmbientLayerId, number>> = {};
      (Object.keys(safeAmbientVolumes) as AmbientLayerId[]).forEach((id) => {
        const val = safeAmbientVolumes[id] || 0;
        if (val > 0.02) {
          snapshot[id] = val;
        }
      });
      lastAmbientWeightsRef.current = snapshot;
    }
  }, [activeAmbientCount, safeAmbientVolumes]);

  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const masterAverage = useMemo(() => {
    const active = Object.values(safeAmbientVolumes).filter((v) => v > 0.02);
    if (active.length === 0) return 0;
    return active.reduce((acc, curr) => acc + curr, 0) / active.length;
  }, [safeAmbientVolumes]);

  const handleApplyPreset = (preset: MoodPreset) => {
    triggerAndroidHaptic('medium');
    setActivePresetId(preset.id);
    applyAmbientPreset(preset.blend);
  };

  const handleMasterVolumeChange = (newMasterRatio: number) => {
    if (activeAmbientCount === 0) {
      const savedEntries = Object.entries(lastAmbientWeightsRef.current).filter(
        ([, val]) => (val ?? 0) > 0.02
      ) as Array<[AmbientLayerId, number]>;
      if (savedEntries.length > 0) {
        if (newMasterRatio <= 0.02) return;
        const savedAvg = savedEntries.reduce((acc, [, val]) => acc + val, 0) / savedEntries.length;
        const scale = savedAvg > 0 ? newMasterRatio / savedAvg : 1;
        savedEntries.forEach(([id, val]) => {
          setAmbientVolume(id, Math.min(1, Math.max(0.03, val * scale)));
        });
      } else if (newMasterRatio > 0) {
        setAmbientVolume('rain', newMasterRatio);
      }
      return;
    }
    const currentAvg = masterAverage || 0.5;
    const scale = currentAvg > 0 ? newMasterRatio / currentAvg : 1;
    (Object.keys(safeAmbientVolumes) as AmbientLayerId[]).forEach((id) => {
      const current = safeAmbientVolumes[id] || 0;
      if (current > 0.02) {
        setAmbientVolume(id, newMasterRatio <= 0.01 ? 0 : Math.min(1, Math.max(0, current * scale)));
      }
    });
  };

  return (
    <div onPointerDown={unlockAudioEngine} className="flex flex-col h-full max-h-[92vh] sm:max-h-[86vh] overflow-hidden select-none">
      {/* iOS Drag Handle */}
      <div
        className="w-10 h-1.5 rounded-full bg-white/20 mx-auto mt-2.5 sm:hidden flex-shrink-0 cursor-pointer active:opacity-60"
        onClick={onClose}
        title="Tap to close"
      />

      {/* ── Top Apple Floating Window Header ── */}
      <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-4 border-b border-white/[0.08] flex-shrink-0 bg-white/[0.02]">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[var(--color-accent)] via-purple-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-[var(--color-accent)]/25 text-white flex-shrink-0">
            <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="4" y1="21" x2="4" y2="14" />
              <line x1="4" y1="10" x2="4" y2="3" />
              <line x1="12" y1="21" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12" y2="3" />
              <line x1="20" y1="21" x2="20" y2="16" />
              <line x1="20" y1="12" x2="20" y2="3" />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 id="studio-fx-modal-title" className="text-base sm:text-lg font-black tracking-tight text-white truncate">
                Studio FX & Audio EQ
              </h2>
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/25 text-cyan-300 text-[9px] font-black tracking-wider uppercase whitespace-nowrap">
                <span className={`w-1.5 h-1.5 rounded-full ${hasCustomDSP ? 'bg-cyan-400 animate-pulse' : 'bg-white/40'}`} />
                32-Bit Lossless DSP
              </span>
            </div>
            <p className="text-[11px] text-white/55 font-medium truncate mt-0.5">
              360° Spatial Audio • Catmull-Rom Spline EQ • 12AX7 Tube Saturation
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
          {hasCustomDSP && (
            <button
              type="button"
              onClick={() => {
                triggerAndroidHaptic('light');
                resetToOriginal();
              }}
              className="px-2.5 sm:px-3 py-1.5 rounded-full border-0 glass-button text-xs font-semibold text-white/90 hover:text-white transition flex items-center gap-1 sm:gap-1.5 cursor-pointer active:scale-95 flex-shrink-0"
              title="Reset all effects to flat reference audio"
            >
              <span>↺</span>
              <span>Reset</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              triggerAndroidHaptic('light');
              onClose();
            }}
            aria-label="Close Studio FX"
            className="w-8 h-8 rounded-full glass-button border-0 flex items-center justify-center text-white/70 hover:text-white transition cursor-pointer text-xs font-bold active:scale-95 flex-shrink-0"
            title="Close (Esc)"
          >
            ✕
          </button>
        </div>
      </div>

      {/* ── Apple-Grade Segmented Tab Pills ── */}
      <div className="px-3 sm:px-5 pt-3 pb-1 flex-shrink-0">
        <div className="flex items-center p-1 rounded-2xl liquid-glass bg-white/[0.04] border-0 relative gap-0.5 sm:gap-1">
          {[
            { id: 'eq', label: '10-Band EQ', shortLabel: 'EQ', icon: '📊' },
            { id: 'spatial', label: 'Spatial Audio', shortLabel: 'Spatial', icon: '🪐' },
            { id: 'mastering', label: 'Analog Master', shortLabel: 'Master', icon: '🎚️' },
            {
              id: 'atmosphere',
              label: 'Atmosphere',
              shortLabel: 'Ambiance',
              icon: '🌧️',
              badge: activeAmbientCount > 0 ? `${activeAmbientCount}` : sleepActive ? '🌙' : null
            }
          ].map((tab) => {
            const isActive = activeTab === tab.id || (tab.id === 'atmosphere' && activeTab === 'ambient');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerAndroidHaptic('light');
                  setActiveTab(tab.id as StudioTab);
                }}
                className={`relative flex-1 py-1.5 px-1 sm:px-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer z-10 min-w-0 select-none ${
                  isActive ? 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]' : 'text-white/60 hover:text-white'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="studio-fx-liquid-glass-tab-pill"
                    layout="position"
                    initial={false}
                    transition={{ type: 'spring', stiffness: 450, damping: 34, mass: 0.5 }}
                    className="absolute inset-0 rounded-xl liquid-sliding-pill pointer-events-none -z-0"
                  />
                )}
                <span className="relative z-10 text-xs flex-shrink-0">{tab.icon}</span>
                <span className="relative z-10 text-[11px] sm:text-xs font-bold truncate">
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </span>
                {tab.badge && (
                  <span className="relative z-10 px-1.5 py-0.2 rounded-full text-[9px] font-black bg-cyan-400 text-black">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Scrollable Tab Content ── */}
      <div className="flex-1 overflow-y-auto px-5 py-3 space-y-4 no-scrollbar">
        {/* ── TAB 1: 10-BAND INTERACTIVE EQUALIZER ── */}
        {activeTab === 'eq' && (
          <div className="space-y-4">
            <InteractiveEQ />
          </div>
        )}

        {/* ── TAB 2: 3D SPATIAL AUDIO & RADAR ── */}
        {activeTab === 'spatial' && (
          <div className="space-y-4">
            {/* Soundstage Mode Selector Cards */}
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/50 mb-2">
                Acoustic Soundstage
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {STUDIO_FX_MODES.map((mode) => {
                  const isSelected = fxMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        triggerAndroidHaptic('light');
                        setFxMode(mode.id as StudioFXMode);
                        if (mode.id === '8d-orbit') {
                          setSpatialOrbitAuto(true);
                        }
                      }}
                      className={`text-left p-3 rounded-2xl border-0 transition-all cursor-pointer relative overflow-hidden group ${
                        isSelected
                          ? 'liquid-glass bg-cyan-500/15 shadow-[0_0_24px_rgba(6,182,212,0.25)]'
                          : 'liquid-glass hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xl">{mode.icon}</span>
                        <span
                          className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                            isSelected
                              ? 'bg-cyan-400 text-black shadow-sm'
                              : 'bg-white/10 text-white/60'
                          }`}
                        >
                          {mode.badge}
                        </span>
                      </div>
                      <div className="font-bold text-xs text-white">{mode.name}</div>
                      <p className="text-[10px] text-white/55 line-clamp-2 mt-0.5 leading-snug">
                        {mode.description}
                      </p>
                      {isSelected && (
                        <div className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-cyan-400 via-indigo-500 to-purple-500" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 360° Interactive Spatial Radar Card */}
            <div className="rounded-2xl border-0 liquid-glass p-4 sm:p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <span className="text-cyan-400 text-lg">🪐</span>
                  <div>
                    <div className="font-bold text-sm text-white">360° Binaural Spatial Radar</div>
                    <div className="text-[11px] text-white/50">
                      Drag anywhere on the radar stage to manually steer audio in 3D binaural space.
                    </div>
                  </div>
                </div>
                <div
                  ref={stageZoneRef}
                  className="text-xs font-semibold text-cyan-300 bg-cyan-500/10 px-2.5 py-1 rounded-full border-0 flex-shrink-0"
                >
                  {initialStageZoneLabel}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-6 my-2">
                {/* 2D Interactive Radar Display */}
                <div
                  ref={radarRef}
                  onPointerDown={(e) => {
                    isRadarDraggingRef.current = true;
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {}
                    updateRadarPosFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (isRadarDraggingRef.current || e.buttons === 1) {
                      updateRadarPosFromPointer(e.clientX, e.clientY);
                    }
                  }}
                  onPointerUp={(e) => {
                    isRadarDraggingRef.current = false;
                    try {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    } catch {}
                  }}
                  onPointerCancel={(e) => {
                    isRadarDraggingRef.current = false;
                    try {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    } catch {}
                  }}
                  className="relative w-48 h-48 rounded-full border border-cyan-400/20 bg-black/70 shadow-[0_0_40px_rgba(6,182,212,0.18)] flex items-center justify-center cursor-crosshair flex-shrink-0 touch-none select-none overflow-hidden"
                >
                  {/* Compass Crosshairs & Concentric Rings */}
                  <div className="absolute inset-x-0 top-1/2 h-px bg-cyan-400/10 pointer-events-none" />
                  <div className="absolute inset-y-0 left-1/2 w-px bg-cyan-400/10 pointer-events-none" />
                  <div className="absolute inset-4 rounded-full border border-cyan-400/10 bg-cyan-500/[0.03] pointer-events-none" />
                  <div className="absolute inset-9 rounded-full border border-cyan-400/15 bg-cyan-500/[0.05] pointer-events-none" />
                  <div className="absolute inset-14 rounded-full border border-cyan-400/20 bg-cyan-500/[0.07] pointer-events-none" />

                  <span className="absolute top-1.5 text-[8px] font-mono font-bold text-cyan-300/60 pointer-events-none">0°</span>
                  <span className="absolute right-2 text-[8px] font-mono font-bold text-cyan-300/60 pointer-events-none">90°</span>
                  <span className="absolute bottom-1.5 text-[8px] font-mono font-bold text-cyan-300/60 pointer-events-none">180°</span>
                  <span className="absolute left-1.5 text-[8px] font-mono font-bold text-cyan-300/60 pointer-events-none">270°</span>

                  {/* Listener Head */}
                  <div className="w-9 h-9 rounded-full bg-white/15 ring-1 ring-white/25 flex items-center justify-center text-sm shadow-md z-10 pointer-events-none">
                    🎧
                  </div>

                  {/* Positioned Sound Dot */}
                  <div
                    ref={orbDotRef}
                    className="absolute w-5 h-5 rounded-full bg-cyan-400 ring-2 ring-white/70 shadow-[0_0_18px_rgba(6,182,212,1)] z-20 pointer-events-none transition-none"
                    style={{
                      left: 'calc(50% - 10px)',
                      top: 'calc(50% - 10px)',
                      transform: `translate(${initialOrbX * 68}px, ${initialOrbZ * 68}px)`
                    }}
                  />
                </div>

                {/* Readouts & Fluid Sliders */}
                <div className="flex-1 w-full space-y-4">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl liquid-glass border-0">
                      <div className="text-white/45 text-[10px] uppercase font-bold">Azimuth</div>
                      <div ref={azimuthRef} className="text-sm font-black text-cyan-300">
                        {initialAzimuthDeg}°
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl liquid-glass border-0">
                      <div className="text-white/45 text-[10px] uppercase font-bold">Distance</div>
                      <div ref={distanceRef} className="text-sm font-black text-white">
                        {initialDistanceMeters} m
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl liquid-glass border-0">
                      <div className="text-white/45 text-[10px] uppercase font-bold">Left Ear</div>
                      <div ref={leftEarRef} className="text-sm font-black text-cyan-400">
                        {initialLeftEarLevel}%
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl liquid-glass border-0">
                      <div className="text-white/45 text-[10px] uppercase font-bold">Right Ear</div>
                      <div ref={rightEarRef} className="text-sm font-black text-indigo-400">
                        {initialRightEarLevel}%
                      </div>
                    </div>
                  </div>

                  {/* Auto-Orbit Liquid Glass Toggle */}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs font-semibold text-white/80">Continuous 360° Auto-Orbit</span>
                    <LiquidGlassToggle
                      checked={Boolean(spatialOrbitAuto)}
                      onChange={(val) => {
                        setSpatialOrbitAuto(val);
                        if (val && fxMode !== '8d-orbit') setFxMode('8d-orbit');
                      }}
                      activeColor="cyan"
                      size="sm"
                    />
                  </div>

                  {spatialOrbitAuto && (
                    <AppleFluidSlider
                      label="Orbit Rotation Speed"
                      value={spatialOrbitSpeed || 0.12}
                      min={0.05}
                      max={0.35}
                      step={0.01}
                      formattedValue={`${((spatialOrbitSpeed || 0.12) * 10).toFixed(1)}x`}
                      accentColor="cyan"
                      onChange={setSpatialOrbitSpeed}
                      onReset={() => setSpatialOrbitSpeed(0.12)}
                    />
                  )}

                  <AppleFluidSlider
                    label="Spatial Room Depth"
                    value={spatialRoomSize || 0.26}
                    min={0.05}
                    max={0.65}
                    step={0.01}
                    formattedValue={`${Math.round((spatialRoomSize || 0.26) * 100)}%`}
                    accentColor="indigo"
                    onChange={setSpatialRoomSize}
                    onReset={() => setSpatialRoomSize(0.26)}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 3: ANALOG MASTER & TUBE ── */}
        {activeTab === 'mastering' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold text-sm text-white">Studio DSP Mastering Rack</div>
                <div className="text-[11px] text-white/50">
                  Hardware-grade analog processing with transparent dynamic limiting
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerAndroidHaptic('light');
                  resetMasteringRack();
                }}
                className="px-2.5 py-1 rounded-xl glass-button text-xs font-bold text-white/70 hover:text-white transition cursor-pointer"
              >
                Reset Rack
              </button>
            </div>

            {/* Analog Vacuum Tube Visualizer Card */}
            <div className="relative rounded-2xl liquid-glass border-0 p-4 overflow-hidden bg-gradient-to-b from-[#140b07]/80 via-[#0d0705]/90 to-[#060403]">
              <div
                className="absolute inset-0 pointer-events-none transition-opacity duration-300 blur-2xl"
                style={{
                  background: `radial-gradient(circle at 50% 50%, rgba(251, 146, 60, ${harmonicDrive * 0.45}) 0%, rgba(234, 88, 12, ${harmonicDrive * 0.2}) 50%, transparent 80%)`
                }}
              />

              <div className="relative z-10 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  {/* SVG 12AX7 Vacuum Tube */}
                  <div className="relative w-12 h-16 sm:w-14 sm:h-20 flex-shrink-0 flex items-center justify-center">
                    <svg viewBox="0 0 60 90" className="w-full h-full drop-shadow-md">
                      <path
                        d="M 15 80 L 15 35 Q 15 15, 30 15 Q 45 15, 45 35 L 45 80 Z"
                        fill="rgba(255, 255, 255, 0.04)"
                        stroke="rgba(255, 255, 255, 0.3)"
                        strokeWidth="1.5"
                      />
                      <path d="M 28 15 Q 30 10, 32 15" stroke="rgba(255, 255, 255, 0.4)" strokeWidth="1.5" fill="none" />
                      <rect x="22" y="32" width="16" height="38" rx="2" fill="none" stroke="rgba(255, 255, 255, 0.18)" strokeWidth="1" />
                      <line x1="24" y1="40" x2="36" y2="40" stroke="rgba(255, 255, 255, 0.15)" strokeWidth="0.8" />
                      <line x1="24" y1="48" x2="36" y2="48" stroke="rgba(255, 255, 255, 0.15)" strokeWidth="0.8" />
                      <line x1="24" y1="56" x2="36" y2="56" stroke="rgba(255, 255, 255, 0.15)" strokeWidth="0.8" />
                      <line x1="24" y1="64" x2="36" y2="64" stroke="rgba(255, 255, 255, 0.15)" strokeWidth="0.8" />

                      {/* Filament Coil */}
                      <path
                        d="M 28 72 L 28 38 Q 30 35, 32 38 L 32 72"
                        fill="none"
                        stroke={harmonicDrive > 0.05 ? '#fb923c' : 'rgba(255, 255, 255, 0.25)'}
                        strokeWidth={harmonicDrive > 0.05 ? 2.5 : 1.2}
                        strokeLinecap="round"
                        style={{
                          filter: harmonicDrive > 0.05 ? `drop-shadow(0 0 ${4 + harmonicDrive * 8}px #f97316)` : undefined,
                          transition: 'all 0.3s ease'
                        }}
                      />

                      <line x1="18" y1="80" x2="18" y2="87" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
                      <line x1="26" y1="80" x2="26" y2="88" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
                      <line x1="34" y1="80" x2="34" y2="88" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
                      <line x1="42" y1="80" x2="42" y2="87" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-amber-300 font-mono">12AX7 / ECC83</span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/15 border-0 text-amber-200 font-bold uppercase tracking-wider">
                        Triode Saturation
                      </span>
                    </div>
                    <div className="text-[11px] text-white/60 mt-0.5">
                      {harmonicDrive < 0.05
                        ? 'Zero Coloration • Bit-perfect linear bypass'
                        : harmonicDrive < 0.35
                          ? 'Warm Tape Glue • Gentle even harmonics & soft compression'
                          : harmonicDrive < 0.7
                            ? 'Vintage Class-A Valve • Rich analog saturation'
                            : 'Hot Valve Overdrive • High-energy tape compression'}
                    </div>
                  </div>
                </div>

                <div className="text-right flex-shrink-0">
                  <div className="text-base font-black font-mono text-amber-300">
                    {Math.round(harmonicDrive * 100)}%
                  </div>
                  <div className="text-[10px] text-white/40 uppercase font-semibold tracking-wider">
                    Drive
                  </div>
                </div>
              </div>

              {/* Quick Tube Presets */}
              <div className="flex items-center gap-1.5 pt-2.5 mt-2.5 border-0">
                {[
                  { label: 'Clean (0%)', val: 0 },
                  { label: 'Warm Tape (25%)', val: 0.25 },
                  { label: 'Vintage Tube (50%)', val: 0.5 },
                  { label: 'Hot Valve (80%)', val: 0.8 }
                ].map((tp) => (
                  <button
                    key={tp.label}
                    type="button"
                    onClick={() => {
                      triggerAndroidHaptic('light');
                      setHarmonicDrive(tp.val);
                    }}
                    className={`px-2.5 py-1 rounded-xl text-[10px] font-bold transition cursor-pointer border-0 ${
                      Math.abs(harmonicDrive - tp.val) < 0.05
                        ? 'bg-amber-400 text-black shadow-sm'
                        : 'liquid-glass text-white/65 hover:text-white'
                    }`}
                  >
                    {tp.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Apple Fluid Gesture Sliders Card */}
            <div className="p-4 sm:p-5 rounded-3xl border border-white/10 liquid-glass space-y-4">
              <AppleFluidSlider
                label="Sub-Bass Floor (54Hz Low-Shelf)"
                value={subBassBoost}
                min={0}
                max={9}
                step={0.5}
                formattedValue={`+${subBassBoost.toFixed(1)} dB`}
                accentColor="cyan"
                onChange={setSubBassBoost}
                onReset={() => setSubBassBoost(0)}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <AppleFluidSlider
                  label="Harmonic Drive (Analog Tape)"
                  value={harmonicDrive}
                  min={0}
                  max={1}
                  step={0.05}
                  formattedValue={`${Math.round(harmonicDrive * 100)}%`}
                  accentColor="amber"
                  onChange={setHarmonicDrive}
                  onReset={() => setHarmonicDrive(0)}
                />

                <AppleFluidSlider
                  label="Stereo Width (Haas Matrix)"
                  value={stereoWidth}
                  min={0}
                  max={1}
                  step={0.05}
                  formattedValue={`${Math.round(stereoWidth * 100)}%`}
                  accentColor="indigo"
                  onChange={setStereoWidth}
                  onReset={() => setStereoWidth(0)}
                />

                <AppleFluidSlider
                  label="Treble Silk Air (11kHz Shelf)"
                  value={trebleAir}
                  min={-6}
                  max={6}
                  step={0.5}
                  formattedValue={trebleAir > 0 ? `+${trebleAir.toFixed(1)} dB` : `${trebleAir.toFixed(1)} dB`}
                  accentColor="pink"
                  onChange={setTrebleAir}
                  onReset={() => setTrebleAir(0)}
                />

                <AppleFluidSlider
                  label="Concert Hall Reverb Echo"
                  value={reverbMix}
                  min={0}
                  max={0.75}
                  step={0.02}
                  formattedValue={`${Math.round(reverbMix * 100)}%`}
                  accentColor="amber"
                  onChange={setReverbMix}
                  onReset={() => setReverbMix(0)}
                />
              </div>
            </div>

            {/* 1-Tap Mastering Preset Chips */}
            <div className="pt-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/50 mb-2">
                Acoustic Mastering Presets
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: 'Hi-Fi Punch', bass: 4.5, drive: 0.2, width: 0.35, air: 1.5, rev: 0.05 },
                  { label: 'Warm Analog', bass: 3.0, drive: 0.55, width: 0.15, air: -1.0, rev: 0 },
                  { label: 'Wide Concert', bass: 3.5, drive: 0.15, width: 0.8, air: 2.0, rev: 0.25 },
                  { label: 'Lo-Fi Velvet', bass: 2.5, drive: 0.45, width: 0, air: -4.0, rev: 0.1 }
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      triggerAndroidHaptic('light');
                      setSubBassBoost(preset.bass);
                      setHarmonicDrive(preset.drive);
                      setStereoWidth(preset.width);
                      setTrebleAir(preset.air);
                      setReverbMix(preset.rev);
                    }}
                    className="px-3 py-1.5 rounded-xl glass-button text-xs font-semibold text-white/80 hover:text-white transition cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 4: ATMOSPHERE & TIMERS ── */}
        {(activeTab === 'atmosphere' || activeTab === 'ambient') && (
          <div className="space-y-5">
            {/* Atmosphere Header */}
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold text-sm text-white flex items-center gap-2">
                  <span>Atmosphere Soundscapes</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                      activeAmbientCount > 0
                        ? 'glass-button-emerald text-emerald-200'
                        : 'glass-button text-white/50'
                    }`}
                  >
                    {activeAmbientCount > 0 ? `${activeAmbientCount} Active` : 'Muted'}
                  </span>
                </div>
                <div className="text-[11px] text-white/50">
                  Blend real-time procedural Web Audio soundscapes seamlessly over your music
                </div>
              </div>
              {activeAmbientCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    triggerAndroidHaptic('light');
                    setActivePresetId(null);
                    stopAllAmbient();
                  }}
                  className="px-2.5 py-1 rounded-xl bg-rose-500/20 text-rose-300 border-0 text-xs font-bold hover:bg-rose-500/30 transition cursor-pointer"
                >
                  Mute All
                </button>
              )}
            </div>

            {/* 1. 1-Tap Mood Presets */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                  1-Tap Mood Presets
                </span>
                <span className="text-[10px] text-white/40">Instant ambient blends</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {MOOD_PRESETS.map((preset) => {
                  const isSelected = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      className={`p-3 rounded-2xl text-left transition-all cursor-pointer flex items-start gap-2.5 border-0 ${
                        isSelected
                          ? 'glass-button-emerald shadow-[0_0_16px_rgba(16,185,129,0.25)]'
                          : 'liquid-glass hover:bg-white/[0.08] active:scale-[0.98]'
                      }`}
                    >
                      <span className="text-2xl flex-shrink-0">{preset.icon}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {preset.name}
                        </div>
                        <div className="text-[10px] text-white/50 truncate">
                          {preset.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Master Ambient Blend Slider */}
            <div className="p-4 rounded-2xl liquid-glass border-0 space-y-2">
              <AppleFluidSlider
                label="Master Atmosphere Blend"
                value={masterAverage}
                min={0}
                max={1}
                step={0.01}
                formattedValue={`${Math.round(masterAverage * 100)}%`}
                accentColor="emerald"
                onChange={(val) => handleMasterVolumeChange(val)}
                onReset={() => handleMasterVolumeChange(0.5)}
              />
              <div className="flex justify-between text-[10px] text-white/40 pt-1">
                <span>Subtle Whisper</span>
                <span>Balanced Immersion</span>
                <span>Deep Presence</span>
              </div>
            </div>

            {/* 3. 6 Individual Soundscape Layers */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                  Individual Soundscape Layers
                </span>
                <span className="text-[10px] text-white/40">Procedural Web Audio DSP</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {AMBIENT_LAYERS.map((layer) => {
                  const vol = (safeAmbientVolumes && safeAmbientVolumes[layer.id]) || 0;
                  const isActive = vol > 0.02;
                  return (
                    <div
                      key={layer.id}
                      className={`p-3.5 rounded-2xl border-0 transition-all ${
                        isActive
                          ? 'liquid-glass bg-emerald-500/10 shadow-[0_0_18px_rgba(16,185,129,0.18)]'
                          : 'liquid-glass'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2.5">
                          <span className="text-2xl">{layer.icon}</span>
                          <div>
                            <div className="text-xs font-bold text-white">{layer.name}</div>
                            <div className="text-[10px] text-white/50">{layer.subtitle}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            triggerAndroidHaptic('light');
                            setActivePresetId(null);
                            setAmbientVolume(layer.id, isActive ? 0 : 0.6);
                          }}
                          className={`text-[10px] font-bold px-2.5 py-1 rounded-full transition cursor-pointer ${
                            isActive
                              ? 'glass-button-emerald text-emerald-200'
                              : 'glass-button text-white/70 hover:text-white'
                          }`}
                        >
                          {isActive ? `${Math.round(vol * 100)}%` : 'OFF'}
                        </button>
                      </div>

                      <AppleFluidSlider
                        label="Layer Volume"
                        value={vol}
                        min={0}
                        max={1}
                        step={0.02}
                        formattedValue={`${Math.round(vol * 100)}%`}
                        accentColor="emerald"
                        onChange={(val) => {
                          setActivePresetId(null);
                          setAmbientVolume(layer.id, val);
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ── Sleep & Focus Timers Section ── */}
            <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Sleep Timer */}
              <div className="p-4 rounded-3xl border border-white/10 liquid-glass flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-500/15 flex items-center justify-center text-lg flex-shrink-0">
                      🌙
                    </div>
                    <div>
                      <div className="font-bold text-sm text-white">Sleep Timer</div>
                      <div className="text-[11px] text-white/50">
                        10s volume fade & pause
                      </div>
                    </div>
                  </div>
                  {sleepActive && (
                    <span className="text-xs font-mono tabular-nums font-bold text-amber-300 bg-amber-500/15 px-2.5 py-1 rounded-full">
                      {sleepEndAtTrack ? 'End of song' : formatClock(sleepRemaining)}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {sleepActive ? (
                    <button
                      type="button"
                      onClick={() => {
                        triggerAndroidHaptic('light');
                        stopSleepTimer();
                      }}
                      className="w-full py-2 rounded-xl bg-rose-500/20 text-rose-200 text-xs font-bold hover:bg-rose-500/30 transition cursor-pointer"
                    >
                      Cancel Sleep Timer
                    </button>
                  ) : (
                    <>
                      {[15, 30, 45, 60].map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => {
                            triggerAndroidHaptic('light');
                            startSleepTimer(mins);
                          }}
                          className="px-2.5 py-1.5 rounded-xl glass-button text-xs font-bold text-white/80 hover:text-white transition cursor-pointer"
                        >
                          {mins}m
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          triggerAndroidHaptic('light');
                          setEndAtTrack(true);
                        }}
                        className="px-2.5 py-1.5 rounded-xl glass-button text-xs font-bold text-white/80 hover:text-white transition cursor-pointer"
                      >
                        End of Song
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Pomodoro Focus Timer */}
              <div className="p-4 rounded-3xl border border-white/10 liquid-glass flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-cyan-500/15 flex items-center justify-center text-lg flex-shrink-0">
                      🍅
                    </div>
                    <div>
                      <div className="font-bold text-sm text-white">Focus Sprint</div>
                      <div className="text-[11px] text-white/50">
                        25m focus • 5m break
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-bold text-cyan-300 bg-cyan-500/15 px-2.5 py-1 rounded-full">
                    {formatClock(pomodoroSeconds)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  {pomodoroActive ? (
                    <button
                      type="button"
                      onClick={() => {
                        triggerAndroidHaptic('light');
                        stopPomodoro();
                      }}
                      className="flex-1 py-2 rounded-xl glass-button text-rose-300 text-xs font-bold transition cursor-pointer"
                    >
                      Pause ({pomodoroMode})
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        triggerAndroidHaptic('light');
                        startPomodoro(pomodoroMode);
                      }}
                      className="flex-1 py-2 rounded-xl glass-button-emerald text-emerald-100 text-xs font-bold transition cursor-pointer"
                    >
                      Start Focus ({formatClock(pomodoroSeconds)})
                    </button>
                  )}
                  {completedSessions > 0 && (
                    <span className="text-xs text-white/60 font-semibold whitespace-nowrap">
                      🎉 {completedSessions}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* 5. Standalone / Zero Network Info Banner */}
            <div className="p-3.5 rounded-2xl liquid-glass border-0 flex items-start gap-3">
              <span className="text-xl flex-shrink-0">✨</span>
              <div className="text-[11px] text-white/60 space-y-1">
                <div className="font-bold text-white/90">
                  Standalone 100% Client-Side Synthesis
                </div>
                <p>
                  All atmosphere textures are generated mathematically on your device's audio
                  chip. Zero internet data used, zero battery drain, and works completely offline
                  even when main music is paused.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Docked Real-Time 32-Band Spectrum Analyzer ── */}
      <div className="px-5 py-2.5 border-0 flex-shrink-0 bg-white/[0.02]">
        <div className="flex items-center justify-between text-xs text-white/50 font-semibold mb-1">
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
            <span className="text-[10px] uppercase font-bold tracking-wider">Live Spectrum Analyzer</span>
          </span>
          <span className="font-mono text-[9px] text-cyan-400">FFT 60 FPS</span>
        </div>
        <div className="h-10 w-full rounded-xl border-0 bg-black/40 overflow-hidden p-1 shadow-inner">
          <canvas
            ref={spectrumCanvasRef}
            width={600}
            height={36}
            className="w-full h-full block"
          />
        </div>
      </div>
    </div>
  );
}

class StudioFXErrorBoundary extends Component<
  { children: ReactNode; onClose: () => void },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode; onClose: () => void }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: unknown) {
    console.error('[WaveCraft StudioFXModal Error]', error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 text-center text-white space-y-4">
          <div className="text-3xl">🎛️</div>
          <div className="text-base font-bold">Studio FX encountered an issue</div>
          <p className="text-xs text-white/60">An unexpected audio workstation error occurred.</p>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => this.setState({ hasError: false })}
              className="px-4 py-1.5 rounded-xl bg-cyan-400 text-black font-bold text-xs cursor-pointer hover:bg-cyan-300 transition"
            >
              Try Again
            </button>
            <button
              onClick={this.props.onClose}
              className="px-4 py-1.5 rounded-xl bg-white/10 text-white font-bold text-xs cursor-pointer hover:bg-white/20 transition"
            >
              Close
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function StudioFXModal() {
  const isStudioModalOpen = useStudioStore((s) => s.isStudioModalOpen);
  const setStudioModalOpen = useStudioStore((s) => s.setStudioModalOpen);

  const [isRendered, setIsRendered] = useState(isStudioModalOpen);
  const [isVisible, setIsVisible] = useState(isStudioModalOpen);

  const handleClose = () => {
    setStudioModalOpen(false);
  };

  useEffect(() => {
    if (!isStudioModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isStudioModalOpen]);

  useEffect(() => {
    if (isStudioModalOpen) {
      setIsRendered(true);
      let r1 = 0;
      let r2 = 0;
      r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => {
          setIsVisible(true);
        });
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    } else {
      setIsVisible(false);
      const timer = setTimeout(() => {
        setIsRendered(false);
      }, 240);
      return () => clearTimeout(timer);
    }
  }, [isStudioModalOpen]);

  if (typeof document === 'undefined' || !isRendered) return null;

  return createPortal(
    <div
      key="studio-fx-portal-wrapper"
      className={`fixed inset-0 z-[9995] flex items-end sm:items-center justify-center p-0 sm:p-5 overflow-hidden select-none transition-opacity duration-200 ${
        isVisible ? 'opacity-100 pointer-events-none' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Frosted Modal Backdrop */}
      <div
        key="studio-fx-backdrop"
        onClick={handleClose}
        className={`absolute inset-0 modal-backdrop-blur bg-black/75 cursor-pointer transition-opacity duration-200 ${
          isVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden="true"
      />

      {/* Minimalist Apple-Grade Floating Sheet Chassis */}
      <div
        key="studio-fx-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="studio-fx-modal-title"
        onClick={(e) => e.stopPropagation()}
        className={`relative z-10 w-full max-w-3xl max-h-[92vh] sm:max-h-[88vh] flex flex-col rounded-t-[32px] sm:rounded-[28px] liquid-glass bg-[#080812]/94 backdrop-blur-3xl text-white shadow-[0_32px_100px_rgba(0,0,0,0.85),0_0_60px_rgba(6,182,212,0.14)] overflow-hidden ring-1 ring-white/12 pb-[max(env(safe-area-inset-bottom,0px),0px)] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isVisible
            ? 'opacity-100 scale-100 translate-y-0 filter-none pointer-events-auto'
            : 'opacity-0 scale-95 translate-y-4 blur-[10px] pointer-events-none'
        }`}
      >
        <StudioFXErrorBoundary onClose={handleClose}>
          <StudioFXModalContent onClose={handleClose} />
        </StudioFXErrorBoundary>
      </div>
    </div>,
    document.body
  );
}
