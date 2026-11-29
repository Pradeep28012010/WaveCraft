/**
 * Route preloading utility for instant, zero-latency page transitions.
 * Pre-warms dynamic chunks on hover, touch, or browser idle.
 */

export const routePreloaders: Record<string, () => Promise<unknown>> = {
  '/search': () => import('../components/search/SearchResults'),
  '/library': () => import('../components/library/LibraryPage'),
  '/liked': () => import('../components/library/LikedSongs'),
  '/recent': () => import('../components/library/RecentlyPlayed'),
  '/settings': () => import('../components/settings/SettingsPage'),
  '/downloads': () => import('../components/library/DownloadsPage'),
  '/stats': () => import('../components/stats/StatsPage'),
  '/genres': () => import('../components/search/GenreBrowser'),
  '/jam': () => import('../components/jam/JamRoomPage'),
  '/galaxy': () => import('../components/galaxy/SonicGalaxyPage')
};

export function preloadRoute(path: string): void {
  if (typeof window === 'undefined') return;
  const cleanPath = path.split('?')[0].split('#')[0];
  const loader = routePreloaders[cleanPath];
  if (loader) {
    loader().catch(() => {});
  }
}

/**
 * Pre-warms all core routes and heavy studio/player modals during browser idle time
 * right after initial page load so navigation feels instantaneous.
 */
export function prewarmCoreRoutes(): void {
  if (typeof window === 'undefined') return;
  const prewarmWave1 = () => {
    preloadRoute('/search');
    preloadRoute('/library');
    preloadRoute('/liked');
    import('../components/player/NowPlaying').catch(() => {});
    import('../components/player/QueuePanel').catch(() => {});
    import('../components/player/StudioFXModal').catch(() => {});
  };

  const prewarmWave2 = () => {
    preloadRoute('/recent');
    preloadRoute('/downloads');
    preloadRoute('/stats');
    preloadRoute('/settings');
    preloadRoute('/galaxy');
    preloadRoute('/jam');
  };

  const scheduleIdlePrewarm = () => {
    setTimeout(() => {
      if ('requestIdleCallback' in window) {
        const ric = (window as unknown as { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
        ric(prewarmWave1, { timeout: 2000 });
        setTimeout(() => ric(prewarmWave2, { timeout: 3000 }), 1200);
      } else {
        prewarmWave1();
        setTimeout(prewarmWave2, 1200);
      }
    }, 1500);
  };

  if (document.readyState === 'complete') {
    scheduleIdlePrewarm();
  } else {
    window.addEventListener('load', scheduleIdlePrewarm, { once: true });
  }
}
