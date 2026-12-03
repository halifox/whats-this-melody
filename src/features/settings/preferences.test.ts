// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { getPreferences, resetPreferences, updatePreferences } from './preferences'

afterEach(resetPreferences)

describe('browser preferences', () => {
  it('persists updates without resetting other preferences', () => {
    updatePreferences({ theme: 'dark' })
    updatePreferences({ showHotSearch: false })
    expect(getPreferences()).toMatchObject({ theme: 'dark', showHotSearch: false })
    expect(JSON.parse(localStorage.getItem('music.preferences') ?? '{}')).toMatchObject({
      theme: 'dark', showHotSearch: false,
    })
  })

  it('restores application defaults and deletes the stored overrides', () => {
    updatePreferences({ theme: 'dark' })
    resetPreferences()
    expect(getPreferences()).toMatchObject({
      theme: 'system',
      routeAnimation: 'none',
      playerBackgroundType: 'none',
      dynamicCover: false,
    })
    expect(localStorage.getItem('music.preferences')).toBeNull()
  })
})

it('reads existing plain JSON from another tab and defaults only invalid fields', () => {
  const key = 'music.preferences'
  localStorage.setItem(key, JSON.stringify({
    theme: 'dark',
    accent: '#ff0000',
    songLevel: 'jysurround',
    audioEngine: 'ffmpeg',
    routeAnimation: 'slide',
    playerBackgroundType: 'animation',
    playerFollowCoverColor: true,
    dynamicCover: true,
    lastfm: { username: 'listener', enabled: 'invalid' },
    playlistPageElements: { tags: false },
    sidebarHidden: 'invalid',
  }))
  window.dispatchEvent(new StorageEvent('storage', { key }))
  expect(getPreferences()).toMatchObject({
    theme: 'dark',
    songLevel: 'vivid',
    routeAnimation: 'slide',
    playerBackgroundType: 'animation',
    dynamicCover: true,
    lastfm: { username: 'listener', enabled: false },
    playlistPageElements: { tags: false, creator: true, time: true, description: true },
    sidebarHidden: [],
  })
  expect(getPreferences()).not.toHaveProperty('audioEngine')
  expect(getPreferences()).not.toHaveProperty('accent')
  expect(getPreferences()).not.toHaveProperty('playerFollowCoverColor')
  localStorage.clear()
  window.dispatchEvent(new StorageEvent('storage'))
  expect(getPreferences()).toMatchObject({ theme: 'system', songLevel: 'exhigh' })
})

 it('keeps home focused by default and restores explicit shelf choices', () => {
  resetPreferences()
  expect(getPreferences().homePageSections.filter((section) => section.visible).map((section) => section.key)).toEqual(['playlist', 'radar'])
  expect(getPreferences().homePageSections).toHaveLength(6)
  const choices = [{ key: 'album', visible: true }, { key: 'playlist', visible: false }] as const
  localStorage.setItem('music.preferences', JSON.stringify({ homePageSections: choices }))
  window.dispatchEvent(new StorageEvent('storage', { key: 'music.preferences' }))
  expect(getPreferences().homePageSections).toEqual(choices)
 })
