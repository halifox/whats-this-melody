import { neteaseAxios as axios } from "@/lib/browser-http"
import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ArrowDown, ArrowDownUp, ArrowUp, CircleAlert } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { PlayerTrack } from "@/features/player/engine/player"
import { useLibrary } from "./library-context"

export function PlaylistSortButton({ tracks, playlistId, onSave }: {
  tracks: PlayerTrack[]; playlistId: string; onSave?: (tracks: PlayerTrack[]) => void | Promise<void>
}) {
  const { profile, mode, showNotice, getActiveAccount } = useLibrary()
  const queryClient = useQueryClient()
  const [ordered, setOrdered] = useState<PlayerTrack[] | null>(null)
  const mutation = useMutation({
    mutationFn: async (sequence: PlayerTrack[]) => {
      if (onSave) await onSave(sequence)
      else {
        const account = getActiveAccount()
        if (!account) throw new Error("请重新登录后再修改歌单")
        await axios.post("/song/order/update", new URLSearchParams({
          pid: playlistId, ids: JSON.stringify(sequence.map(({ id }) => Number(id))),
        }), { params: { cookie: account.cookie, timestamp: Date.now() }, netease: { checkCode: "library" } })
        queryClient.setQueryData(["library", profile?.id, mode, "likedTracks", playlistId], sequence)
        await queryClient.invalidateQueries({ queryKey: ["playlist", playlistId] })
      }
      setOrdered(null)
      showNotice("已保存排序", "success")
    },
  })

  function shift(index: number, direction: number) {
    setOrdered((previous) => {
      if (!previous) return previous
      const result = [...previous]
      const next = index + direction
      if (next < 0 || next >= result.length) return result
      const [track] = result.splice(index, 1)
      result.splice(next, 0, track)
      return result
    })
  }

  return <>
    <Button variant="outline" size="sm" disabled={tracks.length < 2} onClick={() => { mutation.reset(); setOrdered(tracks) }}><ArrowDownUp data-icon="inline-start" />编辑排序</Button>
    {ordered && <Dialog open onOpenChange={(open) => { if (!open) setOrdered(null) }}><DialogContent>
      <DialogHeader><DialogTitle>编辑歌曲顺序</DialogTitle></DialogHeader>
      <div className="max-h-[55dvh] overflow-y-auto">
        <Table className="table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10" aria-label="顺序">#</TableHead>
              <TableHead>歌曲</TableHead>
              <TableHead className="w-24 text-right">移动</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ordered.map((track, index) => <TableRow key={`${track.source}:${track.id}`}>
              <TableCell className="tabular-nums">{index + 1}</TableCell>
              <TableCell className="truncate" title={track.title}>{track.title}</TableCell>
              <TableCell className="text-right">
                <Button variant="ghost" size="icon-sm" aria-label={`向上移动 ${track.title}`} disabled={index === 0} onClick={() => shift(index, -1)}><ArrowUp /></Button>
                <Button variant="ghost" size="icon-sm" aria-label={`向下移动 ${track.title}`} disabled={index === ordered.length - 1} onClick={() => shift(index, 1)}><ArrowDown /></Button>
              </TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
      </div>
      {mutation.error && <Alert variant="destructive"><CircleAlert /><AlertDescription>{mutation.error.message}</AlertDescription></Alert>}
      <DialogFooter>
        <Button variant="outline" onClick={() => setOrdered(null)}>取消</Button>
        <Button disabled={mutation.isPending} onClick={() => mutation.mutate(ordered)}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}保存顺序
        </Button>
      </DialogFooter>
    </DialogContent></Dialog>}
  </>
}
