import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { z } from 'zod'
import { localJsonStorage, onLocalStorageChange } from '@/lib/local-storage'
import { preferencesStorageKey } from './preference-storage'

const songLevelSchema = z.enum(['standard', 'higher', 'exhigh', 'lossless', 'hires', 'jyeffect', 'jymaster', 'sky', 'vivid', 'dolby'])
const homeSectionSchema = z.enum(['playlist', 'radar', 'artist', 'video', 'radio', 'album'])
const sidebarItemSchema = z.enum(['discover', 'personal-fm', 'radio-hot', 'like', 'cloud', 'history', 'user-playlists', 'liked-playlists', 'heartbeat'])

export type SongLevel = z.infer<typeof songLevelSchema>
export type HomeSection = z.infer<typeof homeSectionSchema>
export type SidebarItem = z.infer<typeof sidebarItemSchema>

export const songLevels: { value: SongLevel; label: string }[] = [
  { value: 'standard', label: '标准音质' }, { value: 'higher', label: '较高音质' },
  { value: 'exhigh', label: '极高音质 HQ' }, { value: 'lossless', label: '无损音质 SQ' },
  { value: 'hires', label: '高解析度无损 Hi-Res' }, { value: 'jyeffect', label: '高清臻音' },
  { value: 'jymaster', label: '超清母带' }, { value: 'sky', label: '沉浸环绕声' },
  { value: 'vivid', label: '臻音全景声' }, { value: 'dolby', label: '杜比全景声' },
]

const preferenceObject = z.looseObject({}).catch({})

export const coverSections = {
  home: '为我推荐', playlist: '歌单广场', toplist: '排行榜', artist: '歌手', new: '最新音乐',
  personalFM: '私人漫游', player: '播放器', list: '歌单详情 / 歌曲列表', artistDetail: '歌手详情',
  radio: '播客电台', album: '专辑', like: '我的收藏', video: '视频', videoDetail: '视频详情',
} as const

export type CoverSection = keyof typeof coverSections
const coverSection = z.enum(Object.keys(coverSections) as CoverSection[])

