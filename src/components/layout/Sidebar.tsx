import { useState, useEffect, useMemo, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation } from 'react-router-dom';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { useLibraryStore } from '../../stores/libraryStore';
import { usePlayerStore } from '../../stores/playerStore';
import { useDevicePreset } from '../../hooks/useDevicePreset';
import { useOfflineVault } from '../../services/offlineVault';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { preloadRoute } from '../../utils/routePreloader';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { useOverlayEscape } from '../ui/dialogStack';
import { WaveCraftLogo } from '../ui/WaveCraftLogo';
import type { Playlist } from '../../types';

const CreatePlaylist = lazyWithRetry(() => import('../library/CreatePlaylist'));
const ImportPlaylistModal = lazyWithRetry(() => import('../library/ImportPlaylistModal'));

interface NavItem {
  name: string;
  path?: string;
  badge?: string | number;
  badgeColor?: string;
  icon: (active: boolean) => React.ReactNode;
  action?: () => void;
}

interface NavSection {
  id: string;
  title: string;
  items: NavItem[];
}

export default function Sidebar() {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('wavecraft_sidebar_collapsed') === 'true';
    }
    return false;
  });

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem('wavecraft_sidebar_sections');
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const toggleSection = (sectionId: string) => {
    setCollapsedSections((prev) => {
      const next = { ...prev, [sectionId]: !prev[sectionId] };
      try {
        localStorage.setItem('wavecraft_sidebar_sections', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const playlists = useLibraryStore((state) => state.playlists) || [];
  const likedSongs = useLibraryStore((state) => state.likedSongs) || [];
  const recentlyPlayed = useLibraryStore((state) => state.recentlyPlayed) || [];
  const { offlineTracks } = useOfflineVault();

  const isPlaying = usePlayerStore((state) => state.isPlaying);

  const { isPhone, isMobileDrawerOpen, setMobileDrawerOpen } = useDevicePreset();
  const { isInstalled } = usePWAInstall();

  // Close mobile navigation drawer on Escape (respecting top-of-stack modals/menus)
  useOverlayEscape(isMobileDrawerOpen, () => setMobileDrawerOpen(false));

  // Save collapsed state preference
  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('wavecraft_sidebar_collapsed', String(next));
      return next;
    });
  };

  // Passive edge-swipe listener on mobile to open drawer from left edge
  useEffect(() => {
    if (!isPhone) return;
    let startX = 0;
    let startY = 0;
    let isTracking = false;

    const handleTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      if (touch.clientX <= 26) {
        startX = touch.clientX;
        startY = touch.clientY;
        isTracking = true;
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!isTracking) return;
      isTracking = false;
      const touch = e.changedTouches[0];
      if (!touch) return;
      const diffX = touch.clientX - startX;
      const diffY = Math.abs(touch.clientY - startY);
      if (diffX > 45 && diffY < diffX * 0.8) {
        triggerAndroidHaptic('light');
        setMobileDrawerOpen(true);
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isPhone, setMobileDrawerOpen]);

  // Grouped Navigation Sections
  const navSections: NavSection[] = useMemo(() => [
    {
      id: 'discover',
      title: 'Discover',
      items: [
        {
          name: 'Listen Now',
          path: '/',
          icon: () => (
            <svg className="w-5 h-5 block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
          )
        },
        {
          name: 'Search & Explore',
          path: '/search',
          icon: () => (
            <svg className="w-5 h-5 block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          )
        },
        {
          name: 'Recently Played',
          path: '/recent',
          badge: recentlyPlayed.length > 0 ? recentlyPlayed.length : undefined,
          badgeColor: 'bg-white/10 text-white/70 border-0',
          icon: () => (
            <svg className="w-5 h-5 block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          )
        }
      ]
    },
    {
      id: 'studio',
      title: 'Studio & Live',
      items: [
        {
          name: 'Sonic Galaxy Map',
          path: '/galaxy',
          badge: '3D',
          badgeColor: 'bg-cyan-500/20 text-cyan-300 border-0',
          icon: () => (
            <svg className="w-5 h-5 block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="5" />
              <ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(-45 12 12)" />
              <circle cx="5" cy="5.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="19" cy="18.5" r="1" fill="currentColor" stroke="none" />
            </svg>
          )
        },
        {
          name: 'Live Jam Room',
          path: '/jam',
          badge: 'LIVE',
          badgeColor: 'bg-rose-500/20 text-rose-300 border-0',
          icon: () => (
            <svg className="w-5 h-5 block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          )
        }
      ]
    },
    {
      id: 'collection',
      title: 'Your Collection',
      items: [
        {
          name: 'Library',
          path: '/library',
          icon: () => (
            <svg className="w-5 h-5 block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
          )
        },
        {
          name: 'Liked Songs',
          path: '/liked',
          badge: likedSongs.length > 0 ? likedSongs.length : undefined,
          badgeColor: 'bg-rose-500/20 text-rose-300 border-0',
          icon: () => (
            <svg className="w-5 h-5 block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
          )
        },
        {
          name: 'Offline Vault',
          path: '/downloads',
          badge: offlineTracks.length > 0 ? offlineTracks.length : undefined,
          badgeColor: 'bg-emerald-500/20 text-emerald-300 border-0',
          icon: () => (
            <svg className="w-5 h-5 block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          )
        },
        {
          name: 'Analytics',
          path: '/stats',
          icon: () => (
            <svg className="w-5 h-5 block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="20" x2="18" y2="10" />
              <line x1="12" y1="20" x2="12" y2="4" />
              <line x1="6" y1="20" x2="6" y2="14" />
            </svg>
          )
        }
      ]
    },
    {
      id: 'preferences',
      title: 'Preferences',
      items: [
        {
          name: 'Settings & Audio EQ',
          path: '/settings',
          icon: () => (
            <svg className="w-5 h-5 block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            </svg>
          )
        },
        ...(!isInstalled
          ? [
              {
                name: 'Download Native App',
                path: '/download',
                badge: 'APK',
                badgeColor: 'bg-emerald-500/20 text-emerald-300 border-0',
                icon: () => (
                  <svg className="w-5 h-5 block text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                )
              }
            ]
          : [])
      ]
    }
  ], [recentlyPlayed.length, likedSongs.length, offlineTracks.length, isInstalled]);

  // Color generator for playlist covers
  const getPlaylistGradient = (id: string) => {
    const gradients = [
      'from-rose-500/80 to-purple-600/80',
      'from-violet-500/80 to-indigo-600/80',
      'from-cyan-500/80 to-blue-600/80',
      'from-emerald-500/80 to-teal-600/80',
      'from-amber-500/80 to-rose-600/80',
      'from-fuchsia-500/80 to-pink-600/80'
    ];
    let hash = 0;
    for (let i = 0; i < id.length; i++) {
      hash = (hash << 5) - hash + id.charCodeAt(i);
      hash |= 0;
    }
    return gradients[Math.abs(hash) % gradients.length];
  };

  // Phone UI Preset: Slide-Over iOS Sheet with drag dismiss
  if (isPhone) {
    const mobileDrawer = (
      <AnimatePresence>
        {isMobileDrawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => setMobileDrawerOpen(false)}
            className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex"
          >
            <motion.aside
              initial={{ x: '-100%', scale: 0.97, opacity: 0.92 }}
              animate={{ x: 0, scale: 1, opacity: 1 }}
              exit={{ x: '-100%', scale: 0.97, opacity: 0.92 }}
              transition={{ type: 'spring', stiffness: 360, damping: 34, mass: 0.85 }}
              drag="x"
              dragConstraints={{ right: 0, left: 0 }}
              dragElastic={{ left: 0.35, right: 0 }}
              onDragEnd={(_, info) => {
                if (info.offset.x < -60 || info.velocity.x < -280) {
                  triggerAndroidHaptic('light');
                  setMobileDrawerOpen(false);
                }
              }}
              onClick={(e) => e.stopPropagation()}
              className="w-84 max-w-[86vw] h-full bg-[#090b14]/94 backdrop-blur-3xl backdrop-saturate-150 border-r border-white/[0.1] flex flex-col select-none shadow-[0_24px_80px_rgba(0,0,0,0.95)] z-[10000] relative will-change-transform"
              style={{
                paddingTop: 'max(env(safe-area-inset-top, 0px), 10px)',
                paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 16px)'
              }}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 h-16 border-b border-white/[0.07] flex-shrink-0">
                <div className="flex items-center gap-3">
                  <WaveCraftLogo className="w-9 h-9 drop-shadow-[0_6px_16px_rgba(34,211,238,0.22)]" />
                  <div className="flex flex-col">
                    <div className="flex items-center gap-1.5">
                      <span className="text-base font-extrabold tracking-tight text-white leading-none">
                        WaveCraft
                      </span>
                      <span className="px-1.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.14] text-[8px] font-bold tracking-widest text-white/80 uppercase">
                        PRO
                      </span>
                    </div>
                    <span className="text-[10px] font-medium text-white/45 mt-1 tracking-wide">
                      Ultra-Fidelity Studio
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => {
                    triggerAndroidHaptic('light');
                    setMobileDrawerOpen(false);
                  }}
                  aria-label="Close navigation menu"
                  className="w-8 h-8 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.12] flex items-center justify-center text-white/70 hover:text-white transition-all cursor-pointer active:scale-90"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>

              {/* Scrollable Navigation Body */}
              <LayoutGroup id="sidebar-mobile-nav">
                <nav className="flex-1 overflow-y-auto px-3.5 py-3 space-y-4 no-scrollbar">
                {navSections.map((section) => (
                  <div key={section.id} className="space-y-1">
                    <div className="px-2 pb-1 text-[10px] font-black uppercase tracking-wider text-white/40">
                      {section.title}
                    </div>
                    {section.items.map((item) =>
                      item.action ? (
                        <button
                          key={item.name}
                          type="button"
                          onClick={() => {
                            triggerAndroidHaptic('light');
                            setMobileDrawerOpen(false);
                            item.action!();
                          }}
                          className="relative flex items-center justify-between gap-2 px-3 h-10.5 w-full rounded-xl transition-all text-white/70 hover:text-white hover:bg-white/[0.06] active:scale-98 text-left cursor-pointer"
                        >
                          <div className="relative z-10 flex items-center gap-3 min-w-0">
                            <div className="w-5 h-5 flex-shrink-0 text-white/70">
                              {item.icon(false)}
                            </div>
                            <span className="text-xs font-semibold truncate">{item.name}</span>
                          </div>
                          {item.badge !== undefined && (
                            <span className={`relative z-10 px-2 py-0.5 rounded-full text-[10px] font-bold border-0 ${item.badgeColor || 'bg-white/10 text-white/70'}`}>
                              {item.badge}
                            </span>
                          )}
                        </button>
                      ) : (
                        <NavLink
                          key={item.name}
                          to={item.path!}
                          end={item.path === '/'}
                          onMouseEnter={() => preloadRoute(item.path!)}
                          onTouchStart={() => preloadRoute(item.path!)}
                          onClick={() => {
                            triggerAndroidHaptic('light');
                            setMobileDrawerOpen(false);
                          }}
                          className={({ isActive }) =>
                            `relative flex items-center justify-between gap-2 px-3 h-10.5 rounded-xl transition-all ${
                              isActive
                                ? 'text-white font-bold'
                                : 'text-white/70 hover:text-white hover:bg-white/[0.06] active:scale-98'
                            }`
                          }
                        >
                          {({ isActive }) => (
                            <>
                              {isActive && (
                                <motion.div
                                  layoutId="sidebar-active-pill-mobile"
                                  transition={{ type: 'spring', bounce: 0.15, duration: 0.32 }}
                                  className="absolute inset-0 rounded-2xl bg-gradient-to-r from-white/[0.14] via-white/[0.08] to-white/[0.03] ring-1 ring-white/20 shadow-[0_8px_24px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.2)] pointer-events-none z-0 overflow-hidden"
                                >
                                  <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[var(--color-accent)] shadow-[0_0_12px_var(--color-accent)]" />
                                </motion.div>
                              )}
                              <div className="relative z-10 flex items-center gap-3 min-w-0">
                                <div className={`w-5 h-5 flex-shrink-0 ${isActive ? 'text-white' : 'text-white/70'}`}>
                                  {item.icon(isActive)}
                                </div>
                                <span className="text-xs font-semibold truncate">{item.name}</span>
                              </div>
                              {item.badge !== undefined && (
                                <span className={`relative z-10 px-2 py-0.5 rounded-full text-[10px] font-bold border-0 ${item.badgeColor || 'bg-white/10 text-white/70'}`}>
                                  {item.badge}
                                </span>
                              )}
                            </>
                          )}
                        </NavLink>
                      )
                    )}
                  </div>
                ))}

                {/* Playlists Section */}
                <div className="pt-2 space-y-1.5">
                  <div className="flex items-center justify-between px-2 pb-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-white/40">
                      PLAYLISTS ({playlists.length})
                    </span>
                    <button
                      onClick={() => {
                        triggerAndroidHaptic('light');
                        setMobileDrawerOpen(false);
                        setIsCreateOpen(true);
                      }}
                      className="text-[11px] font-bold text-[var(--color-accent)] hover:underline cursor-pointer"
                    >
                      + New
                    </button>
                  </div>

                  <button
                    onClick={() => {
                      triggerAndroidHaptic('light');
                      setMobileDrawerOpen(false);
                      setIsImportOpen(true);
                    }}
                    className="w-full flex items-center justify-center gap-2 px-3 h-9 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-emerald-300 text-[11px] font-semibold cursor-pointer active:scale-98 transition-colors"
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    <span>Import External Playlist</span>
                  </button>

                  <div className="space-y-0.5 max-h-44 overflow-y-auto no-scrollbar">
                    {playlists.map((playlist: Playlist) => (
                      <NavLink
                        key={playlist.id}
                        to={`/playlist/${playlist.id}`}
                        onClick={() => {
                          triggerAndroidHaptic('light');
                          setMobileDrawerOpen(false);
                        }}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 px-3 h-9 rounded-xl transition-all text-xs ${
                            isActive
                              ? 'bg-white/15 text-white font-bold'
                              : 'text-white/70 hover:text-white hover:bg-white/5'
                          }`
                        }
                      >
                        <div className={`w-5 h-5 rounded-md bg-gradient-to-br ${getPlaylistGradient(playlist.id)} flex items-center justify-center text-[10px] font-bold text-white flex-shrink-0 shadow-sm`}>
                          {playlist.name.charAt(0).toUpperCase()}
                        </div>
                        <span className="flex-1 truncate">{playlist.name}</span>
                      </NavLink>
                    ))}
                  </div>
                </div>
              </nav>
            </LayoutGroup>
          </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    );

    return (
      <>
        {typeof document !== 'undefined' ? createPortal(mobileDrawer, document.body) : mobileDrawer}
        {isCreateOpen && (
          <Suspense fallback={null}>
            <CreatePlaylist isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} />
          </Suspense>
        )}
        {isImportOpen && (
          <Suspense fallback={null}>
            <ImportPlaylistModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} />
          </Suspense>
        )}
      </>
    );
  }

  // Desktop / Laptop Sidebar
  return (
    <>
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 80 : 256 }}
        transition={{ type: 'spring', stiffness: 330, damping: 32, mass: 0.85 }}
        className="flex flex-col h-full bg-[#090b14]/78 backdrop-blur-3xl backdrop-saturate-150 border-r border-white/[0.08] rounded-r-3xl shadow-[8px_0_40px_rgba(0,0,0,0.45),inset_-1px_0_0_rgba(255,255,255,0.06)] select-none z-30 flex-shrink-0 overflow-hidden will-change-[width]"
      >
        {/* Brand Header */}
        <div className="flex items-center h-[72px] px-2 border-b border-white/[0.06] flex-shrink-0">
          <div className="flex items-center w-full min-w-0">
            {/* Logo Icon - Stays anchored */}
            <div
              className="w-16 h-[72px] flex items-center justify-center flex-shrink-0 cursor-pointer"
              onClick={handleToggleCollapse}
              title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            >
              <div className="relative group">
                <WaveCraftLogo className="w-9 h-9 drop-shadow-[0_6px_16px_rgba(34,211,238,0.22)] flex-shrink-0 transition-transform group-hover:scale-105 active:scale-95" />
                {collapsed && isPlaying && (
                  <span className="absolute -bottom-1 -right-1 w-3 h-3 rounded-full bg-[var(--color-accent)] border-2 border-black animate-pulse" />
                )}
              </div>
            </div>

            {/* Brand Text - Smoothly glides in/out */}
            <div
              className={`flex flex-col min-w-0 overflow-hidden transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                collapsed
                  ? 'opacity-0 -translate-x-2 pointer-events-none'
                  : 'opacity-100 translate-x-0'
              }`}
            >
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-base font-extrabold tracking-tight text-white leading-none">
                  WaveCraft
                </span>
                <span className="px-1.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.14] text-[8px] font-bold tracking-widest text-white/80 uppercase">
                  PRO
                </span>
              </div>
              <span className="text-[10px] font-medium tracking-wider text-white/45 mt-1 whitespace-nowrap">
                Liquid Audio Studio
              </span>
            </div>
          </div>
        </div>

        {/* Scrollable Grouped Navigation */}
        <LayoutGroup id="sidebar-desktop-nav">
          <nav data-route={pathname} className="flex-1 overflow-y-auto px-2 py-2.5 space-y-3.5 no-scrollbar overflow-x-hidden">
            {navSections.map((section) => {
              const isSectionCollapsed = !collapsed && Boolean(collapsedSections[section.id]);
              return (
              <div key={section.id} className="space-y-1">
                {/* Section Header or Collapsed Divider */}
                <div className="relative h-6 flex items-center px-2 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection(section.id)}
                    aria-expanded={!isSectionCollapsed}
                    className={`w-full flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-white/40 hover:text-white/70 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.3,1)] cursor-pointer ${
                      collapsed
                        ? 'opacity-0 -translate-x-2 pointer-events-none'
                        : 'opacity-100 translate-x-0'
                    }`}
                  >
                    <span className="whitespace-nowrap">{section.title}</span>
                    <svg
                      className={`w-3 h-3 opacity-60 transition-transform duration-200 ${isSectionCollapsed ? '-rotate-90' : ''}`}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>
                  <div
                    className={`absolute inset-x-3 h-px bg-white/10 transition-opacity duration-200 ${
                      collapsed ? 'opacity-100' : 'opacity-0 pointer-events-none'
                    }`}
                  />
                </div>

                <AnimatePresence initial={false}>
                  {!isSectionCollapsed && (
                    <motion.div
                      initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
                      animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
                      exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-1"
                    >
                {section.items.map((item) =>
                  item.action ? (
                    <button
                      key={item.name}
                      type="button"
                      onClick={item.action}
                      title={collapsed ? item.name : undefined}
                      className="relative flex items-center h-10 w-full rounded-xl transition-colors duration-150 select-none text-white/60 hover:text-white hover:bg-white/[0.06] text-left cursor-pointer"
                    >
                      {/* Icon Slot - Anchored & Centered */}
                      <div className="w-16 h-10 flex items-center justify-center flex-shrink-0 relative z-10">
                        <div className="w-5 h-5 flex items-center justify-center text-white/70 group-hover:text-white">
                          {item.icon(false)}
                        </div>
                      </div>

                      {/* Text & Badge Container - Seamless Glide In / Out */}
                      <div
                        className={`relative z-10 flex items-center justify-between flex-1 min-w-0 pr-3 overflow-hidden transition-all duration-200 ease-[cubic-bezier(0.22,1,0.3,1)] ${
                          collapsed
                            ? 'opacity-0 -translate-x-2 pointer-events-none'
                            : 'opacity-100 translate-x-0'
                        }`}
                      >
                        <span className="text-sm truncate font-medium whitespace-nowrap">
                          {item.name}
                        </span>
                        {item.badge !== undefined && (
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border-0 flex-shrink-0 ml-2 whitespace-nowrap ${item.badgeColor || 'bg-white/10 text-white/70'}`}>
                            {item.badge}
                          </span>
                        )}
                      </div>

                      {/* Collapsed Dot Badge */}
                      <span
                        className={`absolute top-2 right-2.5 w-2 h-2 rounded-full bg-[var(--color-accent)] border-0 shadow-sm transition-opacity duration-200 ${
                          collapsed && item.badge !== undefined ? 'opacity-100' : 'opacity-0 pointer-events-none'
                        }`}
                      />
                    </button>
                  ) : (
                    <NavLink
                      key={item.name}
                      to={item.path!}
                      end={item.path === '/'}
                      onMouseEnter={() => preloadRoute(item.path!)}
                      onTouchStart={() => preloadRoute(item.path!)}
                      title={collapsed ? item.name : undefined}
                      className={({ isActive }) =>
                        `relative flex items-center h-10 rounded-xl transition-colors duration-150 select-none ${
                          isActive
                            ? 'text-white font-semibold'
                            : 'text-white/60 hover:text-white hover:bg-white/[0.06]'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <motion.div
                              layoutId="sidebar-active-pill-desktop"
                              transition={{ type: 'spring', bounce: 0.15, duration: 0.32 }}
                              className="absolute inset-0 rounded-2xl bg-gradient-to-r from-white/[0.14] via-white/[0.08] to-white/[0.03] ring-1 ring-white/20 shadow-[0_8px_24px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.2)] pointer-events-none z-0 overflow-hidden"
                            >
                              <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[var(--color-accent)] shadow-[0_0_12px_var(--color-accent)]" />
                            </motion.div>
                          )}

                          {/* Icon Slot - Anchored & Centered */}
                          <div className="w-16 h-10 flex items-center justify-center flex-shrink-0 relative z-10">
                            <div
                              className={`w-5 h-5 flex items-center justify-center transition-colors duration-150 ${
                                isActive ? 'text-[var(--color-accent)]' : 'text-white/70'
                              }`}
                            >
                              {item.icon(isActive)}
                            </div>
                          </div>

                        {/* Text & Badge Container - Seamless Glide In / Out */}
                        <div
                          className={`relative z-10 flex items-center justify-between flex-1 min-w-0 pr-3 overflow-hidden transition-all duration-200 ease-[cubic-bezier(0.22,1,0.3,1)] ${
                            collapsed
                              ? 'opacity-0 -translate-x-2 pointer-events-none'
                              : 'opacity-100 translate-x-0'
                          }`}
                        >
                          <span className="text-sm truncate font-medium whitespace-nowrap">
                            {item.name}
                          </span>
                          {item.badge !== undefined && (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border-0 flex-shrink-0 ml-2 whitespace-nowrap ${item.badgeColor || 'bg-white/10 text-white/70'}`}>
                              {item.badge}
                            </span>
                          )}
                        </div>

                        {/* Collapsed Dot Badge */}
                        <span
                          className={`absolute top-2 right-2.5 w-2 h-2 rounded-full bg-[var(--color-accent)] border-0 shadow-sm transition-opacity duration-200 ${
                            collapsed && item.badge !== undefined ? 'opacity-100' : 'opacity-0 pointer-events-none'
                          }`}
                        />
                      </>
                    )}
                  </NavLink>
                ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              );
            })}

          {/* Playlists Section */}
          <div className="pt-2 pb-1 space-y-1">
            {/* Header when expanded */}
            <div
              className={`flex items-center justify-between px-2 overflow-hidden transition-all duration-200 ease-[cubic-bezier(0.22,1,0.3,1)] ${
                collapsed
                  ? 'opacity-0 max-h-0 pointer-events-none'
                  : 'opacity-100 max-h-8 mb-2'
              }`}
            >
              <h3 className="text-[10px] font-bold text-white/40 uppercase tracking-wider whitespace-nowrap">
                Playlists ({playlists.length})
              </h3>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  onClick={() => setIsImportOpen(true)}
                  className="p-1 rounded-lg text-emerald-400/80 hover:text-emerald-300 hover:bg-white/10 transition-colors cursor-pointer active:scale-90"
                  title="Import External Playlist (Spotify / Apple Music / YouTube)"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                </button>
                <button
                  onClick={() => setIsCreateOpen(true)}
                  className="p-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer active:scale-90"
                  title="Create New Playlist"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Quick Create Button when collapsed */}
            <div
              className={`flex justify-center overflow-hidden transition-all ease-[cubic-bezier(0.16,1,0.3,1)] ${
                collapsed
                  ? 'opacity-100 max-h-10 mb-1 duration-200 delay-100'
                  : 'opacity-0 max-h-0 pointer-events-none duration-150 delay-0'
              }`}
            >
              <button
                onClick={() => setIsCreateOpen(true)}
                className="w-9 h-9 rounded-xl glass-button flex items-center justify-center text-white/70 hover:text-white transition-all cursor-pointer"
                title="Create New Playlist"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
            </div>

            <div className="space-y-0.5">
              {(collapsed ? playlists.slice(0, 5) : playlists).map((playlist: Playlist) => (
                <NavLink
                  key={playlist.id}
                  to={`/playlist/${playlist.id}`}
                  title={collapsed ? playlist.name : undefined}
                  className={({ isActive }) =>
                    `relative flex items-center h-9.5 rounded-xl transition-colors duration-200 select-none ${
                      isActive
                        ? 'text-white font-semibold'
                        : 'text-white/60 hover:text-white hover:bg-white/[0.05]'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.div
                          layoutId="sidebar-active-pill-desktop"
                          transition={{ type: 'spring', bounce: 0.15, duration: 0.32 }}
                          className="absolute inset-0 rounded-2xl bg-gradient-to-r from-white/[0.14] via-white/[0.08] to-white/[0.03] ring-1 ring-white/20 shadow-[0_8px_24px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.2)] pointer-events-none z-0 overflow-hidden"
                        >
                          <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[var(--color-accent)] shadow-[0_0_12px_var(--color-accent)]" />
                        </motion.div>
                      )}

                      {/* Playlist Avatar slot - Anchored */}
                      <div className="w-16 h-9.5 flex items-center justify-center flex-shrink-0 relative z-10">
                        <div className={`w-6 h-6 rounded-lg bg-gradient-to-br ${getPlaylistGradient(playlist.id)} flex items-center justify-center text-xs font-bold text-white flex-shrink-0 shadow-sm`}>
                          {playlist.name.charAt(0).toUpperCase()}
                        </div>
                      </div>

                      {/* Playlist Name - Smooth Glide In / Out */}
                      <div
                        className={`relative z-10 flex-1 min-w-0 pr-3 overflow-hidden transition-all duration-200 ease-[cubic-bezier(0.22,1,0.3,1)] ${
                          collapsed
                            ? 'opacity-0 -translate-x-2 pointer-events-none'
                            : 'opacity-100 translate-x-0'
                        }`}
                      >
                        <span className="truncate text-xs font-medium whitespace-nowrap block">
                          {playlist.name}
                        </span>
                      </div>
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        </nav>
      </LayoutGroup>

        {/* Footer Actions: Collapse Controls */}
        <div className="p-2 pt-2 border-t border-white/[0.06] space-y-1.5 flex-shrink-0 overflow-hidden">
          <button
            onClick={handleToggleCollapse}
            aria-label={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            className="flex items-center w-full h-9 rounded-2xl text-white/65 hover:text-white bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium cursor-pointer active:scale-95 transition-all overflow-hidden"
            title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            <div className="w-16 h-9 flex items-center justify-center flex-shrink-0">
              <svg
                className={`w-4 h-4 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  collapsed ? 'rotate-180' : ''
                }`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </div>
            <span
              className={`truncate whitespace-nowrap transition-all duration-200 ease-[cubic-bezier(0.22,1,0.3,1)] ${
                collapsed
                  ? 'opacity-0 -translate-x-2 pointer-events-none'
                  : 'opacity-100 translate-x-0'
              }`}
            >
              Collapse Sidebar
            </span>
          </button>
        </div>
      </motion.aside>

      {isCreateOpen && (
        <Suspense fallback={null}>
          <CreatePlaylist isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} />
        </Suspense>
      )}
      {isImportOpen && (
        <Suspense fallback={null}>
          <ImportPlaylistModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
