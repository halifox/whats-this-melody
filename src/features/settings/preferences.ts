import { useSyncExternalStore } from 'react'

export type SongLevel = 'standard' | 'higher' | 'exhigh' | 'lossless' | 'hires' | 'jyeffect' | 'jymaster' | 'sky' | 'vivid' | 'dolby'
export type HomeSection = 'playlist' | 'radar' | 'artist' | 'video' | 'radio' | 'album'
export type SidebarItem = 'discover' | 'personal-fm' | 'radio-hot' | 'like' | 'cloud' | 'history' | 'user-playlists' | 'liked-playlists' | 'heartbeat'

export const songLevels: { value: SongLevel; label: string }[] = [
  { value: 'standard', label: '标准音质' }, { value: 'higher', label: '较高音质' },
  { value: 'exhigh', label: '极高音质 HQ' }, { value: 'lossless', label: '无损音质 SQ' },
  { value: 'hires', label: '高解析度无损 Hi-Res' }, { value: 'jyeffect', label: '高清臻音' },
  { value: 'jymaster', label: '超清母带' }, { value: 'sky', label: '沉浸环绕声' },
  { value: 'vivid', label: '臻音全景声' }, { value: 'dolby', label: '杜比全景声' },
]

export interface Preferences {
  theme: 'system' | 'light' | 'dark'
  accent: string
  fontFamily: string
  sidebarCollapsed: boolean
  sidebarHidden: SidebarItem[]
  menuShowCover: boolean
  playlistMode: 'online' | 'local'
  routeAnimation: 'none' | 'fade' | 'zoom' | 'slide' | 'up' | 'flow' | 'mask-left' | 'mask-top'
  showHomeGreeting: boolean
  homePageSections: { key: HomeSection; visible: boolean }[]
  playlistPageElements: { tags: boolean; creator: boolean; time: boolean; description: boolean }
  showSongAlbum: boolean
  showSongArtist: boolean
  showSongDuration: boolean
  showSongOperations: boolean
  showSongQuality: boolean
  hideBracketedContent: boolean
  showSearchHistory: boolean
  showHotSearch: boolean
  enableSearchKeyword: boolean
  searchInputBehavior: 'normal' | 'clear' | 'sync'
  excludedCommentTerms: string[]
  shareUrlFormat: 'web' | 'mobile'
  songLevel: SongLevel
  audioLatencyHint: 'interactive' | 'playback'
  audioDelayCompensation: number
  disableAiAudio: boolean
  skipDjTracks: boolean
  uncensorMaskedProfanity: boolean
  scrobbleSong: boolean
  scrobbleThresholdRatio: number
  scrobbleThresholdSeconds: number
  allowTrial: boolean
  rememberPosition: boolean
  prefetchNext: boolean
  fadeSeconds: number
  replayGain: 'off' | 'track' | 'album'
  progressTooltipShow: boolean
  progressLyricShow: boolean
  progressAdjustLyric: boolean
  barLyricShow: boolean
  showPlayerQuality: boolean
  showPlaylistCount: boolean
  countDownShow: boolean
  timeFormat: 'current-total' | 'remaining-total' | 'current-remaining'
  playerType: 'cover' | 'record' | 'fullscreen'
  playerBackgroundType: 'animation' | 'blur' | 'color' | 'none'
  playerFollowCoverColor: boolean
  dynamicCover: boolean
  useRealIP: boolean
  realIP: string
  mediaSessionEnabled: boolean
  developerMode: boolean
  customCss: string
  customJs: string
  lastfm: { enabled: boolean; apiKey: string; apiSecret: string; sessionKey: string; username: string; scrobbleEnabled: boolean; nowPlayingEnabled: boolean }
}

const homeSections: HomeSection[] = ['playlist', 'radar', 'artist', 'video', 'radio', 'album']
const defaults: Preferences = {
  theme: 'system', accent: '', fontFamily: '', sidebarCollapsed: false, sidebarHidden: [], menuShowCover: true, playlistMode: 'online',
  routeAnimation: 'slide', showHomeGreeting: true,
  homePageSections: homeSections.map((key) => ({ key, visible: true })),
  playlistPageElements: { tags: true, creator: true, time: true, description: true },
  showSongAlbum: true, showSongArtist: true, showSongDuration: true, showSongOperations: true, showSongQuality: true,
  hideBracketedContent: false, showSearchHistory: true, showHotSearch: true, enableSearchKeyword: true,
  searchInputBehavior: 'normal', excludedCommentTerms: [], shareUrlFormat: 'web',
  songLevel: 'exhigh', audioLatencyHint: 'interactive', audioDelayCompensation: 0,
  disableAiAudio: false, skipDjTracks: false, uncensorMaskedProfanity: false,
  scrobbleSong: false, scrobbleThresholdRatio: 50, scrobbleThresholdSeconds: 240, allowTrial: false, rememberPosition: true, prefetchNext: true, fadeSeconds: 0,
  replayGain: 'off', progressTooltipShow: true, progressLyricShow: true, progressAdjustLyric: false,
  barLyricShow: true, showPlayerQuality: true, showPlaylistCount: true, countDownShow: true,
  timeFormat: 'current-total', playerType: 'cover', playerBackgroundType: 'animation', playerFollowCoverColor: true, dynamicCover: false,
  useRealIP: false, realIP: '', mediaSessionEnabled: true, developerMode: false, customCss: '', customJs: '',
  lastfm: { enabled: false, apiKey: '', apiSecret: '', sessionKey: '', username: '', scrobbleEnabled: true, nowPlayingEnabled: true },
}

const storageKey = 'music.preferences'
const listeners = new Set<() => void>()

function readPreferences(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as Partial<Omit<Preferences, 'songLevel'>> & {
      songLevel?: SongLevel | 'jysurround'
      audioEngine?: unknown
    }
    delete saved.audioEngine
    const { songLevel } = saved
    return { ...defaults, ...saved, songLevel: songLevel === 'jysurround' ? 'vivid' : songLevel ?? defaults.songLevel, lastfm: { ...defaults.lastfm, ...saved.lastfm } }
  } catch {
    return defaults
  }
}

let preferences = readPreferences()

export const getPreferences = () => preferences

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function usePreferences() {
  return useSyncExternalStore(subscribe, getPreferences, () => defaults)
}

function notify() {
  listeners.forEach((listener) => listener())
}

export function updatePreferences(patch: Partial<Preferences>) {
  preferences = { ...preferences, ...patch }
  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences))
  } catch {
    // The setting remains active in memory when storage is blocked.
  }
  notify()
}

export function resetPreferences() {
  preferences = defaults
  try {
    localStorage.removeItem(storageKey)
  } catch {
    // The setting remains active in memory when storage is blocked.
  }
  notify()
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === storageKey || event.key === null) {
      preferences = readPreferences()
      notify()
    }
  })
}
