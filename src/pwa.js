import { registerSW } from 'virtual:pwa-register';

// Auto-update service worker only when replacing an already-active controller
// (avoids an unnecessary reload on a user's very first visit or after a cache reset).
let refreshing = false;

if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !refreshing) {
      refreshing = true;
      window.location.reload();
    }
  });
}

const UPDATE_CHECK_COOLDOWN_MS = 30 * 1000;
let lastUpdateCheck = 0;

let updateSWRef = null;
export const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    updateSWRef?.(true);
  },
  onOfflineReady() {},
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;

    const triggerUpdateCheck = () => {
      const now = Date.now();
      if (now - lastUpdateCheck < UPDATE_CHECK_COOLDOWN_MS) return;
      lastUpdateCheck = now;
      registration.update().catch(() => {});
    };

    // 1. Check for update immediately on page load
    triggerUpdateCheck();

    // 2. Check for update when user refocuses or brings tab to foreground (throttled)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        triggerUpdateCheck();
      }
    });

    window.addEventListener('focus', triggerUpdateCheck);

    // 3. Periodic background check every 30 minutes
    setInterval(() => {
      registration.update().catch(() => {});
    }, 30 * 60 * 1000);
  }
});
updateSWRef = updateSW;
