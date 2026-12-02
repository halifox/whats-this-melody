import { neteaseAxios as axios } from "@/lib/browser-http"
import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ArrowDown, ArrowUp } from "lucide-react"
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
      showNotice("已保存排序")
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
    <Button variant="outline" size="sm" disabled={tracks.length < 2} onClick={() => { mutation.reset(); setOrdered(tracks) }}>编辑排序</Button>
    {ordered && <Dialog open onOpenChange={(open) => { if (!open) setOrdered(null) }}><DialogContent>
      <DialogHeader><DialogTitle>编辑歌曲顺序</DialogTitle></DialogHeader>
      <ol className="max-h-[55vh] divide-y overflow-auto">
        {ordered.map((track, index) => <li key={track.id} className="flex items-center gap-1 py-1">
          <span className="min-w-0 flex-1 truncate">{index + 1}. {track.title}</span>
          <Button variant="ghost" size="icon-sm" aria-label={`向上移动 ${track.title}`} disabled={index === 0} onClick={() => shift(index, -1)}><ArrowUp /></Button>
          <Button variant="ghost" size="icon-sm" aria-label={`向下移动 ${track.title}`} disabled={index === ordered.length - 1} onClick={() => shift(index, 1)}><ArrowDown /></Button>
        </li>)}
      </ol>
      {mutation.error && <p role="alert">{mutation.error.message}</p>}
      <DialogFooter><Button disabled={mutation.isPending} onClick={() => mutation.mutate(ordered)}>保存顺序</Button></DialogFooter>
    </DialogContent></Dialog>}
  </>
}
