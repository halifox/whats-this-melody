import { useRef, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog"
import type { PlayerTrack } from "@/features/player/player-context"
import type { TrackCallback } from "./song-actions"

export function RemovalConfirmation({ open, onOpenChange, tracks, onRemove, onSuccess }: {
  open: boolean; onOpenChange: (open: boolean) => void; tracks: readonly PlayerTrack[]; onRemove: TrackCallback; onSuccess: () => void
}) {
  const submitting = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  return <AlertDialog open={open} onOpenChange={(value) => { if (!submitting.current) { setError(""); onOpenChange(value) } }}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>从当前列表移除歌曲？</AlertDialogTitle>
        <AlertDialogDescription className="[overflow-wrap:anywhere]">将从当前列表移除 {tracks.length} 首歌曲：{tracks.slice(0, 3).map(({ title }) => title).join("、")}{tracks.length > 3 ? `，另有 ${tracks.length - 3} 首` : ""}。</AlertDialogDescription>
      </AlertDialogHeader>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={pending}>取消</AlertDialogCancel>
        <AlertDialogAction variant="destructive" disabled={pending || !tracks.length} onClick={async () => {
          if (submitting.current) return
          submitting.current = true
          setPending(true); setError("")
          try { await onRemove(tracks); onSuccess(); onOpenChange(false) }
          catch (cause) { setError(cause instanceof Error ? cause.message : "移除失败，请重试") }
          finally { submitting.current = false; setPending(false) }
        }}>{pending ? "正在移除…" : `移除 ${tracks.length} 首歌曲`}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
}
