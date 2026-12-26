import { useLayoutEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowUp,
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
  Building2,
  Check,
  ChevronRight,
  ClipboardCheck,
  CloudLightning,
  Earth,
  Factory,
  History,
  Landmark,
  Mountain,
  Network,
  Play,
  RadioTower,
  Ship,
  Sun,
  Spline,
  UtilityPole,
  Waves,
  Wind,
  Zap,
} from 'lucide-react'
import { Difficulty, useRecords } from './Difficulty'
import { tierNames, type Tier } from '../../engine/difficulty'
import provinces from '../../data/areas.json'
import { num, time, type View } from './ui'
import { Stars } from './Milestones'
import { Field, type DialogProps } from './Dialogs'
import { TaskBrief, useDockedBrief } from './TaskBrief'
import { NewShift } from './NewShift'
import type { Course } from '../../engine/scenario'
import { sceneCard } from './sceneCards'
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
  gorge: Waves,
  reservoir: Droplets,
  mist: CloudFog,
  ramp: Wind,
  sands: Sun,
  hydrogen: Factory,
  runway: Building2,
  triage: Hospital,
  nightshift: Cpu,
  furnace: Flame,
  compressor: Factory,
  kiln: CircuitBoard,
  lifeline: Hospital,
  coldchain: Ship,
  crossing: Cable,
  whiteout: Snowflake,
  glacier: ThermometerSnowflake,
  dusk: Mountain,
  midnight: Building2,
  headwater: WavesLadder,
  comeback: BatteryCharging,
  晚峰平衡: Activity,
  备用接力: BatteryCharging,
  双端复电: Cable,
  检修转供: Wrench,
  'AGC 联调': CircuitBoard,
}
export function deskCourses(courses: Course[], desk: string) {
  return courses.filter(
    (c) =>
      c.kind !== '挑战' &&
      (desk === 'lab'
        ? c.models.includes('lab') && ['sequence', 'section', 'load', 'outage'].includes(c.id)
        : c.model === desk)
  )
}
export function Library(p: DialogProps) {
  const { catalog, start, busy, o } = p
  const national = catalog.models.find((m) => m.id === 'union')!
  const profiles = provinces.map((a) => catalog.models.find((m) => m.short === a.name)!)
  const active = catalog.courses.find((c) => c.id === o.course.id)
  const initial = p.libraryDesk ?? (o.profile.id === 'union' ? (active?.model ?? 'union') : o.profile.id)
  const [desk, pick] = useState(initial),
    [id, choose] = useState(p.libraryDesk ? '' : o.course.id)
  const [coupled, setJoint] = useState(!p.libraryDesk && initial !== 'union' && o.profile.id === 'union')
  const [snap, setSnap] = useState(catalog.snapshots.find((s) => s.name === o.snapshot)?.id ?? 'evening')
  const [seed, setSeed] = useState(20261224)
  const [tier, pickTier] = useState<Tier>(o.mission?.training.tier ?? 'standard')
  const best = useRecords(catalog.actor.id, tier)
  const [view, setView] = useState<View>(
    initial === 'union' ? 'national' : p.libraryDesk || p.view === 'wiring' ? 'scene' : p.view
  )
  const lab = desk === 'lab',
    county = desk === 'county',
    regional = lab || county,
    head = desk === 'union'
  const m = catalog.models.find((m) => m.id === desk)!
  const directory = catalog.courses.filter((c) => c.kind !== '挑战')
  const choices = deskCourses(directory, desk)
  const c = choices.find((k) => k.id === id) ?? choices[0]
  const canJoin = !head && !regional && c.models.includes('union')
  const joint = canJoin && coupled
  const model = joint ? national : m
  const provinceIndex = profiles.indexOf(m)
  const groups =
    provinceIndex >= 0 ? ['专属', '共训', '进阶'].filter((kind) => choices.some((a) => a.kind === kind)) : []
  const visible = groups.length ? choices.filter((a) => a.kind === c.kind) : choices
  const mastered = c.topic ? directory.filter((a) => a.topic === c.topic && best[a.id] === 3).length : 0
  const scope = head ? '总调度席' : lab ? '校核' : county ? '临海片区调度席' : m.short + '区域调度席'
  const list = useRef<HTMLDivElement>(null)
  const [atSeats, setAtSeats] = useState(true)
  function showCourses() {
    const el = list.current,
      pane = el?.closest<HTMLElement>('.centerScroll')
    if (el && pane && matchMedia('(max-width: 900px)').matches)
      pane.scrollTop += el.getBoundingClientRect().top - pane.getBoundingClientRect().top - 2
  }
  useLayoutEffect(() => {
    // The parent calls showModal in its layout effect. Align afterwards but
    // before the first paint, so short screens don't flash the seat list.
    const short = matchMedia('(max-width: 900px) and (max-height: 740px)')
    const align = () => {
      if (short.matches) showCourses()
    }
    queueMicrotask(align)
    short.addEventListener('change', align)
    return () => short.removeEventListener('change', align)
  }, [])
  const nav = (k: string) => {
    showCourses()
    if (k === desk) return
    pick(k)
    const match =
      provinceIndex >= 0 &&
      directory.find(
        (v) => v.model === k && (c.topic ? v.topic === c.topic : c.kind === '进阶' && v.kind === c.kind)
      )
    choose(match ? match.id : '')
    setJoint(!!match && joint)
    const v = catalog.models.find((m) => m.id === k)!
    setView(v.id === 'union' ? 'national' : v.id === 'lab' ? 'wiring' : 'scene')
  }
  const first = view === 'national' && model !== national ? 'scene' : view
  const docked = useDockedBrief()
  const launch = (
    <button
      className="primary"
      aria-busy={busy}
      disabled={busy || !Number.isInteger(seed) || seed < 0 || seed > 4294967295}
      onClick={() =>
        start(
          { tier, course: c.id, model: model.id, snapshot: snap, seed, mode: 'practice' },
          undefined,
          first
        )
      }
    >
      <Play />
      {busy ? '载入中' : '载入演练'}
    </button>
  )
  const preview = (
    <TaskBrief
      course={c}
      preset={{
        model: model.id,
        snapshot: snap,
        tier,
        context:
          scope + ' · ' + (joint ? '八区互联 · ' : '') + catalog.snapshots.find((s) => s.id === snap)!.name,
        launch,
      }}
    >
      {head && (
        <div className="dutyPath">
          <b>总调度席</b>
          <ChevronRight />
          {c.id === 'loop'
            ? '跨区交流与直流控制'
            : c.id === 'northbound'
              ? '星岚协同席 · 受端增发'
              : '云港协同席 · 受端支援'}
        </div>
      )}
      {provinceIndex >= 0 && (
        <div className="dutyPath">
          {c.kind === '共训' ? (
            <>
              <Activity />
              八区共训 · {c.topic}
              <small>三星 {mastered}/8 区</small>
            </>
          ) : (
            <>
              <RadioTower />
              {scope} · {c.kind === '进阶' ? (c.tag ?? '综合处置') : provinces[provinceIndex].type}
            </>
          )}
        </div>
      )}
    </TaskBrief>
  )
  return (
    <>
      <div className="centerScroll" onScroll={(e) => setAtSeats(e.currentTarget.scrollTop < 54)}>
        <div className="academy">
          <div className="organization">
            <button
              className={'nationalRoute ' + (head ? 'active' : '')}
              onClick={() => nav('union')}
              aria-pressed={head}
              aria-label="总调度席 · 瀚海互联经营区"
            >
              <img draggable={false} alt="" src={sceneCard('union')} />
              <span>
                <Earth size={15} />
                总调度席 · 跨区协同 <ChevronRight size={14} />
              </span>
              <b>{national.name}</b>
              <small>8 个区域 · {num(national.buses, 0)} 母线</small>
            </button>
            <div className="deskCaption">
              <span>区域调度席</span>
              <small>{c.topic ? '跨区切换 · 保留共训科目' : '每区 3 项专属 · 5 项共训 · 3 项综合'}</small>
            </div>
            <div className="deskGrid">
              {profiles.map((m, i) => {
                const Icon = pictograms[i]
                return (
                  <button
                    key={m.id}
                    className="desk"
                    aria-label={m.short + '区域调度席'}
                    data-model={m.id}
                    aria-pressed={desk === m.id}
                    onClick={() => nav(m.id)}
                  >
                    <Icon />
                    <div>
                      <b>{m.short}</b>
                      <small>{provinces[i].type}</small>
                    </div>
                    <img alt="" draggable={false} src={sceneCard(m.id)} />
                    {desk === m.id && <ChevronRight size={15} />}
                  </button>
                )
              })}
            </div>
            <div className="substation">
              <button onClick={() => nav('county')} aria-pressed={county} data-model="county">
                <RadioTower />
                临海片区调度席 <small>180</small>
              </button>
              <button onClick={() => nav('lab')} aria-pressed={lab} data-model="lab">
                <Network />
                校核网 <small>9</small>
              </button>
            </div>
          </div>
          <div className="curriculum" ref={list}>
            <div className="deskPath">
              <button onClick={() => nav('union')}>瀚海互联经营区</button>
              <ChevronRight />
              {head ? '总调度席' : lab ? '教学实验室' : county ? '云港 · 临海片区调度席' : scope}
            </div>
            <div className="between">
              <h3>{head ? '总调度席协同任务' : m.name}</h3>
              <small>{choices.length} 项任务</small>
              <button
                className="seatJump"
                hidden={atSeats}
                onClick={() => list.current?.closest('.centerScroll')?.scrollTo({ top: 0 })}
              >
                <ArrowUp size={14} />
                切换席位
              </button>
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
                    <button
                      key={g}
                      data-kind={g}
                      aria-pressed={c.kind === g}
                      onClick={() => choose(set[0].id)}
                    >
                      {g === '专属' ? '本区专属' : g === '共训' ? '八区共训' : '综合处置'} <b>{set.length}</b>
                    </button>
                  )
                })}
              </div>
            )}
            {c.kind === '进阶' && (
              <p className="combinedNote">
                {desk === 'harbor'
                  ? '在同一局中平衡备用、越限与供电风险。'
                  : '先后处置两次扰动。分别确认告警，第二次扰动后重新核对目标。'}
              </p>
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
                      <b>
                        {a.title}{' '}
                        <small>
                          {time(a.duration)} · 复杂度 {a.level}
                        </small>
                      </b>
                      <span className="courseGoal">{a.goal}</span>
                    </div>
                    {best[a.id] ? <Stars value={best[a.id]} /> : a === c ? <Check size={16} /> : null}
                  </button>
                )
              })}
            </div>
            {!docked && preview}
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
                    区域专项 <small>{num(m.buses, 0)} 母线</small>
                  </button>
                  <button
                    aria-pressed={joint}
                    onClick={() => {
                      setJoint(true)
                      setView('scene')
                    }}
                  >
                    八区互联 <small>50,000 母线</small>
                  </button>
                </div>
              )}
              {joint && (
                <small className="deskNote">八区联合计算，限{scope}辖区操作。可查看总览和其他七区。</small>
              )}
              <Difficulty course={c} tier={tier} choose={pickTier} />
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
                    {(head || joint) && <option value="national">经营区总览</option>}
                    {!head && (
                      <>
                        <option value="scene">{joint ? m.short + '电网沙盘' : '沙盘'}</option>
                        <option value="wiring">骨干单线图</option>
                      </>
                    )}
                  </select>
                </Field>
              </div>
            </div>
          </div>
        </div>
      </div>
      {docked && preview}
      <NewShift
        p={p}
        title={c.title + ' · ' + (head ? '总控席' : m.short)}
        detail={tierNames[tier] + ' · ' + num(model.buses, 0) + ' 母线'}
      >
        {launch}
      </NewShift>
    </>
  )
}
