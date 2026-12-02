import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import Link from "next/link"
import { usePathname, useSearchParams } from 'next/navigation'
import { parseAsString, useQueryState } from 'nuqs'
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from '@/components/ui/combobox'
import { InputGroupAddon } from '@/components/ui/input-group'

import { settingTabs } from './settings-tabs'

type Section = typeof settingTabs[number][0]
type SettingResult = { title: string; group: string; section: Section }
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
  const [open, setOpen] = useState(false)
  const [repeat, setRepeat] = useState(0)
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
    <Combobox<SettingResult> items={results} filter={null} itemToStringLabel={(item) => item.title}
      inputValue={search} open={open && Boolean(typed)} onOpenChange={setOpen}
      onInputValueChange={(value, details) => {
        if (details.reason !== 'input-change') return
        setSearch(value)
        setOpen(true)
      }}>
      <ComboboxInput type="search" aria-label="搜索设置" placeholder="搜索设置" showTrigger={false}
        className="w-full sm:max-w-64" onFocus={() => setOpen(true)}>
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
      </ComboboxInput>
      <ComboboxContent>
        <ComboboxEmpty>未找到相关设置</ComboboxEmpty>
        <ComboboxList aria-label="设置搜索结果">
          {(result: SettingResult) => {
            const { section, title, group } = result
            const path = `/settings/${section}`
            const targetQuery = new URLSearchParams({ focus: title }).toString()
            return (
              <ComboboxItem key={`${section}-${title}`} value={result} render={<Link href={`${path}?${targetQuery}`}
                onNavigate={(event) => {
                  setOpen(false)
                  setSearch('')
                  if (pathname !== path || query !== targetQuery) return
                  event.preventDefault()
                  setRepeat((value) => value + 1)
                }} />}>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{title}</span>
                  <span className="text-xs text-muted-foreground">{group}</span>
                </span>
              </ComboboxItem>
            )
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
