'use client'

import { pageTitles } from "@/lib/page-titles"
import { PageHeader } from "@/features/shell/page-header"
import { useForm } from '@tanstack/react-form'
import { z } from 'zod'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, RotateCcw, Trash2 } from 'lucide-react'
import { Children, cloneElement, isValidElement, useId, useState } from 'react'
import type { ReactNode } from 'react'
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogMedia, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupText } from '@/components/ui/input-group'
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from '@/components/ui/item'
import { Kbd } from '@/components/ui/kbd'
import { CatalogNavigation } from '@/features/shell/catalog-navigation'
import { Input } from '@/components/ui/input'
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldSet, FieldTitle } from '@/components/ui/field'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { CommentFilterEditor } from '@/features/media/comments/comment-filter-editor'
import { SongActionPreferences, SongTagPreferences, useSongActionPreferences } from '@/features/song-actions/song-action-preferences'
import { useLibrary } from '@/features/library/library-context'
import { LyricSettings } from '@/features/lyrics/lyric-settings'
import { resetLyricPreferences } from '@/features/lyrics/lyric-preferences'
import { PlayerAppearanceSettings } from '@/features/now-playing/player-appearance'
import { resetPlayerAppearance } from '@/features/now-playing/player-appearance-preferences'
import { usePlayer } from '@/features/player/player-context'
import { StreamingServerSettings } from '@/features/streaming/server-settings'
import { ipAddressSchema } from '@/features/netease/protocol/ip-address'
import { isAiEnhancedQuality } from '@/features/netease/quality'
import { isQqPath, settingsRoot } from '@/lib/music-platform'
import { AudioEngineSettings } from './audio-engine-settings'
import { backgroundFileError, useBackgroundMedia, writeBackgroundMedia } from './background-media'
import { clearSettingsData } from './clear-data'
import { toast } from '@/components/ui/toast'
import { AboutSettings } from './about-settings'
import { DeveloperSettings } from './custom-code'
import { LastfmSettings } from '@/features/lastfm/lastfm-settings'
import { coverSections, getPreferences, resetPreferences, songLevels, updatePreferences, usePreferences } from './preferences'
import type { CoverSection, HomeSection, Preferences, SidebarItem } from './preferences'

import { SettingsSearch } from './settings-search'
import { settingTabs, settingFields, settingTitle, type SettingsSection } from './settings-tabs'

type BooleanPreference = { [K in keyof Preferences]: Preferences[K] extends boolean ? K : never }[keyof Preferences]
const sidebarItems: [SidebarItem, string][] = [
  ['discover', pageTitles.discover], ['personal-fm', pageTitles.personalFm], ['radio-hot', pageTitles.radio], ['like', pageTitles.collection],
  ['cloud', pageTitles.cloud], ['history', pageTitles.history], ['user-playlists', '创建的歌单'], ['liked-playlists', '收藏的歌单'], ['heartbeat', '心动模式'],
]
const homeLabels: Record<HomeSection, string> = { playlist: '专属歌单', radar: '雷达歌单', artist: '歌手推荐', video: '推荐 MV', radio: '推荐播客', album: '新碟上架' }
const playlistLabels: Record<keyof Preferences['playlistPageElements'], string> = { tags: '标签', creator: '创建者 / 艺术家', time: '创建 / 更新时间', description: '描述' }

