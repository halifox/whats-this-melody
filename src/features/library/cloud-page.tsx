'use client'

import { pageTitles } from "@/lib/page-titles"
import type { PlayerTrack } from "@/features/player/engine/player"
import { useState } from "react"
import { useForm } from "@tanstack/react-form"
import { z } from "zod"
import { useMutation, useQuery } from "@tanstack/react-query"
import { CircleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Progress, ProgressLabel } from "@/components/ui/progress"
import { SkeletonLine } from "@/components/ui/skeleton-line"
import { Spinner } from "@/components/ui/spinner"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { usePlayer } from "@/features/player/player-context"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { toNeteaseTrack, type NeteaseSong } from "@/features/netease/tracks"
import { useLibrary } from "./library-context"
import { fetchCloudSongs } from "./library-queries"
import { LibraryAccess } from "./library-access"
import { LibrarySongList } from "./library-song-list"
function CloudMatchDialog({ track, close, onMatched }: { track: PlayerTrack; close: () => void; onMatched: () => void }) {
  const { profile, requireAccount, getActiveAccount, showNotice } = useLibrary()
  const [match, setMatch] = useState<PlayerTrack | null>(null)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  const matchError = "请输入与原歌曲不同的有效歌曲 ID"
  const matchSchema = z.object({
    id: z.string().regex(/^\d+$/, matchError).refine((id) => id !== track.id, matchError),
  })
  const form = useForm({
    defaultValues: { id: "" },
    validators: { onSubmit: matchSchema },
    onSubmit: async ({ value: { id } }) => {
      try {
        const { data: result } = await axios.get<{ songs?: NeteaseSong[] }>("/song/detail", {
          params: { ids: id, timestamp: Date.now() }, netease: { checkCode: "library" },
        })
        if (!result.songs?.[0]) throw new Error("未找到该歌曲")
        setMatch(toNeteaseTrack(result.songs[0]))
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "验证失败")
      }
    },
  })

  async function save() {
    if (!match || !requireAccount() || saving || form.state.isSubmitting) return
    const account = getActiveAccount()
    if (!account) return
    setSaving(true)
    setError("")
    try {
      await axios.get("/cloud/match", {
        params: { uid: profile?.id, sid: track.id, asid: match.id, cookie: account.cookie, timestamp: Date.now() }, netease: { checkCode: "library" },
      })
      showNotice("歌曲信息纠正成功", "success")
      onMatched()
      close()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "歌曲匹配失败")
    } finally {
      setSaving(false)
    }
  }

  return <Dialog open onOpenChange={(open) => { if (!open) close() }}><DialogContent>
    <DialogHeader><DialogTitle>纠正歌曲匹配</DialogTitle><DialogDescription>{track.title} · {track.id}</DialogDescription></DialogHeader>
    <form className="grid gap-2" onSubmit={(event) => {
      event.preventDefault()
      if (saving || form.state.isSubmitting) return
      setError("")
      void form.handleSubmit()
    }}>
      <FieldGroup>
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(submitting) => <form.Field name="id">
            {(field) => {
              const invalid = !field.state.meta.isValid
              const pending = saving || submitting
              return <Field data-invalid={invalid} data-disabled={pending}>
                <FieldLabel htmlFor="match-target">网易云歌曲 ID</FieldLabel>
                <InputGroup>
                  <InputGroupInput id="match-target" name={field.name} aria-invalid={invalid}
                    aria-describedby={invalid ? "match-target-error" : undefined} inputMode="numeric" value={field.state.value}
                    disabled={pending} onBlur={field.handleBlur}
                    onChange={(event) => { field.handleChange(event.target.value.trim()); setMatch(null) }} required />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton type="submit" disabled={pending}>
                      {submitting && <Spinner data-icon="inline-start" />}验证
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <FieldError id="match-target-error" errors={field.state.meta.errors} />
              </Field>
            }}
          </form.Field>}
        </form.Subscribe>
      </FieldGroup>
    </form>
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {match && <Alert><AlertDescription>{match.title} · {match.artists.map(({ name }) => name).join(" / ")}</AlertDescription></Alert>}
    <DialogFooter>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => <Button disabled={!match || saving || submitting} onClick={() => void save()}>
          {saving && <Spinner data-icon="inline-start" />}确认纠正
        </Button>}
      </form.Subscribe>
    </DialogFooter>
  </DialogContent></Dialog>
}

