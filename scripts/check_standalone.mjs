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
assert.ok(html.includes('id="appBoot"'))
assert.ok(!html.includes('local.worker-'), 'The file trial must not request an external simulation worker')
assert.ok(html.includes('new Worker('), 'Missing inline solver')
assert.ok(html.includes(readFileSync('web/src/art/atlas.webp').toString('base64')))
console.log('Verified standalone resources and notices.')

// A missing provincial rendering must fail the release instead of borrowing
// another province's landmarks or wind and steam animations.
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const geography = json('data/territories.json')
const districts = json('data/areas.json')
const provincial = json('data/provincial.json')
const layouts = json('data/region-layouts.json')
const assets = new Set()
assert.equal(districts.length, 8)
for (const { name } of districts) {
  const key = geography[name].model
  const image = readFileSync('web/src/art/' + key + '.webp').toString('base64')
  assert.ok(html.includes(image), name + ' has no embedded map')
  assert.ok(!assets.has(image), name + ' is reusing another scene')
  assets.add(image)
  const harbor = key === 'harbor'
  const map = harbor ? json('data/layout.json') : layouts[name]
  const grid = harbor ? json('data/core.json') : provincial[name]
  for (const { id } of grid.buses)
    assert.ok(map[id]?.length === 2 && map[id].every(Number.isFinite), key + ' / ' + id)
  const motion = json(harbor ? 'web/src/scene.json' : 'web/src/scenes/' + key + '.json')
  assert.ok(
    motion.routes.length > 0 && motion.routes.every((r) => r.length > 1 && r.flat().every(Number.isFinite))
  )
  for (const type of ['wind', 'steam']) {
    assert.ok(motion[type].every((r) => r.length === 3 && r.every(Number.isFinite) && r[2] > 0))
    if (!harbor) {
      const ids = motion[type + 'IDs']
      assert.equal(motion[type].length, ids.length, key + ' / ' + type)
      assert.ok(ids.every((id) => grid.generators.some((g) => g.id === id)))
    }
  }
}
console.log('Verified unique terrain, bus placements and motion bindings for all eight provincial grids.')

const incidents = json('data/incidents.json')
const cards = new Set()
assert.equal(incidents.length, districts.length + 1)
for (const { model, title } of incidents) {
  const key = model === 'union' ? 'atlas' : model
  const card = readFileSync('web/src/art/cards/' + key + '.webp')
  const image = card.toString('base64')
  assert.ok(card.length < 150_000, title + ' should have a compact scene preview')
  assert.ok(html.includes(image), title + ' has no embedded preview')
  assert.ok(!cards.has(image), title + ' is reusing another preview')
  cards.add(image)
}
console.log('Verified nine unique embedded incident previews.')
