import names from '../data/assets.en.json'
import regions from '../data/areas.json'

// Read-only aliases for synthetic equipment. IDs, saved commands, imported names
// and the network itself always keep their original values.
export const assetNames = new Map(Object.entries(names))
assetNames.set('云港枢纽', 'Yungang Hub')
assetNames.set('西电东送断面', 'West–East Transfer')
assetNames.set('云港交流受入断面', 'Yungang AC Imports')
assetNames.set('中枢受入断面', 'Hub Imports')
for (const { name } of regions) {
  const area = assetNames.get(name)!
  assetNames.set(name + '换流枢纽', area + ' Converter')
  assetNames.set(name + '联络主变', area + ' Intertie Transformer')
  for (const b of regions) {
    if (b.name !== name) assetNames.set(name + b.name + '交流线', area + '–' + assetNames.get(b.name) + ' AC')
  }
}
export function assetName(name: string): string {
  const exact = assetNames.get(name)
  if (exact) return exact
  const split = name.indexOf(' · ')
  if (split !== -1) return assetName(name.slice(0, split)) + ' · ' + assetName(name.slice(split + 3))
  const feeder = /^(.+) (\d+)区(?:主变| (\d+)号)$/.exec(name)
  if (feeder) {
    const [, root, zone, bus] = feeder
    return assetName(root) + ' Zone ' + zone + (bus ? ' Bus ' + bus : ' Transformer')
  }
  return name
}

export const searchKey = (text: string) => text.trim().toLowerCase().replace(/[–—]/g, '-')
