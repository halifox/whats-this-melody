import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { useState } from "react"
import { useForm } from "@tanstack/react-form"
import { CircleAlert, ListMusic, Plus } from "lucide-react"
import { z } from "zod"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { PlayerTrack } from "@/features/player/engine/player"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Spinner } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { Combobox, ComboboxChip, ComboboxChips, ComboboxChipsInput, ComboboxContent, ComboboxEmpty, ComboboxItem, ComboboxList, ComboboxValue } from "@/components/ui/combobox"
import { Switch } from "@/components/ui/switch"
import { changePlaylistTracks } from "./library-mutations"
import { useLibraryCollection } from "./library-queries"
import { useLibrary } from "./library-context"

export interface PlaylistValues {
  id: string
  name?: string
  description?: string
  tags?: string[]
  privacy?: number
  nameLocked?: boolean
}

function asError(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

const playlistSchema = z.object({
  name: z.string().trim().min(1, "请输入歌单名称"),
  description: z.string(),
  tags: z.array(z.string()),
  isPrivate: z.boolean(),
})

const playlistTagSelectionSchema = playlistSchema.shape.tags.max(3)

export function PlaylistForm({ playlist, close, afterCreate }: {
  playlist?: PlaylistValues; close: () => void; afterCreate?: (id: string, cookie: string) => Promise<void>
}) {
  const { profile, showNotice, getActiveAccount } = useLibrary()
  const queryClient = useQueryClient()
  const categories = useQuery({
    queryKey: ["netease", "library-playlist-tags"],
    queryFn: ({ signal }) => axios.get<{
      code: number; categories?: Record<string, string>; sub?: { name: string; category: number }[]
    }>("/playlist/catlist", {
      params: { timestamp: Date.now() }, signal, netease: { noCookie: true, checkCode: "library" },
    }).then(({ data }) => data),
    enabled: !!playlist, staleTime: 60 * 60 * 1000,
  })
  const tagOptions = [...new Set([...(categories.data?.sub?.map(({ name }) => name) ?? []), ...(playlist?.tags ?? [])])]
  const [error, setError] = useState("")
  const [createdId, setCreatedId] = useState<string | null>(null)
  const title = playlist ? "编辑歌单" : "新建歌单"

  const form = useForm({
    defaultValues: {
      name: playlist?.name ?? "",
      description: playlist?.description ?? "",
      tags: playlist?.tags ?? [],
      isPrivate: playlist?.privacy === 10,
    },
    validators: { onSubmit: playlistSchema },
    onSubmit: async ({ value: { name, description, tags, isPrivate } }) => {
      const account = getActiveAccount()
      if (!account) return
      setError("")
      try {
        if (playlist) {
          await axios.get("/playlist/update", {
            params: {
              id: playlist.id, cookie: account.cookie, name: name.trim(), desc: description,
              tags: tags.join(";"), timestamp: Date.now(),
            },
            netease: { checkCode: "library" },
          })
          if (playlist.privacy === 10 && !isPrivate) {
            await axios.get("/playlist/privacy", {
              params: { id: playlist.id, cookie: account.cookie, timestamp: Date.now() }, netease: { checkCode: "library" },
            })
          }
        } else {
          let id = createdId
          if (!id) {
            const { data: result } = await axios.get<{ id?: number; playlist?: { id: number } }>("/playlist/create", {
              params: {
                name: name.trim(), cookie: account.cookie, privacy: isPrivate ? 10 : undefined, type: "NORMAL",
                timestamp: Date.now(),
              },
              netease: { checkCode: "library" },
            })
            id = String(result.playlist?.id ?? result.id ?? "")
            if (!id) throw new Error("服务未返回新歌单 ID")
            setCreatedId(id)
          }
          await afterCreate?.(id, account.cookie)
        }
        close()
        showNotice(playlist ? "已更新歌单" : "已创建歌单", "success")
      } catch (reason) {
        setError(asError(reason, "保存歌单失败"))
      } finally {
        void queryClient.invalidateQueries({ queryKey: ["library", profile?.id] })
        if (playlist) void queryClient.invalidateQueries({ queryKey: ["playlist", playlist.id] })
      }
    },
  })

  return (
    <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault()
      if (!form.state.isSubmitting) void form.handleSubmit()
    }}>
      <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
      <FieldGroup className="gap-3">
        <form.Field name="name">
          {(field) => <Field data-invalid={!field.state.meta.isValid} data-disabled={!!createdId || playlist?.nameLocked}>
            <FieldLabel htmlFor="library-playlist-name">歌单名称</FieldLabel>
            <Input id="library-playlist-name" name={field.name} maxLength={40} value={field.state.value}
              onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.target.value)}
              aria-invalid={!field.state.meta.isValid} aria-describedby={!field.state.meta.isValid ? "library-playlist-name-error" : undefined} required disabled={!!createdId || playlist?.nameLocked} />
            <FieldError id="library-playlist-name-error" errors={field.state.meta.errors} />
          </Field>}
        </form.Field>
        {playlist && <>
          <form.Field name="description">
            {(field) => <Field>
              <FieldLabel htmlFor="library-playlist-desc">歌单简介</FieldLabel>
              <Textarea id="library-playlist-desc" name={field.name} maxLength={800} value={field.state.value}
                onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.target.value)} />
            </Field>}
          </form.Field>
          <form.Field name="tags">
            {(field) => <Field>
              <FieldLabel htmlFor="library-playlist-tags">标签</FieldLabel>
              <Combobox items={tagOptions} multiple value={field.state.value} onValueChange={(value) => {
                if (playlistTagSelectionSchema.safeParse(value).success) field.handleChange(value)
                else showNotice("最多只能选择 3 个标签", "warning")
              }}>
                <ComboboxChips>
                  <ComboboxValue>{field.state.value.map((tag) => <ComboboxChip key={tag}>{tag}</ComboboxChip>)}</ComboboxValue>
                  <ComboboxChipsInput id="library-playlist-tags" onBlur={field.handleBlur}
                    placeholder={categories.isLoading ? "正在加载标签…" : "搜索歌单标签"} />
                </ComboboxChips>
                <ComboboxContent>
                  <ComboboxEmpty>未找到歌单标签</ComboboxEmpty>
                  <ComboboxList>{(tag) => <ComboboxItem key={tag} value={tag}>{tag}</ComboboxItem>}</ComboboxList>
                </ComboboxContent>
              </Combobox>
              {categories.error && <FieldDescription>标签加载失败，现有标签将保留。</FieldDescription>}
            </Field>}
          </form.Field>
        </>}
        {(!playlist || playlist.privacy === 10) && <form.Field name="isPrivate">
          {(field) => <Field orientation="horizontal" data-disabled={!!createdId}>
            <Switch id="library-playlist-private" name={field.name} checked={field.state.value}
              onBlur={field.handleBlur} onCheckedChange={field.handleChange} disabled={!!createdId} />
            <FieldLabel htmlFor="library-playlist-private">设为隐私歌单</FieldLabel>
          </Field>}
        </form.Field>}
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>取消</Button>
        <form.Subscribe selector={(state) => ({ submitting: state.isSubmitting, name: state.values.name })}>
          {({ submitting, name }) => <Button type="submit" disabled={submitting || !playlistSchema.shape.name.safeParse(name).success}>
            {submitting && <Spinner data-icon="inline-start" />}{createdId ? "重试添加歌曲" : "保存"}
          </Button>}
        </form.Subscribe>
      </DialogFooter>
    </form>
  )
}

