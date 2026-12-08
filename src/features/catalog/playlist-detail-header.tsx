"use client"

import type { ReactNode } from "react"
import type { PlayerTrack } from "@/features/player/player-context"
import { useCoverVisible, usePreferences } from "@/features/settings/preferences"
import { EnqueuePlaylistButton, ResourceHeader, ResourceHeaderSkeleton } from "./resource-header"

export function PlaylistDetailHeader({ name, cover, creator, updatedAt, description, trackCount, tags, tracks, loadTracks, actions }: {
  name: string
  cover?: string
  creator?: string
  updatedAt?: number
  description?: string | null
  trackCount?: number
  tags?: ReactNode
  tracks: PlayerTrack[]
  loadTracks?: () => Promise<PlayerTrack[]>
  actions?: ReactNode
}) {
  const showCover = useCoverVisible("list")
  const { playlistPageElements } = usePreferences()
  return <ResourceHeader name={name} cover={cover} showCover={showCover}
    description={playlistPageElements.description ? description ?? undefined : undefined}
    details={<>
      {playlistPageElements.creator && creator && <span>{creator}</span>}
      {playlistPageElements.time && !!updatedAt && <time>{new Date(updatedAt).toLocaleDateString("zh-CN")}</time>}
      <span>{trackCount ?? tracks.length} 首</span>
      {playlistPageElements.tags && tags}
    </>}
    tracks={tracks} loadTracks={loadTracks} actions={<><EnqueuePlaylistButton tracks={tracks} loadTracks={loadTracks} />{actions}</>}
  />
}

export function PlaylistDetailHeaderSkeleton() {
  const showCover = useCoverVisible("list")
  const showDescription = usePreferences((preferences) => preferences.playlistPageElements.description)
  return <ResourceHeaderSkeleton label="歌单" showCover={showCover} description={showDescription} actions={4} />
}
