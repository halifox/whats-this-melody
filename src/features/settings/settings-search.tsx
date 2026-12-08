import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { buttonVariants } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { usePreferences } from './preferences'
import { settingFields, settingParents, settingTabs, settingTitle } from './settings-tabs'

export function SettingsSearch({ settingsPath }: { settingsPath: string }) {
  const [search, setSearch] = useState('')
  const [repeat, setRepeat] = useState(0)
  const [notice, setNotice] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const focus = useSearchParams().get('focus')
  const preferences = usePreferences()
  const typed = search.trim().toLowerCase()
  const matches = typed ? settingFields.filter(({ section, title }) => `${settingTabs.find(([key]) => key === section)?.[1]} ${title}`.toLowerCase().includes(typed)) : []
  const results = matches.slice(0, 15)

  function requirement(id: string): string | undefined {
    if (['appearance-background-fps', 'appearance-background-speed', 'appearance-background-scale'].includes(id) && preferences.playerBackgroundType !== 'animation') return '请先将播放器背景设为流体效果'
    if (['appearance-custom-css', 'appearance-custom-js'].includes(id) && !preferences.developerMode) return '请先启用开发者模式'
    if (id === 'playback-lyric-compensation' && preferences.audioLatencyHint !== 'playback') return '请先将 Web Audio 延迟策略设为高效能模式'
    if (['playback-scrobble-ratio', 'playback-scrobble-seconds'].includes(id) && !preferences.scrobbleSong) return '请先开启听歌打卡'
    if (id === 'network-real-ip' && !preferences.useRealIP) return '请先开启使用真实 IP 地址'
    if (id === 'network-scrobble' && !preferences.lastfm.enabled) return '请先启用 Last.fm'
    if (id === 'playback-audio-latency' && !('AudioContext' in window)) return '当前浏览器不支持 Web Audio'
    if (id === 'network-media-session' && !('mediaSession' in navigator)) return '当前浏览器不支持媒体会话'
  }

  useEffect(() => {
    if (!focus) return
    const field = settingFields.find((field) => field.id === focus || field.title === focus)
    const title = field?.title ?? focus
    let focused: HTMLElement | undefined
    let frame = 0
    let cancelled = false
    const main = document.querySelector<HTMLElement>('#main-content')
    function locate() {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        if (cancelled) return
        const rows = [...(main?.querySelectorAll<HTMLElement>('[data-setting-name], [data-slot=card-title], label, h2, h3, a') ?? [])]
        let target = rows.find((node) => field && node.dataset.settingId === field.id)
          ?? rows.find((node) => node.dataset.settingName === title)
          ?? rows.find((node) => node.textContent?.trim() === title)
        const parentId = field && settingParents[field.id]
        if (!target && parentId) {
          const parent = settingTitle(parentId)
          target = rows.find((node) => node.dataset.settingName === parent || node.textContent?.trim() === parent)
          if (target) setNotice(`“${title}”当前不可用，请先设置“${parent}”。`)
        }
        if (!target || focused) return
        focused = target
        target.classList.remove('music-setting-focus')
        void target.offsetWidth
        target.classList.add('music-setting-focus')
        const control = (target instanceof HTMLLabelElement && target.control && !target.control.hasAttribute('disabled') ? target.control : undefined) ?? target.querySelector<HTMLElement>('input:not([disabled]), button:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href]')
          ?? (parentId ? target.closest('[data-slot=card]')?.querySelector<HTMLElement>('button:not([disabled])') : undefined)
        const destination = control ?? target
        if (!control) destination.tabIndex = -1
        destination.focus({ preventScroll: true })
        target.scrollIntoView?.({ block: 'center' })
        observer.disconnect()
      })
    }
    // Accordion panels and route content can mount after the navigation frame.
    const observer = new MutationObserver(locate)
    if (main) observer.observe(main, { childList: true, subtree: true })
    locate()
    const timeout = window.setTimeout(() => {
      observer.disconnect()
      if (!focused) {
        setNotice(`“${title}”当前不可用，请先启用其所属功能。`)
        main?.focus({ preventScroll: true })
      }
    }, 1200)
    return () => {
      cancelled = true
      observer.disconnect()
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timeout)
      focused?.classList.remove('music-setting-focus')
    }
  }, [focus, repeat])

  return <div ref={root} className="flex w-full flex-col gap-2 sm:max-w-96">
    <InputGroup>
      <InputGroupInput type="search" aria-label="搜索设置" placeholder="搜索设置" value={search}
        aria-describedby="settings-search-help"
        onChange={(event) => setSearch(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setSearch('')
          if (event.key === 'ArrowDown' || event.key === 'Enter') {
            const link = root.current?.querySelector<HTMLAnchorElement>('nav a')
            if (link) { event.preventDefault(); if (event.key === 'Enter') link.click(); else link.focus() }
          }
        }} />
      <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
    </InputGroup>
    <p id="settings-search-help" className="sr-only">搜索设置，按向下键进入结果，用 Tab 或方向键浏览链接。</p>
    {typed && <nav aria-label="设置搜索结果" className="flex flex-col gap-1" onKeyDown={(event) => {
      if (event.key === 'Escape') { setSearch(''); root.current?.querySelector('input')?.focus() }
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
      const links = [...(root.current?.querySelectorAll<HTMLAnchorElement>('nav a') ?? [])]
      const index = links.indexOf(document.activeElement as HTMLAnchorElement)
      event.preventDefault()
      links[(index + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length]?.focus()
    }}>
      {results.length === 0 && <p className="text-sm text-muted-foreground">未找到相关设置</p>}
      {results.map(({ id, section, title }) => {
        const unavailable = requirement(id)
        return <div key={id} className="flex flex-col">
          <Link className={buttonVariants({ variant: 'ghost', className: 'h-auto justify-start whitespace-normal' })}
            href={`${settingsPath}/${section}?${new URLSearchParams({ focus: id })}`} scroll={false}
            onNavigate={() => { setSearch(''); setNotice(unavailable ?? ''); setRepeat((value) => value + 1) }}>
            {title} · {settingTabs.find(([key]) => key === section)?.[1]}
          </Link>
          {unavailable && <span className="px-3 text-xs text-muted-foreground">{unavailable}</span>}
        </div>
      })}
      {matches.length > results.length && <p role="status" className="text-xs text-muted-foreground">共 {matches.length} 项，显示前 15 项，请缩小搜索范围。</p>}
    </nav>}
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
  </div>
}
