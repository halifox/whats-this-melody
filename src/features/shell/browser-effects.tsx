import { useEffectEvent, useLayoutEffect } from 'react'
import { usePlayer } from '@/features/player/player-context'
import { usePreferences } from '@/features/settings/preferences'
import { shortcutAction } from './shortcuts'

export function BrowserEffects() {
  const { theme, accent, fontFamily } = usePreferences()
  const player = usePlayer()

  useLayoutEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    function setTheme() {
      const dark = theme === 'dark' || (theme === 'system' && media.matches)
      root.classList.toggle('dark', dark)
      root.dataset.musicTheme = dark ? 'dark' : 'light'
      root.style.colorScheme = dark ? 'dark' : 'light'
    }
    setTheme()
    media.addEventListener('change', setTheme)
    return () => media.removeEventListener('change', setTheme)
  }, [theme])

  useLayoutEffect(() => {
    const root = document.documentElement
    const { style } = root
    for (const token of ['--primary', '--ring', '--sidebar-primary', '--sidebar-ring']) {
      if (accent) style.setProperty(token, accent)
      else style.removeProperty(token)
    }
    style.removeProperty('--font-sans')
    if (fontFamily) {
      const defaultFont = getComputedStyle(root).getPropertyValue('--font-sans').trim()
      style.setProperty('--font-sans', `${JSON.stringify(fontFamily)}, ${defaultFont || 'sans-serif'}`)
    }
  }, [accent, fontFamily])

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    const action = shortcutAction(event)
    if (!action) return
    if (action === 'search') document.querySelector<HTMLElement>('[data-shell-search]')?.focus()
    else if (action === 'player') document.querySelector<HTMLElement>('[data-player-open]')?.click()
    else if (action === 'queue') document.querySelector<HTMLElement>('[data-queue-open]')?.click()
    else if (action === 'close') {
      const close = document.querySelector<HTMLElement>('[data-player-close]')
      if (!close) return
      close.click()
    } else if (action === 'toggle') void player.toggle()
    else if (action === 'next') void player.next()
    else if (action === 'previous') void player.previous()
    else if (action === 'seekForward') player.seek(player.position + 5)
    else if (action === 'seekBack') player.seek(player.position - 5)
    else if (action === 'volumeUp') player.setVolume(player.volume + 0.05)
    else if (action === 'volumeDown') player.setVolume(player.volume - 0.05)
    event.preventDefault()
  })

  useLayoutEffect(() => {
    const listener = (event: KeyboardEvent) => handleKey(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  return null
}
