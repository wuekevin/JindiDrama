import type { LocationQuery } from 'vue-router'

export const feedLabels = { today: '今日上新', hot: '热门榜', rise: '飙升榜', new: '新剧榜' } as const
export const cmsYearPattern = /^[1-9][0-9]{3}$/

export function cmsYearFromQuery(query: LocationQuery) {
  return typeof query.year === 'string' && cmsYearPattern.test(query.year) ? query.year : ''
}

export function searchWithinCMSYear(query: LocationQuery, keyword: string): {
  q: string
  year?: string
  status?: 'finished' | 'ongoing'
} {
  const year = cmsYearFromQuery(query)
  if (!year || searchDiscovery(query) || query.cast === '1' || query.kind === '本地片库') return { q: keyword }
  const status = query.status === 'finished' || query.status === 'ongoing' ? query.status : undefined
  return { q: keyword, year, status }
}

export function searchDiscovery(query: LocationQuery): keyof typeof feedLabels | 'topics' | undefined {
  if (String(query.q ?? '') || query.cast === '1') return undefined
  const feed = query.feed
  if (typeof feed === 'string' && Object.hasOwn(feedLabels, feed)) return feed as keyof typeof feedLabels
  if (query.browse === 'topics') return 'topics'
}
