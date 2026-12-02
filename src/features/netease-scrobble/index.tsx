import { useEffect, useEffectEvent, useState } from "react"
import { useLibrary } from "@/features/library/library-context"
import { usePlayer } from "@/features/player/player-context"
import { usePreferences } from "@/features/settings/preferences"
import { getNeteaseCookie } from "@/lib/netease"
import { createScrobbleTracker } from "./scrobble"

export function NeteaseScrobblePlayback() {
  const { profile, mode, canManageLibrary, isRestoring } = useLibrary()
  const { subscribe, getSnapshot } = usePlayer()
  const { scrobbleSong, scrobbleThresholdRatio, scrobbleThresholdSeconds } = usePreferences()
  const [tracker] = useState(createScrobbleTracker)

  const observe = useEffectEvent(() => {
    const account = canManageLibrary && !isRestoring && profile && mode
      ? {
          account: `${profile.id}:${mode}`,
          cookie: getNeteaseCookie(),
          enabled: scrobbleSong,
          ratio: scrobbleThresholdRatio,
          seconds: scrobbleThresholdSeconds,
        }
      : null
    void tracker.observe(getSnapshot(), account, performance.now())
  })

  useEffect(() => {
    observe()
    const unsubscribe = subscribe(() => observe())
    return () => {
      unsubscribe()
      tracker.stop()
    }
  }, [subscribe, tracker])

  useEffect(() => {
    observe()
  }, [profile?.id, mode, canManageLibrary, isRestoring, scrobbleSong, scrobbleThresholdRatio, scrobbleThresholdSeconds])

  return null
}
