import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Dev-only harness: the real side panel next to a sample policy, with chrome.* faked.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('..', import.meta.url)) } },
  server: { port: 5178, strictPort: true },
  base: './',
  // A single classic script so the built harness also opens straight from disk (file://).
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true, rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } } },
});
