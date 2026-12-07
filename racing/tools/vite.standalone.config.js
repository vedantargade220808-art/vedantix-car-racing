import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    emptyOutDir: true,
    target: 'esnext',
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
