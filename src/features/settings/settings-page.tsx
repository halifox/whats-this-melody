'use client'

import { useForm } from '@tanstack/react-form'
import { z } from 'zod'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ExternalLink, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import Link from "next/link"
import { usePathname } from "next/navigation"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupText } from '@/components/ui/input-group'
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Kbd } from '@/components/ui/kbd'
import { NavigationMenu, NavigationMenuItem, NavigationMenuLink, NavigationMenuList } from '@/components/ui/navigation-menu'
import { Input } from '@/components/ui/input'
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldTitle } from '@/components/ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useLibrary } from '@/features/library/library-context'
import { LyricSettings } from '@/features/now-playing/lyric-settings'
import { resetLyricPreferences } from '@/features/now-playing/lyric-preferences'
import { PlayerAppearanceSettings } from '@/features/now-playing/player-appearance'
import { resetPlayerAppearance } from '@/features/now-playing/player-appearance-preferences'
import { usePlayer } from '@/features/player/player-context'
import { StreamingServerSettings } from '@/features/streaming/server-settings'
import { ipAddressSchema } from '@/lib/ip-address'
import { isAiEnhancedQuality } from '@/lib/netease-quality'
import { DeveloperSettings } from './custom-code'
import { LastfmSettings } from './lastfm-settings'
import { getPreferences, resetPreferences, songLevels, updatePreferences, usePreferences } from './preferences'
import type { HomeSection, Preferences, SidebarItem } from './preferences'

import { SettingsSearch } from './settings-search'
import { settingTabs } from './settings-tabs'

type BooleanPreference = { [K in keyof Preferences]: Preferences[K] extends boolean ? K : never }[keyof Preferences]
const sidebarItems: [SidebarItem, string][] = [
  ['discover', '发现音乐'], ['personal-fm', '私人漫游'], ['radio-hot', '播客电台'], ['like', '我的收藏'],
  ['cloud', '我的云盘'], ['history', '最近播放'], ['user-playlists', '创建的歌单'], ['liked-playlists', '收藏的歌单'], ['heartbeat', '心动模式'],
]
const homeLabels: Record<HomeSection, string> = { playlist: '专属歌单', radar: '雷达歌单', artist: '歌手推荐', video: '推荐 MV', radio: '推荐播客', album: '新碟上架' }
const playlistLabels: Record<keyof Preferences['playlistPageElements'], string> = { tags: '标签', creator: '创建者 / 艺术家', time: '创建 / 更新时间', description: '描述' }

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card size="sm">
      <CardHeader><CardTitle role="heading" aria-level={2}>{title}</CardTitle></CardHeader>
      <CardContent><FieldGroup>{children}</FieldGroup></CardContent>
    </Card>
  )
}

function Setting({ title, description, children, id, disabled, orientation = "horizontal" }: { title: string; description?: string; children: ReactNode; id?: string; disabled?: boolean; orientation?: "horizontal" | "responsive" }) {
  return <Field orientation={orientation} data-setting-name={title} data-disabled={disabled}>
    <FieldContent className="min-w-0">
      {id ? <FieldLabel htmlFor={id}>{title}</FieldLabel> : <FieldTitle>{title}</FieldTitle>}
      {description && <FieldDescription>{description}</FieldDescription>}
    </FieldContent>
    <div className="flex shrink-0 items-center gap-2">{children}</div>
  </Field>
}

function Toggle({ title, preference, description }: { title: string; preference: BooleanPreference; description?: string }) {
  const checked = usePreferences()[preference]
  const id = useId()
  return <Setting title={title} description={description} id={id}><Switch id={id} checked={checked} onCheckedChange={(value) => updatePreferences({ [preference]: value })} /></Setting>
}

