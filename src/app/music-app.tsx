'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NuqsAdapter } from 'nuqs/adapters/next/app'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { Toaster } from '@/components/ui/toast'
import { TooltipProvider } from '@/components/ui/tooltip'
import { LibraryProvider } from '@/features/library/library-provider'
import { PersonalFmProvider } from '@/features/media/personal-fm'
import { usePlayerAppearance } from '@/features/now-playing/player-appearance-preferences'
import { NeteaseScrobblePlayback } from '@/features/netease-scrobble'
import { QqLoginProvider } from "@/features/qq/qq-account"
import { QqFmProvider } from "@/features/qq/qq-fm"
import { resolveQqUrl } from '@/features/qq/qq-api'
import { PlayerProvider } from '@/features/player/player-context'
import type { PlayerTrack } from '@/features/player/player-context'
import { CustomBackground, ThemeAccentEffects } from '@/features/settings/appearance-effects'
import { LegacyHashBridge } from '@/features/shell/legacy-hash'
import { CustomCodeEffects } from '@/features/settings/custom-code'
import { LastfmPlayback } from '@/features/settings/lastfm-playback'
import { getPreferences, usePreferences } from '@/features/settings/preferences'
import { LoadingStatus } from '@/components/ui/loading-status'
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
  if (track.source === 'qq') return resolveQqUrl(track, options?.signal)
  if (track.url) return track.url
  const { songLevel, allowTrial } = getPreferences()
  return resolveNeteaseUrl(track, { level: songLevel, allowTrial, signal: options?.signal })
}

function PlaybackApp({ children }: { children: ReactNode }) {
  const { mediaSessionEnabled, rememberPosition, prefetchNext, fadeSeconds, replayGain, audioLatencyHint, audioEngine, skipDjTracks, playerBackgroundType } = usePreferences()
  const backgroundBeat = usePlayerAppearance((state) => state.backgroundBeat)
  const audioAnalysisEnabled = backgroundBeat && playerBackgroundType === 'animation'
  return <PlayerProvider resolveURL={resolveTrack} resolveArtwork={resolveStreamingArtwork} mediaSessionEnabled={mediaSessionEnabled} preferences={{ rememberPosition, prefetchNext, fadeSeconds, replayGain, audioLatencyHint, audioEngine, skipDjTracks, audioAnalysisEnabled }}>
    <LibraryProvider>
      <PersonalFmProvider>
        <LegacyHashBridge />
        <BrowserEffects />
        <ThemeAccentEffects />
        <CustomBackground />
        <CustomCodeEffects />
        <StreamingServerPlaybackGuard />
        <LastfmPlayback />
        <NeteaseScrobblePlayback />
        <QqLoginProvider><QqFmProvider><AppShell timer={<SleepTimer />}>{children}</AppShell></QqFmProvider></QqLoginProvider>
      </PersonalFmProvider>
    </LibraryProvider>
  </PlayerProvider>
}

const subscribeToMount = () => () => {}
const isBrowser = () => true
const isServer = () => false

export default function MusicApp({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(subscribeToMount, isBrowser, isServer)
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
  }))

  // Audio and stored preferences are local to this browser and must agree on the first render.
  if (!mounted) return <main className="grid h-dvh place-items-center"><LoadingStatus label="正在加载音乐应用" /></main>

  return <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster viewportClassName="bottom-[calc(var(--music-player-inset,0px)+1rem)] [clip-path:inset(-100vh_-1rem_-0.75rem)]">
        <NuqsAdapter><PlaybackApp>{children}</PlaybackApp></NuqsAdapter>
      </Toaster>
    </TooltipProvider>
  </QueryClientProvider>
}
