import { Earth, Map as MapIcon, Workflow, Share2, ChevronDown } from 'lucide-react'
import { Location, localName } from './Territory'
import type { MapProps } from './Map'
import { num } from './ui'
export function Modes({ o, view, setView, area, open }: MapProps) {
  const joint = o.areas.length > 0,
    local = view === 'scene' || view === 'wiring'
  return (
    <div className="mapModes" aria-label="地图视图">
      <button
        aria-label="全网拓扑"
        title={
          '显示全部 ' +
          num(o.profile.buses, 0) +
          ' 条母线和 ' +
          num(o.branchCount + o.dc.length, 0) +
          ' 条支路 (G)'
        }
        className={'atlasMode ' + (view === 'all' ? 'selected' : '')}
        onClick={() => setView('all')}
      >
        <Share2 />
        全网 <em>{num(o.profile.buses, 0)}</em>
      </button>
      {joint && (
        <>
          <button
            aria-label="国调"
            title="查看经营区八省交换，保留当前演练"
            className={view === 'national' ? 'selected' : ''}
            onClick={() => setView('national')}
          >
            <Earth />
            国调<span>总览</span>
          </button>
          <button
            className={'chooseProvince ' + (local ? 'selected' : '')}
            onClick={() => open('provinces')}
            aria-label="选择省网"
            title="选择省网查看本班量测，或切换到省调任务"
          >
            <MapIcon />
            {local ? localName(o, area) + '省网' : '选择省网'}
            <ChevronDown />
          </button>
        </>
      )}
      {(!joint || view === 'wiring') && (
        <button
          aria-label="沙盘"
          className={view === 'scene' ? 'selected' : ''}
          onClick={() => setView('scene')}
        >
          <MapIcon />
          沙盘
        </button>
      )}
      {(!joint || local) && (
        <button className={view === 'wiring' ? 'selected' : ''} onClick={() => setView('wiring')}>
          <Workflow />
          单线图
        </button>
      )}
      {(!joint || local) && <Location name={localName(o, area)} open={() => open('territory')} />}
    </div>
  )
}
