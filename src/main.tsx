import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloadedForSwUpdate = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloadedForSwUpdate) {
      reloadedForSwUpdate = true;
      window.location.reload();
    }
  });
}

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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
