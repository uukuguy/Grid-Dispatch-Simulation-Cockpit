import regional from '../data/regional-weather.json'

// Synthetic station observations, in seconds / degrees Celsius / m/s.
// Freeze each series in the episode. Only interpolated readings at the
// visible meter time are exposed to a learner, never the complete curve.
const stations: Record<string, number[][]> = regional
// Pass station, below the crest. The programmed outage remains an event,
// not a failure probability inferred from these synthetic observations.
const snowPass = [
  [0, -7.1, 8.9],
  [30, -7.8, 12.3],
  [45, -8.2, 15.6],
  [105, -8.7, 17.2],
  [165, -8.6, 12.8],
  [185, -7.9, 9.5],
  [240, -7, 7.3],
  [330, -6.8, 6.3],
]
const windLull = [
  [0, 18.7, 11.4],
  [25, 18.8, 10.1],
  [35, 18.6, 6.8],
  [95, 18.3, 4.4],
  [190, 18, 4.3],
  [215, 18.1, 7.1],
  [300, 18, 8.9],
  [600, 17.6, 10.8],
]
export function stationWeather(name: string, snapshot = 'evening', course = '') {
  // These local stations belong to the same synthetic coastal reference network.
  const site = ['北川', '中枢', '西岭', '临海', '校核'].includes(name) ? '云港' : name
  if (!Object.hasOwn(stations, site)) throw Error('没有该区域的教学气象观测')
  const series =
    site === '雪原' &&
    ['pass', 'mirror', 'ice', 'alert-ridge', 'whiteout', 'glacier', 'dusk'].includes(course)
      ? snowPass
      : site === '朔原' && course === 'lull'
        ? windLull
        : stations[site]
  const shift = snapshot === 'night' ? -5.4 : snapshot === 'peak' ? 6.2 : 0
  const offset = shift + (course === 'history' ? 6.5 : 0)
  const windScale = snapshot === 'night' ? 0.8 : snapshot === 'peak' ? 0.92 : 1
  return series.map(([t, temp, wind]) => [t, temp + offset, wind * windScale])
}
