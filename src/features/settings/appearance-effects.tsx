import { useEffect, useRef, useSyncExternalStore, type CSSProperties } from 'react'
import { useCoverPalette } from '@/features/cover-motion/cover-palette'
import { usePlayer } from '@/features/player/player-context'
import { resolveStreamingArtwork } from '@/features/streaming/servers'
import { backgroundSyncKey, readBackgroundMedia, useBackgroundMedia } from './background-media'
import { usePreferences } from './preferences'

const reducedMotion = '(prefers-reduced-motion: reduce)'
function subscribeToReducedMotion(listener: () => void) {
  const query = window.matchMedia(reducedMotion)
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

export function ThemeAccentEffects() {
  const { current } = usePlayer()
  const { themeAccent, themeAccentMode, themeVariant, themeGlobalColor } = usePreferences()
  const cover = themeAccentMode === 'cover' ? (current?.source === 'streaming' ? resolveStreamingArtwork(current) : current?.cover) : undefined
  const palette = useCoverPalette(cover)
  const color = themeAccentMode === 'custom' ? themeAccent : palette && `rgb(${palette.join(' ')})`
  useEffect(() => {
    const root = document.documentElement
    if (!color || themeAccentMode === 'default') return
    root.style.setProperty('--music-theme-source', color)
    root.dataset.themeTint = themeGlobalColor ? 'global' : 'accent'
    root.dataset.themeVariant = themeVariant
    return () => {
      root.style.removeProperty('--music-theme-source')
      delete root.dataset.themeTint
      delete root.dataset.themeVariant
    }
  }, [color, themeAccentMode, themeGlobalColor, themeVariant])
  return null
}

function BackgroundLayer({ file }: { file: File }) {
  const { backgroundScale, backgroundMask, backgroundBlur } = usePreferences()
  const image = useRef<HTMLImageElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const motionReduced = useSyncExternalStore(subscribeToReducedMotion, () => window.matchMedia(reducedMotion).matches, () => true)
  useEffect(() => {
    const node = image.current ?? video.current
    if (!node) return
    const url = URL.createObjectURL(file)
    node.src = url
    return () => {
      node.removeAttribute('src')
      if (node instanceof HTMLVideoElement) node.load()
      URL.revokeObjectURL(url)
    }
  }, [file, motionReduced])
  const style = {
    '--music-background-scale': backgroundScale / 100,
    '--music-background-mask': `${backgroundMask}%`,
    '--music-background-blur': `${backgroundBlur}px`,
  } as CSSProperties
  return <div className="music-custom-background" aria-hidden="true" style={style}>
    {file.type.startsWith('video/')
      ? <video ref={video} key={String(motionReduced)} muted playsInline autoPlay={!motionReduced} loop={!motionReduced} preload="metadata" />
      : <img ref={image} alt="" />}
  </div>
}

export function CustomBackground() {
  const file = useBackgroundMedia((state) => state.file)
  const backgroundEnabled = usePreferences((state) => state.backgroundEnabled)
  useEffect(() => {
    function refresh() { void readBackgroundMedia().catch(() => {}) }
    function storageChanged(event: StorageEvent) {
      if (event.key === backgroundSyncKey || event.key === null) refresh()
    }
    refresh()
    window.addEventListener('storage', storageChanged)
    return () => window.removeEventListener('storage', storageChanged)
  }, [])
  useEffect(() => {
    if (!file || !backgroundEnabled) return
    document.documentElement.dataset.customBackground = ''
    return () => { delete document.documentElement.dataset.customBackground }
  }, [file, backgroundEnabled])
  return file && backgroundEnabled ? <BackgroundLayer file={file} /> : null
}
