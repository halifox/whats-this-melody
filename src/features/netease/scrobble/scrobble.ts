import type { PlayerTrack } from "@/features/player/engine/player"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"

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

type ScrobbleAction = "startplay" | "play"

export async function submitScrobble(action: ScrobbleAction, data: ScrobbleData, cookie: string, signal: AbortSignal) {
  const form = new URLSearchParams({ action, id: data.id, sourceid: data.sourceid })
  if (action === "play") form.set("time", String(data.time))
  await axios.post("/scrobble", form, {
    params: { cookie, timestamp: Date.now() }, signal, netease: { checkCode: "library" },
  })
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
  started?: boolean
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
    if (config.enabled === false) {
      session.previous = undefined
      session.request?.abort()
      return
    }
    const previous = session.previous
    session.previous = state.status === "playing"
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
    const data = { id: track.id, sourceid: track.playlistId, time }
    return report(session, data, config.cookie, request.signal)
      .then(() => { session.sent = true })
      .catch(() => {
        if (request.signal.aborted) return
        // The next eligible playback update can retry after the backoff.
        session.retryAt = at + 10_000 * 2 ** session.attempts
        session.attempts += 1
      })
      .finally(() => { session.request = undefined })
  }

  async function report(session: ListeningSession, data: ScrobbleData, cookie: string, signal: AbortSignal) {
    if (!session.started) {
      await submit("startplay", data, cookie, signal)
      session.started = true
    }
    signal.throwIfAborted()
    await submit("play", data, cookie, signal)
  }

  return { observe, stop }
}
