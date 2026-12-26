import { ArrowUpRight, Eye, Gamepad2, SlidersHorizontal, Map, ChevronRight } from 'lucide-react'
import type { DialogProps } from './Dialogs'
import { deskContext } from './province'
import { places } from './Territory'
import { Modal, num, time } from './ui'
import './provinces.css'

import { sceneCard } from './sceneCards'

export function ProvincePicker({ o, open, catalog, showProvince, provinceTask, replay }: DialogProps) {
  const locked = replay || (o.mode === 'exam' && !['finished', 'truncated'].includes(o.phase))
  const national = o.authority.lead === 'N'
  return (
    <Modal
      title="选择区域"
      kicker="瀚海互联经营区  /  八区联算"
      wide
      cls="provincePicker"
      close={() => open(null)}
    >
      <div className="currentDuty">
        <Map size={18} />
        <b>
          {o.authority.label}任务 · {o.course.title}
        </b>
        <span>
          {time(o.t)} / {time(o.duration)}
        </span>
        <small>
          {replay ? '回放' : o.phase === 'running' ? '运行中' : o.phase === 'paused' ? '已暂停' : '查看记录'}
        </small>
      </div>
      <div className="dutyExplanation">
        <p>
          <Eye /> <b>查看电网</b>保留当前任务、进度和调度权限。
        </p>
        {!locked && (
          <p>
            <Gamepad2 />
            <b>区域任务</b>选择该区的课程，载入后另开一班。
          </p>
        )}
      </div>
      <div className="provinceChoices">
        {o.areas.map((a, i) => {
          const { role, purpose, control } = deskContext(o, i)
          const province = places[a.name]
          const image = sceneCard(province.model)
          const lesson = catalog.courses.find((c) => c.model === province.model && c.kind === '专属')
          const exchange = o.network.edges.find((e) => e.id === 'TU' + i)
          const mw = exchange?.p
          return (
            <section key={a.id} className={'provinceCard ' + (control ? 'canControl' : '')} data-area={a.id}>
              {image && <img draggable={false} alt="" src={image} />}
              <div className="provinceCardBody">
                <div className="cardHeading">
                  <b>{a.name}</b>
                  <span>
                    {control ? <SlidersHorizontal /> : <Eye />}
                    {role}
                  </span>
                  <small>
                    {mw == null
                      ? '交换未知'
                      : mw === 0
                        ? '无交换'
                        : (mw > 0 ? '受入 ' : '送出 ') + num(Math.abs(mw), 0) + ' MW'}
                  </small>
                </div>
                <p title={purpose}>{purpose}</p>
                <div className="provinceActions">
                  <button aria-label={'查看' + a.name + '电网'} onClick={() => showProvince(i)}>
                    <Eye />
                    查看电网
                    <ArrowUpRight />
                  </button>
                  {!locked && (
                    <button
                      aria-label={a.name + '区域任务'}
                      title={a.name + '区域任务 · ' + lesson?.title}
                      onClick={() => provinceTask(i)}
                    >
                      <Gamepad2 />
                      区域任务 <strong>{lesson?.title}</strong>
                      <ChevronRight />
                    </button>
                  )}
                </div>
              </div>
            </section>
          )
        })}
      </div>
      <footer className="choiceLegend">
        {locked
          ? '当前只提供视图切换'
          : national
            ? '仅监视的区域电网可查看站点、供电和交换，不能操作区内设备。'
            : '当前使用区域调度席。查看其他区域电网不会获得对方的操作权限。'}
      </footer>
    </Modal>
  )
}
