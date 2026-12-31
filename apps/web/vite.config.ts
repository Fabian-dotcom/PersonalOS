import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@lifeos/shared': path.resolve(__dirname, '../../modules/core/api.ts') } },
  // Dev-Proxy: /api/* -> Backend. Damit funktioniert das Dashboard ohne
  // CORS/Netzwerk-Konfiguration, und der API-Fallback im Core kann same-origin sein.
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8031',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
});