function Choice<T extends string>({ title, description, value, choices, onChange }: { title: string; description?: string; value: T; choices: readonly { value: T; label: string }[]; onChange: (value: T) => void }) {
  const id = useId()
  return <Setting title={title} description={description} id={id} orientation="responsive">
    <Select value={value} items={choices} onValueChange={(next) => { if (next !== null) onChange(next) }}>
      <SelectTrigger id={id} className="min-w-28 max-w-46"><SelectValue /></SelectTrigger>
      <SelectContent><SelectGroup>{choices.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
    </Select>
  </Setting>
}

function Confirm({ destructive = false, title, description, action, children }: { destructive?: boolean; title: string; description: string; action: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return <AlertDialog open={open} onOpenChange={setOpen}>
    <AlertDialogTrigger render={<Button size="sm" variant={destructive ? 'destructive' : 'outline'} />}>{children}</AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogMedia>{destructive ? <Trash2 /> : <RotateCcw />}</AlertDialogMedia><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>取消</AlertDialogCancel><AlertDialogAction variant={destructive ? 'destructive' : 'default'} onClick={() => { setOpen(false); action() }}>确认</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
}

function GeneralSettings() {
  const preferences = usePreferences()
  const commentRules = useForm({
    defaultValues: { terms: preferences.excludedCommentTerms.join('\n') },
    validators: { onSubmit: z.object({ terms: z.string() }) },
    onSubmit: ({ value }) => {
      updatePreferences({ excludedCommentTerms: [...new Set(value.terms.split('\n').map((term) => term.trim()).filter(Boolean))] })
    },
  })
  return <>
    <Section title="搜索">
      <Toggle title="显示搜索历史" preference="showSearchHistory" />
      <Toggle title="显示热搜榜" preference="showHotSearch" />
      <Toggle title="搜索关键词建议" preference="enableSearchKeyword" />
      <Choice title="搜索框行为" value={preferences.searchInputBehavior} onChange={(searchInputBehavior) => updatePreferences({ searchInputBehavior })}
        choices={[{ label: '保留搜索词', value: 'normal' }, { label: '失焦后清空', value: 'clear' }, { label: '同步搜索词', value: 'sync' }]} />
    </Section>
    <Section title="内容">
      <Toggle title="隐藏括号内容" preference="hideBracketedContent" />
      <Choice title="分享链接格式" value={preferences.shareUrlFormat} onChange={(shareUrlFormat) => updatePreferences({ shareUrlFormat })}
        choices={[{ label: '网页版', value: 'web' }, { label: '移动版', value: 'mobile' }]} />
      <form onSubmit={(event) => { event.preventDefault(); void commentRules.handleSubmit() }}>
        <FieldGroup>
          <commentRules.Field name="terms">
            {(field) => (
              <Field data-setting-name="评论排除规则">
                <FieldLabel htmlFor="excluded-comment-terms">评论排除规则</FieldLabel>
                <Textarea id="excluded-comment-terms" name={field.name} placeholder="每行一个关键词或正则表达式，例如 /关键词/i" rows={3} value={field.state.value} onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.currentTarget.value)} />
                <Button size="sm" variant="outline" className="self-start" type="submit">保存评论规则</Button>
              </Field>
            )}
          </commentRules.Field>
        </FieldGroup>
      </form>
    </Section>
    <Section title="重置">
      <Setting title="重置所有设置" description="恢复界面和播放偏好默认值。">
        <Confirm title="重置所有设置" description="保存的偏好将恢复为默认值。" action={() => { const reload = Boolean(getPreferences().developerMode && getPreferences().customJs); resetPreferences(); resetLyricPreferences(); resetPlayerAppearance(); commentRules.reset({ terms: '' }); if (reload) window.location.reload() }}>重置设置</Confirm>
      </Setting>
      <Setting title="清除全部数据" description="清除当前浏览器保存的账号、设置和历史记录。">
        <Confirm destructive title="清除全部数据" description="此操作会删除当前站点保存在浏览器中的数据并重新加载页面。" action={() => { localStorage.clear(); sessionStorage.clear(); window.location.reload() }}>清除数据</Confirm>
      </Setting>
    </Section>
  </>
}

function ThemeAccent({ accent }: { accent: string }) {
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const field = input.current
    if (!field) return
    if (accent) {
      field.value = accent
      return
    }

    const root = document.documentElement
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const context = canvas.getContext('2d')
    if (!context) return

    const readPrimary = () => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = getComputedStyle(root).getPropertyValue('--primary').trim()
      context.fillRect(0, 0, 1, 1)
      const rgb = context.getImageData(0, 0, 1, 1).data.subarray(0, 3)
      field.value = '#' + Array.from(rgb, (channel) => channel.toString(16).padStart(2, '0')).join('')
    }
    readPrimary()
    const observer = new MutationObserver(readPrimary)
    observer.observe(root, { attributeFilter: ['class', 'style', 'data-theme'] })
    return () => observer.disconnect()
  }, [accent])

  return (
    <Setting title="主题色" id="theme-accent">
      {accent && <Button size="icon-sm" variant="ghost" title="使用默认主题色" aria-label="使用默认主题色" onClick={() => updatePreferences({ accent: '' })}><RotateCcw /></Button>}
      <Input ref={input} id="theme-accent" type="color" defaultValue={accent || undefined} className="w-12 p-1" onChange={(event) => updatePreferences({ accent: event.currentTarget.value })} />
    </Setting>
  )
}

