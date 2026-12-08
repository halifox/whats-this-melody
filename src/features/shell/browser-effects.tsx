import { usePathname } from 'next/navigation'
import { useEffect, useEffectEvent, useLayoutEffect } from 'react'
import { usePlayer } from '@/features/player/player-context'
import { reportClearDataResult } from '@/features/settings/clear-data'
import { usePreferences } from '@/features/settings/preferences'
import { isQqPath, lastMusicPlatformCookie } from '@/lib/music-platform'

type Action = 'toggle' | 'previous' | 'next' | 'seekBack' | 'seekForward' | 'volumeUp' | 'volumeDown' | 'player' | 'queue' | 'close' | 'search'

const withCommand: Record<string, Action> = {
  Space: 'toggle', ArrowLeft: 'previous', ArrowRight: 'next', ArrowUp: 'volumeUp', ArrowDown: 'volumeDown',
}
const withoutCommand: Record<string, Action> = {
  ArrowLeft: 'seekBack', ArrowRight: 'seekForward', KeyP: 'player', KeyL: 'queue', Escape: 'close', Slash: 'search',
}

export function shortcutAction(event: KeyboardEvent): Action | undefined {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey) return
  const target = event.target
  if (target instanceof Element && target.closest('input, textarea, select, [contenteditable], [role="slider"], [role="combobox"]')) return
  const dialog = target instanceof Element ? target.closest('[role="dialog"]') : null
  if (dialog && !dialog.hasAttribute('data-player-surface')) return
  if (target instanceof Element && target.closest('[role="menu"]')) return
  return (event.ctrlKey || event.metaKey ? withCommand : withoutCommand)[event.code]
}

export function BrowserEffects() {
  const { theme, fontFamily } = usePreferences()
  const player = usePlayer()
  const pathname = usePathname()

  useLayoutEffect(() => {
    const platform = isQqPath(pathname) ? 'qq' : /^\/wyy(?:\/|$)/.test(pathname) ? 'wyy' : null
    if (!platform) return
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${lastMusicPlatformCookie}=${platform}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`
  }, [pathname])

  useEffect(() => {
    // The toast provider subscribes to its manager in a parent effect.
    const report = window.setTimeout(reportClearDataResult, 0)
    return () => window.clearTimeout(report)
  }, [])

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
    style.removeProperty('--font-sans')
    if (fontFamily) {
      const defaultFont = getComputedStyle(root).getPropertyValue('--font-sans').trim()
      style.setProperty('--font-sans', `${JSON.stringify(fontFamily)}, ${defaultFont || 'sans-serif'}`)
    }
  }, [fontFamily])

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    const action = shortcutAction(event)
    if (!action) return
    if (action === 'search') document.querySelector<HTMLElement>('[data-shell-search]')?.focus()
    else if (action === 'player') (document.querySelector<HTMLElement>('[data-player-close]') ?? document.querySelector<HTMLElement>('[data-player-open]'))?.click()
    else if (action === 'queue') (document.querySelector<HTMLElement>('[data-player-surface] [data-queue-open]') ?? document.querySelector<HTMLElement>('[data-queue-open]'))?.click()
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
