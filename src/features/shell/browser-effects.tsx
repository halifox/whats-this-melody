import { useEffectEvent, useLayoutEffect } from 'react'
import { usePlayer } from '@/features/player/player-context'
import { usePreferences } from '@/features/settings/preferences'
import { shortcutAction } from './shortcuts'

function relativeLuminance(context: CanvasRenderingContext2D, background: string, foreground?: string) {
  context.clearRect(0, 0, 1, 1)
  context.fillStyle = background
  context.fillRect(0, 0, 1, 1)
  if (foreground) {
    context.fillStyle = foreground
    context.fillRect(0, 0, 1, 1)
  }

  const rgb = context.getImageData(0, 0, 1, 1).data.subarray(0, 3)
  const [r, g, b] = Array.from(rgb, (byte) => {
    const value = byte / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function applyThemeAccent(root: HTMLElement, accent: string) {
  const { style } = root
  const surfaces = [
    { background: '--background', primary: '--primary', foreground: '--primary-foreground', ring: '--ring' },
    { background: '--sidebar', primary: '--sidebar-primary', foreground: '--sidebar-primary-foreground', ring: '--sidebar-ring' },
  ]

  for (const { primary, foreground, ring } of surfaces) {
    style.removeProperty(primary)
    style.removeProperty(foreground)
    style.removeProperty(ring)
  }
  if (!accent || !CSS.supports('color', accent)) return

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d')
  if (!context) return
  const theme = getComputedStyle(root)
  for (const { background, primary, foreground, ring } of surfaces) {
    const surface = theme.getPropertyValue(background).trim()
    const base = relativeLuminance(context, surface)
    const color = relativeLuminance(context, surface, accent)
    const blackContrast = (color + 0.05) / 0.05
    const whiteContrast = 1.05 / (color + 0.05)
    const surfaceContrast = (Math.max(base, color) + 0.05) / (Math.min(base, color) + 0.05)
    style.setProperty(primary, accent)
    style.setProperty(foreground, blackContrast >= whiteContrast ? '#000000' : '#ffffff')
    if (surfaceContrast >= 3) style.setProperty(ring, accent)
  }
}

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
      applyThemeAccent(root, accent)
    }
    setTheme()
    media.addEventListener('change', setTheme)
    return () => media.removeEventListener('change', setTheme)
  }, [theme, accent])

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
