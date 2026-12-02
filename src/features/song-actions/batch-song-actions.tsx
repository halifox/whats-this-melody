import { useContext, useState } from "react"
import { FileDown, ListEnd, ListPlus, ListTodo, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { LibraryContext } from "@/features/library/library-context"
import { DownloadTracksButton, saveFile } from "@/features/now-playing/downloads"
import { usePlayer, type PlayerTrack } from "@/features/player/player-context"
import type { PlaylistActions } from "./song-actions"
import { isCatalogTrack, trackInfo, trackKey, tracksToCsv } from "./song-action-data"

interface BatchSongActionsProps extends PlaylistActions {
  tracks: readonly PlayerTrack[]
}

export function BatchSongActions({ tracks, onAddToPlaylist, onRemoveFromPlaylist }: BatchSongActionsProps) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" />} disabled={!tracks.length}>
        <ListTodo data-icon="inline-start" />批量操作
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <BatchSongSelection tracks={tracks} onAddToPlaylist={onAddToPlaylist} onRemoveFromPlaylist={onRemoveFromPlaylist} />
      </DialogContent>
    </Dialog>
  )
}

function BatchSongSelection({ tracks, onAddToPlaylist, onRemoveFromPlaylist }: BatchSongActionsProps) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [filter, setFilter] = useState("")
  const [feedback, setFeedback] = useState("")
  const [pendingRemoval, setPendingRemoval] = useState(false)
  const player = usePlayer()
  const library = useContext(LibraryContext)
  const uniqueTracks = [...new Map(tracks.map((track) => [trackKey(track), track])).values()]
  const query = filter.trim().toLocaleLowerCase()
  const shown = uniqueTracks.filter((track) => trackInfo(track).toLocaleLowerCase().includes(query))
  const selected = uniqueTracks.filter((track) => selectedKeys.has(trackKey(track)))
  const allShownSelected = shown.length > 0 && shown.every((track) => selectedKeys.has(trackKey(track)))
  const downloadable = selected.filter((track) => isCatalogTrack(track) || track.url)
  const canAdd = selected.every((track) => isCatalogTrack(track) && track.commentType !== 4)
  const addToPlaylist = onAddToPlaylist ?? (canAdd ? library?.openAddToPlaylist : undefined)

  function setSelection(tracks: readonly PlayerTrack[], checked: boolean) {
    setSelectedKeys((current) => {
      const next = new Set(current)
      for (const track of tracks) {
        if (checked) next.add(trackKey(track))
        else next.delete(trackKey(track))
      }
      return next
    })
    setFeedback("")
  }

  async function run(action: () => void | Promise<void>, success = "") {
    setFeedback("")
    try {
      await action()
      setFeedback(success)
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "操作失败，请重试")
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>批量操作</DialogTitle>
        <DialogDescription aria-live="polite">共 {uniqueTracks.length} 首歌曲，已选 {selected.length} 首。</DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor="batch-song-filter">筛选歌曲</FieldLabel>
        <Input id="batch-song-filter" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="输入歌名、歌手或专辑" />
      </Field>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={!shown.length} onClick={() => setSelection(shown, !allShownSelected)}>
          {allShownSelected ? "取消选择当前结果" : filter.trim() ? "全选当前结果" : "全选"}
        </Button>
        <Button variant="ghost" size="sm" disabled={!selected.length} onClick={() => { setSelectedKeys(new Set()); setFeedback("") }}>清空选择</Button>
      </div>
      <fieldset className="max-h-60 min-w-0 overflow-y-auto">
        <legend className="sr-only">歌曲选择</legend>
        {shown.length ? shown.map((track) => (
          <label key={trackKey(track)} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-muted">
            <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={selectedKeys.has(trackKey(track))} onChange={(event) => setSelection([track], event.target.checked)} />
            <span className="min-w-0 truncate text-sm">{trackInfo(track)}</span>
          </label>
        )) : <p className="py-2 text-sm text-muted-foreground">没有符合筛选条件的歌曲。</p>}
      </fieldset>
      {feedback && <p role="status" className="text-sm">{feedback}</p>}
      <DialogFooter className="flex-wrap">
        <Button size="sm" variant="outline" disabled={!selected.length} onClick={() => { player.enqueue(selected); setFeedback("已加入播放队列") }}>
          <ListEnd data-icon="inline-start" />加入队列
        </Button>
        {addToPlaylist && (
          <Button size="sm" variant="outline" disabled={!selected.length} onClick={() => { void run(() => addToPlaylist(selected)) }}>
            <ListPlus data-icon="inline-start" />添加到歌单
          </Button>
        )}
        {onRemoveFromPlaylist && (
          <Button size="sm" variant="destructive" disabled={!selected.length || pendingRemoval} onClick={async () => {
            setPendingRemoval(true)
            await run(() => onRemoveFromPlaylist(selected))
            setPendingRemoval(false)
          }}>
            <Trash2 data-icon="inline-start" />移除
          </Button>
        )}
        <DownloadTracksButton tracks={downloadable} />
        <Button size="sm" variant="outline" disabled={!selected.length} onClick={() => {
          void run(() => saveFile(new Blob([tracksToCsv(selected)], { type: "text/csv;charset=utf-8" }), "splayer-songs.csv"), "已导出 CSV")
        }}>
          <FileDown data-icon="inline-start" />导出 CSV
        </Button>
      </DialogFooter>
    </>
  )
}