function Section({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId()
  return (
    <Card size="sm">
      <CardHeader><CardTitle><h2 id={headingId}>{title}</h2></CardTitle></CardHeader>
      <CardContent>
        <FieldSet aria-labelledby={headingId}>
          <FieldGroup>{children}</FieldGroup>
        </FieldSet>
      </CardContent>
    </Card>
  )
}

function Setting({ title, description, children, id, disabled, orientation = "horizontal" }: { title: string; description?: string; children: ReactNode; id?: string; disabled?: boolean; orientation?: "horizontal" | "responsive" }) {
  const generatedId = useId()
  const labelId = `${generatedId}-label`
  const descriptionId = description ? `${generatedId}-description` : undefined
  // Propagate descriptions through composite controls such as InputGroup, down to the actual input.
  function describe(node: ReactNode): ReactNode {
    return Children.map(node, (child) => {
      if (!isValidElement<Record<string, unknown>>(child)) return child
      const props = child.props
      const control = child.type === Input || child.type === InputGroupInput || child.type === Switch || child.type === SelectTrigger || child.type === ToggleGroup || child.type === Slider
      return cloneElement(child, {
        ...(control ? { 'aria-describedby': descriptionId, ...(child.type === Slider || child.type === ToggleGroup ? { 'aria-labelledby': labelId } : {}) } : {}),
        ...(props.children ? { children: describe(props.children as ReactNode) } : {}),
      })
    })
  }
  return <Field orientation={orientation} data-setting-name={title} data-setting-id={settingFields.find((field) => field.title === title)?.id} data-disabled={disabled}>
    <FieldContent className="min-w-0">
      {id ? <FieldLabel id={labelId} htmlFor={id}>{title}</FieldLabel> : <FieldTitle id={labelId}>{title}</FieldTitle>}
      {description && <FieldDescription id={descriptionId}>{description}</FieldDescription>}
    </FieldContent>
    <div className="flex min-w-0 flex-wrap items-center gap-2">{describe(children)}</div>
  </Field>
}

function Toggle({ title, preference, description }: { title: string; preference: BooleanPreference; description?: string }) {
  const checked = usePreferences()[preference]
  const id = useId()
  return <Setting title={title} description={description} id={id}><Switch id={id} checked={checked} onCheckedChange={(value) => updatePreferences({ [preference]: value })} /></Setting>
}

function Choice<T extends string>({ title, description, value, choices, onChange, control }: { title: string; description?: string; value: T; choices: readonly { value: T; label: string }[]; onChange: (value: T) => void; control?: "select" }) {
  const id = useId()
  if (control !== "select" && choices.length >= 2 && choices.length <= 7) return <Setting title={title} description={description} orientation="responsive">
    <ToggleGroup id={id} aria-label={title} variant="outline" size="sm" className="max-w-full flex-wrap" value={[value]}
      onValueChange={(values) => { if (values[0]) onChange(values[0] as T) }}>
      {choices.map(({ value, label }) => <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>)}
    </ToggleGroup>
  </Setting>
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
      <AlertDialogFooter><AlertDialogCancel>取消</AlertDialogCancel><AlertDialogAction variant={destructive ? 'destructive' : 'default'} onClick={() => { setOpen(false); action() }}>{children}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
}

async function resetSettings() {
  const reload = Boolean(getPreferences().developerMode && getPreferences().customJs)
  await writeBackgroundMedia(null).catch(() => toast.add({ title: '无法移除背景文件', type: 'error' }))
  resetPreferences()
  resetLyricPreferences()
  resetPlayerAppearance()
  useSongActionPreferences.setState(useSongActionPreferences.getInitialState(), true)
  useSongActionPreferences.persist.clearStorage()
  if (reload) window.location.reload()
}

function GeneralSettings() {
  const preferences = usePreferences()
  const { suspendPersistence } = usePlayer()
  const qq = isQqPath(usePathname())
  return <>
    {qq && <Section title="账号">
      <Setting title="企鹅账号" description="查看会员状态、续期登录凭证和设置默认音质。">
        <Link href="/qq/account" className={buttonVariants({ size: "sm", variant: "outline" })}>管理企鹅账号</Link>
      </Setting>
    </Section>}
    <Section title={settingTitle('general-search')}>
      <Toggle title={settingTitle('general-search-history')} preference="showSearchHistory" />
      <Toggle title={settingTitle('general-hot-search')} preference="showHotSearch" />
      <Toggle title={settingTitle('general-keyword-suggestions')} preference="enableSearchKeyword" />
      <Choice title={settingTitle('general-search-behavior')} value={preferences.searchInputBehavior} onChange={(searchInputBehavior) => updatePreferences({ searchInputBehavior })}
        choices={[{ label: '保留搜索词', value: 'normal' }, { label: '失焦后清空', value: 'clear' }, { label: '同步搜索词', value: 'sync' }]} />
    </Section>
    <Section title="内容">
      <Toggle title={settingTitle('general-hide-brackets')} preference="hideBracketedContent" />
      <Choice title={settingTitle('general-share-format')} value={preferences.shareUrlFormat} onChange={(shareUrlFormat) => updatePreferences({ shareUrlFormat })}
        choices={[{ label: '网页版', value: 'web' }, { label: '移动版', value: 'mobile' }]} />
      <CommentFilterEditor settingName={settingTitle('general-comment-rules')} />
    </Section>
    <Section title="重置">
      <Setting title={settingTitle('general-reset-settings')} description="恢复界面和播放偏好默认值。">
        <Confirm title={settingTitle('general-reset-settings')} description="保存的偏好将恢复为默认值。" action={() => { void resetSettings() }}>重置设置</Confirm>
      </Setting>
      <Setting title={settingTitle('general-clear-data')} description="清除当前浏览器保存的账号、设置和历史记录。">
        <Confirm destructive title={settingTitle('general-clear-data')} description="此操作会删除当前站点保存在浏览器中的数据并重新加载页面。" action={() => { suspendPersistence(); void clearSettingsData() }}>清除数据</Confirm>
      </Setting>
    </Section>
  </>
}

function ThemeColorSettings() {
  const { themeAccentMode, themeAccent, themeVariant } = usePreferences()
  return <>
    <Choice title={settingTitle('appearance-theme-accent')} value={themeAccentMode} onChange={(themeAccentMode) => updatePreferences({ themeAccentMode })}
      choices={[{ label: '默认', value: 'default' }, { label: '自定义', value: 'custom' }, { label: '动态取色', value: 'cover' }]} />
    {themeAccentMode === 'custom' && <Setting title={settingTitle('appearance-theme-color')} id="theme-color">
      <Input id="theme-color" type="color" className="w-16" value={themeAccent} onChange={(event) => updatePreferences({ themeAccent: event.currentTarget.value })} />
    </Setting>}
    {themeAccentMode !== 'default' && <>
      <Choice control="select" title={settingTitle('appearance-theme-variant')} value={themeVariant} onChange={(themeVariant) => updatePreferences({ themeVariant })}
        choices={[{ label: '主色', value: 'primary' }, { label: '次色', value: 'secondary' }, { label: '第三色', value: 'tertiary' },
          { label: '中性色', value: 'neutral' }, { label: '中性变体', value: 'neutralVariant' }, { label: '错误色', value: 'error' }]} />
      <Toggle title={settingTitle('appearance-theme-global-color')} preference="themeGlobalColor" description="将主题色应用到背景、卡片和导航。" />
    </>}
  </>
}

const backgroundSliders = [
  { key: 'backgroundScale', setting: 'appearance-background-zoom', min: 100, max: 200, step: 5, unit: '%' },
  { key: 'backgroundMask', setting: 'appearance-background-mask', min: 30, max: 95, step: 5, unit: '%' },
  { key: 'backgroundBlur', setting: 'appearance-background-blur', min: 0, max: 20, step: 1, unit: 'px' },
] as const

function BackgroundSettings() {
  const preferences = usePreferences()
  const file = useBackgroundMedia((state) => state.file)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function save(file: File | null) {
    setSaving(true)
    setError(undefined)
    try {
      await writeBackgroundMedia(file)
      updatePreferences({ backgroundEnabled: Boolean(file) })
    } catch {
      setError('无法保存背景。请检查浏览器存储空间后重试。')
    } finally {
      setSaving(false)
    }
  }

  return <>
    <Setting title={settingTitle('appearance-background-file')} id="music-background-file" orientation="responsive" description="支持图片或视频，最大 50 MB。文件仅保存在当前浏览器。">
      <Input id="music-background-file" type="file" accept="image/*,video/*" disabled={saving} aria-invalid={Boolean(error)}
        aria-errormessage={error ? 'music-background-error' : undefined} className="max-w-65" onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (!file) return
          const error = backgroundFileError(file)
          if (error) setError(error)
          else void save(file)
        }} />
      {file && <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => void save(null)}>移除背景</Button>}
    </Setting>
    {error && <FieldError id="music-background-error">{error}</FieldError>}
    {file && <>
      <FieldDescription className="wrap-anywhere">{file.name}</FieldDescription>
      <Toggle title={settingTitle('appearance-background-enabled')} preference="backgroundEnabled" />
      {backgroundSliders.map(({ key, setting, min, max, step, unit }) => <Setting key={key} title={settingTitle(setting)}>
        <Slider className="w-24 sm:w-36" min={min} max={max} step={step} value={[preferences[key]]}
          onValueChange={(value) => updatePreferences({ [key]: typeof value === 'number' ? value : value[0] })} />
        <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">{preferences[key]}{unit}</span>
      </Setting>)}
    </>}
  </>
}

