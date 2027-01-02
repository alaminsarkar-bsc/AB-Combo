export const LIVE_WEB_APP_URL = 'https://alaminsarkar-bsc.github.io/AB-Combo/';

interface CapacitorPluginBridge {
  StatusBar?: {
    setStyle?: (opts: { style: 'DARK' | 'LIGHT' }) => Promise<void>;
    setBackgroundColor?: (opts: { color: string }) => Promise<void>;
    setOverlaysWebView?: (opts: { overlay: boolean }) => Promise<void>;
  };
  SplashScreen?: {
    hide?: (opts?: { fadeOutDuration?: number }) => Promise<void>;
  };
  Browser?: {
    open?: (opts: { url: string }) => Promise<void>;
  };
  App?: {
    exitApp?: () => Promise<void> | void;
    addListener?: (
      eventName: 'backButton',
      listener: (data: { canGoBack: boolean }) => void
    ) =>
      | { remove?: () => Promise<void> | void }
      | Promise<{ remove?: () => Promise<void> | void }>;
  };
  FirebaseAuthentication?: {
    signInWithGoogle?: (opts?: {
      useCredentialManager?: boolean;
      scopes?: string[];
    }) => Promise<{
      credential?: {
        idToken?: string | null;
        accessToken?: string | null;
      } | null;
    }>;
    signOut?: () => Promise<void>;
  };
}

interface CapacitorWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: CapacitorPluginBridge;
  };
  __hdNativeAndroid?: boolean;
  __hdHandleNativeBack?: () => boolean;
}

function getCapWindow(): CapacitorWindow | null {
  if (typeof window === 'undefined') return null;
  return window as CapacitorWindow;
}

export function isCapacitorNative(): boolean {
  const win = getCapWindow();
  if (!win) return false;
  if (win.__hdNativeAndroid) return true;
  if (win.Capacitor?.isNativePlatform?.()) return true;
  const proto = win.location.protocol;
  return proto === 'capacitor:' || proto === 'ionic:';
}

export function isAndroidWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (ua.includes('HishabDeskAndroid')) return true;
  const isAndroid = /Android/i.test(ua);
  // Standard Android WebView user agent includes "; wv)" or "Version/X.X" alongside Chrome
  return isAndroid && (/;\s*wv\)/i.test(ua) || /\bVersion\/\d+\.\d+\s+Chrome\//i.test(ua));
}

export function isNativeAppShell(): boolean {
  if (import.meta.env.VITE_IS_NATIVE_APP === 'true') return true;
  return isCapacitorNative() || isAndroidWebView();
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    isNativeAppShell() ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Syncs native Android status bar colors and icon contrast with Light/Dark theme.
 */
export function syncNativeStatusBar(darkMode: boolean): void {
  const win = getCapWindow();
  const statusBar = win?.Capacitor?.Plugins?.StatusBar;
  if (!statusBar) return;
  try {
    // DARK style = light/white icons (for dark background), LIGHT style = dark icons (for light background)
    void Promise.resolve(statusBar.setStyle?.({ style: darkMode ? 'DARK' : 'LIGHT' })).catch(
      () => {}
    );
    void Promise.resolve(
      statusBar.setBackgroundColor?.({ color: darkMode ? '#020617' : '#ffffff' })
    ).catch(() => {});
    void Promise.resolve(statusBar.setOverlaysWebView?.({ overlay: false })).catch(() => {});
  } catch {
    // Ignore on web or unsupported OS versions
  }
}

/**
 * Smoothly dismisses the native Capacitor splash screen once React has mounted.
 */
export function hideNativeSplashScreen(): void {
  const win = getCapWindow();
  const splash = win?.Capacitor?.Plugins?.SplashScreen;
  if (!splash?.hide) return;
  try {
    void Promise.resolve(splash.hide({ fadeOutDuration: 220 })).catch(() => {});
  } catch {
    // Ignore on web
  }
}

/**
 * Opens an external URL in the device's default browser (Chrome / Dialer / WhatsApp)
 * so native APK users never get trapped inside an embedded WebView.
 */
export async function openExternalUrl(url: string): Promise<void> {
  if (typeof window === 'undefined') return;
  const win = getCapWindow();
  const browser = win?.Capacitor?.Plugins?.Browser;
  if (browser?.open && /^https?:\/\//i.test(url)) {
    try {
      await browser.open({ url });
      return;
    } catch {
      // Fallback to standard link/window navigation
    }
  }
  try {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch {
    window.location.href = url;
  }
}

/**
 * Attempts to exit the native Android APK cleanly when user confirms double-back exit.
 */
export function exitNativeApp(): boolean {
  const win = getCapWindow();
  const appPlugin = win?.Capacitor?.Plugins?.App;
  if (appPlugin?.exitApp) {
    try {
      void appPlugin.exitApp();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function getCapacitorAppPlugin(): CapacitorPluginBridge['App'] | null {
  return getCapWindow()?.Capacitor?.Plugins?.App ?? null;
}

export function hasNativeGoogleSignIn(): boolean {
  return Boolean(
    isCapacitorNative() &&
      getCapWindow()?.Capacitor?.Plugins?.FirebaseAuthentication?.signInWithGoogle
  );
}

/**
 * Triggers the native Android Credential Manager / Google Account Picker via
 * @capacitor-firebase/authentication and returns the Google ID token for
 * Firebase JS SDK signInWithCredential().
 */
export async function signInWithNativeGoogle(): Promise<{
  idToken: string;
  accessToken?: string;
}> {
  const plugin = getCapWindow()?.Capacitor?.Plugins?.FirebaseAuthentication;
  if (!plugin?.signInWithGoogle) {
    throw new Error('Native Google Sign-In plugin is not available.');
  }
  let result;
  try {
    result = await plugin.signInWithGoogle({
      useCredentialManager: true,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || '');
    const lower = msg.toLowerCase();
    // Respect explicit user cancellation immediately without popping up a second dialog
    if (lower.includes('cancel') || lower.includes('12501')) {
      throw err;
    }
    // Fallback to classic Google Play Services picker on older Android / WebView environments
    result = await plugin.signInWithGoogle({
      useCredentialManager: false,
    });
  }
  const idToken = result?.credential?.idToken;
  if (!idToken) {
    throw new Error('Google Sign-In did not return a valid token.');
  }
  return {
    idToken,
    ...(result?.credential?.accessToken ? { accessToken: result.credential.accessToken } : {}),
  };
}

export async function signOutNativeGoogle(): Promise<void> {
  const plugin = getCapWindow()?.Capacitor?.Plugins?.FirebaseAuthentication;
  if (!plugin?.signOut) return;
  try {
    await plugin.signOut();
  } catch {
    // Ignore native sign-out errors
  }
}
