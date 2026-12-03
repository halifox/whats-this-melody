import { useState } from "react"
import { useRouter } from "next/navigation"
import { CircleAlert, Pencil, Trash2 } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { CatalogState, CatalogTracks } from "@/features/catalog/catalog-content"
import { EnqueuePlaylistButton, ResourceHeader } from "@/features/catalog/resource-header"
import type { PlayerTrack } from "@/features/player/engine/player"
import { useCoverVisible, usePreferences } from "@/features/settings/preferences"
import { useLibrary } from "./library-context"
import { LocalPlaylistForm } from "./local-playlist-controls"
import { removeLocalPlaylist, replaceLocalPlaylistTracks, useLocalPlaylists } from "./local-playlists"
import { PlaylistSortButton } from "./playlist-sort-button"

export function LocalPlaylistPage({ id }: { id: string }) {
  const playlists = useLocalPlaylists()
  const showCover = useCoverVisible("list")
  const showDescription = usePreferences((preferences) => preferences.playlistPageElements.description)
  const { showNotice } = useLibrary()
  const router = useRouter()
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null)
  const [error, setError] = useState("")
  const playlist = playlists.find((item) => item.id === id)
  if (!playlist) return <CatalogState empty>{null}</CatalogState>

  function remove() {
    try {
      removeLocalPlaylist(id)
      showNotice("已删除本地歌单", "success")
      router.push("/")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "删除歌单失败")
    }
  }

  function removeTracks(tracks: readonly PlayerTrack[]) {
    if (!playlist) return
    replaceLocalPlaylistTracks(id, playlist.tracks.filter((track) =>
      !tracks.some((item) => item.source === track.source && item.id === track.id),
    ))
    showNotice("已从本地歌单移除", "success")
  }

  return <section className="flex flex-col gap-6">
    <ResourceHeader name={playlist.name} cover={playlist.tracks[0]?.cover}
      showCover={showCover} description={showDescription ? playlist.description : undefined} details={<>本地歌单 · {playlist.tracks.length} 首</>}
      actions={<>
        <Button variant="outline" onClick={() => setDialog("edit")}><Pencil data-icon="inline-start" />编辑歌单</Button>
        <Button variant="outline" onClick={() => { setError(""); setDialog("delete") }}><Trash2 data-icon="inline-start" />删除歌单</Button>
        {playlist.tracks.length > 1 && <PlaylistSortButton tracks={playlist.tracks} playlistId={id} onSave={(order) => replaceLocalPlaylistTracks(id, order)} />}
        <EnqueuePlaylistButton tracks={playlist.tracks} />
      </>} />
    <CatalogState>
      <CatalogTracks tracks={playlist.tracks} filterable onRemoveFromPlaylist={removeTracks} />
    </CatalogState>
    {dialog === "edit" && <Dialog open onOpenChange={(open) => { if (!open) setDialog(null) }}>
      <DialogContent><LocalPlaylistForm playlist={playlist} close={() => setDialog(null)} /></DialogContent>
    </Dialog>}
    {dialog === "delete" && <AlertDialog open onOpenChange={(open) => { if (!open) setDialog(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>删除本地歌单</AlertDialogTitle><AlertDialogDescription>确认删除「{playlist.name}」？</AlertDialogDescription></AlertDialogHeader>
        {error && <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={remove}>删除</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>}
  </section>
}
