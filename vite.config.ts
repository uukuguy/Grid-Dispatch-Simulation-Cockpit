import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { resolve } from 'node:path'
export default defineConfig(({ mode }) => {
  const offline = mode === 'standalone'
  return {
    root: resolve('web'),
    base: './',
    publicDir: false,
    plugins: [react(), ...(offline ? [viteSingleFile({ useRecommendedBuildConfig: false })] : [])],
    build: {
      outDir: resolve(offline ? 'release' : 'dist'),
      emptyOutDir: !offline,
      target: 'es2022',
      assetsInlineLimit: offline ? 50000000 : 4096,
      cssCodeSplit: false,
      chunkSizeWarningLimit: 10000,
      rollupOptions: { output: { inlineDynamicImports: offline } },
    },
    server: { proxy: { '/api': { target: 'http://127.0.0.1:3000', ws: true } } },
  }
})
