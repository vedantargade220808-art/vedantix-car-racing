import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'third-party-licenses',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/three.txt',
        source: readFileSync(new URL('./node_modules/three/LICENSE', import.meta.url)),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/meshoptimizer.txt',
        source: readFileSync(new URL('./docs/meshoptimizer-LICENSE.txt', import.meta.url)),
      });
    },
  }],
  server: { host: '127.0.0.1', port: 5190, strictPort: true },
  preview: { host: '127.0.0.1', port: 4190, strictPort: true },
  build: {
    target: 'esnext',
    sourcemap: true,
    rollupOptions: { output: { manualChunks: { 'three-vendor': ['three'] } } },
  },
});
