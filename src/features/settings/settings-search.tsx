import { Search } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import Link from "next/link"
import { usePathname, useSearchParams } from 'next/navigation'
import { parseAsString, useQueryState } from 'nuqs'
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'

import { settingTabs } from './settings-tabs'

type Section = typeof settingTabs[number][0]
const indexed: Record<Section, string[]> = {
  general: ['搜索', '显示搜索历史', '显示热搜榜', '搜索关键词建议', '搜索框行为', '隐藏括号内容', '分享链接格式', '评论排除规则', '重置所有设置', '清除全部数据'],
  appearance: ['主题模式', '主题色', '全局字体', '页面切换动画', '开发者模式', '自定义 CSS', '自定义 JavaScript', '播放器样式', '播放器背景', '播放器主色跟随封面', '动态封面', '背景动画帧率', '背景动画流动速度', '背景渲染缩放比例', '底栏显示歌词', '显示播放列表数量', '显示音质切换按钮', '显示前奏倒计时', '时间显示格式', '侧边栏', '显示歌单封面', '显示首页问候', '首页栏目', '歌单详情', '显示歌手', '显示专辑', '显示时长', '显示操作', '显示歌曲音质'],
  playback: ['在线歌曲音质', '隐藏 AI 增强音质', '跳过 DJ 与短视频改编', '还原歌词屏蔽词', '音量', 'Web Audio 延迟策略', '音频与歌词同步补偿', '播放试听', '音量平衡', '听歌打卡', '打卡阈值比例', '打卡阈值时长', '音乐渐入渐出', '记忆上次播放位置', '预载下一首歌曲', '显示进度条悬浮信息', '进度条悬浮时显示歌词', '进度调节吸附最近歌词'],
  lyrics: ['逐字高亮', '显示翻译', '显示音译', '显示逐字音译', '跟随播放进度', '自适应字号', '歌词来源', '歌词字体', '歌词对齐', '移除歌词括号', '歌词过滤', '正则表达式'],
  network: ['使用真实 IP 地址', '真实 IP 地址', '开启浏览器媒体会话', '启用 Last.fm', '记录播放历史', '流媒体服务', '服务器管理'],
  shortcuts: ['页面快捷键', '播放 / 暂停', '上一曲', '下一曲', '打开播放界面', '打开播放队列', '聚焦搜索框'],
  about: ['SPlayer Web', 'SPlayer-Server 参考项目'],
}

export function SettingsSearch() {
  const [search, setSearch] = useState('')
  const [focused, setFocused] = useState(false)
  const [repeat, setRepeat] = useState(0)
  const field = useRef<HTMLInputElement>(null)
  const triggerId = useId()
  const popup = useRef<HTMLDivElement>(null)
  const pathname = usePathname()
  const params = useSearchParams()
  const query = params.toString()
  const [focus] = useQueryState('focus', parseAsString)
  const typed = search.trim().toLowerCase()
  const results = typed ? settingTabs.flatMap(([section, group]) => indexed[section]
    .filter((title) => `${group} ${title}`.toLowerCase().includes(typed))
    .map((title) => ({ title, group, section }))).slice(0, 15) : []

  useEffect(() => {
    if (!focus) return
    const animation = window.requestAnimationFrame(() => {
      const root = document.querySelector('#main-content')
      const rows = [...(root?.querySelectorAll<HTMLElement>('[data-setting-name]') ?? [])]
      const row = rows.find((item) => item.dataset.settingName === focus)
      const label = [...(root?.querySelectorAll<HTMLElement>('label, h2, h3, summary, a, span, [data-slot=card-title]') ?? [])]
        .find((item) => item.textContent?.trim() === focus)
      const target = row ?? label
      if (!target) return
      target.scrollIntoView?.({ block: 'center' })
      if (target.classList.contains('music-setting-focus')) {
        target.classList.remove('music-setting-focus')
        // Flush the removed class so selecting the same result restarts its animation.
        void target.offsetWidth
      }
      target.classList.add('music-setting-focus')
    })
    return () => window.cancelAnimationFrame(animation)
  }, [focus, query, repeat])

  return (
    <Popover open={focused && Boolean(typed)} triggerId={triggerId} onOpenChange={(open, details) => {
      if (details.reason !== 'trigger-press') setFocused(open)
    }}>
      <PopoverTrigger id={triggerId} nativeButton={false} tabIndex={-1} render={<InputGroup role="group" />}
        className="w-full sm:max-w-64"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget) && !popup.current?.contains(event.relatedTarget)) setFocused(false)
        }}>
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput ref={field} type="search" aria-label="搜索设置" autoComplete="off" placeholder="搜索设置" value={search}
            onFocus={() => setFocused(true)}
            onClick={() => setFocused(true)}
            onChange={(event) => { setSearch(event.currentTarget.value); setFocused(true) }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && focused) {
                event.stopPropagation()
                setFocused(false)
              }
              if (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey)) {
                const firstResult = popup.current?.querySelector('a')
                if (!firstResult || !focused) return
                event.preventDefault()
                firstResult.focus()
              }
            }} />
      </PopoverTrigger>
      <PopoverContent ref={popup} align="start" initialFocus={false}
        finalFocus={false}
        className="max-h-[38dvh] w-(--anchor-width) overflow-auto"
        aria-label="设置搜索结果"
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          field.current?.focus()
          setFocused(false)
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== field.current) setFocused(false)
        }}>
        {results.length ? (
          <ItemGroup>
            {results.map(({ section, group, title }) => {
              const path = `/settings/${section}`
              const targetQuery = new URLSearchParams({ focus: title }).toString()
              return (
                <Item key={`${section}-${title}`} size="sm" render={<Link href={`${path}?${targetQuery}`}
                  onClick={() => { setFocused(false); setSearch('') }}
                  onNavigate={(event) => {
                    if (pathname !== path || query !== targetQuery) return
                    event.preventDefault()
                    setRepeat((value) => value + 1)
                  }} />}>
                  <ItemContent><ItemTitle>{title}</ItemTitle><ItemDescription>{group}</ItemDescription></ItemContent>
                </Item>
              )
            })}
          </ItemGroup>
        ) : (
          <Empty role="status"><EmptyHeader><EmptyTitle>未找到相关设置</EmptyTitle></EmptyHeader></Empty>
        )}
      </PopoverContent>
    </Popover>
  )
}
