import type { Garment } from '../types'

export function filterGarments(garments: Garment[], query: string, category: string, status: string) {
  const term = query.trim().toLocaleLowerCase()
  return garments.filter(item =>
    (!term || [item.name, item.brand, item.color].some(value => value?.toLocaleLowerCase().includes(term))) &&
    (!category || item.category_id === category) &&
    (!status || item.status === status),
  )
}

export function imageExtension(type: string): string | null {
  return ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string, string>)[type] ?? null
}