const preferencesSchema = z.object({
  hiddenCovers: z.array(coverSection).catch([]),
  themeAccent: z.string().regex(/^#[a-f\d]{6}$/i).catch('#2fb26c'),
  themeAccentMode: z.enum(['default', 'custom', 'cover']).catch('default'),
  themeVariant: z.enum(['primary', 'secondary', 'tertiary', 'neutral', 'neutralVariant', 'error']).catch('primary'),
  themeGlobalColor: z.boolean().catch(false),
  backgroundEnabled: z.boolean().catch(false),
  backgroundScale: z.number().min(100).max(200).catch(100),
  backgroundMask: z.number().min(30).max(95).catch(65),
  backgroundBlur: z.number().min(0).max(20).catch(0),
  theme: z.enum(['system', 'light', 'dark']).catch('system'),
  fontFamily: z.string().catch(''),
  sidebarCollapsed: z.boolean().catch(false),
  sidebarHidden: z.array(sidebarItemSchema).catch([]),
  menuShowCover: z.boolean().catch(true),
  playlistMode: z.enum(['online', 'local']).catch('online'),
  routeAnimation: z.enum(['none', 'fade', 'zoom', 'slide', 'up', 'flow', 'mask-left', 'mask-top']).catch('none'),
  showHomeGreeting: z.boolean().catch(true),
  homePageSectionsVersion: z.number().int().catch(0),
  homePageSections: z.array(z.object({ key: homeSectionSchema, visible: z.boolean() }))
    .catch(() => homeSectionSchema.options.map((key) => ({ key, visible: true }))),
  playlistPageElements: preferenceObject.pipe(z.object({
    tags: z.boolean().catch(true), creator: z.boolean().catch(true),
    time: z.boolean().catch(true), description: z.boolean().catch(true),
  })),
  showSongAlbum: z.boolean().catch(true),
  showSongArtist: z.boolean().catch(true),
  showSongDuration: z.boolean().catch(true),
  showSongOperations: z.boolean().catch(true),
  showSongQuality: z.boolean().catch(true),
  hideBracketedContent: z.boolean().catch(false),
  showSearchHistory: z.boolean().catch(true),
  showHotSearch: z.boolean().catch(true),
  enableSearchKeyword: z.boolean().catch(true),
  searchInputBehavior: z.enum(['normal', 'clear', 'sync']).catch('normal'),
  excludedCommentTerms: z.array(z.string()).catch([]),
  shareUrlFormat: z.enum(['web', 'mobile']).catch('web'),
  songLevel: z.preprocess((value) => value === 'jysurround' ? 'vivid' : value, songLevelSchema.catch('exhigh')),
  audioEngine: z.enum(['browser', 'ffmpeg']).catch('browser'),
  audioLatencyHint: z.enum(['interactive', 'playback']).catch('interactive'),
  audioDelayCompensation: z.number().catch(0),
  disableAiAudio: z.boolean().catch(false),
  skipDjTracks: z.boolean().catch(false),
  uncensorMaskedProfanity: z.boolean().catch(false),
  scrobbleSong: z.boolean().catch(false),
  scrobbleThresholdRatio: z.number().catch(50),
  scrobbleThresholdSeconds: z.number().catch(240),
  allowTrial: z.boolean().catch(false),
  rememberPosition: z.boolean().catch(true),
  prefetchNext: z.boolean().catch(true),
  fadeSeconds: z.number().catch(0),
  replayGain: z.enum(['off', 'track', 'album']).catch('off'),
  progressTooltipShow: z.boolean().catch(true),
  progressLyricShow: z.boolean().catch(true),
  progressAdjustLyric: z.boolean().catch(false),
  barLyricShow: z.boolean().catch(true),
  showPlayerQuality: z.boolean().catch(true),
  showPlaylistCount: z.boolean().catch(true),
  countDownShow: z.boolean().catch(true),
  timeFormat: z.enum(['current-total', 'remaining-total', 'current-remaining']).catch('current-total'),
  playerType: z.enum(['cover', 'record', 'fullscreen']).catch('cover'),
  playerBackgroundType: z.enum(['animation', 'blur', 'color', 'none']).catch('none'),
  dynamicCover: z.boolean().catch(false),
  useRealIP: z.boolean().catch(false),
  realIP: z.string().catch(''),
  mediaSessionEnabled: z.boolean().catch(true),
  developerMode: z.boolean().catch(false),
  customCss: z.string().catch(''),
  customJs: z.string().catch(''),
  lastfm: preferenceObject.pipe(z.object({
    enabled: z.boolean().catch(false), apiKey: z.string().catch(''), apiSecret: z.string().catch(''),
    sessionKey: z.string().catch(''), username: z.string().catch(''),
    scrobbleEnabled: z.boolean().catch(true), nowPlayingEnabled: z.boolean().catch(true),
  })),
})

export type Preferences = z.infer<typeof preferencesSchema>

const defaults = preferencesSchema.parse({ homePageSectionsVersion: 1 })
export const usePreferences = create<Preferences>()(persist(() => defaults, {
  name: preferencesStorageKey,
  storage: localJsonStorage(),
  merge: (saved) => {
    const preferences = preferencesSchema.safeParse(saved).data
    if (!preferences) return defaults
    const sections = preferences.homePageSections
    // Older releases persisted all preferences, including untouched section defaults.
    const usesLegacyDefaults = !preferences.homePageSectionsVersion &&
      sections.length === homeSectionSchema.options.length &&
      homeSectionSchema.options.every((key, index) =>
        sections[index].key === key && sections[index].visible === (key === 'playlist' || key === 'radar'),
      )
    return {
      ...preferences,
      homePageSectionsVersion: 1,
      homePageSections: usesLegacyDefaults ? defaults.homePageSections : sections,
    }
  },
}))

export function useCoverVisible(section: CoverSection) {
  return usePreferences((preferences) => !preferences.hiddenCovers.includes(section))
}

export const getPreferences = usePreferences.getState

export function updatePreferences(patch: Partial<Preferences>) {
  usePreferences.setState(patch)
}

export function resetPreferences() {
  usePreferences.setState(defaults, true)
  usePreferences.persist.clearStorage()
}

onLocalStorageChange(preferencesStorageKey, usePreferences.persist.rehydrate)
