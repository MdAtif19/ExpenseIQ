import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In development, /api is proxied to the Express server so the frontend
    // works with no CORS or absolute-URL configuration.
    proxy: { '/api': 'http://localhost:4000' },
  },
});
