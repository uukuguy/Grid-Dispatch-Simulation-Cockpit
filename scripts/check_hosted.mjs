// Post-build contract for a static personal trial. Run in Vercel's build as well as locally.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const config = JSON.parse(readFileSync('vercel.json', 'utf8'))
const root = config.outputDirectory
assert.equal(root, 'dist-vercel')
assert.deepEqual(readdirSync(root).sort(), ['assets', 'index.html'])
const html = readFileSync(root + '/index.html', 'utf8')
assert.ok(Buffer.byteLength(html) < 64_000, 'Keep the entry independent of maps and the simulation')
assert.match(html, /id="third-party-licenses"/)
assert.match(html, /试玩版/)
assert.match(html, /<style>[\s\S]*@keyframes powerIn/)
assert.ok(
  html.indexOf('id="appBoot"') > 0 && html.indexOf('id="appBoot"') < html.indexOf('rel="stylesheet"'),
  'Paint the startup animation before fetching the main stylesheet'
)
const files = new Map(
  readdirSync(root + '/assets').map((name) => {
    assert.match(name, /-[\w-]{8}\.(?:js|css|woff2?|webp)$/, 'Cache only hashed public assets')
    return [name, readFileSync(root + '/assets/' + name)]
  })
)
for (const [, url] of html.matchAll(/<(?:script|link|img)\b[^>]*\s(?:src|href)=["']([^"']+)/gi)) {
  if (url.startsWith('data:image/svg+xml')) continue
  assert.match(url, /^\.\/assets\/.+\.(js|css)$/)
  assert.ok(files.has(url.slice('./assets/'.length)), 'Missing ' + url)
}
const entry = [...files].find(([name]) => /^index-.*\.js$/.test(name))
const worker = [...files].find(
  ([name, bytes]) => /^local\.worker-.*\.js$/.test(name) && bytes.length > 10_000
)
assert.ok(worker && entry && entry[1].includes(worker[0]), 'No independently downloadable browser solver')
assert.ok(worker[1].includes('tide-training-v1'), 'Missing IndexedDB storage')
let compressed = gzipSync(html).length
for (const [name, bytes] of files) {
  if (!/\.(css|js)$/.test(name)) continue
  assert.ok(!bytes.includes('data:image/webp'), name + ' inlines WebP')
  compressed += gzipSync(bytes).length
}
assert.ok(compressed < 600_000, 'Check app, worker and stylesheet weight')

const scenes = [
  'atlas',
  ...Object.values(JSON.parse(readFileSync('data/territories.json', 'utf8'))).map((p) => p.model),
]
assert.equal(new Set(scenes).size, 9)
const art = 'web/src/art/'
const sources = [
  ...scenes.map((id) => id + '.webp'),
  ...scenes.map((id) => 'cards/' + id + '.webp'),
  ...readdirSync(art).filter((n) => /^B.*\.webp$/.test(n)),
]
for (const path of sources) {
  const source = readFileSync(art + path)
  const copy = [...files].find(([name, bytes]) => name.endsWith('.webp') && bytes.equals(source))
  assert.ok(copy && entry[1].includes(copy[0]), 'Missing or modified artwork ' + path)
}
console.log('Verified static Worker, local saves and ' + sources.length + ' byte-identical WebP assets.')
console.log(
  'HTML + CSS + JS including Worker, gzip estimate excluding fonts and images: ' + compressed + ' bytes.'
)
