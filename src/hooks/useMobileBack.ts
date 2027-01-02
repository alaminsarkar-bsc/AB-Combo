import { useEffect, useRef, useState } from 'react';
import type { NavTab } from '../pages/DashboardPage';
import { exitNativeApp, getCapacitorAppPlugin } from '../utils/platform';

interface BackHandlerEntry {
  id: number;
  fn: () => void;
}

const backStack: BackHandlerEntry[] = [];
let nextHandlerId = 1;

function pushBackHandler(fn: () => void): () => void {
  const id = nextHandlerId++;
  backStack.push({ id, fn });
  return () => {
    const idx = backStack.findIndex((item) => item.id === id);
    if (idx !== -1) {
      backStack.splice(idx, 1);
    }
  };
}

/**
 * Registers a close callback while a modal, drawer, or dialog is open.
 * On mobile/installed PWA Back button or gesture, the most recently opened
 * overlay closes first before navigating tabs or exiting the app.
 */
export function useBackHandler(active: boolean, onClose: () => void): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    return pushBackHandler(() => {
      onCloseRef.current();
    });
  }, [active]);
}

interface RootBackOptions {
  activeTab: NavTab;
  hasTabNavigation: boolean;
  onNavigateTab: (tab: NavTab) => void;
}

const GUARD_FLAG = '__hdBackGuard';
const ROOT_FLAG = '__hdBackRoot';
const EXIT_WINDOW_MS = 2200;

function ensureHistoryGuard(): void {
  if (typeof window === 'undefined' || !window.history) return;
  try {
    const cur = window.history.state as Record<string, unknown> | null;
    if (cur && cur[GUARD_FLAG]) return;
    if (!cur || !cur[ROOT_FLAG]) {
      window.history.replaceState({ ...(cur || {}), [ROOT_FLAG]: true }, '', window.location.href);
    }
    window.history.pushState({ [GUARD_FLAG]: true }, '', window.location.href);
  } catch {
    // Ignore history API restrictions in sandboxed contexts
  }
}

function rearmGuard(): void {
  if (typeof window === 'undefined' || !window.history) return;
  try {
    window.history.pushState({ [GUARD_FLAG]: true }, '', window.location.href);
  } catch {
    // Ignore history API restrictions
  }
}

/**
 * Root mobile/PWA hardware & gesture Back button controller.
 * Order of handling:
 *   1. Close the topmost open modal, dialog, print preview, or mobile menu drawer
 *   2. Step back through visited tabs (e.g. Inventory -> POS -> Dashboard)
 *   3. On Dashboard with nothing open: first Back shows exit toast, second Back exits
 */
