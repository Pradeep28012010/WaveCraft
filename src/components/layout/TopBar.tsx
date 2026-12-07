import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { useState, useEffect, useLayoutEffect, useRef, useCallback, memo } from 'react';
import { createPortal } from 'react-dom';
import { searchSuggestions } from '../../services/youtube';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useDevicePreset } from '../../hooks/useDevicePreset';
import { useJamStore } from '../../stores/jamStore';
import { useStudioStore, STUDIO_FX_MODES } from '../../stores/studioStore';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import { isAndroidNative, isElectronApp } from '../../services/apiConfig';
import { useSearchHistory } from '../../utils/searchHistory';
import { useSettingsStore } from '../../stores/settingsStore';
import { useUpdateStore } from '../../stores/updateStore';
import { preloadRoute } from '../../utils/routePreloader';
import { useOverlayEscape } from '../ui/dialogStack';
import { WaveCraftLogo } from '../ui/WaveCraftLogo';

const formatClock = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const MobileSleepCountdown = memo(function MobileSleepCountdown() {
  const sleepSeconds = useStudioStore((s) => s.sleepSeconds);
  const sleepEndAtTrack = useStudioStore((s) => s.sleepEndAtTrack);
  if (sleepEndAtTrack) return null;
  return <span className="text-[10px] tabular-nums">{formatClock(sleepSeconds)}</span>;
});

const PomodoroTimerPill = memo(function PomodoroTimerPill({
  onOpenStudio
}: {
  onOpenStudio: () => void;
}) {
  const pomodoroMode = useStudioStore((s) => s.pomodoroMode);
  const pomodoroSeconds = useStudioStore((s) => s.pomodoroSeconds);
  return (
    <button
      onClick={onOpenStudio}
      className="hidden md:flex items-center gap-1.5 px-3 h-9 rounded-full glass-button-amber text-xs font-extrabold hover:scale-105 transition-all cursor-pointer tabular-nums"
      title="Focus Pomodoro Timer Active"
    >
      <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
      <span>
        {pomodoroMode === 'focus' ? 'Focus' : 'Break'} {formatClock(pomodoroSeconds)}
      </span>
    </button>
  );
});

const SleepTimerPill = memo(function SleepTimerPill({
  onOpenStudio
}: {
  onOpenStudio: () => void;
}) {
  const sleepSeconds = useStudioStore((s) => s.sleepSeconds);
  const sleepEndAtTrack = useStudioStore((s) => s.sleepEndAtTrack);
  return (
    <button
      onClick={onOpenStudio}
      className="hidden md:flex items-center gap-1.5 px-3 h-9 rounded-full glass-button-purple text-xs font-extrabold text-purple-200 hover:scale-105 transition-all cursor-pointer tabular-nums"
      title="Sleep Timer Active — Click to manage"
    >
      <span>🌙</span>
      <span>{sleepEndAtTrack ? 'End of Track' : formatClock(sleepSeconds)}</span>
    </button>
  );
});

