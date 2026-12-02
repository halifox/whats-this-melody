import type { ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { prepareAudioURL } from '@/features/audio-codec/ffmpeg'
import { AlbumPage, ArtistPage, DiscoverPage, HomePage, PlaylistPage, SearchPage, SongWikiPage } from '@/features/catalog/catalog-pages'
import { CloudPage, DailySongsPage, LibraryPage, LikedSongsPage } from '@/features/library/library-pages'
import { LibraryProvider } from '@/features/library/library-provider'
import { CommentPage, PersonalFmPage, PersonalFmProvider, RadioHotPage, RadioPage, RadioTypePage, VideoPage } from '@/features/media'
import { PlaybackHistory } from '@/features/now-playing'
import { PlayerProvider } from '@/features/player/player-context'
import type { PlayerTrack } from '@/features/player/player-context'
import { LastfmPlayback } from '@/features/settings/lastfm-playback'
import { getPreferences, usePreferences } from '@/features/settings/preferences'
import { SettingsPage } from '@/features/settings/settings-page'
import { AppShell } from '@/features/shell/app-shell'
import { BrowserEffects } from '@/features/shell/browser-effects'
import { SleepTimer } from '@/features/shell/sleep-timer'
import { resolveStreamingUrl, StreamingLibrary, StreamingPlaylist } from '@/features/streaming'
import { resolveNeteaseUrl } from '@/lib/netease'

async function resolveTrack(track: PlayerTrack, options?: { signal?: AbortSignal }) {
  if (track.source === 'streaming') {
    const url = resolveStreamingUrl(track)
    if (!url) throw new Error('流媒体服务器当前不可用')
    return url
  }
  if (track.url) return track.url
  const { songLevel, allowTrial } = getPreferences()
  return resolveNeteaseUrl(track, { level: songLevel, allowTrial, signal: options?.signal })
}

function PreserveQuery({ to }: { to: string }) {
  const location = useLocation()
  return <Navigate replace to={`${to}${location.search}`} />
}

function RequireQuery({ names, children }: { names: string[]; children: ReactNode }) {
  const [query] = useSearchParams()
  return names.every((name) => query.get(name)?.trim()) ? children : <Navigate replace to="/403" />
}

function ErrorPage({ status }: { status: 403 | 404 | 500 }) {
  const titles = { 403: '无法打开此页面', 404: '找不到此页面', 500: '页面加载失败' }
  return <div className="mx-auto flex min-h-[55dvh] max-w-xl flex-col items-center justify-center gap-4 p-8 text-center">
    <span className="text-sm font-semibold text-muted-foreground tabular-nums">{status}</span>
    <h1 className="text-2xl font-semibold">{titles[status]}</h1>
    <Link className={buttonVariants()} to="/">返回首页</Link>
  </div>
}

function AppRoutes() {
  return <Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/search" element={<PreserveQuery to="/search/songs" />} />
    {(['songs', 'playlists', 'artists', 'albums', 'videos', 'radios'] as const).map((section) => (
      <Route key={section} path={`/search/${section}`} element={<RequireQuery names={['keyword']}><SearchPage /></RequireQuery>} />
    ))}
    <Route path="/discover" element={<Navigate replace to="/discover/playlists" />} />
    {(['playlists', 'toplists', 'artists', 'new'] as const).map((section) => <Route key={section} path={`/discover/${section}`} element={<DiscoverPage />} />)}
    <Route path="/artist" element={<PreserveQuery to="/artist/songs" />} />
    {(['songs', 'albums', 'videos'] as const).map((section) => <Route key={section} path={`/artist/${section}`} element={<RequireQuery names={['id']}><ArtistPage /></RequireQuery>} />)}
    <Route path="/album" element={<RequireQuery names={['id']}><AlbumPage /></RequireQuery>} />
    <Route path="/playlist" element={<RequireQuery names={['id']}><PlaylistPage /></RequireQuery>} />
    <Route path="/song/wiki" element={<RequireQuery names={['id']}><SongWikiPage /></RequireQuery>} />
    <Route path="/comment" element={<RequireQuery names={['id']}><CommentPage /></RequireQuery>} />
    <Route path="/video" element={<RequireQuery names={['id']}><VideoPage /></RequireQuery>} />
    <Route path="/radio" element={<RequireQuery names={['id']}><RadioPage /></RequireQuery>} />
    <Route path="/radio-hot" element={<RadioHotPage />} />
    <Route path="/radio-type" element={<RequireQuery names={['id', 'name']}><RadioTypePage /></RequireQuery>} />
    <Route path="/personal-fm" element={<PersonalFmPage />} />
    <Route path="/daily-songs" element={<DailySongsPage />} />
    <Route path="/like-songs" element={<LikedSongsPage />} />
    <Route path="/cloud" element={<CloudPage />} />
    <Route path="/like" element={<Navigate replace to="/like/playlists" />} />
    {(['playlists', 'albums', 'artists', 'videos', 'radios'] as const).map((kind) => <Route key={kind} path={`/like/${kind}`} element={<LibraryPage kind={kind} />} />)}
    <Route path="/streaming" element={<Navigate replace to="/streaming/songs" />} />
    {(['songs', 'artists', 'albums', 'playlists'] as const).map((section) => <Route key={section} path={`/streaming/${section}`} element={<StreamingLibrary section={section} />} />)}
    <Route path="/streaming-playlist" element={<RequireQuery names={['id']}><StreamingPlaylist /></RequireQuery>} />
    <Route path="/history" element={<PlaybackHistory />} />
    <Route path="/settings/*" element={<SettingsPage />} />
    <Route path="/403" element={<ErrorPage status={403} />} />
    <Route path="/404" element={<ErrorPage status={404} />} />
    <Route path="/500" element={<ErrorPage status={500} />} />
    <Route path="*" element={<Navigate replace to="/404" />} />
  </Routes>
}

function MusicApp() {
  const { mediaSessionEnabled, rememberPosition, prefetchNext, fadeSeconds, preventSleep, replayGain, audioEngine } = usePreferences()
  return <PlayerProvider resolveURL={resolveTrack} mediaSessionEnabled={mediaSessionEnabled} prepareURL={audioEngine === 'ffmpeg' ? prepareAudioURL : undefined} preferences={{ rememberPosition, prefetchNext, fadeSeconds, preventSleep, replayGain }}>
    <LibraryProvider>
      <PersonalFmProvider>
        <BrowserEffects />
        <LastfmPlayback />
        <AppShell timer={<SleepTimer />}><AppRoutes /></AppShell>
      </PersonalFmProvider>
    </LibraryProvider>
  </PlayerProvider>
}

export default function App() {
  const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'
  return <BrowserRouter basename={basename}><MusicApp /></BrowserRouter>
}