function AppearanceSettings() {
  const preferences = usePreferences()
  const { canManageLibrary } = useLibrary()
  function shiftSection(index: number, direction: number) {
    const sections = [...getPreferences().homePageSections]
    const next = index + direction
    if (next < 0 || next >= sections.length) return
    const [section] = sections.splice(index, 1)
    sections.splice(next, 0, section)
    updatePreferences({ homePageSections: sections })
  }

  return <>
    <Section title="主题与风格">
      <Choice title="主题模式" value={preferences.theme} onChange={(theme) => updatePreferences({ theme })}
        choices={[{ label: '跟随系统', value: 'system' }, { label: '浅色', value: 'light' }, { label: '深色', value: 'dark' }]} />
      <ThemeAccent accent={preferences.accent} />
      <Setting title="全局字体" description="输入系统已安装的字体名称，留空使用默认字体。" id="theme-font">
        <Input id="theme-font" className="w-32 sm:w-48" placeholder="默认字体" value={preferences.fontFamily} onChange={(event) => updatePreferences({ fontFamily: event.currentTarget.value })} />
      </Setting>
      <Choice title="页面切换动画" value={preferences.routeAnimation} onChange={(routeAnimation) => updatePreferences({ routeAnimation })}
        choices={[{ label: '无动画', value: 'none' }, { label: '淡入淡出', value: 'fade' }, { label: '缩放', value: 'zoom' }, { label: '滑动', value: 'slide' }, { label: '上浮', value: 'up' }, { label: '流体', value: 'flow' }, { label: '左右遮罩', value: 'mask-left' }, { label: '上下遮罩', value: 'mask-top' }]} />
    </Section>
    <Section title="播放器外观">
      <Choice title="播放器样式" value={preferences.playerType} onChange={(playerType) => updatePreferences({ playerType })}
        choices={[{ label: '封面模式', value: 'cover' }, { label: '唱片模式', value: 'record' }, { label: '全屏封面', value: 'fullscreen' }]} />
      <Choice title="播放器背景" value={preferences.playerBackgroundType} onChange={(playerBackgroundType) => updatePreferences({ playerBackgroundType })}
        choices={[{ label: '流体效果', value: 'animation' }, { label: '封面模糊', value: 'blur' }, { label: '封面主色', value: 'color' }, { label: '无背景', value: 'none' }]} />
      <PlayerAppearanceSettings />
      <Toggle title="播放器主色跟随封面" preference="playerFollowCoverColor" />
      <Setting title="动态封面" description={canManageLibrary ? '为支持的歌曲在封面模式显示动态封面。' : '请先正常登录'} id="dynamic-cover" disabled={!canManageLibrary}>
        <Switch id="dynamic-cover" title={canManageLibrary ? undefined : '请先正常登录'} disabled={!canManageLibrary} checked={canManageLibrary && preferences.dynamicCover}
          onCheckedChange={(dynamicCover) => updatePreferences({ dynamicCover })} />
      </Setting>
      <Toggle title="底栏显示歌词" preference="barLyricShow" />
      <Toggle title="显示播放列表数量" preference="showPlaylistCount" />
      <Toggle title="显示音质切换按钮" preference="showPlayerQuality" />
      <Toggle title="显示前奏倒计时" preference="countDownShow" />
      <Choice title="时间显示格式" value={preferences.timeFormat} onChange={(timeFormat) => updatePreferences({ timeFormat })}
        choices={[{ label: '播放 / 总时长', value: 'current-total' }, { label: '剩余 / 总时长', value: 'remaining-total' }, { label: '播放 / 剩余', value: 'current-remaining' }]} />
    </Section>
    <Section title="侧边栏">
      <Toggle title="显示歌单封面" preference="menuShowCover" />
      {sidebarItems.map(([key, label]) => <Setting key={key} title={label} id={`sidebar-${key}`}>
        <Switch id={`sidebar-${key}`} checked={!preferences.sidebarHidden.includes(key)} onCheckedChange={(visible) => updatePreferences({ sidebarHidden: visible ? preferences.sidebarHidden.filter((item) => item !== key) : [...preferences.sidebarHidden, key] })} />
      </Setting>)}
    </Section>
    <Section title="首页栏目">
      <Toggle title="显示首页问候" preference="showHomeGreeting" />
      {preferences.homePageSections.map(({ key, visible }, index) => <Setting key={key} title={homeLabels[key]} id={`home-${key}`}>
        <Button size="icon-sm" variant="ghost" aria-label={`上移${homeLabels[key]}`} disabled={index === 0} onClick={() => shiftSection(index, -1)}><ArrowUp /></Button>
        <Button size="icon-sm" variant="ghost" aria-label={`下移${homeLabels[key]}`} disabled={index === preferences.homePageSections.length - 1} onClick={() => shiftSection(index, 1)}><ArrowDown /></Button>
        <Switch id={`home-${key}`} checked={visible} onCheckedChange={(next) => updatePreferences({ homePageSections: preferences.homePageSections.map((section) => section.key === key ? { ...section, visible: next } : section) })} />
      </Setting>)}
    </Section>
    <Section title="歌单详情">
      {(Object.keys(playlistLabels) as (keyof typeof playlistLabels)[]).map((key) => <Setting key={key} title={playlistLabels[key]} id={`playlist-${key}`}>
        <Switch id={`playlist-${key}`} checked={preferences.playlistPageElements[key]} onCheckedChange={(visible) => updatePreferences({ playlistPageElements: { ...preferences.playlistPageElements, [key]: visible } })} />
      </Setting>)}
    </Section>
    <Section title="歌曲列表">
      <Toggle title="显示歌手" preference="showSongArtist" />
      <Toggle title="显示专辑" preference="showSongAlbum" />
      <Toggle title="显示时长" preference="showSongDuration" />
      <Toggle title="显示操作" preference="showSongOperations" />
      <Toggle title="显示歌曲音质" preference="showSongQuality" />
    </Section>
    <Section title="开发者模式"><DeveloperSettings /></Section>
  </>
}