export default function TopBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') || '';
  const [searchQuery, setSearchQuery] = useState(urlQuery);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const { history, saveSearchTerm, clearSearchHistory, removeSearchTerm } = useSearchHistory();
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRouteDebounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestionAbortRef = useRef<AbortController | null>(null);
  const searchRequestIdRef = useRef(0);
  const lastPushedQueryRef = useRef<string>(urlQuery);
  const isFocusedRef = useRef<boolean>(false);

  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const voiceFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recognitionRef = useRef<{ stop: () => void; abort: () => void } | null>(null);

  const showVoiceFeedback = (msg: string) => {
    setVoiceFeedback(msg);
    if (voiceFeedbackTimerRef.current) clearTimeout(voiceFeedbackTimerRef.current);
    voiceFeedbackTimerRef.current = setTimeout(() => {
      setVoiceFeedback(null);
      voiceFeedbackTimerRef.current = null;
    }, 3600);
  };

  const desktopSearchRef = useRef<HTMLDivElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);
  const suggestionsDropdownRef = useRef<HTMLDivElement>(null);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null);

  const { isInstalled, showInstallGuide, setShowInstallGuide, triggerInstall } = usePWAInstall();
  const { isPhone, toggleMobileDrawer } = useDevicePreset();

  const [openTopMenu, setOpenTopMenu] = useState<'studio' | 'app' | null>(null);
  const topMenuContainerRef = useRef<HTMLDivElement>(null);

  useOverlayEscape(showSuggestions, () => setShowSuggestions(false));
  useOverlayEscape(showInstallGuide && !isInstalled, () => setShowInstallGuide(false));
  useOverlayEscape(openTopMenu !== null, () => setOpenTopMenu(null));

  useEffect(() => {
    if (!openTopMenu) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (topMenuContainerRef.current && !topMenuContainerRef.current.contains(e.target as Node)) {
        setOpenTopMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [openTopMenu]);

  const updateDropdownPosition = useCallback(() => {
    const anchor = isPhone ? mobileSearchRef.current : desktopSearchRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    if (rect.width <= 0) return;
    setDropdownPos({
      top: rect.bottom + 8,
      left: rect.left,
      width: rect.width
    });
  }, [isPhone]);

  useLayoutEffect(() => {
    if (!showSuggestions) {
      setDropdownPos(null);
      return;
    }
    updateDropdownPosition();
  }, [showSuggestions, searchQuery, suggestions.length, history.length, updateDropdownPosition]);

  useEffect(() => {
    if (!showSuggestions) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        (desktopSearchRef.current && desktopSearchRef.current.contains(target)) ||
        (mobileSearchRef.current && mobileSearchRef.current.contains(target)) ||
        (suggestionsDropdownRef.current && suggestionsDropdownRef.current.contains(target))
      ) {
        return;
      }
      setShowSuggestions(false);
    };
    window.addEventListener('resize', updateDropdownPosition);
    window.addEventListener('scroll', updateDropdownPosition, true);
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick);
    return () => {
      window.removeEventListener('resize', updateDropdownPosition);
      window.removeEventListener('scroll', updateDropdownPosition, true);
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [showSuggestions, updateDropdownPosition]);

  const selectSuggestionTerm = (term: string, saveToHistory: boolean) => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    if (searchRouteDebounceTimer.current) clearTimeout(searchRouteDebounceTimer.current);
    suggestionAbortRef.current?.abort();
    if (saveToHistory) saveSearchTerm(term);
    lastPushedQueryRef.current = term;
    setSearchQuery(term);
    navigate(`/search?q=${encodeURIComponent(term)}`);
    setShowSuggestions(false);
  };

  const roomCode = useJamStore((s) => s.roomCode);

  const fxMode = useStudioStore((s) => s.fxMode);
  const ambientVolumes = useStudioStore((s) => s.ambientVolumes);
  const pomodoroActive = useStudioStore((s) => s.pomodoroActive);
  const sleepActive = useStudioStore((s) => s.sleepActive);
  const setStudioModalOpen = useStudioStore((s) => s.setStudioModalOpen);
  const openStudioWithTab = useStudioStore((s) => s.openStudioWithTab);
  const setNightstandOpen = useStudioStore((s) => s.setNightstandOpen);
  const setSmartDJOpen = useStudioStore((s) => s.setSmartDJOpen);

  const hasActiveAmbient = Object.values(ambientVolumes).some((v) => v > 0.01);
  const activeFxLabel =
    fxMode !== 'normal'
      ? STUDIO_FX_MODES.find((m) => m.id === fxMode)?.name || 'Studio FX'
      : hasActiveAmbient
      ? 'Ambient Mix'
      : sleepActive
      ? 'Sleep Timer'
      : pomodoroActive
      ? 'Pomodoro'
      : 'Studio FX';

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const offlineModeOnly = useSettingsStore((s) => s.offlineModeOnly ?? false);
  const toggleOfflineModeOnly = useSettingsStore((s) => s.toggleOfflineModeOnly);

  const hasUpdate = useUpdateStore((s) => s.hasUpdate);
  const openUpdateModal = useUpdateStore((s) => s.openModal);
  const checkForUpdates = useUpdateStore((s) => s.checkForUpdates);

  useEffect(() => {
    if (!isAndroidNative() && !isElectronApp()) return;
    const timer = setTimeout(() => {
      checkForUpdates(false);
    }, 4000);
    return () => clearTimeout(timer);
  }, [checkForUpdates]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    // If the URL query matches what this component pushed, ignore to avoid feedback loop
    if (urlQuery === lastPushedQueryRef.current) {
      return;
    }
    // If the user has the search bar focused and is actively typing, do not clobber their live text
    if (isFocusedRef.current) {
      return;
    }
    setSearchQuery(urlQuery);
    lastPushedQueryRef.current = urlQuery;
  }, [urlQuery]);

  useEffect(() => {
    // Whenever navigation path changes, immediately clear any pending search debounce timers and suggestions
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    if (searchRouteDebounceTimer.current) clearTimeout(searchRouteDebounceTimer.current);
    suggestionAbortRef.current?.abort();
    setShowSuggestions(false);
  }, [location.pathname]);

  useEffect(() => {
    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
      if (searchRouteDebounceTimer.current) {
        clearTimeout(searchRouteDebounceTimer.current);
      }
      suggestionAbortRef.current?.abort();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }
    };
  }, []);

  // Set up native Android voice recognizer bridge callbacks
  useEffect(() => {
    window.__wavecraft_voice_status = (status: string) => {
      if (status === 'listening' || status === 'recording') {
        setIsListeningVoice(true);
      }
    };

    window.__wavecraft_voice_result = (transcript: string, isFinal: boolean) => {
      const cleaned = transcript.trim();
      if (cleaned) {
        lastPushedQueryRef.current = cleaned;
        setSearchQuery(cleaned);
        navigate(`/search?q=${encodeURIComponent(cleaned)}`);
      }
      if (isFinal) {
        setIsListeningVoice(false);
      }
    };

    window.__wavecraft_voice_error = (errorMsg: string) => {
      console.warn('Voice recognition:', errorMsg);
      setIsListeningVoice(false);
      if (errorMsg) showVoiceFeedback(errorMsg);
    };

    window.__wavecraft_voice_end = () => {
      setIsListeningVoice(false);
    };

    return () => {
      delete window.__wavecraft_voice_status;
      delete window.__wavecraft_voice_result;
      delete window.__wavecraft_voice_error;
      delete window.__wavecraft_voice_end;
    };
  }, [navigate]);

  const toggleVoiceSearch = () => {
    triggerAndroidHaptic('medium');
    setVoiceFeedback(null);

    if (isListeningVoice) {
      if (window.AndroidAudioBridge?.stopVoiceSearch) {
        try {
          window.AndroidAudioBridge.stopVoiceSearch();
        } catch {}
      }
      try {
        recognitionRef.current?.stop();
      } catch {}
      setIsListeningVoice(false);
      return;
    }

    // 1. If running inside native Android APK with AndroidAudioBridge
    if (window.AndroidAudioBridge?.startVoiceSearch) {
      setIsListeningVoice(true);
      try {
        window.AndroidAudioBridge.startVoiceSearch();
      } catch (err) {
        console.warn('Native voice search start failed:', err);
        setIsListeningVoice(false);
        showVoiceFeedback('Could not start Android voice search.');
      }
      return;
    }

    // 2. Web / PWA / Electron: Start SpeechRecognition SYNCHRONOUSLY inside the click handler
    // so the browser preserves the user-gesture token (awaiting getUserMedia before rec.start() breaks it).
    type SpeechRecConstructor = new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onstart: (() => void) | null;
      onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: ((event: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
      abort: () => void;
    };

    const windowWithSpeech = window as unknown as {
      SpeechRecognition?: SpeechRecConstructor;
      webkitSpeechRecognition?: SpeechRecConstructor;
    };
    const SpeechRec = windowWithSpeech.SpeechRecognition || windowWithSpeech.webkitSpeechRecognition;
    if (!SpeechRec) {
      showVoiceFeedback('Voice search is not supported in this browser. Try Chrome or Edge.');
      navigate('/search');
      return;
    }

    try {
      try {
        recognitionRef.current?.abort();
      } catch {}
      const rec = new SpeechRec();
      recognitionRef.current = rec;
      rec.lang = (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => setIsListeningVoice(true);
      rec.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        const cleaned = transcript.trim();
        if (cleaned) {
          lastPushedQueryRef.current = cleaned;
          setSearchQuery(cleaned);
          navigate(`/search?q=${encodeURIComponent(cleaned)}`);
        }
      };
      rec.onerror = (ev) => {
        setIsListeningVoice(false);
        const code = ev?.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          showVoiceFeedback('Microphone access blocked — allow mic permission in browser settings.');
        } else if (code === 'audio-capture') {
          showVoiceFeedback('No microphone detected on this device.');
        } else if (code === 'network') {
          showVoiceFeedback('Browser voice service unavailable here (Edge InPrivate or offline).');
        } else if (code === 'no-speech') {
          showVoiceFeedback('No speech detected — tap the mic and speak clearly.');
        }
      };
      rec.onend = () => setIsListeningVoice(false);
      setIsListeningVoice(true);
      rec.start();
    } catch {
      setIsListeningVoice(false);
      showVoiceFeedback('Unable to start voice recognition.');
    }
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchQuery(val);

    const reqId = ++searchRequestIdRef.current;
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    if (searchRouteDebounceTimer.current) clearTimeout(searchRouteDebounceTimer.current);
    suggestionAbortRef.current?.abort();

    const trimmed = val.trim();
    if (!trimmed) {
      setSuggestions([]);
      setShowSuggestions(false);
      lastPushedQueryRef.current = '';
      if (location.pathname.startsWith('/search')) {
        navigate('/search', { replace: true });
      }
      return;
    }

    // 1. Fetch autocomplete suggestions with fast debounce (180ms) and cancellation
    debounceTimer.current = setTimeout(async () => {
      if (reqId !== searchRequestIdRef.current) return;
      const ac = new AbortController();
      suggestionAbortRef.current = ac;
      try {
        const sugs = await searchSuggestions(trimmed, ac.signal);
        if (reqId === searchRequestIdRef.current && isFocusedRef.current && !ac.signal.aborted) {
          setSuggestions(sugs.slice(0, 6));
          setShowSuggestions(sugs.length > 0);
        }
      } catch {
        if (reqId === searchRequestIdRef.current) {
          setSuggestions([]);
        }
      }
    }, 180);

    // 2. Only if already on the /search page, sync search results after typing pauses (550ms idle)
    if (location.pathname.startsWith('/search')) {
      searchRouteDebounceTimer.current = setTimeout(() => {
        if (reqId !== searchRequestIdRef.current) return;
        if (lastPushedQueryRef.current !== trimmed) {
          lastPushedQueryRef.current = trimmed;
          navigate(`/search?q=${encodeURIComponent(trimmed)}`, { replace: true });
        }
      }, 550);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      if (searchRouteDebounceTimer.current) clearTimeout(searchRouteDebounceTimer.current);
      suggestionAbortRef.current?.abort();
      setShowSuggestions(false);
      const trimmed = searchQuery.trim();
      lastPushedQueryRef.current = trimmed;
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (trimmed) {
        saveSearchTerm(trimmed);
        navigate(`/search?q=${encodeURIComponent(trimmed)}`, { replace: true });
      } else {
        navigate('/search', { replace: true });
      }
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
    }
  };

  const handleClear = () => {
    searchRequestIdRef.current++;
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    if (searchRouteDebounceTimer.current) clearTimeout(searchRouteDebounceTimer.current);
    suggestionAbortRef.current?.abort();
    lastPushedQueryRef.current = '';
    setSearchQuery('');
    setSuggestions([]);
    setShowSuggestions(false);
    if (location.pathname.startsWith('/search')) {
      navigate('/search', { replace: true });
    }
  };

  const getMobileTitle = (path: string) => {
    if (path === '/library') return 'Your Library';
    if (path === '/liked') return 'Liked Songs';
    if (path === '/downloads') return 'Offline Vault';
    if (path === '/settings') return 'Settings & Audio EQ';
    if (path === '/recent') return 'Recently Played';
    if (path === '/galaxy') return 'Sonic Galaxy Map';
    if (path === '/stats') return 'Listening Stats';
    if (path === '/jam') return 'Live Jam Room';
    if (path.startsWith('/playlist')) return 'Playlist';
    if (path.startsWith('/album')) return 'Album';
    if (path.startsWith('/artist')) return 'Artist';
    return 'WaveCraft';
  };

  const suggestionsPortal =
    showSuggestions &&
    dropdownPos &&
    typeof document !== 'undefined' &&
    (searchQuery.trim().length > 0 && suggestions.length > 0
      ? createPortal(
          <div
            ref={suggestionsDropdownRef}
            style={{
              position: 'fixed',
              top: dropdownPos.top,
              left: dropdownPos.left,
              width: dropdownPos.width,
              zIndex: 9990
            }}
            className="bg-[#0c0e1a]/94 backdrop-blur-3xl backdrop-saturate-150 rounded-2xl p-2 sm:p-2.5 shadow-[0_24px_64px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.16)] border border-white/[0.14] max-h-[60vh] overflow-y-auto no-scrollbar"
          >
            {suggestions.map((sug, i) => (
              <button
                key={i}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectSuggestionTerm(sug.split(' - ')[0], true)}
                className={`w-full flex items-center gap-2.5 sm:gap-3 px-3 py-2 rounded-xl text-left ${
                  isPhone ? 'text-xs' : 'text-sm'
                } text-white/85 hover:text-white hover:bg-white/[0.12] active:scale-[0.98] transition-all cursor-pointer`}
              >
                <svg
                  className="w-3.5 h-3.5 text-white/40 flex-shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <span className="truncate">{sug}</span>
              </button>
            ))}
          </div>,
          document.body
        )
      : !searchQuery.trim() && history.length > 0
      ? createPortal(
          <div
            ref={suggestionsDropdownRef}
            style={{
              position: 'fixed',
              top: dropdownPos.top,
              left: dropdownPos.left,
              width: dropdownPos.width,
              zIndex: 9990
            }}
            className="bg-[#0c0e1a]/94 backdrop-blur-3xl backdrop-saturate-150 rounded-2xl p-2 sm:p-2.5 shadow-[0_24px_64px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.16)] border border-white/[0.14] max-h-[60vh] overflow-y-auto no-scrollbar"
          >
            <div
              className={`flex items-center justify-between px-2.5 sm:px-3 py-1 sm:py-1.5 ${
                isPhone ? 'text-[10px]' : 'text-xs'
              } text-white/45 font-bold mb-1`}
            >
              <span>RECENT SEARCHES</span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => clearSearchHistory()}
                className="text-[var(--color-accent)] hover:underline cursor-pointer"
              >
                Clear All
              </button>
            </div>
            {history.slice(0, isPhone ? 5 : 6).map((term) => (
              <div
                key={term}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectSuggestionTerm(term, false)}
                className={`w-full flex items-center justify-between px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-left ${
                  isPhone ? 'text-xs' : 'text-sm'
                } text-white/80 hover:text-white hover:bg-white/[0.12] active:scale-[0.98] transition-all cursor-pointer`}
              >
                <div className="flex items-center gap-2.5 sm:gap-3 truncate">
                  <svg
                    className="w-3.5 h-3.5 text-white/40 flex-shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                  <span className="truncate">{term}</span>
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSearchTerm(term);
                  }}
                  aria-label={`Remove ${term} from search history`}
                  className="text-white/40 hover:text-white px-1 text-sm cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>,
          document.body
        )
      : null);

  // Phone UI Preset: Native App Bar with Pure Liquid Glass Styling
  if (isPhone) {
    const isRoot = location.pathname === '/';
    const isSearch = location.pathname.startsWith('/search');

    return (
      <>
      <header
        style={{
          paddingTop: 'max(env(safe-area-inset-top, 0px), 10px)'
        }}
        className="flex items-center justify-between gap-2 px-3 pb-2.5 relative z-40 bg-[#090b14]/78 backdrop-blur-3xl backdrop-saturate-150 border-b border-white/[0.07] glass-velocity-pulse shadow-[0_8px_30px_rgba(0,0,0,0.35)] transition-all flex-shrink-0 w-full"
      >
        {isRoot ? (
          /* Native App Home Bar: WaveCraft Brand + Pro Badge */
          <div className="flex items-center gap-2.5 py-1 min-w-0">
            <WaveCraftLogo className="w-8 h-8 drop-shadow-[0_4px_14px_rgba(34,211,238,0.25)] flex-shrink-0" />
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-extrabold text-base tracking-tight text-white truncate">WaveCraft</span>
              <span className="px-1.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.14] text-[8px] font-bold tracking-widest text-white/80 uppercase flex-shrink-0">
                PRO
              </span>
            </div>
          </div>
        ) : isSearch ? (
          /* Sub-Page Header on /search (single inline search bar lives inside Search page) */
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              onClick={() => {
                triggerAndroidHaptic('light');
                navigate(-1);
              }}
              aria-label="Go Back"
              className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.12] flex items-center justify-center text-white/90 hover:text-white shadow-sm flex-shrink-0 active:scale-90 transition-all cursor-pointer"
            >
              <svg className="w-4.5 h-4.5 text-white/90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <h1 className="font-extrabold text-base text-white truncate">Search</h1>
          </div>
        ) : (
          /* Sub-Page Header with Back Button and Title */
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              onClick={() => {
                triggerAndroidHaptic('light');
                navigate(-1);
              }}
              aria-label="Go Back"
              className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.12] flex items-center justify-center text-white/90 hover:text-white shadow-sm flex-shrink-0 active:scale-90 transition-all cursor-pointer"
            >
              <svg className="w-4.5 h-4.5 text-white/90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <h1 className="font-extrabold text-base text-white truncate">
              {getMobileTitle(location.pathname)}
            </h1>
          </div>
        )}

        {/* Right Action Icons (Grouped Studio Dropdown & Drawer) */}
        <div ref={topMenuContainerRef} className="relative flex items-center gap-1.5 flex-shrink-0">
          {hasUpdate && !isSearch && (isAndroidNative() || isElectronApp()) && (
            <button
              onClick={() => {
                triggerAndroidHaptic('medium');
                openUpdateModal();
              }}
              className="h-7 px-2 rounded-full text-[10px] font-black flex items-center gap-1 cursor-pointer transition-all glass-button-primary text-white shadow-[0_0_12px_rgba(250,45,72,0.4)] animate-pulse"
              title="Update Available — Tap to install"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
              <span>Update</span>
            </button>
          )}

          {(offlineModeOnly || !isOnline) && !isSearch && (
            <button
              onClick={() => {
                triggerAndroidHaptic('medium');
                toggleOfflineModeOnly();
              }}
              className={`h-7 px-2 rounded-full text-[10px] font-black flex items-center gap-1 cursor-pointer transition-all ${
                offlineModeOnly
                  ? 'glass-button-emerald text-emerald-200'
                  : 'glass-button-amber text-amber-200 animate-pulse'
              }`}
              title={offlineModeOnly ? "Offline Vault Mode Active — Click to turn off" : "Device offline — Click to toggle Offline Mode"}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${offlineModeOnly ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              <span>{offlineModeOnly ? 'Vault' : 'Offline'}</span>
            </button>
          )}

          {sleepActive && !isSearch && <MobileSleepCountdown />}

          {/* Grouped Studio Menu Trigger */}
          <button
            type="button"
            onClick={() => {
              triggerAndroidHaptic('light');
              setOpenTopMenu((prev) => (prev === 'studio' ? null : 'studio'));
            }}
            aria-label="Open Studio Menu"
            aria-expanded={openTopMenu === 'studio'}
            className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-all active:scale-90 cursor-pointer border ${
              openTopMenu === 'studio' || fxMode !== 'normal' || hasActiveAmbient || sleepActive || pomodoroActive
                ? 'bg-white/[0.15] border-white/25 text-white shadow-[0_0_16px_rgba(255,255,255,0.12)]'
                : 'bg-white/[0.07] border-white/[0.12] text-white/80 hover:text-white hover:bg-white/[0.13]'
            }`}
            title="Studio Tools (FX, Smart DJ, Nightstand & Timers)"
          >
            <svg className="w-4 h-4 text-white/90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="4" y1="21" x2="4" y2="14" />
              <line x1="4" y1="10" x2="4" y2="3" />
              <line x1="12" y1="21" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12" y2="3" />
              <line x1="20" y1="21" x2="20" y2="16" />
              <line x1="20" y1="12" x2="20" y2="3" />
            </svg>
          </button>

          {/* Mobile Drawer Menu Button (Available on all mobile screens) */}
          <button
            onClick={() => {
              triggerAndroidHaptic('light');
              setOpenTopMenu(null);
              toggleMobileDrawer();
            }}
            aria-label="Open Navigation Menu"
            className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.12] flex items-center justify-center text-white/80 hover:text-white active:scale-90 transition-all cursor-pointer flex-shrink-0"
            title="Menu & Features"
          >
            <svg className="w-4 h-4 text-white/90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="4" y1="7" x2="20" y2="7" />
              <line x1="4" y1="12" x2="16" y2="12" />
              <line x1="4" y1="17" x2="20" y2="17" />
            </svg>
          </button>

          {/* Mobile Studio Dropdown Popover */}
          {openTopMenu === 'studio' && (
            <div
              role="menu"
              aria-label="Studio Tools"
              className="absolute right-0 top-11 w-64 rounded-2xl bg-[#0e101c]/90 backdrop-blur-3xl backdrop-saturate-200 p-2 shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.22)] z-50 border border-white/15 space-y-1"
            >
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/45">
                Studio & Atmosphere
              </div>
              <button
                type="button"
                onClick={() => { setOpenTopMenu(null); setStudioModalOpen(true); }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/10 cursor-pointer"
              >
                <span className="flex items-center gap-2"><span>🎛️</span><span>Studio FX & EQ</span></span>
                <span className="text-[10px] text-white/55">{activeFxLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => { setOpenTopMenu(null); openStudioWithTab('atmosphere'); }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/10 cursor-pointer"
              >
                <span className="flex items-center gap-2"><span>🌧️</span><span>Atmosphere & Timers</span></span>
                <span className="text-[10px] text-white/55">{hasActiveAmbient || sleepActive || pomodoroActive ? 'Active' : 'Off'}</span>
              </button>
              <button
                type="button"
                onClick={() => { setOpenTopMenu(null); setSmartDJOpen(true); }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/10 cursor-pointer"
              >
                <span className="flex items-center gap-2"><span>🎧</span><span>Smart DJ Console</span></span>
                <span className="text-[10px] text-rose-300/80">Automix</span>
              </button>
              <button
                type="button"
                onClick={() => { setOpenTopMenu(null); setNightstandOpen(true); }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/10 cursor-pointer"
              >
                <span className="flex items-center gap-2"><span>🌙</span><span>Nightstand Mode</span></span>
                <span className="text-[10px] text-purple-200/80">OLED</span>
              </button>
            </div>
          )}
        </div>
      </header>
      {voiceFeedback && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[9999] px-4 py-2 rounded-full bg-[#0b0d18]/92 backdrop-blur-2xl border border-white/15 text-xs font-semibold text-white shadow-[0_16px_40px_rgba(0,0,0,0.75)] flex items-center gap-2 max-w-[92vw]">
          <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />
          <span className="truncate">{voiceFeedback}</span>
        </div>
      )}
      {suggestionsPortal}
      </>
    );
  }

  return (
    <>
      <header
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)'
        }}
        className="h-[72px] flex items-center justify-between px-4 lg:px-8 relative z-40 bg-[#090b14]/65 backdrop-blur-3xl backdrop-saturate-150 border-b border-white/[0.07] glass-velocity-pulse shadow-[0_8px_32px_rgba(0,0,0,0.3)] transition-all flex-shrink-0 w-full"
      >
        {/* Navigation Controls */}
        <div className="flex items-center p-1 rounded-full bg-white/[0.06] border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]">
          <button
            onClick={() => navigate(-1)}
            aria-label="Go back"
            title="Back"
            className="w-7 h-7 flex items-center justify-center rounded-full text-white/70 hover:text-white hover:bg-white/[0.1] active:scale-90 transition-all cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <div className="w-px h-3.5 bg-white/[0.1]" />
          <button
            onClick={() => navigate(1)}
            aria-label="Go forward"
            title="Forward"
            className="w-7 h-7 flex items-center justify-center rounded-full text-white/70 hover:text-white hover:bg-white/[0.1] active:scale-90 transition-all cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>

        {/* Liquid Glass Search Pill (hidden on /search where the dedicated page search bar is shown) */}
        {location.pathname.startsWith('/search') ? (
          <div className="flex-1" />
        ) : (
        <div className="flex-1 max-w-xl mx-2.5 lg:mx-6 min-w-0 relative" ref={desktopSearchRef}>
          <div className="relative flex items-center">
            <div className="absolute left-4 pointer-events-none text-white/45">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={handleSearchChange}
              onKeyDown={handleKeyDown}
              onFocus={() => {
                preloadRoute('/search');
                isFocusedRef.current = true;
                setShowSuggestions(true);
                updateDropdownPosition();
              }}
              onMouseEnter={() => preloadRoute('/search')}
              onBlur={() => {
                isFocusedRef.current = false;
              }}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder={
                isListeningVoice
                  ? '🎙️ Listening... say a song title, artist, or lyric line...'
                  : 'Search songs, artists, lyrics, or moods...'
              }
              className={`w-full bg-white/[0.06] hover:bg-white/[0.09] focus:bg-[#0d101c]/85 border border-white/[0.12] focus:border-white/25 backdrop-blur-2xl rounded-full py-2 pl-10.5 ${
                searchQuery.trim() ? 'pr-20' : 'pr-24'
              } text-sm text-white placeholder-white/40 focus:outline-none shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] transition-all duration-300`}
            />
            <div className="absolute right-2 inset-y-0 flex items-center gap-1">
              {searchQuery ? (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Clear search query"
                  title="Clear search"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-white/55 hover:text-white hover:bg-white/[0.1] transition-colors cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    triggerAndroidHaptic('light');
                    useStudioStore.getState().setCommandPaletteOpen(true);
                  }}
                  title="Open Command Palette (Ctrl+K)"
                  className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.07] hover:bg-white/[0.15] border border-white/[0.14] hover:border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] text-[10px] font-semibold tracking-wide text-white/65 hover:text-white transition-all cursor-pointer flex-shrink-0"
                >
                  <span className="text-[11px] leading-none opacity-75">⌘</span>
                  <span className="leading-none">K</span>
                </button>
              )}
              <button
                type="button"
                onClick={toggleVoiceSearch}
                aria-label={isListeningVoice ? 'Stop voice search' : 'Start voice search'}
                title={
                  isListeningVoice
                    ? 'Stop Voice Search'
                    : 'Voice / Lyric-Line Song Finder (Say a lyric or song title)'
                }
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                  isListeningVoice
                    ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/40 animate-pulse'
                    : 'text-white/60 hover:text-white hover:bg-white/[0.1]'
                }`}
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" y1="19" x2="12" y2="23" />
                  <line x1="8" y1="23" x2="16" y2="23" />
                </svg>
              </button>
            </div>
          </div>
        </div>
        )}

        {/* Right Actions: Active Status Pills + 2 Clean Grouped Dropdowns (Studio & App) */}
        <div ref={topMenuContainerRef} className="relative flex items-center gap-1.5 lg:gap-2 flex-shrink-0">
          {/* Active Focus Pomodoro Pill */}
          {pomodoroActive && (
            <PomodoroTimerPill onOpenStudio={() => openStudioWithTab('atmosphere')} />
          )}

          {/* Active Sleep Timer Pill */}
          {sleepActive && (
            <SleepTimerPill onOpenStudio={() => openStudioWithTab('atmosphere')} />
          )}

          {/* Active Jam Room Pill */}
          {roomCode && (
            <button
              onClick={() => navigate('/jam')}
              className="hidden md:flex items-center gap-2 px-3.5 h-9 rounded-full glass-button-emerald text-xs font-extrabold cursor-pointer"
              title="Open Active Jam Room"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>{roomCode}</span>
            </button>
          )}

          {/* 1. Studio Dropdown (FX & EQ, Atmosphere & Timers, Smart DJ, Nightstand) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                triggerAndroidHaptic('light');
                setOpenTopMenu((prev) => (prev === 'studio' ? null : 'studio'));
              }}
              aria-label="Studio Menu"
              aria-expanded={openTopMenu === 'studio'}
              title="Studio Tools — FX & EQ, Atmosphere, Smart DJ & Nightstand"
              className={`flex items-center gap-2 px-3.5 h-9 rounded-full text-xs font-semibold border transition-all cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] ${
                openTopMenu === 'studio' || fxMode !== 'normal' || hasActiveAmbient || sleepActive || pomodoroActive
                  ? 'bg-white/[0.14] border-white/25 text-white'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.11] text-white/85 hover:text-white'
              }`}
            >
              <svg className="w-3.5 h-3.5 text-white/75 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
                <line x1="4" y1="21" x2="4" y2="14" />
                <line x1="4" y1="10" x2="4" y2="3" />
                <line x1="12" y1="21" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12" y2="3" />
                <line x1="20" y1="21" x2="20" y2="16" />
                <line x1="20" y1="12" x2="20" y2="3" />
              </svg>
              <span className="hidden sm:inline">{fxMode !== 'normal' ? activeFxLabel : 'Studio'}</span>
              <svg className={`w-3 h-3 opacity-60 transition-transform ${openTopMenu === 'studio' ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            {openTopMenu === 'studio' && (
              <div
                role="menu"
                aria-label="Studio Tools"
                className="absolute right-0 top-11 w-72 rounded-2xl bg-[#0b0d18]/92 backdrop-blur-3xl backdrop-saturate-200 p-2 shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.22)] z-50 border border-white/15 space-y-1"
              >
                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
                  Audio Studio & Modes
                </div>
                <button
                  type="button"
                  onClick={() => { setOpenTopMenu(null); setStudioModalOpen(true); }}
                  className="w-full flex items-center justify-between px-2 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/[0.09] cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-xl bg-amber-500/15 ring-1 ring-amber-400/25 flex items-center justify-center text-amber-300">
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1}>
                        <path strokeLinecap="round" d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
                      </svg>
                    </span>
                    <span>Studio FX & EQ</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white/[0.07] ring-1 ring-white/10 text-[10px] text-white/75">{activeFxLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setOpenTopMenu(null); openStudioWithTab('atmosphere'); }}
                  className="w-full flex items-center justify-between px-2 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/[0.09] cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-xl bg-cyan-500/15 ring-1 ring-cyan-400/25 flex items-center justify-center text-cyan-300">
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M20 16.2A4.5 4.5 0 0017.5 8h-1.8A7 7 0 104 14.9M8 19v2m4-3v3m4-2v2" />
                      </svg>
                    </span>
                    <span>Atmosphere & Timers</span>
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${hasActiveAmbient || sleepActive || pomodoroActive ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/30' : 'bg-white/[0.06] text-white/50'}`}>
                    {hasActiveAmbient || sleepActive || pomodoroActive ? 'Active' : 'Off'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => { setOpenTopMenu(null); setSmartDJOpen(true); }}
                  className="w-full flex items-center justify-between px-2 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/[0.09] cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-xl bg-rose-500/15 ring-1 ring-rose-400/25 flex items-center justify-center text-rose-300">
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 18v-6a9 9 0 0118 0v6" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 19a2 2 0 01-2 2h-1a2 2 0 01-2-2v-3a2 2 0 012-2h3zM3 19a2 2 0 002 2h1a2 2 0 002-2v-3a2 2 0 00-2-2H3z" />
                      </svg>
                    </span>
                    <span>Smart DJ Console</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-500/15 ring-1 ring-rose-400/25 text-[10px] text-rose-200">Automix</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setOpenTopMenu(null); setNightstandOpen(true); }}
                  className="w-full flex items-center justify-between px-2 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/[0.09] cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-xl bg-purple-500/15 ring-1 ring-purple-400/25 flex items-center justify-center text-purple-300">
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
                      </svg>
                    </span>
                    <span>Nightstand Mode</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-purple-500/15 ring-1 ring-purple-400/25 text-[10px] text-purple-200">OLED</span>
                </button>
              </div>
            )}
          </div>

          {/* 2. App & Status Dropdown (Offline Mode, Jam Room, Download Native, Install PWA) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                triggerAndroidHaptic('light');
                setOpenTopMenu((prev) => (prev === 'app' ? null : 'app'));
              }}
              aria-label="App and Status Menu"
              aria-expanded={openTopMenu === 'app'}
              title="App & Status — Offline Vault, Live Jam, Download & Install"
              className={`flex items-center gap-2 px-3.5 h-9 rounded-full text-xs font-semibold border transition-all cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] ${
                offlineModeOnly
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                  : !isOnline
                    ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                    : openTopMenu === 'app'
                      ? 'bg-white/[0.14] border-white/25 text-white'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.11] text-white/85 hover:text-white'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${offlineModeOnly ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : !isOnline ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400/80'}`} />
              <span className="hidden lg:inline">{offlineModeOnly ? 'Offline' : 'App'}</span>
              <svg className={`w-3 h-3 opacity-60 transition-transform ${openTopMenu === 'app' ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            {openTopMenu === 'app' && (
              <div
                role="menu"
                aria-label="App and Status"
                className="absolute right-0 top-11 w-72 rounded-2xl bg-[#0b0d18]/92 backdrop-blur-3xl backdrop-saturate-200 p-2 shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.22)] z-50 border border-white/15 space-y-1"
              >
                <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
                  Connection & App
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerAndroidHaptic('medium');
                    toggleOfflineModeOnly();
                  }}
                  className="w-full flex items-center justify-between px-2 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/[0.09] cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <span className={`w-7 h-7 rounded-xl flex items-center justify-center ring-1 ${offlineModeOnly ? 'bg-emerald-500/15 ring-emerald-400/30 text-emerald-300' : 'bg-white/[0.06] ring-white/12 text-white/60'}`}>
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M13 2L4.5 13.5H11l-1 8.5L19.5 10.5H13l0-8.5z" />
                      </svg>
                    </span>
                    <span>Offline Vault Mode</span>
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${offlineModeOnly ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/30' : 'bg-white/[0.06] text-white/50'}`}>
                    {offlineModeOnly ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => { setOpenTopMenu(null); navigate('/jam'); }}
                  className="w-full flex items-center justify-between px-2 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/[0.09] cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-xl bg-emerald-500/15 ring-1 ring-emerald-400/25 flex items-center justify-center text-emerald-300">
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 16.5a5 5 0 017 0M5 13a10 10 0 0114 0M12 20h.01" />
                      </svg>
                    </span>
                    <span>Live Jam Room</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 ring-1 ring-emerald-400/25 text-[10px] text-emerald-200">{roomCode || 'Open'}</span>
                </button>
                {!isInstalled && (
                  <>
                    <div className="h-px bg-white/10 my-1 mx-1" />
                    <button
                      type="button"
                      onClick={() => { setOpenTopMenu(null); navigate('/download'); }}
                      className="w-full flex items-center justify-between px-2 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/[0.09] cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-xl bg-indigo-500/15 ring-1 ring-indigo-400/25 flex items-center justify-center text-indigo-300">
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
                          </svg>
                        </span>
                        <span>Download Native App</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.06] ring-1 ring-white/10 text-[10px] text-emerald-300">.apk / .exe</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setOpenTopMenu(null); triggerInstall(); }}
                      className="w-full flex items-center justify-between px-2 py-2 rounded-xl text-xs font-semibold text-white/90 hover:bg-white/[0.09] cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-xl bg-white/[0.06] ring-1 ring-white/12 flex items-center justify-center text-white/80">
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <rect x="2" y="3" width="20" height="14" rx="2" />
                            <path strokeLinecap="round" d="M8 21h8M12 17v4" />
                          </svg>
                        </span>
                        <span>Install Web App (PWA)</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[10px] text-white/55">Desktop</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </header>
      {voiceFeedback && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[9999] px-4 py-2 rounded-full bg-[#0b0d18]/92 backdrop-blur-2xl border border-white/15 text-xs font-semibold text-white shadow-[0_16px_40px_rgba(0,0,0,0.75)] flex items-center gap-2 max-w-[92vw]">
          <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />
          <span className="truncate">{voiceFeedback}</span>
        </div>
      )}
      {suggestionsPortal}

      {/* Fallback PWA Install Instructions Modal — only for browser contexts */}
      {showInstallGuide && !isInstalled &&
        createPortal(
          <div className="fixed inset-0 z-[9996] pointer-events-none flex items-center justify-center p-4">
            <div
              className="absolute inset-0 pointer-events-auto modal-backdrop-blur backdrop-blur-xl backdrop-saturate-150"
              onClick={() => setShowInstallGuide(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Install WaveCraft App"
              onClick={(e) => e.stopPropagation()}
              className="relative z-10 pointer-events-auto w-full max-w-md rounded-3xl modal-glass-panel backdrop-blur-2xl backdrop-saturate-150 p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-extrabold text-white">Install WaveCraft App</h3>
                <button
                  onClick={() => setShowInstallGuide(false)}
                  className="w-8 h-8 rounded-full glass-button flex items-center justify-center text-white/65 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <p className="text-xs text-white/65 leading-relaxed">
                Install WaveCraft as a standalone Desktop or Mobile app for full hardware media-key support (AirPods / Keyboard Play-Pause) and lock-screen controls:
              </p>
              <div className="space-y-2.5 text-xs text-white/85">
                <div className="p-3 rounded-2xl bg-white/[0.06] border-0">
                  <strong className="text-white block mb-0.5">💻 Chrome / Edge / Brave (Desktop):</strong>
                  Click the <strong>Install icon (⊕)</strong> on the right side of your browser address bar, or open the browser menu (⋮) → <strong>Install WaveCraft</strong>.
                </div>
                <div className="p-3 rounded-2xl bg-white/[0.06] border-0">
                  <strong className="text-white block mb-0.5">📱 iOS Safari / Android Chrome:</strong>
                  Tap <strong>Share</strong> (or ⋮ menu) and select <strong>Add to Home Screen</strong>.
                </div>
              </div>
              <button
                onClick={() => setShowInstallGuide(false)}
                className="w-full py-2.5 rounded-full glass-button-primary text-white font-bold text-xs cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
