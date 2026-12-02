import { useState } from "react"
import { useForm } from "@tanstack/react-form"
import { z } from "zod"
import Link from "next/link"
import { ListMusic, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { useLibrary } from "./library-context"
import { saveLocalPlaylist, useLocalPlaylists, type LocalPlaylist } from "./local-playlists"

const localPlaylistSchema = z.object({
  name: z.string().trim().min(1, "请输入歌单名称"),
  description: z.string(),
})

export function LocalPlaylistForm({ playlist, close }: { playlist?: LocalPlaylist; close: () => void }) {
  const { showNotice } = useLibrary()
  const [error, setError] = useState("")
  const form = useForm({
    defaultValues: { name: playlist?.name ?? "", description: playlist?.description ?? "" },
    validators: { onSubmit: localPlaylistSchema },
    onSubmit: ({ value }) => {
      setError("")
      try {
        saveLocalPlaylist({ id: playlist?.id, ...value })
        close()
        showNotice(playlist ? "已更新本地歌单" : "已创建本地歌单")
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "保存歌单失败")
      }
    },
  })

  return <form className="grid gap-3" onSubmit={(event) => {
    event.preventDefault()
    void form.handleSubmit()
  }}>
    <DialogHeader><DialogTitle>{playlist ? "编辑本地歌单" : "新建本地歌单"}</DialogTitle></DialogHeader>
    <FieldGroup className="gap-3">
      <form.Field name="name">
        {(field) => <Field data-invalid={!field.state.meta.isValid}>
          <FieldLabel htmlFor="local-playlist-name">歌单名称</FieldLabel>
          <Input id="local-playlist-name" name={field.name} value={field.state.value} onChange={(event) => field.handleChange(event.target.value)}
            onBlur={field.handleBlur} aria-invalid={!field.state.meta.isValid} required maxLength={40} />
          <FieldError errors={field.state.meta.errors} />
        </Field>}
      </form.Field>
      <form.Field name="description">
        {(field) => <Field>
          <FieldLabel htmlFor="local-playlist-description">歌单简介</FieldLabel>
          <Textarea id="local-playlist-description" name={field.name} value={field.state.value}
            onChange={(event) => field.handleChange(event.target.value)} onBlur={field.handleBlur} maxLength={800} />
        </Field>}
      </form.Field>
      {error && <FieldError>{error}</FieldError>}
    </FieldGroup>
    <DialogFooter>
      <Button type="button" variant="outline" onClick={close}>取消</Button>
      <form.Subscribe selector={(state) => state.isSubmitting || !localPlaylistSchema.shape.name.safeParse(state.values.name).success}>
        {(disabled) => <Button type="submit" disabled={disabled}>保存</Button>}
      </form.Subscribe>
    </DialogFooter>
  </form>
}

export function LocalPlaylistSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const playlists = useLocalPlaylists()
  const [open, setOpen] = useState(false)
  return <div className="grid gap-1">
    <Button variant="ghost" size="sm" className="justify-start" onClick={() => setOpen(true)}><Plus />新建本地歌单</Button>
    {playlists.map((playlist) => <Link className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted" key={playlist.id}
      href={`/playlist?id=${playlist.id}`} onClick={onNavigate}>
      <ListMusic className="size-4 shrink-0" />
      <span className="truncate">{playlist.name}</span>
    </Link>)}
    {open && <Dialog open onOpenChange={setOpen}><DialogContent><LocalPlaylistForm close={() => setOpen(false)} /></DialogContent></Dialog>}
  </div>
}