function CoverSettings() {
  const hiddenCovers = usePreferences((state) => state.hiddenCovers)
  const entries = Object.entries(coverSections) as [CoverSection, string][]
  const allHidden = entries.every(([key]) => hiddenCovers.includes(key))
  return <Section title={settingTitle('appearance-cover-visibility')}>
    {entries.map(([key, label]) => <Setting key={key} title={`${label}封面`} id={`cover-${key}`}>
      <Switch id={`cover-${key}`} checked={!hiddenCovers.includes(key)} onCheckedChange={(visible) => {
        const hidden = getPreferences().hiddenCovers
        updatePreferences({ hiddenCovers: visible ? hidden.filter((section) => section !== key) : [...hidden, key] })
      }} />
    </Setting>)}
    <Button size="sm" variant="outline" className="self-start" onClick={() => updatePreferences({ hiddenCovers: allHidden ? [] : entries.map(([key]) => key) })}>{allHidden ? '显示全部封面' : '隐藏全部封面'}</Button>
  </Section>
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
      <Choice title={settingTitle('appearance-theme')} value={preferences.theme} onChange={(theme) => updatePreferences({ theme })}
        choices={[{ label: '跟随系统', value: 'system' }, { label: '浅色', value: 'light' }, { label: '深色', value: 'dark' }]} />
      <ThemeColorSettings />
      <Setting title={settingTitle('appearance-font')} description="输入系统已安装的字体名称，留空使用默认字体。" id="theme-font">
        <Input id="theme-font" className="w-32 sm:w-48" placeholder="默认字体" value={preferences.fontFamily} onChange={(event) => updatePreferences({ fontFamily: event.currentTarget.value })} />
      </Setting>
      <Choice title={settingTitle('appearance-route-animation')} value={preferences.routeAnimation} onChange={(routeAnimation) => updatePreferences({ routeAnimation })}
        choices={[{ label: '无动画', value: 'none' }, { label: '淡入淡出', value: 'fade' }, { label: '缩放', value: 'zoom' }, { label: '滑动', value: 'slide' }, { label: '上浮', value: 'up' }, { label: '流体', value: 'flow' }, { label: '左右遮罩', value: 'mask-left' }, { label: '上下遮罩', value: 'mask-top' }]} />
    </Section>
    <Section title={settingTitle('appearance-custom-background')}><BackgroundSettings /></Section>
    <Section title="播放器外观">
      <Choice title={settingTitle('appearance-player-style')} value={preferences.playerType} onChange={(playerType) => updatePreferences({ playerType })}
        choices={[{ label: '封面模式', value: 'cover' }, { label: '唱片模式', value: 'record' }, { label: '全屏封面', value: 'fullscreen' }]} />
      <Choice title={settingTitle('appearance-player-background')} value={preferences.playerBackgroundType} onChange={(playerBackgroundType) => updatePreferences({ playerBackgroundType })}
        choices={[{ label: '流体效果', value: 'animation' }, { label: '封面模糊', value: 'blur' }, { label: '封面主色', value: 'color' }, { label: '无背景', value: 'none' }]} />
      <PlayerAppearanceSettings />
      <Setting title={settingTitle('appearance-dynamic-cover')} description={canManageLibrary ? '为支持的歌曲在封面模式显示动态封面。' : '请先正常登录'} id="dynamic-cover" disabled={!canManageLibrary}>
        <Switch id="dynamic-cover" title={canManageLibrary ? undefined : '请先正常登录'} disabled={!canManageLibrary} checked={canManageLibrary && preferences.dynamicCover}
          onCheckedChange={(dynamicCover) => updatePreferences({ dynamicCover })} />
      </Setting>
      <Toggle title={settingTitle('appearance-playlist-count')} preference="showPlaylistCount" />
      <Toggle title={settingTitle('appearance-quality-button')} preference="showPlayerQuality" />
      <Toggle title={settingTitle('appearance-intro-countdown')} preference="countDownShow" />
      <Choice title={settingTitle('appearance-time-format')} value={preferences.timeFormat} onChange={(timeFormat) => updatePreferences({ timeFormat })}
        choices={[{ label: '播放 / 总时长', value: 'current-total' }, { label: '剩余 / 总时长', value: 'remaining-total' }, { label: '播放 / 剩余', value: 'current-remaining' }]} />
    </Section>
    <Section title={settingTitle('appearance-sidebar')}>
      <Toggle title={settingTitle('appearance-playlist-covers')} preference="menuShowCover" />
      {sidebarItems.map(([key, label]) => <Setting key={key} title={label} id={`sidebar-${key}`}>
        <Switch id={`sidebar-${key}`} checked={!preferences.sidebarHidden.includes(key)} onCheckedChange={(visible) => updatePreferences({ sidebarHidden: visible ? preferences.sidebarHidden.filter((item) => item !== key) : [...preferences.sidebarHidden, key] })} />
      </Setting>)}
    </Section>
    <Section title={settingTitle('appearance-home-sections')}>
      <Toggle title={settingTitle('appearance-home-greeting')} preference="showHomeGreeting" />
      {preferences.homePageSections.map(({ key, visible }, index) => <Setting key={key} title={homeLabels[key]} id={`home-${key}`}>
        <Button size="icon-sm" variant="ghost" aria-label={`上移${homeLabels[key]}`} disabled={index === 0} onClick={() => shiftSection(index, -1)}><ArrowUp /></Button>
        <Button size="icon-sm" variant="ghost" aria-label={`下移${homeLabels[key]}`} disabled={index === preferences.homePageSections.length - 1} onClick={() => shiftSection(index, 1)}><ArrowDown /></Button>
        <Switch id={`home-${key}`} checked={visible} onCheckedChange={(next) => updatePreferences({ homePageSections: preferences.homePageSections.map((section) => section.key === key ? { ...section, visible: next } : section) })} />
      </Setting>)}
    </Section>
    <Section title={settingTitle('appearance-playlist-details')}>
      {(Object.keys(playlistLabels) as (keyof typeof playlistLabels)[]).map((key) => <Setting key={key} title={playlistLabels[key]} id={`playlist-${key}`}>
        <Switch id={`playlist-${key}`} checked={preferences.playlistPageElements[key]} onCheckedChange={(visible) => updatePreferences({ playlistPageElements: { ...preferences.playlistPageElements, [key]: visible } })} />
      </Setting>)}
    </Section>
    <CoverSettings />
    <Section title="歌曲列表">
      <SongTagPreferences />
      <Toggle title={settingTitle('appearance-song-artist')} preference="showSongArtist" />
      <Toggle title={settingTitle('appearance-song-album')} preference="showSongAlbum" />
      <Toggle title={settingTitle('appearance-song-duration')} preference="showSongDuration" />
      <Toggle title={settingTitle('appearance-song-actions')} preference="showSongOperations" />
      <Toggle title={settingTitle('appearance-song-quality')} preference="showSongQuality" />
    </Section>
    <Section title={settingTitle('appearance-context-menu')}><SongActionPreferences /></Section>
    <Section title={settingTitle('appearance-developer-mode')}><DeveloperSettings /></Section>
  </>
}

