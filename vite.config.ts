import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

/** 배포본은 같은 사이트하고만 통신한다. 구매 이력과 사진이 밖으로 나갈 길을 막는다 */
const csp = (): Plugin => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'",
      },
    },
  ],
});

export default defineConfig({
  // GitHub Pages 주소: https://<계정>.github.io/lotto-check/
  base: '/lotto-check/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
  plugins: [
    preact(),
    csp(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      injectManifest: {
        // OCR 파일(약 6MB)은 처음 쓸 때 받고, 당첨번호는 항상 네트워크를 먼저 확인한다
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'],
        globIgnores: ['ocr/**', 'data/**'],
        maximumFileSizeToCacheInBytes: 3_000_000,
      },
      manifest: {
        id: '/lotto-check/',
        name: '로또 확인',
        short_name: '로또 확인',
        description: '로또 용지를 찍어 당첨과 구매 이력을 관리합니다',
        lang: 'ko',
        start_url: '/lotto-check/',
        scope: '/lotto-check/',
        display: 'standalone',
        background_color: '#f6f6f5',
        theme_color: '#f6f6f5',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [{ name: 'QR 스캔', url: '/lotto-check/#/scan/camera' }],
      },
    }),
  ],
});
