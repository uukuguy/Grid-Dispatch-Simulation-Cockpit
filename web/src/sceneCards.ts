// Gallery art is always an <img> source. Game maps use the full-resolution assets separately.
const previews = import.meta.glob<string>('./art/cards/*.webp', { eager: true, import: 'default' })
export function sceneCard(model: string) {
  return previews['./art/cards/' + (model === 'union' ? 'atlas' : model) + '.webp']
}
