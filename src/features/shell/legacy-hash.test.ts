import { describe, expect, it } from 'vitest'
import { legacyHashDestination } from './legacy-hash'

describe('legacy SPlayer URLs', () => {
  it('translates local paths and preserves repeated and URL-encoded parameters', () => {
    expect(legacyHashDestination('#/search/songs?keyword=%E6%B5%8B%E8%AF%95&tag=1&tag=2', '?type=mv&keyword=old')).toBe(
      '/search/songs?type=mv&keyword=%E6%B5%8B%E8%AF%95&tag=1&tag=2',
    )
    expect(legacyHashDestination('#/playlist/?id=20')).toBe('/playlist?id=20')
    expect(legacyHashDestination('#/')).toBe('/')
  })

  it('ignores in-page anchors, substitutions, and malformed paths', () => {
    for (const hash of ['#main-content', '#//other.example', '#/\\evil', '#/%2Fother.example', '#/../playlist', '#javascript:alert(1)']) {
      expect(legacyHashDestination(hash)).toBeUndefined()
    }
  })

  it('follows browser availability rules', () => {
    expect(legacyHashDestination('#/desktop-lyric')).toBe('/403')
    expect(legacyHashDestination('#/local/artists')).toBe('/403')
    expect(legacyHashDestination('#/unknown')).toBe('/404')
  })
})
