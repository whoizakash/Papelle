import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'icons/papelle-icon.svg',
        'fonts/*.ttf',
        'wasm/*',
        'tessdata/*',
      ],
      manifest: {
        name: 'Papelle — Private PDF Editor',
        short_name: 'Papelle',
        description: 'Private, client-side, Apple-style PDF editor with seamless in-place text editing.',
        theme_color: '#F5F5F7',
        background_color: '#F5F5F7',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icons/papelle-icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,wasm,ttf,woff,woff2,mjs,gz,bcmap}'],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  optimizeDeps: {
    exclude: ['mupdf'],
  },
  worker: {
    format: 'es',
  },
});
