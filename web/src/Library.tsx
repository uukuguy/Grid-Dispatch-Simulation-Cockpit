import { useState, useEffect, type CSSProperties } from 'react'
import {
  Activity,
  BatteryCharging,
  Cable,
  CircuitBoard,
  CloudFog,
  Cpu,
  Droplets,
  Flame,
  Hospital,
  Snowflake,
  ThermometerSnowflake,
  WavesLadder,
  Wrench,
  ArrowUpRight,
  Building2,
  Check,
  ChevronRight,
  ClipboardCheck,
  CloudLightning,
  Earth,
  Factory,
  Focus,
  GraduationCap,
  History,
  Landmark,
  Mountain,
  Network,
  Play,
  RadioTower,
  Settings2,
  Ship,
  Sun,
  Spline,
  UtilityPole,
  Waves,
  Wind,
  Zap,
} from 'lucide-react'
import type { Listing } from '../../engine/runtime'
import provinces from '../../data/areas.json'
import { Modal, num, time, type View } from './ui'
import { Stars } from './Milestones'
import { Field, teacherRole, type DialogProps } from './Dialogs'
import { call, offline } from './client'
import atlas from './art/atlas.webp'
import { Orientation } from './Territory'
import './library.css'

const pictograms = [Ship, Waves, Wind, Building2, Factory, Landmark, Mountain, Zap]
const symbols: Record<string, typeof Earth> = {
  intertie: Earth,
  northbound: Building2,
  loop: Spline,
  outage: UtilityPole,
  reserve: Factory,
  section: Network,
  sequence: ClipboardCheck,
  history: History,
  storm: CloudLightning,
  cascade: Waves,
  lull: Wind,
  downtown: Building2,
  process: Factory,
  island: Ship,
  pass: Mountain,
  storage: Zap,
  quay: Ship,
  fog: CloudFog,
  floodgate: WavesLadder,
  spill: Droplets,
  dust: Sun,
  collector: Wind,
  clinic: Hospital,
  compute: Cpu,
  steel: Factory,
  oxygen: Flame,
  landing: Cable,
  squall: CloudLightning,
  mirror: ThermometerSnowflake,
  ice: Snowflake,
  eastlake: Waves,
  twin: BatteryCharging,
  晚峰平衡: Activity,
  备用接力: BatteryCharging,
  双端复电: Cable,
  检修转供: Wrench,
  'AGC 联调': CircuitBoard,
}
export function Library(p: DialogProps) {
  const { catalog, start, open, busy, o } = p
  const national = catalog.models.find((m) => m.id === 'union')!
  const profiles = provinces.map((a) => catalog.models.find((m) => m.short === a.name)!)
  const active = catalog.courses.find((c) => c.id === o.course.id)
  const initial = p.libraryDesk ?? (o.profile.id === 'union' ? (active?.model ?? 'union') : o.profile.id)
  const [desk, pick] = useState(initial),
    [id, choose] = useState(p.libraryDesk ? '' : o.course.id)
  const [coupled, setJoint] = useState(!p.libraryDesk && initial !== 'union' && o.profile.id === 'union')
  const [snap, setSnap] = useState(catalog.snapshots.find((s) => s.name === o.snapshot)?.id ?? 'evening')
  const [seed, setSeed] = useState(20261224)
  const [best, setBest] = useState<Record<string, number>>({})
  const [view, setView] = useState<View>(
    initial === 'union' ? 'national' : p.libraryDesk || p.view === 'wiring' ? 'scene' : p.view
  )
  useEffect(() => {
    let active = true
    void call<Listing[]>('list')
      .then((rows) => {
        const scores: Record<string, number> = {}
        for (const s of rows)
          if (s.owner === catalog.actor.id && s.lessonId && s.stars != null)
            scores[s.lessonId] = Math.max(scores[s.lessonId] ?? 0, s.stars)
        if (active) setBest(scores)
      })
      .catch(() => {
        if (active) setBest({})
      })
    return () => {
      active = false
    }
  }, [catalog.actor.id])
  const lab = desk === 'lab',
    county = desk === 'county',
    regional = lab || county,
    head = desk === 'union'
  const m = catalog.models.find((m) => m.id === desk)!
  const directory = catalog.courses.filter((c) => c.kind !== '挑战')
  const choices = directory.filter((c) =>
    lab
      ? c.models.includes('lab') && ['sequence', 'section', 'load', 'outage'].includes(c.id)
      : c.model === desk
  )
  const c = choices.find((k) => k.id === id) ?? choices[0]
  const canJoin = !head && !regional && c.models.includes('union')
  const joint = canJoin && coupled
  const model = joint ? national : m
  const provinceIndex = profiles.indexOf(m)
  const groups = provinceIndex >= 0 ? [...new Set(choices.map((c) => c.kind))] : []
  const visible = groups.length ? choices.filter((a) => a.kind === c.kind) : choices
  const mastered = c.topic ? directory.filter((a) => a.topic === c.topic && best[a.id] === 3).length : 0
  const scope = head ? '国调' : lab ? '校核' : county ? '临海地调' : m.short + '省调'
  const nav = (k: string) => {
    if (k === desk) return
    pick(k)
    const match = provinceIndex >= 0 && c.topic && directory.find((v) => v.model === k && v.topic === c.topic)
    choose(match ? match.id : '')
    setJoint(!!match && joint)
    const v = catalog.models.find((m) => m.id === k)!
    setView(v.id === 'union' ? 'national' : v.id === 'lab' ? 'wiring' : 'scene')
  }
  const first = view === 'national' && model !== national ? 'scene' : view
  return (
    <Modal
      wide
      cls="library"
      title="演练中心"
      kicker={'DISPATCH ACADEMY  /  ' + catalog.courses.length + ' MISSIONS'}
      close={() => open(null)}
    >
      <div className="academy">
        <div className="organization">
          <button
            className={'nationalRoute ' + (head ? 'active' : '')}
            style={{ '--atlas': 'url("' + atlas + '")' } as CSSProperties}
            onClick={() => nav('union')}
            aria-pressed={head}
            aria-label="国调 · 瀚海互联经营区"
          >
            <span>
              <Earth size={15} />
              国调 · 跨省协同 <ChevronRight size={14} />
            </span>
            <b>{national.name}</b>
            <small>8 个省网 · {num(national.buses, 0)} 母线</small>
          </button>
          <div className="deskCaption">
            <span>辖区省调</span>
            <small>{c.topic ? '跨省切换 · 保留共训科目' : '各省 3 项专属 · 5 项共训'}</small>
          </div>
          <div className="deskGrid">
            {profiles.map((m, i) => {
              const Icon = pictograms[i]
              return (
                <button
                  key={m.id}
                  className="desk"
                  aria-label={m.short + '省调'}
                  data-model={m.id}
                  aria-pressed={desk === m.id}
                  onClick={() => nav(m.id)}
                >
                  <Icon />
                  <div>
                    <b>{m.short}省</b>
                    <small>{provinces[i].type}</small>
                  </div>
                  {desk === m.id && <ChevronRight size={15} />}
                </button>
              )
            })}
          </div>
          <button className="alertEntry" onClick={() => open('emergency')}>
            <Flame /> 应急挑战 <small>9 个故障现场</small>
            <ChevronRight />
          </button>
          <div className="substation">
            <button onClick={() => nav('county')} aria-pressed={county} data-model="county">
              <RadioTower />
              临海地调 <small>180</small>
            </button>
            <button onClick={() => nav('lab')} aria-pressed={lab} data-model="lab">
              <Network />
              校核网 <small>9</small>
            </button>
          </div>
        </div>
        <div className="curriculum">
          <div className="deskPath">
            <button onClick={() => nav('union')}>瀚海互联经营区</button>
            <ChevronRight />
            {head ? '国调' : lab ? '教学实验室' : county ? '云港省 · 临海地调' : scope}
          </div>
          <div className="between">
            <h3>{head ? '国调协同任务' : m.name}</h3>
            <small>{choices.length} 项任务</small>
          </div>
          {provinceIndex >= 0 ? (
            <Orientation name={m.short} />
          ) : (
            <p className="academyDescription">{m.description}</p>
          )}
          {groups.length > 0 && (
            <div className="subjectSwitch" role="group" aria-label="科目类别">
              {groups.map((g) => {
                const set = choices.filter((a) => a.kind === g)
                return (
                  <button key={g} data-kind={g} aria-pressed={c.kind === g} onClick={() => choose(set[0].id)}>
                    {g === '专属' ? '本省专属' : g === '共训' ? '八省共训' : '进阶'} <b>{set.length}</b>
                  </button>
                )
              })}
            </div>
          )}
          <div className="courseGrid">
            {visible.map((a) => {
              const Icon = symbols[a.id] ?? symbols[a.topic ?? ''] ?? Activity
              return (
                <button
                  data-course={a.id}
                  data-topic={a.topic}
                  className={'course ' + (a === c ? 'pick' : '')}
                  aria-pressed={a === c}
                  key={a.id}
                  onClick={() => choose(a.id)}
                >
                  <Icon />
                  <div>
                    <b>{a.title}</b>
                    <span>
                      {a.kind} · {time(a.duration)} · Lv.{a.level}
                    </span>
                  </div>
                  {best[a.id] ? <Stars value={best[a.id]} /> : a === c ? <Check size={16} /> : null}
                </button>
              )
            })}
          </div>
          <div className="brief">
            <span>
              <Focus />
              {c.goal}
            </span>
            <p>{c.brief}</p>
            {head && (
              <div className="dutyPath">
                <b>国调席</b>
                <ChevronRight />
                {c.id === 'loop'
                  ? '省间交流与直流控制'
                  : c.id === 'northbound'
                    ? '星岚省调协同 · 受端增发'
                    : '云港省调协同 · 受端支援'}
              </div>
            )}
            {provinceIndex >= 0 && (
              <div className="dutyPath">
                {c.kind === '共训' ? (
                  <>
                    <Activity />
                    八省共训 · {c.topic}
                    <small>三星 {mastered}/8 省</small>
                  </>
                ) : (
                  <>
                    <RadioTower />
                    {scope} · {provinces[provinceIndex].type}
                  </>
                )}
              </div>
            )}
          </div>
          <div className="academyOptions">
            {canJoin && (
              <div className="radioSet" aria-label="模型范围">
                <button
                  aria-pressed={!joint}
                  onClick={() => {
                    setJoint(false)
                    setView('scene')
                  }}
                >
                  省网专项 <small>{num(m.buses, 0)} 母线</small>
                </button>
                <button
                  aria-pressed={joint}
                  onClick={() => {
                    setJoint(true)
                    setView('scene')
                  }}
                >
                  八省互联 <small>50,000 母线</small>
                </button>
              </div>
            )}
            {joint && (
              <small className="deskNote">八省联合计算，限{scope}辖区操作。可查看国调和其他七省。</small>
            )}
            <div className="trainingOptions">
              <Field name="初始快照">
                <select value={snap} onChange={(e) => setSnap(e.target.value)}>
                  {catalog.snapshots.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.name} · {s.timestamp.slice(11, 16)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field name="场景种子">
                <input
                  type="number"
                  min="0"
                  max="4294967295"
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value))}
                />
              </Field>
              <Field name="进入视图">
                <select value={first} onChange={(e) => setView(e.target.value as View)}>
                  <option value="all">全网拓扑</option>
                  {(head || joint) && <option value="national">国调总览</option>}
                  {!head && (
                    <>
                      <option value="scene">{joint ? m.short + '省网沙盘' : '沙盘'}</option>
                      <option value="wiring">骨干单线图</option>
                    </>
                  )}
                </select>
              </Field>
            </div>
          </div>
        </div>
      </div>
      <div className="modalFoot">
        {p.libraryDesk ? (
          <small className="deskChange">另开演练，原班次保存在复盘档案</small>
        ) : teacherRole(p) ? (
          <button className="secondary" onClick={() => open('teacher')}>
            <GraduationCap />
            教员控制台
          </button>
        ) : (
          <small className="trialInfo">{offline ? '单文件试玩' : '联网试玩'} · 合成教学数据</small>
        )}
        <div className="chosenTask">
          <b>{scope}</b>
          <small>{num(model.buses, 0)} 母线</small>
        </div>
        <button
          className="primary"
          disabled={busy || !Number.isInteger(seed) || seed < 0 || seed > 4294967295}
          onClick={() =>
            start({ course: c.id, model: model.id, snapshot: snap, seed, mode: 'practice' }, undefined, first)
          }
        >
          <Play />
          {busy ? '载入中' : '载入演练'}
        </button>
      </div>
    </Modal>
  )
}
