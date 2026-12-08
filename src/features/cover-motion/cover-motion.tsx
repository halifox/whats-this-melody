import { useQuery } from "@tanstack/react-query"
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react"

import { LibraryContext } from "@/features/library/library-context"
import type { PlayerTrack } from "@/features/player/player-context"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { secureMediaUrl } from "@/features/netease/tracks"
import { cn } from "@/lib/utils"

const reducedMotionQuery = "(prefers-reduced-motion: reduce)"

function subscribeToReducedMotion(onChange: () => void) {
  const media = window.matchMedia?.(reducedMotionQuery)
  media?.addEventListener("change", onChange)
  return () => media?.removeEventListener("change", onChange)
}

function prefersReducedMotion() {
  return !!window.matchMedia?.(reducedMotionQuery).matches
}

export function CoverMotion({ track, enabled }: { track?: PlayerTrack; enabled: boolean }) {
  const library = useContext(LibraryContext)
  const reducedMotion = useSyncExternalStore(subscribeToReducedMotion, prefersReducedMotion, () => true)
  const accountId = library?.profile?.id
  if (!enabled || reducedMotion || !library?.canManageLibrary || !accountId || !track?.id ||
    (track.source && track.source !== "netease") || track.commentType === 4) return null

  return <OnlineCover accountId={accountId} trackId={track.id} />
}

function OnlineCover({ accountId, trackId }: { accountId: string; trackId: string }) {
  const { data: url } = useQuery({
    queryKey: ["song-dynamic-cover", accountId, trackId],
    retry: false,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data: result } = await axios.get<{ data?: { videoPlayUrl?: string } }>("/song/dynamic/cover", { params: { id: trackId }, signal })
      const source = result?.data?.videoPlayUrl
      return typeof source === "string" && /^https?:\/\//i.test(source) ? secureMediaUrl(source) : null
    },
  })

  return url ? <CoverVideo key={`${accountId}:${trackId}:${url}`} url={url} /> : null
}

function CoverVideo({ url }: { url: string }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const restart = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    return () => {
      clearTimeout(restart.current)
      if (video && !video.paused) video.pause()
    }
  }, [])

  if (failed) return null
  return (
    <video
      ref={videoRef}
      aria-hidden="true"
      autoPlay
      muted
      playsInline
      className={cn("pointer-events-none absolute inset-0 size-full object-cover motion-safe:transition-opacity motion-safe:duration-500", playing ? "opacity-100" : "opacity-0")}
      src={url}
      onPlaying={() => setPlaying(true)}
      onError={() => {
        clearTimeout(restart.current)
        setFailed(true)
      }}
      onEnded={(event) => {
        const video = event.currentTarget
        setPlaying(false)
        clearTimeout(restart.current)
        restart.current = setTimeout(() => {
          video.currentTime = 0
          void video.play().catch(() => setFailed(true))
        }, 2000)
      }}
    />
  )
}