function PlaybackSettings() {
  const preferences = usePreferences()
  const { volume, setVolume, reload } = usePlayer()
  return <>
    <Section title="音频">
      <Choice key={preferences.disableAiAudio ? 'filtered-quality' : 'all-quality'} title="在线歌曲音质" value={preferences.songLevel} choices={preferences.disableAiAudio ? songLevels.filter(({ value }) => !isAiEnhancedQuality(value)) : songLevels}
        onChange={(songLevel) => { updatePreferences({ songLevel }); void reload() }} />
      <Setting title="隐藏 AI 增强音质" description="隐藏 AI 增强选项，保留杜比全景声。" id="disable-ai-audio">
        <Switch id="disable-ai-audio" checked={preferences.disableAiAudio} onCheckedChange={(disableAiAudio) => {
          const downgrade = disableAiAudio && isAiEnhancedQuality(getPreferences().songLevel)
          updatePreferences({ disableAiAudio, ...(downgrade ? { songLevel: 'hires' } : {}) })
          if (downgrade) void reload()
        }} />
      </Setting>
      <Toggle title="跳过 DJ 与短视频改编" preference="skipDjTracks" description="自动跳过标题包含 DJ、抖音、慢摇等关键词的歌曲。" />
      <Toggle title="还原歌词屏蔽词" preference="uncensorMaskedProfanity" />
      <Setting title="音量" id="settings-volume">
        <Slider className="w-24 sm:w-36" value={[Math.round(volume * 100)]} onValueChange={(value) => setVolume((typeof value === 'number' ? value : value[0]) / 100)} aria-label="音量" id="settings-volume" />
        <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{Math.round(volume * 100)}%</span>
      </Setting>
      {'AudioContext' in window && <Choice title="Web Audio 延迟策略"
        description="低延迟优先响应速度，高效能优先播放稳定性。下次播放开始时应用。" value={preferences.audioLatencyHint}
        onChange={(audioLatencyHint) => updatePreferences({ audioLatencyHint })}
        choices={[{ label: '低延迟模式', value: 'interactive' }, { label: '高效能模式', value: 'playback' }]} />}
      {preferences.audioLatencyHint === 'playback' && <Setting title="音频与歌词同步补偿"
        description="正值使歌词提前，负值使歌词延后。" id="audio-delay-compensation">
        <InputGroup className="w-28">
          <InputGroupInput id="audio-delay-compensation" type="number" min={-1000} max={1000} step={10} value={preferences.audioDelayCompensation}
            onChange={(event) => { if (event.currentTarget.validity.valid) updatePreferences({ audioDelayCompensation: event.currentTarget.valueAsNumber || 0 }) }} />
          <InputGroupAddon align="inline-end"><InputGroupText>ms</InputGroupText></InputGroupAddon>
        </InputGroup>
      </Setting>}
      <Toggle title="播放试听" preference="allowTrial" description="歌曲只开放试听时，播放可用片段。" />
      <Choice title="音量平衡" value={preferences.replayGain} onChange={(replayGain) => updatePreferences({ replayGain })}
        choices={[{ label: '关闭', value: 'off' }, { label: '单曲', value: 'track' }, { label: '专辑', value: 'album' }]} />
      <Setting title="音乐渐入渐出" description="设置为 0 秒可关闭。" id="fade-seconds">
        <InputGroup className="w-24">
          <InputGroupInput id="fade-seconds" type="number" min={0} max={10} step={0.1} value={preferences.fadeSeconds}
            onChange={(event) => { if (event.currentTarget.validity.valid) updatePreferences({ fadeSeconds: event.currentTarget.valueAsNumber || 0 }) }} />
          <InputGroupAddon align="inline-end"><InputGroupText>秒</InputGroupText></InputGroupAddon>
        </InputGroup>
      </Setting>
    </Section>
    <Section title="播放控制">
      <Toggle title="记忆上次播放位置" preference="rememberPosition" />
      <Toggle title="预载下一首歌曲" preference="prefetchNext" />
      <Toggle title="显示进度条悬浮信息" preference="progressTooltipShow" />
      <Toggle title="进度条悬浮时显示歌词" preference="progressLyricShow" />
      <Toggle title="进度调节吸附最近歌词" preference="progressAdjustLyric" />
    </Section>
    <Section title="网易云播放记录">
      <Toggle title="听歌打卡" preference="scrobbleSong" description="登录后，将符合条件的网易云歌曲播放记录同步到网易云音乐。" />
      {preferences.scrobbleSong && <>
        <Setting title="打卡阈值比例" id="scrobble-ratio">
          <InputGroup className="w-24">
            <InputGroupInput id="scrobble-ratio" type="number" min={1} max={100} required value={preferences.scrobbleThresholdRatio}
              onChange={(event) => { if (event.currentTarget.validity.valid) updatePreferences({ scrobbleThresholdRatio: event.currentTarget.valueAsNumber }) }} />
            <InputGroupAddon align="inline-end"><InputGroupText>%</InputGroupText></InputGroupAddon>
          </InputGroup>
        </Setting>
        <Setting title="打卡阈值时长" id="scrobble-seconds">
          <InputGroup className="w-24">
            <InputGroupInput id="scrobble-seconds" type="number" min={10} max={1800} required value={preferences.scrobbleThresholdSeconds}
              onChange={(event) => { if (event.currentTarget.validity.valid) updatePreferences({ scrobbleThresholdSeconds: event.currentTarget.valueAsNumber }) }} />
            <InputGroupAddon align="inline-end"><InputGroupText>秒</InputGroupText></InputGroupAddon>
          </InputGroup>
        </Setting>
      </>}
    </Section>
  </>
}