const gibibyte = 1024 ** 3

export function CloudPage() {
  const { profile, mode, canManageLibrary, isRestoring, requireAccount, getActiveAccount, showNotice } = useLibrary()
  const player = usePlayer()
  const [matching, setMatching] = useState<PlayerTrack | null>(null)
  const [removing, setRemoving] = useState<readonly PlayerTrack[] | null>(null)
  const cloud = useQuery({
    queryKey: ["library", profile?.id, mode, "cloud"], queryFn: ({ signal }) => fetchCloudSongs(signal),
    enabled: canManageLibrary && !isRestoring,
  })
  const remove = useMutation({
    mutationFn: async (tracks: readonly PlayerTrack[]) => {
      if (!requireAccount()) return
      const account = getActiveAccount()
      if (!account) return
      const ids = tracks.map(({ id }) => id)
      await axios.get("/user/cloud/del", {
        params: { id: ids.join(","), cookie: account.cookie, timestamp: Date.now() }, netease: { checkCode: "library" },
      })
      if (getActiveAccount() !== account) return
      for (let index = player.queue.length - 1; index >= 0; index--) {
        if (player.queue[index].source === "netease" && ids.includes(player.queue[index].id)) player.removeAt(index)
      }
      setRemoving(null)
      showNotice("已从云盘删除", "success")
      await cloud.refetch()
    },
  })

  return <LibraryAccess title={pageTitles.cloud}>
    {(cloud.isPending || cloud.data) && <Card className="gap-2">
      <CardHeader className="flex flex-wrap items-baseline justify-between gap-2">
        <CardTitle><h2>存储空间</h2></CardTitle>
        <CardDescription>{cloud.data ? `${cloud.data.count || cloud.data.tracks.length} 首歌曲` : <SkeletonLine className="w-16" />}</CardDescription>
      </CardHeader>
      <CardContent>
        <Progress value={cloud.data ? (cloud.data.maxSize ? cloud.data.size / cloud.data.maxSize * 100 : 0) : null}>
          <ProgressLabel>{cloud.data
            ? `${(cloud.data.size / gibibyte).toFixed(2)} GB / ${(cloud.data.maxSize / gibibyte).toFixed(0)} GB`
            : <SkeletonLine className="w-28" />}
          </ProgressLabel>
        </Progress>
      </CardContent>
    </Card>}
    <LibrarySongList pending={cloud.isPending} tracks={cloud.data?.tracks} error={cloud.error} refreshing={cloud.isFetching} retry={cloud.refetch}
      showFileSize onMatch={setMatching} onRemove={(tracks) => { remove.reset(); setRemoving(tracks) }} />
    {matching && <CloudMatchDialog track={matching} close={() => setMatching(null)} onMatched={() => void cloud.refetch()} />}
    {removing && <AlertDialog open onOpenChange={(open) => { if (!open) setRemoving(null) }}><AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>从云盘删除</AlertDialogTitle>
        <AlertDialogDescription>{removing.length > 1 ? `确认删除这 ${removing.length} 首歌曲？` : `确认删除「${removing[0]?.title}」？`}</AlertDialogDescription>
      </AlertDialogHeader>
      {remove.error && <Alert variant="destructive"><CircleAlert /><AlertDescription>{remove.error.message}</AlertDescription></Alert>}
      <AlertDialogFooter>
        <AlertDialogCancel>取消</AlertDialogCancel>
        <AlertDialogAction variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(removing)}>
          {remove.isPending && <Spinner data-icon="inline-start" />}删除
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent></AlertDialog>}
  </LibraryAccess>
}
