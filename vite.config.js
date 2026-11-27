import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Configuración de Vite (base relativa para poder publicar en GitHub Pages)
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { proxy: { '/api': 'http://localhost:3001' } },
});
