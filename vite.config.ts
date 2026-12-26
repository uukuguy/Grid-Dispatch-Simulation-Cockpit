import { defineConfig } from 'vite'
import { compileBriefings } from './scripts/briefings'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

// Let a slow connection paint the first frame before the main styles arrive.
// A body stylesheet applies before #root, without blocking the preceding loading shell.
function earlyPaint() {
  return {
    name: 'tidal-early-paint',
    transformIndexHtml: {
      order: 'pre' as const,
      handler(html: string) {
        const css = readFileSync(resolve('web/src/startup.css'), 'utf8')
        return html.replace('<link rel="stylesheet" href="/src/startup.css" />', '<style>' + css + '</style>')
      },
    },
  }
}

// Keep license notices with all distributable HTML files, including a
// single document copied to an offline workstation without this repository.
function distributionNotices(hosted: boolean) {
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
      if (hosted) {
        const style = html.match(/<link rel="stylesheet"[^>]*>/)?.[0]
        if (!style) throw Error('Missing game stylesheet')
        html = html.replace(style, '').replace('<div id="root">', style + '<div id="root">')
      }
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
  const hosted = mode === 'vercel'
  return {
    root: resolve('web'),
    base: './',
    publicDir: false,
    // Only the hosted trial emits a separate file. Importing two different ?worker
    // URLs would also emit an unused second solver in the service and file builds.
    resolve: {
      alias: {
        'trial-solver?worker': resolve('web/src/local.worker.ts') + (hosted ? '?worker' : '?worker&inline'),
      },
    },
    plugins: [
      react({ jsxImportSource: '#display' }),
      {
        name: 'tidal-public-briefings',
        resolveId(id) {
          if (id === 'virtual:briefings') return '\0virtual:briefings'
        },
        load(id) {
          if (id === '\0virtual:briefings') return 'export default ' + JSON.stringify(compileBriefings())
        },
      },
      ...(hosted ? [earlyPaint()] : []),
      distributionNotices(hosted),
      ...(offline ? [viteSingleFile({ useRecommendedBuildConfig: false })] : []),
    ],
    build: {
      outDir: resolve(offline ? 'release' : hosted ? 'dist-vercel' : 'dist'),
      emptyOutDir: !offline,
      target: 'es2022',
      assetsInlineLimit: offline ? 50000000 : 4096,
      cssCodeSplit: false,
      chunkSizeWarningLimit: 10000,
      rollupOptions: { output: { inlineDynamicImports: offline || hosted } },
    },
    server: { proxy: hosted ? undefined : { '/api': { target: 'http://127.0.0.1:3000', ws: true } } },
  }
})
