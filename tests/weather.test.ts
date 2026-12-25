import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DemoSource } from '../engine/source'
import { Episode } from '../engine/episode'
import { CreateSchema, generate, interpolate } from '../engine/scenario'
import { stationWeather } from '../engine/weather'
import districts from '../data/areas.json'
import { drill } from '../scripts/drill'
import { evaluate } from '../engine/evaluation'

test('station readings are distinct and the teaching data source respects as_of', async () => {
  const t = '2026-08-14T19:30:00+08:00'
  const locations = districts.map((a) => a.name)
  const data = (
    await new DemoSource().query('query_weather', {
      locations,
      time_range: { start: t, end: '2026-08-14T19:40:00+08:00' },
      as_of: t,
      data_type: 'observed',
    })
  ).data
  assert.throws(() => stationWeather('无此站点'), /教学气象观测/)
  assert.equal(data.length, 8)
  assert.equal(new Set(data.map((a) => a.temp_c)).size, 8)
  for (const row of data) {
    const [, temp, wind] = stationWeather(row.location)[0]
    assert.equal(row.temp_c, temp)
    assert.equal(row.wind_mps, wind)
    assert.ok(stationWeather(row.location, 'peak')[0][1] > temp)
    assert.ok(stationWeather(row.location, 'night')[0][1] < temp)
  }
})

test('the wind lull follows the exercise clock and keeps other stations independent', () => {
  const opts = CreateSchema.parse({ model: 'union', course: 'lull', mode: 'exam' })
  const sc = generate(opts, { latency: 5 })
  assert.equal(Object.keys(sc.areaWeather).length, 8)
  assert.deepEqual(sc.areaWeather.朔原, sc.weather)
  assert.deepEqual(sc.areaWeather.云港, stationWeather('云港'))
  assert.ok(interpolate(sc.weather, 95, 2) < interpolate(sc.weather, 35, 2))
  assert.ok(interpolate(sc.weather, 215, 2) > interpolate(sc.weather, 95, 2))
  const small = { ...sc, profile: { ...sc.profile, buses: 100 } }
  const ep = new Episode(small)
  ep.advance(40)
  const o = ep.observe()
  assert.equal(o.measuredAt, 35)
  assert.equal(o.areaWeather.朔原.wind, 6.8)
  assert.equal(o.areaWeather.朔原.wind, o.weather.wind)
  assert.deepEqual(Object.keys(o.areaWeather.云港).sort(), ['temp', 'wind'])
  assert.equal(o.course.id, 'exam')
  assert.equal(o.areaWeather.云港.wind, interpolate(sc.areaWeather.云港, 35, 2))
  const again = ep.observe(0)
  assert.equal(again.areaWeather.朔原.wind, 11.4)
})

test('a regional script may not mutate the baseline observation series', () => {
  const before = stationWeather('云港')
  const sc = generate(CreateSchema.parse({ model: 'harbor', course: 'storm' }))
  assert.ok(sc.weather[1][2] > before[1][2])
  sc.weather[0][2] = 0
  assert.deepEqual(stationWeather('云港'), before)
})

test('the mountain pass storm has a cold windy peak, isolated from neighbouring weather and common training', () => {
  const baseline = stationWeather('雪原')
  for (const model of ['ridge', 'union']) {
    const sc = generate(CreateSchema.parse({ model, course: 'pass' }))
    assert.ok(sc.weather.every(([, temp]) => temp < 0))
    assert.ok(interpolate(sc.weather, 45, 2) > interpolate(sc.weather, 0, 2))
    assert.ok(interpolate(sc.weather, 185, 2) < interpolate(sc.weather, 105, 2))
    if (model === 'union') {
      assert.deepEqual(sc.areaWeather.雪原, sc.weather)
      assert.deepEqual(sc.areaWeather.岚川, stationWeather('岚川'))
    }
  }
  assert.deepEqual(stationWeather('雪原', 'evening', 'peak-ridge'), baseline)
})

test('storm variants follow the sampled corridor pair or high wind limit without a fabricated strike', () => {
  const ep = drill('storm', 'harbor', false, 9099, 'expert')
  const events = ep.scenario.events
  const first = events.find((d) => d.target === 'L24' && d.type === 'trip')!
  const release = events.find((d) => d.target === 'L24' && d.type === 'repair')!
  assert.equal(release.at - first.at, 38)
  assert.equal(evaluate(ep).mission?.stars, 3)
  const calm = drill('storm', 'harbor', false, 1700)
  assert.equal(calm.scenario.events.filter((d) => d.type === 'trip').length, 0)
  assert.equal(calm.scenario.events[0].type, 'derate')
  assert.equal(evaluate(calm).mission?.stars, 3)
})
