import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const githubRepo = process.env.GITHUB_REPOSITORY?.split('/')[1];
  const isNativeBuild = process.env.VITE_IS_NATIVE_APP === 'true';
  const scopeBase = githubRepo ? `/${githubRepo}/` : '/';
  const iconPrefix = githubRepo ? `/${githubRepo}` : '';
  const rootDir = import.meta.dirname;
  const pkg = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'package.json'), 'utf8')) as {
    version?: string;
  };
  const appVersion = process.env.VITE_APP_VERSION || pkg.version || '26.1.0';

  const nativePwaStub = {
    name: 'native-pwa-register-stub',
    resolveId(id: string) {
      if (id === 'virtual:pwa-register') return '\0virtual:pwa-register-stub';
      return null;
    },
    load(id: string) {
      if (id === '\0virtual:pwa-register-stub') {
        return 'export function registerSW() { return () => Promise.resolve(); }';
      }
      return null;
    },
  };

  return {
    base: githubRepo ? `/${githubRepo}/` : './',
    build: {
      target: 'es2020',
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
              return 'vendor-firebase';
            }
            if (id.includes('node_modules/tesseract.js')) {
              return 'vendor-ocr';
            }
            if (id.includes('node_modules/html5-qrcode') || id.includes('node_modules/jsbarcode') || id.includes('node_modules/qrcode.react')) {
              return 'vendor-barcode';
            }
            return undefined;
          },
        },
      },
    },
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
    },
    plugins: [
      react(),
      tailwindcss(),
      isNativeBuild
        ? nativePwaStub
        : VitePWA({
            registerType: 'autoUpdate',
            includeAssets: [
              'icon.svg',
              'icon.ico',
              'apple-touch-icon.png',
              'pwa-192x192.png',
              'pwa-512x512.png',
              'pwa-maskable-512x512.png',
            ],
            manifest: {
              id: scopeBase,
              name: 'HishabDesk — Wholesale & Retail ERP',
              short_name: 'HishabDesk',
              description:
                'Multi-country wholesale, retail POS, multi-origin imports (China, India, Pakistan, UAE & local), camera memo scanning, barcode & ledger ERP in 4 languages.',
              theme_color: '#0f172a',
              background_color: '#f8fafc',
              display: 'standalone',
              orientation: 'any',
              start_url: scopeBase,
              scope: scopeBase,
              icons: [
                {
                  src: `${iconPrefix}/pwa-192x192.png`,
                  sizes: '192x192',
                  type: 'image/png',
                  purpose: 'any',
                },
                {
                  src: `${iconPrefix}/pwa-512x512.png`,
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'any',
                },
                {
                  src: `${iconPrefix}/pwa-maskable-512x512.png`,
                  sizes: '512x512',
                  type: 'image/png',
                  purpose: 'maskable',
                },
              ],
            },
            workbox: {
              cleanupOutdatedCaches: true,
              clientsClaim: true,
              skipWaiting: true,
              globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
              maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
              runtimeCaching: [
                {
                  urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                  handler: 'CacheFirst',
                  options: {
                    cacheName: 'google-fonts-cache',
                    expiration: {
                      maxEntries: 10,
                      maxAgeSeconds: 60 * 60 * 24 * 365,
                    },
                    cacheableResponse: {
                      statuses: [0, 200],
                    },
                  },
                },
                {
                  urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                  handler: 'CacheFirst',
                  options: {
                    cacheName: 'gstatic-fonts-cache',
                    expiration: {
                      maxEntries: 10,
                      maxAgeSeconds: 60 * 60 * 24 * 365,
                    },
                    cacheableResponse: {
                      statuses: [0, 200],
                    },
                  },
                },
              ],
            },
            devOptions: {
              enabled: false,
              type: 'module',
            },
          }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
