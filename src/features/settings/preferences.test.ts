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
    expect(getPreferences().theme).toBe('system')
    expect(localStorage.getItem('music.preferences')).toBeNull()
  })
})