export function PlaylistPickerList({ items, pending, choose }: {
  items: readonly { id: string; name: string }[]; pending: boolean; choose: (id: string) => void
}) {
  if (!items.length) return null
  return <ItemGroup className="max-h-72 gap-2 overflow-y-auto">
    {items.map((item) => <Item key={item.id} variant="outline" size="sm" role="listitem" className="flex-nowrap">
      <ItemMedia variant="icon"><ListMusic /></ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="max-w-full truncate" title={item.name}>{item.name}</ItemTitle>
      </ItemContent>
      <ItemActions>
        <Button size="sm" variant="ghost" aria-label={`添加到「${item.name}」`} disabled={pending} onClick={() => choose(item.id)}>添加</Button>
      </ItemActions>
    </Item>)}
  </ItemGroup>
}

export function AddToPlaylistDialog({ tracks, close, returnFocus }: {
  tracks: readonly PlayerTrack[]
  close: () => void
  returnFocus?: HTMLElement | null
}) {
  const { profile, showNotice, getActiveAccount } = useLibrary()
  const queryClient = useQueryClient()
  const collection = useLibraryCollection("playlists")
  const [creating, setCreating] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const own = collection.data?.filter((item) => item.ownerId === profile?.id) ?? []

  async function add(playlistId: string, cookie: string) {
    await changePlaylistTracks(playlistId, tracks, "add", cookie)
    void queryClient.invalidateQueries({ queryKey: ["library", profile?.id] })
    void queryClient.invalidateQueries({ queryKey: ["playlist", playlistId] })
  }

  async function choose(playlistId: string) {
    const account = getActiveAccount()
    if (!account || pending) return
    setPending(true)
    setError("")
    try {
      await add(playlistId, account.cookie)
      close()
      showNotice("已添加到歌单", "success")
    } catch (reason) {
      setError(asError(reason, "添加到歌单失败"))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close() }}>
      <DialogContent finalFocus={returnFocus ? () => returnFocus : undefined}>
        {creating ? <>
          <Button variant="outline" onClick={() => setCreating(false)}>返回选择歌单</Button>
          <PlaylistForm close={close} afterCreate={add} />
        </> : <>
          <DialogHeader>
            <DialogTitle>添加到歌单</DialogTitle>
            <DialogDescription>已选择 {tracks.length} 首歌曲</DialogDescription>
          </DialogHeader>
          {collection.isPending && <div className="flex items-center gap-2 text-muted-foreground" role="status"><Spinner />正在加载歌单…</div>}
          {(collection.error || error) && <Alert variant="destructive"><CircleAlert /><AlertDescription>{error || collection.error?.message}{collection.error && <Button variant="outline" disabled={collection.isFetching} onClick={() => void collection.refetch()}>重试加载歌单</Button>}</AlertDescription></Alert>}
          {!collection.isPending && !collection.error && own.length === 0 && <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon"><ListMusic /></EmptyMedia>
              <EmptyTitle>暂无可添加的歌单</EmptyTitle>
            </EmptyHeader>
          </Empty>}
          <PlaylistPickerList items={own} pending={pending} choose={(id) => void choose(id)} />
          <DialogFooter><Button variant="outline" disabled={pending} onClick={() => setCreating(true)}>
            <Plus data-icon="inline-start" />新建歌单
          </Button></DialogFooter>
        </>}
      </DialogContent>
    </Dialog>
  )
}
