import type { PlayerTrack } from "@/features/player/engine/player"
import { neteaseAxios as axios } from "@/lib/browser-http"

export interface ScrobblePlayback {
  playbackId: number
  seekRevision: number
  status: string
  mode: string
  position: number
  duration: number
  rate: number
  current?: PlayerTrack
}

interface Config {
  account: string
  cookie: string
  enabled?: boolean
  ratio: number
  seconds: number
}

interface ScrobbleData {
  id: string
  sourceid: string
  time: number
}

interface ServiceResult {
  code?: number
  message?: string
  msg?: string
}

export async function submitScrobble(data: ScrobbleData, cookie: string, signal: AbortSignal) {
  const { data: result } = await axios.post<ServiceResult & { details?: { startplay?: ServiceResult; play?: ServiceResult } }>(
    "/scrobble",
    undefined,
    { params: { ...data, cookie, timestamp: Date.now() }, signal },
  )
  const stages = [result.details?.startplay, result.details?.play]
  const failure = stages.find((stage) => stage?.code !== undefined && stage.code !== 200)
  if (result.code !== 200 || failure) throw new Error(failure?.message || failure?.msg || result.message || result.msg || "听歌打卡失败")
}

export function scrobbleThreshold(duration: number, ratio: number, fixedSeconds: number) {
  const percent = Number.isFinite(ratio) ? Math.min(100, Math.max(1, ratio)) : 50
  const fixed = Number.isFinite(fixedSeconds) ? Math.max(1, fixedSeconds) : 240
  const seconds = Number.isFinite(duration) && duration > 0 ? Math.floor(duration) : 0
  return Math.min(fixed, seconds > 0 ? Math.ceil(seconds * percent / 100) : Infinity)
}

interface Sample {
  at: number
  position: number
  seekRevision: number
  rate: number
}

interface ListeningSession {
  playbackId: number
  account: string
  previous?: Sample
  listened: number
  sent: boolean
  attempts: number
  retryAt: number
  request?: AbortController
}

export function createScrobbleTracker(submit: typeof submitScrobble = submitScrobble) {
  let listening: ListeningSession | undefined

  function stop() {
    listening?.request?.abort()
    listening = undefined
  }

  function observe(state: ScrobblePlayback, config: Config | null, at: number) {
    const track = state.current
    if (!config?.cookie || state.mode === "fm" || track?.source !== "netease" ||
      track.commentType === 4 || !track.playlistId || !/^\d+$/.test(track.id) || !/^\d+$/.test(track.playlistId)) {
      stop()
      return
    }
    if (listening?.playbackId !== state.playbackId || listening.account !== config.account) {
      stop()
      listening = { playbackId: state.playbackId, account: config.account, listened: 0, attempts: 0, retryAt: 0, sent: false }
    }
    const session = listening
    const previous = session.previous
    session.previous = (config.enabled ?? true) && state.status === "playing"
      ? { at, position: state.position, seekRevision: state.seekRevision, rate: state.rate }
      : undefined
    if (!session.previous || !previous || session.sent) return

    const wall = (at - previous.at) / 1_000
    const advance = (state.position - previous.position) / previous.rate
    if (state.seekRevision === previous.seekRevision && state.rate === previous.rate &&
      wall > 0 && wall < 10 && advance > 0 && advance <= wall + 2.5) {
      session.listened += Math.min(wall, advance)
    }

    const duration = track.duration && track.duration > 0 ? track.duration : state.duration
    const time = Math.floor(session.listened + 1e-7)
    if (time < scrobbleThreshold(duration, config.ratio, config.seconds) ||
      session.request || session.attempts >= 3 || at < session.retryAt) return

    const request = new AbortController()
    session.request = request
    session.attempts += 1
    session.retryAt = at + 10_000 * 2 ** (session.attempts - 1)
    return submit({ id: track.id, sourceid: track.playlistId, time }, config.cookie, request.signal)
      .then(() => { session.sent = true })
      .catch(() => {
        // The next eligible playback update can retry after the backoff.
      })
      .finally(() => { session.request = undefined })
  }

  return { observe, stop }
}
