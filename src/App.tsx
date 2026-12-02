import { BrowserRouter } from 'react-router-dom'
import { prepareAudioURL } from '@/features/audio-codec/ffmpeg'
import { FirstRunDialog } from '@/features/first-run'
import { LibraryProvider } from '@/features/library/library-provider'
import { PersonalFmProvider } from '@/features/media/personal-fm'
import { NeteaseScrobblePlayback } from '@/features/netease-scrobble'
import { PlayerProvider } from '@/features/player/player-context'
import type { PlayerTrack } from '@/features/player/player-context'
import { CustomCodeEffects } from '@/features/settings/custom-code'
import { LastfmPlayback } from '@/features/settings/lastfm-playback'
import { getPreferences, usePreferences } from '@/features/settings/preferences'
import { AppRoutes } from '@/features/shell/app-routes'
import { AppShell } from '@/features/shell/app-shell'
import { BrowserEffects } from '@/features/shell/browser-effects'
import { SleepTimer } from '@/features/shell/sleep-timer'
import { StreamingServerPlaybackGuard } from '@/features/streaming/playback-guard'
import { resolveStreamingArtwork, resolveStreamingUrl } from '@/features/streaming/servers'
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

function MusicApp() {
  const { mediaSessionEnabled, rememberPosition, prefetchNext, fadeSeconds, replayGain, audioEngine, audioLatencyHint, skipDjTracks } = usePreferences()
  return <PlayerProvider resolveURL={resolveTrack} resolveArtwork={resolveStreamingArtwork} mediaSessionEnabled={mediaSessionEnabled} prepareURL={audioEngine === 'ffmpeg' ? prepareAudioURL : undefined} preferences={{ rememberPosition, prefetchNext, fadeSeconds, replayGain, audioLatencyHint, skipDjTracks }}>
    <LibraryProvider>
      <PersonalFmProvider>
        <BrowserEffects />
        <CustomCodeEffects />
        <StreamingServerPlaybackGuard />
        <LastfmPlayback />
        <NeteaseScrobblePlayback />
        <AppShell timer={<SleepTimer />}><AppRoutes /></AppShell>
        <FirstRunDialog />
      </PersonalFmProvider>
    </LibraryProvider>
  </PlayerProvider>
}

export default function App() {
  const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'
  return <BrowserRouter basename={basename}><MusicApp /></BrowserRouter>
}