function PlaybackSettings() {
  const preferences = usePreferences()
  const { volume, setVolume, reload } = usePlayer()
  return <>
    <Section title="音频">
      <AudioEngineSettings />
      <Choice control="select" key={preferences.disableAiAudio ? 'filtered-quality' : 'all-quality'} title={settingTitle('playback-song-quality')} value={preferences.songLevel} choices={preferences.disableAiAudio ? songLevels.filter(({ value }) => !isAiEnhancedQuality(value)) : songLevels}
        onChange={(songLevel) => { updatePreferences({ songLevel }); void reload() }} />
      <Setting title={settingTitle('playback-hide-ai')} description="隐藏 AI 增强选项，保留杜比全景声。" id="disable-ai-audio">
        <Switch id="disable-ai-audio" checked={preferences.disableAiAudio} onCheckedChange={(disableAiAudio) => {
          const downgrade = disableAiAudio && isAiEnhancedQuality(getPreferences().songLevel)
          updatePreferences({ disableAiAudio, ...(downgrade ? { songLevel: 'hires' } : {}) })
          if (downgrade) void reload()
        }} />
      </Setting>
      <Toggle title={settingTitle('playback-skip-dj')} preference="skipDjTracks" description="自动跳过标题包含 DJ、抖音、慢摇等关键词的歌曲。" />
      <Toggle title={settingTitle('playback-uncensor-lyrics')} preference="uncensorMaskedProfanity" />
      <Setting title={settingTitle('playback-volume')} id="settings-volume">
        <Slider className="w-24 sm:w-36" value={[Math.round(volume * 100)]} onValueChange={(value) => setVolume((typeof value === 'number' ? value : value[0]) / 100)} aria-label="音量" id="settings-volume" />
        <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{Math.round(volume * 100)}%</span>
      </Setting>
      {'AudioContext' in window && <Choice title={settingTitle('playback-audio-latency')}
        description="低延迟优先响应速度，高效能优先播放稳定性。下次播放开始时应用。" value={preferences.audioLatencyHint}
        onChange={(audioLatencyHint) => updatePreferences({ audioLatencyHint })}
        choices={[{ label: '低延迟模式', value: 'interactive' }, { label: '高效能模式', value: 'playback' }]} />}
      {preferences.audioLatencyHint === 'playback' && <Setting title={settingTitle('playback-lyric-compensation')}
        description="正值使歌词提前，负值使歌词延后。" id="audio-delay-compensation">
        <InputGroup className="w-28">
          <InputGroupInput id="audio-delay-compensation" type="number" min={-1000} max={1000} step={10} value={preferences.audioDelayCompensation}
            onChange={(event) => { if (event.currentTarget.validity.valid) updatePreferences({ audioDelayCompensation: event.currentTarget.valueAsNumber || 0 }) }} />
          <InputGroupAddon align="inline-end"><InputGroupText>ms</InputGroupText></InputGroupAddon>
        </InputGroup>
      </Setting>}
      <Toggle title={settingTitle('playback-trial')} preference="allowTrial" description="歌曲只开放试听时，播放可用片段。" />
      <Choice title={settingTitle('playback-replay-gain')} value={preferences.replayGain} onChange={(replayGain) => updatePreferences({ replayGain })}
        choices={[{ label: '关闭', value: 'off' }, { label: '单曲', value: 'track' }, { label: '专辑', value: 'album' }]} />
      <Setting title={settingTitle('playback-fade')} description="设置为 0 秒可关闭。" id="fade-seconds">
        <InputGroup className="w-24">
          <InputGroupInput id="fade-seconds" type="number" min={0} max={10} step={0.1} value={preferences.fadeSeconds}
            onChange={(event) => { if (event.currentTarget.validity.valid) updatePreferences({ fadeSeconds: event.currentTarget.valueAsNumber || 0 }) }} />
          <InputGroupAddon align="inline-end"><InputGroupText>秒</InputGroupText></InputGroupAddon>
        </InputGroup>
      </Setting>
    </Section>
    <Section title="播放控制">
      <Toggle title={settingTitle('playback-remember-position')} preference="rememberPosition" />
      <Toggle title={settingTitle('playback-prefetch')} preference="prefetchNext" />
      <Toggle title={settingTitle('playback-progress-tooltip')} preference="progressTooltipShow" />
      <Toggle title={settingTitle('playback-progress-lyrics')} preference="progressLyricShow" />
      <Toggle title={settingTitle('playback-snap-lyrics')} preference="progressAdjustLyric" />
    </Section>
    <Section title="网易云播放记录">
      <Toggle title={settingTitle('playback-scrobble')} preference="scrobbleSong" description="登录后，将符合条件的网易云歌曲播放记录同步到网易云音乐。" />
      {preferences.scrobbleSong && <>
        <Setting title={settingTitle('playback-scrobble-ratio')} id="scrobble-ratio">
          <InputGroup className="w-24">
            <InputGroupInput id="scrobble-ratio" type="number" min={1} max={100} required value={preferences.scrobbleThresholdRatio}
              onChange={(event) => { if (event.currentTarget.validity.valid) updatePreferences({ scrobbleThresholdRatio: event.currentTarget.valueAsNumber }) }} />
            <InputGroupAddon align="inline-end"><InputGroupText>%</InputGroupText></InputGroupAddon>
          </InputGroup>
        </Setting>
        <Setting title={settingTitle('playback-scrobble-seconds')} id="scrobble-seconds">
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
      <Toggle title={settingTitle('network-use-real-ip')} preference="useRealIP" description="将设定的 IP 地址用于网易云接口的地区请求参数。" />
      {preferences.useRealIP && (
        <form onSubmit={(event) => { event.preventDefault(); void form.handleSubmit() }}>
          <FieldGroup>
            <form.Field name="ip">
              {(field) => {
                const invalid = field.state.meta.isTouched && !field.state.meta.isValid
                return (
                  <Field data-invalid={invalid} data-setting-name={settingTitle('network-real-ip')}>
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
      {'mediaSession' in navigator && <Toggle title={settingTitle('network-media-session')} preference="mediaSessionEnabled" description="在浏览器和系统媒体控件中显示正在播放的歌曲。" />}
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
      <CardHeader><CardTitle id="settings-shortcuts-title" role="heading" aria-level={2}>页面快捷键</CardTitle></CardHeader>
      <CardContent>
        <ItemGroup aria-labelledby="settings-shortcuts-title">
          {shortcuts.map(([title, key]) => (
            <Item key={title} role="listitem" size="sm" data-setting-name={title}>
              <ItemContent><ItemTitle>{title}</ItemTitle></ItemContent>
              <ItemActions><Kbd>{key}</Kbd></ItemActions>
            </Item>
          ))}
        </ItemGroup>
      </CardContent>
    </Card>
  )
}

const navigationTabs = Object.fromEntries(settingTabs)

export function SettingsPage({ section = 'general' }: { section?: SettingsSection }) {
  const root = settingsRoot(usePathname())
  const focus = useSearchParams().get('focus')
  const focusTitle = settingFields.find((field) => field.id === focus)?.title ?? focus ?? undefined
  const sections: Record<SettingsSection, ReactNode> = {
    general: <GeneralSettings />,
    appearance: <AppearanceSettings />,
    playback: <PlaybackSettings />,
    lyrics: <Section title="歌词"><LyricSettings focus={focusTitle} /></Section>,
    network: <NetworkSettings />,
    shortcuts: <ShortcutSettings />,
    about: <AboutSettings />,
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-3">
        <PageHeader title={pageTitles.settings} actions={<SettingsSearch settingsPath={root} />} />
        <CatalogNavigation root={root} tabs={navigationTabs} active={section} label="设置分类" />
        <Separator />
      </div>
      <div className="flex flex-col gap-4">
        {sections[section]}
      </div>
    </div>
  )
}