const realIpSchema = z.object({
  ip: z.string().trim().pipe(z.union([z.literal(''), ipAddressSchema], { error: '请输入有效的 IPv4 或 IPv6 地址' })),
})

function NetworkSettings() {
  const preferences = usePreferences()
  const queryClient = useQueryClient()
  const form = useForm({
    defaultValues: { ip: preferences.realIP },
    validators: { onSubmit: realIpSchema },
    onSubmit: ({ value }) => {
      updatePreferences({ realIP: value.ip.trim() })
      void queryClient.invalidateQueries()
    },
  })
  return <>
    <Section title="联网设置">
      <Toggle title="使用真实 IP 地址" preference="useRealIP" description="将设定的 IP 地址用于网易云接口的地区请求参数。" />
      {preferences.useRealIP && (
        <form onSubmit={(event) => { event.preventDefault(); void form.handleSubmit() }}>
          <FieldGroup>
            <form.Field name="ip">
              {(field) => {
                const invalid = field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={invalid} data-setting-name="真实 IP 地址">
                    <FieldLabel htmlFor="real-ip">真实 IP 地址</FieldLabel>
                    <InputGroup>
                      <InputGroupInput id="real-ip" name={field.name} value={field.state.value} onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.currentTarget.value)} placeholder="留空使用随机地址" spellCheck={false} aria-invalid={invalid} aria-describedby={invalid ? 'real-ip-error' : undefined} />
                      <InputGroupAddon align="inline-end"><InputGroupButton type="submit">保存</InputGroupButton></InputGroupAddon>
                    </InputGroup>
                    {invalid && <FieldError id="real-ip-error" errors={field.state.meta.errors} />}
                  </Field>
                )
              }}
            </form.Field>
          </FieldGroup>
        </form>
      )}
      {'mediaSession' in navigator && <Toggle title="开启浏览器媒体会话" preference="mediaSessionEnabled" description="在浏览器和系统媒体控件中显示正在播放的歌曲。" />}
    </Section>
    <Section title="第三方集成"><LastfmSettings /></Section>
    <StreamingServerSettings />
  </>
}

