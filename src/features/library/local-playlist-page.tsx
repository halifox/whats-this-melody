import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { Pencil, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { CatalogState, CatalogTracks, Cover } from "@/features/catalog/catalog-content"
import type { PlayerTrack } from "@/features/player/engine/player"
import { useLibrary } from "./library-context"
import { LocalPlaylistForm } from "./local-playlist-controls"
import { removeLocalPlaylist, replaceLocalPlaylistTracks, useLocalPlaylists } from "./local-playlists"
import { PlaylistSortButton } from "./playlist-sort-button"

export function LocalPlaylistPage({ id }: { id: string }) {
  const playlists = useLocalPlaylists()
  const { showNotice } = useLibrary()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null)
  const [error, setError] = useState("")
  const playlist = playlists.find((item) => item.id === id)
  if (!playlist) return <CatalogState empty>{null}</CatalogState>

  function remove() {
    try {
      removeLocalPlaylist(id)
      showNotice("已删除本地歌单")
      void navigate("/")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "删除歌单失败")
    }
  }

  function removeTracks(tracks: readonly PlayerTrack[]) {
    if (!playlist) return
    replaceLocalPlaylistTracks(id, playlist.tracks.filter((track) =>
      !tracks.some((item) => item.source === track.source && item.id === track.id),
    ))
    showNotice("已从本地歌单移除")
  }

  return <section className="flex flex-col gap-5">
    <header className="flex flex-wrap items-end gap-5">
      <Cover url={playlist.tracks[0]?.cover} className="size-28 rounded-xl object-cover sm:size-44" />
      <div className="min-w-0 space-y-2">
        <h1 className="break-words text-3xl font-semibold">{playlist.name}</h1>
        <p className="text-sm text-muted-foreground">本地歌单 · {playlist.tracks.length} 首</p>
        {playlist.description && <p className="whitespace-pre-wrap break-words">{playlist.description}</p>}
        <div className="flex flex-wrap gap-2 pt-2">
          <Button variant="outline" onClick={() => setDialog("edit")}><Pencil />编辑歌单</Button>
          <Button variant="outline" onClick={() => { setError(""); setDialog("delete") }}><Trash2 />删除歌单</Button>
          {playlist.tracks.length > 1 && <PlaylistSortButton tracks={playlist.tracks} playlistId={id} onSave={(order) => replaceLocalPlaylistTracks(id, order)} />}
        </div>
      </div>
    </header>
    <CatalogState empty={!playlist.tracks.length}>
      <CatalogTracks tracks={playlist.tracks} filterable onRemoveFromPlaylist={removeTracks} />
    </CatalogState>
    {dialog && <Dialog open onOpenChange={(open) => { if (!open) setDialog(null) }}><DialogContent>
      {dialog === "edit" ? <LocalPlaylistForm playlist={playlist} close={() => setDialog(null)} /> : <>
        <DialogHeader><DialogTitle>删除本地歌单</DialogTitle><DialogDescription>确认删除「{playlist.name}」？</DialogDescription></DialogHeader>
        {error && <p role="alert">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => setDialog(null)}>取消</Button>
          <Button variant="destructive" onClick={remove}>删除</Button>
        </DialogFooter>
      </>}
    </DialogContent></Dialog>}
  </section>
}
