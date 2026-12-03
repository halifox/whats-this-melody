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

  it('allows player controls inside the full player while preserving nested dialog controls', () => {
    const player = document.createElement('div')
    player.setAttribute('role', 'dialog')
    player.setAttribute('data-player-surface', '')
    const control = document.createElement('button')
    player.append(control)
    const event = new KeyboardEvent('keydown', { code: 'KeyP' })
    Object.defineProperty(event, 'target', { value: control })
    expect(shortcutAction(event)).toBe('player')
    player.removeAttribute('data-player-surface')
    expect(shortcutAction(event)).toBeUndefined()
    const menu = document.createElement('div')
    menu.setAttribute('role', 'menu')
    menu.append(control)
    expect(shortcutAction(event)).toBeUndefined()
  })

  it('preserves shortcut handling inside form controls and extra modifiers', () => {
    const event = new KeyboardEvent('keydown', { code: 'ArrowLeft' })
    Object.defineProperty(event, 'target', { value: document.createElement('input') })
    expect(shortcutAction(event)).toBeUndefined()
    expect(shortcutAction(new KeyboardEvent('keydown', { code: 'ArrowLeft', shiftKey: true }))).toBeUndefined()
  })
})
