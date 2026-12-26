import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { lessons } from '../engine/workbook'
import { assetName } from '../engine/assetNames'
import { demoGrid, portfolio } from '../engine/model'
import { english, matches } from '../web/src/i18n/english'
import { present } from '../web/src/i18n/presentation'

test('all mission copy and synthetic network names have offline English equivalents', () => {
  for (const lesson of lessons) {
    for (const text of [lesson.title, lesson.area, lesson.goal, lesson.brief, lesson.hint, lesson.tag]) {
      if (text) assert.doesNotMatch(english(text), /\p{Script=Han}/u, lesson.id + ' / ' + text)
    }
  }
  for (const { id } of portfolio) {
    const grid = demoGrid(id)
    for (const list of [grid.buses, grid.edges, grid.model.generators, grid.model.dc, grid.model.sections]) {
      for (const { name } of list) {
        const alias = assetName(name)
        assert.doesNotMatch(alias, /\p{Script=Han}/u, name)
        assert.equal(english(name), alias, name)
      }
    }
  }
})

test('seat levels follow the authored grid and the English name preserves the scope', () => {
  for (const lesson of lessons) {
    const system = lesson.model === 'union'
    const local = lesson.model === 'county'
    assert.equal(lesson.area, system ? '总调度席' : local ? '片区调度席' : '区域调度席', lesson.id)
    assert.equal(
      english(lesson.area),
      system ? 'System Dispatch' : local ? 'Local Dispatch' : 'Regional Dispatch',
      lesson.id
    )
  }
  assert.equal(english('临海片区调度席'), 'Linhai Local Dispatch')
  assert.equal(english('云港区域调度席'), 'Yungang Regional Dispatch')
  assert.equal(english('云港电网'), 'Yungang grid')
  assert.equal(english('总调度席 · 瀚海互联经营区'), 'System Dispatch · Hanhai Operating Area')
})

test('composed names, command controls and objectives preserve meaning and numbers', () => {
  assert.equal(english('雪原朔原交流线'), 'Snowfield–Shuoyuan AC')
  assert.equal(english('雪原 · 冰河水电站 3区 8号'), 'Snowfield · Glacier Hydro Zone 3 Bus 8')
  assert.equal(english('第 1 令后移'), 'Move order 1 down')
  assert.equal(english('方案 A'), 'Plan A')
  assert.equal(english('高原北通道投入'), 'Connect North Pass')
  assert.equal(english('离岛医院恢复供电'), 'Restore supply to Island Hospital')
  assert.equal(english('雪峰电厂增发 ≥ 27 MW'), 'Snow Peak Plant gain ≥ 27 MW')
  assert.equal(english('AGC · 0.50 Hz / −13.4 MW'), 'AGC · 0.50 Hz / −13.4 MW')
  assert.ok(matches('bay-hub', '湾枢线', 'L24'))
  assert.ok(matches('湾枢', '湾枢线', 'L24'))
  assert.ok(matches('l24', '湾枢线', 'L24'))
})

test('presentation changes only labels, keeps original values, events and free text', () => {
  const props = Object.freeze({
    title: '云港区域调度席',
    value: '云港',
    'data-kind': '共训',
    onClick: () => true,
    'aria-label': '方案 B',
    children: ['风险上限 ', 90, ' 秒'],
  })
  assert.equal(present('button', props, 'zh-CN'), props)
  assert.equal(
    present(() => null, props, 'en'),
    props
  )
  const note = { translate: 'no', children: '投入双机' }
  assert.equal(present('span', note, 'en'), note)
  assert.deepEqual(present('button', props, 'en'), {
    ...props,
    title: 'Yungang Regional Dispatch',
    'aria-label': 'Plan B',
    children: ['Risk cap 90 s', null, null],
  })
})

test('frozen captions use current names without changing free text, events or recorded fields', () => {
  const action = () => null
  const raw = Object.freeze({
    title: '云港省调 · 八省互联',
    'aria-label': '查看云港省网',
    value: '云港省调',
    'data-model': 'harbor',
    onClick: action,
    children: Object.freeze(['云港省调', ' · ', ['省内出力', 180, ' MW']]),
  })
  assert.deepEqual(present('button', raw, 'zh-CN'), {
    ...raw,
    title: '云港区域调度席 · 八区互联',
    'aria-label': '查看云港电网',
    children: ['云港区域调度席', ' · ', ['区内出力', 180, ' MW']],
  })
  assert.equal(raw.title, '云港省调 · 八省互联')
  const note = { translate: 'no', children: '国调 · 省调 · 地调' }
  for (const lang of ['zh-CN', 'en'] as const) {
    assert.equal(present('span', note, lang), note)
    assert.deepEqual(present('textarea', { children: note.children }, lang), { children: note.children })
  }
  assert.equal(english('云港省调'), 'Yungang Regional Dispatch')
  assert.equal(english('国调'), 'System Dispatch')
  assert.equal(english('临海地调'), 'Linhai Local Dispatch')
  assert.equal(english('云港省间主变'), 'Yungang Intertie Transformer')
  assert.equal(english('临海地区网'), 'Linhai grid')
  assert.ok(matches('云港联络主变', '云港省间主变'))
  assert.equal(
    english('协调省间支援，恢复受端通道裕度'),
    english(lessons.find((x) => x.id === 'intertie')!.goal)
  )
})
