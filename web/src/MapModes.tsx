import { Earth, Map as MapIcon, Workflow, Share2, ChevronRight } from 'lucide-react'
import { Location, localName } from './Territory'
import type { MapProps } from './Map'
import { num } from './ui'
export function Modes({ o, view, setView, area, open }: MapProps) {
  const province = o.areas[area ? Number(area[1]) : 0]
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
      {province && (
        <>
          <button
            aria-label="国调"
            className={view === 'national' ? 'selected' : ''}
            onClick={() => setView('national')}
          >
            <Earth />
            国调
          </button>
          <ChevronRight className="crumb" />
        </>
      )}
      <button
        aria-label={province ? '省调' : '沙盘'}
        className={view === 'scene' ? 'selected' : ''}
        onClick={() => setView('scene')}
      >
        <MapIcon />
        {province ? (
          <>
            <span>{province.name}</span>省调
          </>
        ) : (
          '沙盘'
        )}
      </button>
      <button className={view === 'wiring' ? 'selected' : ''} onClick={() => setView('wiring')}>
        <Workflow />
        单线图
      </button>
      {view !== 'national' && <Location name={localName(o, area)} open={() => open('territory')} />}
    </div>
  )
}
