const INTERVAL_MS = 15_000;

/**
 * Repeats `refresh` while `isActive()` is true and the tab is visible.
 * shortcut: checks every 15 seconds, switch to Supabase Realtime if that is too slow.
 */
export function keepFresh(refresh, isActive) {
  const tick = () => {
    if (!isActive()) {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    } else if (!document.hidden) {
      refresh();
    }
  };

  const timer = setInterval(tick, INTERVAL_MS);
  document.addEventListener("visibilitychange", tick);
}
