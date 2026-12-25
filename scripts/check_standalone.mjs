import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const html = readFileSync('release/index.html', 'utf8')
for (const match of html.matchAll(
  /<(?:link|script|source|img)\b[^>]*\s(?:src|href)\s*=\s*["']([^"']*)["']/gi
)) {
  assert.ok(match[1].startsWith('data:'), 'External resource: ' + match[1].slice(0, 100))
}
for (const css of html.matchAll(/<style\b.*?>([\s\S]*?)<\/style>/gi)) {
  for (const match of css[1].matchAll(/url\(\s*["']?([^)'"]+)/gi)) {
    assert.ok(match[1].startsWith('data:'), 'External CSS resource: ' + match[1].slice(0, 100))
  }
}
assert.ok(html.includes('id="third-party-licenses"'))
assert.ok(html.includes('试玩版'))
assert.ok(html.includes(readFileSync('web/src/art/atlas.webp').toString('base64')))
console.log('Verified standalone resources and notices.')
