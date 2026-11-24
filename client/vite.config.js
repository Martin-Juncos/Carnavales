/**
 * Configuración de Vite para el cliente React de Carnavales Goyanos.
 * Habilita el plugin de React y Vitest con jsdom para pruebas de componentes.
 * Depende de vite, @vitejs/plugin-react y el setup de pruebas en src/test/setup.js.
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // La API local de server-local escucha en el puerto 4000.
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
    css: true,
  },
});
