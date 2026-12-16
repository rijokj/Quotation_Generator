import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    fs: {
      // Allow Vite dev server to serve bundled local fonts from ../../assets/fonts
      allow: [path.resolve(__dirname, '..')],
    },
  },
});
