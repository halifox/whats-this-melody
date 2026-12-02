import { useEffect } from "react"
import { usePlayer } from "@/features/player/player-context"
import { isStreamingTrackAvailable, subscribeToStreamingServers } from "./servers"

export function StreamingServerPlaybackGuard() {
  const { removeTracks } = usePlayer()

  useEffect(() => {
    function removeMissingTracks() {
      removeTracks((track) => !isStreamingTrackAvailable(track))
    }

    const unsubscribe = subscribeToStreamingServers(removeMissingTracks)
    removeMissingTracks()
    return unsubscribe
  }, [removeTracks])

  return null
}
