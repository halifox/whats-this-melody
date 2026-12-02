import { useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import { ListMusic, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { useLibrary } from "./library-context"
import { saveLocalPlaylist, useLocalPlaylists, type LocalPlaylist } from "./local-playlists"

export function LocalPlaylistForm({ playlist, close }: { playlist?: LocalPlaylist; close: () => void }) {
  const { showNotice } = useLibrary()
  const [name, setName] = useState(playlist?.name ?? "")
  const [description, setDescription] = useState(playlist?.description ?? "")
  const [error, setError] = useState("")

  function submit(event: FormEvent) {
    event.preventDefault()
    try {
      saveLocalPlaylist({ id: playlist?.id, name, description })
      close()
      showNotice(playlist ? "已更新本地歌单" : "已创建本地歌单")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存歌单失败")
    }
  }

  return <form className="grid gap-3" onSubmit={submit}>
    <DialogHeader><DialogTitle>{playlist ? "编辑本地歌单" : "新建本地歌单"}</DialogTitle></DialogHeader>
    <FieldGroup className="gap-3">
      <Field>
        <FieldLabel htmlFor="local-playlist-name">歌单名称</FieldLabel>
        <Input id="local-playlist-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={40} />
      </Field>
      <Field>
        <FieldLabel htmlFor="local-playlist-description">歌单简介</FieldLabel>
        <Textarea id="local-playlist-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={800} />
      </Field>
      {error && <FieldError>{error}</FieldError>}
    </FieldGroup>
    <DialogFooter>
      <Button type="button" variant="outline" onClick={close}>取消</Button>
      <Button type="submit" disabled={!name.trim()}>保存</Button>
    </DialogFooter>
  </form>
}

export function LocalPlaylistSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const playlists = useLocalPlaylists()
  const [open, setOpen] = useState(false)
  return <div className="grid gap-1">
    <Button variant="ghost" size="sm" className="justify-start" onClick={() => setOpen(true)}><Plus />新建本地歌单</Button>
    {playlists.map((playlist) => <Link className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted" key={playlist.id}
      to={`/playlist?id=${playlist.id}`} onClick={onNavigate}>
      <ListMusic className="size-4 shrink-0" />
      <span className="truncate">{playlist.name}</span>
    </Link>)}
    {open && <Dialog open onOpenChange={setOpen}><DialogContent><LocalPlaylistForm close={() => setOpen(false)} /></DialogContent></Dialog>}
  </div>
}
