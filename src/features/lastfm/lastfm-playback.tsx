import { LastfmError, lastfmAxios as axios } from './client'
import { useEffect, useRef } from 'react'
import { usePlayer } from '@/features/player/player-context'
import { disconnectLastfm, lastfmUrl, signLastfmParams, scrobbleThreshold } from './lastfm'
import { getPreferences, usePreferences } from '@/features/settings/preferences'

type Listening = {
  key: string; timestamp: number; elapsed: number; startedAt: number;
  reported: boolean; presenceSent: boolean;
}

export function LastfmPlayback() {
  const { current, duration, status } = usePlayer()
  const { lastfm } = usePreferences()
  const listening = useRef<Listening | null>(null)

  useEffect(() => {
    if (!lastfm.enabled || !lastfm.sessionKey || !current?.artists[0]?.name) {
      listening.current = null
      return
    }
    const key = JSON.stringify([lastfm.sessionKey, current.source, current.id])
    if (listening.current?.key !== key) {
      listening.current = { key, timestamp: Math.floor(Date.now() / 1000), elapsed: 0, startedAt: 0, reported: false, presenceSent: false }
    }
    if (status !== 'playing') return

    const track = listening.current
    const fullDuration = current.duration || (Number.isFinite(duration) ? duration : 0)
    const fields: Record<string, string> = { sk: lastfm.sessionKey, track: current.title, artist: current.artists[0].name }
    if (current.album?.name) fields.album = current.album.name
    if (fullDuration > 0) fields.duration = String(Math.floor(fullDuration))
    const handleReportError = (error: unknown) => {
      if (error instanceof LastfmError && [4, 9, 26, 401].includes(error.code) && getPreferences().lastfm.sessionKey === lastfm.sessionKey) disconnectLastfm()
    }
    track.startedAt = performance.now()
    if (lastfm.nowPlayingEnabled && !track.presenceSent) {
      track.presenceSent = true
      track.timestamp = Math.floor(Date.now() / 1000)
      void axios.post(lastfmUrl, signLastfmParams(lastfm, 'track.updateNowPlaying', fields)).catch(handleReportError)
    }
    const threshold = scrobbleThreshold(fullDuration)
    function scrobble() {
      if (track.reported || !lastfm.scrobbleEnabled) return
      track.reported = true
      const params = { ...fields, timestamp: String(track.timestamp) }
      void axios.post(lastfmUrl, signLastfmParams(lastfm, 'track.scrobble', params)).catch(handleReportError)
    }
    const timer = lastfm.scrobbleEnabled && !track.reported && Number.isFinite(threshold)
      ? window.setTimeout(scrobble, Math.max(0, threshold - track.elapsed) * 1000)
      : undefined
    return () => {
      window.clearTimeout(timer)
      track.elapsed += (performance.now() - track.startedAt) / 1000
      if (track.elapsed >= threshold) scrobble()
    }
  }, [current, duration, lastfm, status])

  return null
}
