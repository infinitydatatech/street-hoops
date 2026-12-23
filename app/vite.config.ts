import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// 构建结果放到仓库根目录，GitHub Pages 直接读取
export default defineConfig({
  base: './', plugins: [react()],
  build: { outDir: process.env.OUT ?? '../', emptyOutDir: false, chunkSizeWarningLimit: 4000,
    rollupOptions: { output: { entryFileNames: 'assets/app.js', chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/[name][extname]',
      manualChunks: { three: ['three'], rapier: ['@dimforge/rapier3d-compat'], react: ['react', 'react-dom'] } } } },
});
