// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { shortcutAction } from './browser-effects'

describe('page shortcuts', () => {
  it('maps playback, seeking, player and search actions', () => {
    expect(shortcutAction(new KeyboardEvent('keydown', { code: 'Space', ctrlKey: true }))).toBe('toggle')
    expect(shortcutAction(new KeyboardEvent('keydown', { code: 'ArrowLeft', metaKey: true }))).toBe('previous')
    expect(shortcutAction(new KeyboardEvent('keydown', { code: 'ArrowLeft' }))).toBe('seekBack')
    expect(shortcutAction(new KeyboardEvent('keydown', { code: 'KeyP' }))).toBe('player')
    expect(shortcutAction(new KeyboardEvent('keydown', { code: 'Slash' }))).toBe('search')
  })

  it('preserves shortcut handling inside form controls and extra modifiers', () => {
    const event = new KeyboardEvent('keydown', { code: 'ArrowLeft' })
    Object.defineProperty(event, 'target', { value: document.createElement('input') })
    expect(shortcutAction(event)).toBeUndefined()
    expect(shortcutAction(new KeyboardEvent('keydown', { code: 'ArrowLeft', shiftKey: true }))).toBeUndefined()
  })
})
