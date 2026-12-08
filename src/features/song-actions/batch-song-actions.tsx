import { RemovalConfirmation } from "./removal-confirmation"
import { useContext, useState } from "react"
import { FileDown, ListEnd, ListPlus, ListTodo, Search, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Checkbox } from "@/components/ui/checkbox"
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { LibraryContext } from "@/features/library/library-context"
import { saveFile } from "@/features/now-playing/file-download"
import { DownloadTracksButton } from "@/features/now-playing/downloads"
import { usePlayer, type PlayerTrack } from "@/features/player/player-context"
import type { PlaylistActions } from "./song-actions"
import { isCatalogTrack, trackInfo, trackKey } from "./song-action-data"

interface BatchSongActionsProps extends PlaylistActions {
  tracks: readonly PlayerTrack[]
}

export function BatchSongActions({ tracks, onAddToPlaylist, onRemoveFromPlaylist }: BatchSongActionsProps) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" />} disabled={!tracks.length}>
        <ListTodo data-icon="inline-start" />批量操作
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <BatchSongSelection tracks={tracks} onAddToPlaylist={onAddToPlaylist} onRemoveFromPlaylist={onRemoveFromPlaylist} />
      </DialogContent>
    </Dialog>
  )
}

function BatchSongSelection({ tracks, onAddToPlaylist, onRemoveFromPlaylist }: BatchSongActionsProps) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [filter, setFilter] = useState("")
  const [feedback, setFeedback] = useState("")
  const [removeOpen, setRemoveOpen] = useState(false)
  const [failed, setFailed] = useState(false)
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
    setFailed(false)
    try {
      await action()
      setFeedback(success)
    } catch (error) {
      setFailed(true)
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
        <InputGroup>
          <InputGroupInput id="batch-song-filter" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="输入歌名、歌手或专辑" />
          <InputGroupAddon><Search /></InputGroupAddon>
        </InputGroup>
      </Field>
      <div role="toolbar" aria-label="歌曲选择" className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={!shown.length} onClick={() => setSelection(shown, !allShownSelected)}>
          {allShownSelected ? "取消选择当前结果" : filter.trim() ? "全选当前结果" : "全选"}
        </Button>
        <Button variant="ghost" size="sm" disabled={!selected.length} onClick={() => { setSelectedKeys(new Set()); setFeedback("") }}>清空选择</Button>
      </div>
      <FieldSet>
        <FieldLegend className="sr-only">歌曲选择</FieldLegend>
        {shown.length ? <div className="max-h-60 min-w-0 overflow-y-auto">
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">选择</TableHead>
                <TableHead>歌曲</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((track) => {
                const key = trackKey(track)
                const id = `batch-song-${key}`
                return <TableRow key={key} data-state={selectedKeys.has(key) ? "selected" : undefined}>
                  <TableCell>
                    <Checkbox id={id} checked={selectedKeys.has(key)} onCheckedChange={(checked) => setSelection([track], checked)} />
                  </TableCell>
                  <TableCell>
                    <FieldLabel htmlFor={id} className="block cursor-pointer truncate" title={trackInfo(track)}>{trackInfo(track)}</FieldLabel>
                  </TableCell>
                </TableRow>
              })}
            </TableBody>
          </Table>
        </div> : <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><Search /></EmptyMedia>
            <EmptyTitle>没有符合筛选条件的歌曲。</EmptyTitle>
          </EmptyHeader>
        </Empty>}
      </FieldSet>
      {feedback && <Alert variant={failed ? "destructive" : "default"} role={failed ? "alert" : "status"}><AlertDescription>{feedback}</AlertDescription></Alert>}
      {onRemoveFromPlaylist && <RemovalConfirmation open={removeOpen} onOpenChange={setRemoveOpen} tracks={selected} onRemove={onRemoveFromPlaylist} onSuccess={() => { setFailed(false); setFeedback(`已从当前列表移除 ${selected.length} 首歌曲`); setSelectedKeys(new Set()) }} />}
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
          <Button size="sm" variant="destructive" disabled={!selected.length} onClick={() => setRemoveOpen(true)}>
            <Trash2 data-icon="inline-start" />移除
          </Button>
        )}
        <DownloadTracksButton tracks={downloadable} size="sm" />
        <Button size="sm" variant="outline" disabled={!selected.length} onClick={() => {
          void run(() => saveFile(new Blob([tracksToCsv(selected)], { type: "text/csv;charset=utf-8" }), "music-songs.csv"), "已导出 CSV")
        }}>
          <FileDown data-icon="inline-start" />导出 CSV
        </Button>
      </DialogFooter>
    </>
  )
}

export function tracksToCsv(tracks: readonly PlayerTrack[]) {
  function cell(value: string) {
    // Music metadata is untrusted and may be opened in a spreadsheet.
    const text = /^[\s]*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value
    return `"${text.replaceAll('"', '""')}"`
  }

  const rows = [["标题", "歌手", "专辑", "时长"], ...tracks.map((track) => {
    const duration = Math.max(0, Math.floor(track.duration ?? 0))
    return [
      track.title,
      track.artists.map(({ name }) => name).join(" / "),
      track.album?.name ?? "",
      `${String(Math.floor(duration / 60)).padStart(2, "0")}:${String(duration % 60).padStart(2, "0")}`,
    ]
  })]
  return `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}`
}
