import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// During development the pages run on port 5173 and every /api call is passed on to the API server.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3001' },
  },
});
