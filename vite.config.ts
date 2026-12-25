import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

// Keep license notices with both distributable HTML files, including a
// single document copied to an offline workstation without this repository.
function distributionNotices() {
  const icon = readFileSync(resolve('web/src/tide.svg')).toString('base64')
  const packages = [
    'react',
    'react-dom',
    'scheduler',
    'zod',
    'lucide-react',
    '@fontsource/barlow',
    '@fontsource/barlow-condensed',
  ]
  const notices = packages
    .map((name) => {
      const dir = resolve('node_modules', name)
      const { version } = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'))
      return name + ' ' + version + '\n' + readFileSync(resolve(dir, 'LICENSE'), 'utf8')
    })
    .join('\n\n')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
  return {
    name: 'tidal-distribution-notices',
    apply: 'build' as const,
    transformIndexHtml(html: string) {
      const head = '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,' + icon + '" />'
      return html
        .replace('</head>', head + '</head>')
        .replace(
          '</body>',
          () => '<template id="third-party-licenses"><pre>' + notices + '</pre></template></body>'
        )
    },
  }
}
export default defineConfig(({ mode }) => {
  const offline = mode === 'standalone'
  return {
    root: resolve('web'),
    base: './',
    publicDir: false,
    plugins: [
      react(),
      distributionNotices(),
      ...(offline ? [viteSingleFile({ useRecommendedBuildConfig: false })] : []),
    ],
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
