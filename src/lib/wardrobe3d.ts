export const wardrobePageSize = 8

export function wardrobePage<T>(items: T[], requestedPage: number) {
  const pages = Math.max(1, Math.ceil(items.length / wardrobePageSize))
  const page = Math.max(0, Math.min(requestedPage, pages - 1))
  return { page, pages, items: items.slice(page * wardrobePageSize, (page + 1) * wardrobePageSize) }
}
