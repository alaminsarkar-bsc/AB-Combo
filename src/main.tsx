import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';
import { installSmartNumberInputs } from './utils/numberInputFix.ts';

installSmartNumberInputs();

function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  const proto = window.location.protocol;
  return proto === 'capacitor:' || proto === 'ionic:';
}

const runningInNativeShell = isCapacitorNative();

if ('serviceWorker' in navigator) {
  if (runningInNativeShell) {
    // Capacitor WebView serves bundled assets locally; active SW navigation routing can cause blank screens.
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        regs.forEach((reg) => {
          reg.unregister().catch(() => {});
        });
      })
      .catch(() => {});
  } else {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloadedForSwUpdate = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloadedForSwUpdate) {
        reloadedForSwUpdate = true;
        window.location.reload();
      }
    });
  }
}

if (!runningInNativeShell) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      registration.update().catch(() => {});
      window.addEventListener('focus', () => {
        registration.update().catch(() => {});
      });
    },
  });
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable="true"], [data-allow-select="true"]'
    )
  );
}

// App-style content protection: prevent selecting, dragging, right-clicking, or copying UI text outside inputs
document.addEventListener('selectstart', (e) => {
  if (!isEditableTarget(e.target)) {
    e.preventDefault();
  }
});
document.addEventListener('contextmenu', (e) => {
  if (!isEditableTarget(e.target)) {
    e.preventDefault();
  }
});
document.addEventListener('copy', (e) => {
  if (!isEditableTarget(e.target)) {
    e.preventDefault();
  }
});
document.addEventListener('cut', (e) => {
  if (!isEditableTarget(e.target)) {
    e.preventDefault();
  }
});
document.addEventListener('dragstart', (e) => {
  if (!isEditableTarget(e.target)) {
    e.preventDefault();
  }
});
document.addEventListener('keydown', (e) => {
  if (isEditableTarget(e.target)) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && ['a', 'c', 'x'].includes(e.key.toLowerCase())) {
    e.preventDefault();
  }
});

// App-style zoom lock: prevent pinch, gesture, and Ctrl/Cmd zoom when live/installed
const isStandaloneApp =
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches ||
  (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

if (isStandaloneApp) {
  document.documentElement.dataset.standalone = 'true';
}

document.addEventListener(
  'touchstart',
  (e) => {
    if (e.touches.length > 1) {
      e.preventDefault();
    }
  },
  { passive: false }
);
document.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length > 1) {
      e.preventDefault();
    }
  },
  { passive: false }
);
for (const gestureEvt of ['gesturestart', 'gesturechange', 'gestureend'] as const) {
  document.addEventListener(
    gestureEvt,
    (e) => {
      e.preventDefault();
    },
    { passive: false }
  );
}
if (isStandaloneApp) {
  document.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    },
    { passive: false }
  );
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '0'].includes(e.key)) {
      e.preventDefault();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