const shortcuts = [
  ['播放 / 暂停', 'Ctrl / ⌘ + Space'], ['上一曲', 'Ctrl / ⌘ + ←'], ['下一曲', 'Ctrl / ⌘ + →'],
  ['快退 5 秒', '←'], ['快进 5 秒', '→'], ['提高音量', 'Ctrl / ⌘ + ↑'], ['降低音量', 'Ctrl / ⌘ + ↓'],
  ['打开播放界面', 'P'], ['打开播放队列', 'L'], ['关闭播放界面', 'Esc'], ['聚焦搜索框', '/'],
]

function ShortcutSettings() {
  return (
    <Card size="sm">
      <CardHeader><CardTitle role="heading" aria-level={2}>页面快捷键</CardTitle></CardHeader>
      <CardContent>
        <ItemGroup>
          {shortcuts.map(([title, key]) => (
            <Item key={title} size="sm" data-setting-name={title}>
              <ItemContent><ItemTitle>{title}</ItemTitle></ItemContent>
              <ItemActions><Kbd>{key}</Kbd></ItemActions>
            </Item>
          ))}
        </ItemGroup>
      </CardContent>
    </Card>
  )
}

function AboutSettings() {
  const links = [
    ['SPlayer-Server 参考项目', 'https://github.com/ITManCHINA/SPlayer-Server'],
    ['网易云音乐', 'https://music.163.com/'],
  ]
  return (
    <Card size="sm">
      <CardHeader><CardTitle role="heading" aria-level={2}>SPlayer Web</CardTitle></CardHeader>
      <CardContent>
        <ItemGroup className="gap-2">
          {links.map(([title, href]) => (
            <Item key={href} size="sm" variant="outline" render={<a href={href} target="_blank" rel="noopener noreferrer" />}>
              <ItemContent><ItemTitle>{title}</ItemTitle></ItemContent>
              <ItemActions><ExternalLink aria-hidden="true" /></ItemActions>
            </Item>
          ))}
        </ItemGroup>
      </CardContent>
    </Card>
  )
}

export function SettingsPage() {
  const pathname = usePathname()
  const section = pathname.split('/')[2] || 'general'
  const sections = {
    general: <GeneralSettings />,
    appearance: <AppearanceSettings />,
    playback: <PlaybackSettings />,
    lyrics: <Section title="歌词"><LyricSettings /></Section>,
    network: <NetworkSettings />,
    shortcuts: <ShortcutSettings />,
    about: <AboutSettings />,
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">设置</h1>
        <SettingsSearch />
      </header>
      <NavigationMenu aria-label="设置分类">
        <NavigationMenuList className="flex-wrap justify-start">
          {settingTabs.map(([value, label]) => (
            <NavigationMenuItem key={value}>
              <NavigationMenuLink active={section === value} render={<Link href={`/settings/${value}`} />}>
                {label}
              </NavigationMenuLink>
            </NavigationMenuItem>
          ))}
        </NavigationMenuList>
      </NavigationMenu>
      <div className="flex flex-col gap-4">
        {sections[section as keyof typeof sections] ?? sections.general}
      </div>
    </div>
  )
}
