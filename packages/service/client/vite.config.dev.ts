import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: 'http://localhost:1934',
        changeOrigin: true,
      },
      '/auth': {
        target: 'http://localhost:1934',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:1934',
        changeOrigin: true,
      },
      '/browse': {
        target: 'http://localhost:1934',
        changeOrigin: true,
      },
      '/raw': {
        target: 'http://localhost:1934',
        changeOrigin: true,
      },
      '/export': {
        target: 'http://localhost:1934',
        changeOrigin: true,
      },
    },
  },
  base: '/app/',
  build: {
    outDir: '../dist/client',
    emptyOutDir: true,
  },
});