export function useRootMobileBack({
  activeTab,
  hasTabNavigation,
  onNavigateTab,
}: RootBackOptions): { showExitToast: boolean } {
  const [showExitToast, setShowExitToast] = useState(false);

  const activeTabRef = useRef<NavTab>(activeTab);
  const prevTabRef = useRef<NavTab>(activeTab);
  const hasTabsRef = useRef<boolean>(hasTabNavigation);
  const onNavigateRef = useRef(onNavigateTab);
  const tabStackRef = useRef<NavTab[]>([]);
  const navigatingBackTabRef = useRef(false);
  const lastExitAttemptRef = useRef(0);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitingRef = useRef(false);

  hasTabsRef.current = hasTabNavigation;
  onNavigateRef.current = onNavigateTab;

  // Track user-initiated tab changes in an internal history stack
  useEffect(() => {
    const previous = prevTabRef.current;
    activeTabRef.current = activeTab;

    if (!hasTabNavigation) {
      tabStackRef.current = [];
      prevTabRef.current = activeTab;
      return;
    }

    if (previous !== activeTab) {
      if (navigatingBackTabRef.current) {
        navigatingBackTabRef.current = false;
      } else {
        // Clear any pending exit prompt when user navigates away
        if (lastExitAttemptRef.current > 0) {
          lastExitAttemptRef.current = 0;
          setShowExitToast(false);
        }
        if (activeTab === 'dashboard') {
          // Returning to home resets stack so Back from Home prompts to exit cleanly
          tabStackRef.current = [];
        } else {
          const stack = tabStackRef.current;
          if (stack[stack.length - 1] !== previous) {
            stack.push(previous);
            if (stack.length > 20) {
              stack.shift();
            }
          }
        }
      }
      prevTabRef.current = activeTab;
    }
  }, [activeTab, hasTabNavigation]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    ensureHistoryGuard();

    // Ensure guard is armed after the first user interaction on mobile browsers
    // that restrict pre-activation history manipulation
    const armOnInteract = () => {
      if (!exitingRef.current) {
        ensureHistoryGuard();
      }
    };

    const handlePageShow = () => {
      exitingRef.current = false;
      ensureHistoryGuard();
    };

    const handleBackAction = (fromNative: boolean): boolean => {
      if (exitingRef.current) return false;

      // 1. Close topmost modal / drawer / scanner / print preview
      const top = backStack.pop();
      if (top) {
        lastExitAttemptRef.current = 0;
        setShowExitToast(false);
        if (!fromNative) rearmGuard();
        top.fn();
        return true;
      }

      // 2. Pop previous tab from history stack
      if (hasTabsRef.current) {
        const stack = tabStackRef.current;
        while (stack.length > 0) {
          const target = stack.pop()!;
          if (target !== activeTabRef.current) {
            lastExitAttemptRef.current = 0;
            setShowExitToast(false);
            navigatingBackTabRef.current = true;
            if (!fromNative) rearmGuard();
            onNavigateRef.current(target);
            return true;
          }
        }

        // Fallback: any non-dashboard tab goes back to Dashboard
        if (activeTabRef.current !== 'dashboard') {
          lastExitAttemptRef.current = 0;
          setShowExitToast(false);
          navigatingBackTabRef.current = true;
          if (!fromNative) rearmGuard();
          onNavigateRef.current('dashboard');
          return true;
        }
      }

      // 3. At root screen with nothing open: double-back to exit
      const now = Date.now();
      if (now - lastExitAttemptRef.current < EXIT_WINDOW_MS) {
        lastExitAttemptRef.current = 0;
        setShowExitToast(false);
        if (exitTimerRef.current) {
          clearTimeout(exitTimerRef.current);
          exitTimerRef.current = null;
        }
        exitingRef.current = true;
        if (fromNative && exitNativeApp()) {
          return true;
        }
        if (exitNativeApp()) {
          return true;
        }
        window.history.back();
        return true;
      }

      lastExitAttemptRef.current = now;
      setShowExitToast(true);
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
      exitTimerRef.current = setTimeout(() => {
        setShowExitToast(false);
        lastExitAttemptRef.current = 0;
        exitTimerRef.current = null;
      }, EXIT_WINDOW_MS);
      if (!fromNative) rearmGuard();
      return true;
    };

    const handlePopState = (ev: PopStateEvent) => {
      const state = ev.state as Record<string, unknown> | null;
      // Ignore forward navigation landing back onto the guard entry
      if (state && state[GUARD_FLAG]) return;
      handleBackAction(false);
    };

    // Native Android MainActivity bridge (deduplicated against Capacitor plugin listener)
    let lastNativeBackAt = 0;
    const invokeNativeBack = (): boolean => {
      const now = Date.now();
      if (now - lastNativeBackAt < 180) return true;
      lastNativeBackAt = now;
      return handleBackAction(true);
    };
    (window as Window & { __hdHandleNativeBack?: () => boolean }).__hdHandleNativeBack =
      invokeNativeBack;

    let removeCapBack: (() => void) | null = null;
    try {
      const capApp = getCapacitorAppPlugin();
      if (capApp?.addListener) {
        const subOrPromise = capApp.addListener('backButton', () => {
          invokeNativeBack();
        });
        void Promise.resolve(subOrPromise)
          .then((sub) => {
            if (sub && typeof sub.remove === 'function') {
              const removeFn = sub.remove.bind(sub);
              removeCapBack = () => {
                try {
                  void Promise.resolve(removeFn()).catch(() => {});
                } catch {
                  // Ignore cleanup error
                }
              };
            }
          })
          .catch(() => {});
      }
    } catch {
      // MainActivity __hdHandleNativeBack bridge remains active even if plugin listener fails
    }

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('pointerdown', armOnInteract, { passive: true });
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('pointerdown', armOnInteract);
      window.removeEventListener('pageshow', handlePageShow);
      removeCapBack?.();
      const win = window as Window & { __hdHandleNativeBack?: () => boolean };
      if (win.__hdHandleNativeBack === invokeNativeBack) {
        delete win.__hdHandleNativeBack;
      }
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, []);

  return { showExitToast };
}
