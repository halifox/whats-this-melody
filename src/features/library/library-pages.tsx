'use client'

import { useState, type ReactNode } from "react"
import { useForm } from "@tanstack/react-form"
import { z } from "zod"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CircleAlert, Heart, ListMusic, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Progress, ProgressLabel } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { ArtistAvatar, CatalogState, CatalogNavigation, CatalogTracks, Cover } from "@/features/catalog/catalog-content"
import { usePlayer } from "@/features/player/player-context"
import type { PlayerTrack } from "@/features/player/engine/player"
import { SongActions } from "@/features/song-actions"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { toNeteaseTrack, type NeteaseSong } from "@/lib/netease"
import { HeartbeatModeButton } from "./heartbeat-mode-button"
import { PlaylistSortButton } from "./playlist-sort-button"
import { useLibrary } from "./library-context"
import { CreatePlaylistButton, PlaylistLibraryActions } from "./library-controls"
import { changePlaylistTracks } from "./library-mutations"
import {
  fetchCloudSongs, fetchDailySongs, fetchLikedSongs, libraryLabels, useLibraryCollection,
  type LibraryItem, type LibraryKind,
} from "./library-queries"

function LibraryAccess({ title, publicOnly, children }: { title: string; publicOnly?: boolean; children: ReactNode }) {
  const { profile, mode, isRestoring, openLogin } = useLibrary()

  return <section className="flex flex-col gap-6">
    <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
    {isRestoring ? <CatalogState pending>{null}</CatalogState> : profile && (publicOnly || mode !== "uid") ? children : (
      <Card>
        <CardContent>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon"><ListMusic /></EmptyMedia>
              <EmptyTitle>{mode === "uid" ? "使用完整账号登录后即可查看" : "登录后即可查看"}</EmptyTitle>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => openLogin()}>{mode === "uid" ? "使用网易云音乐账号登录" : "登录"}</Button>
            </EmptyContent>
          </Empty>
        </CardContent>
      </Card>
    )}
  </section>
}

const detailPath: Record<LibraryKind, string> = {
  playlists: "/playlist", albums: "/album", artists: "/artist", videos: "/video", radios: "/radio",
}

function itemUrl(kind: LibraryKind, item: LibraryItem) {
  const params = new URLSearchParams({ id: item.id })
  if (kind === "videos") params.set("type", typeof item.videoType === "number" && item.videoType !== 0 ? "video" : "mv")
  return `${detailPath[kind]}${kind === "artists" ? "/songs" : ""}?${params}`
}

export function LibraryPage({ kind }: { kind: LibraryKind }) {
  const { profile, mode, canManageLibrary } = useLibrary()
  const collection = useLibraryCollection(kind)
  const [owned, setOwned] = useState(true)
  const entries = collection.data?.filter((entry) => kind !== "playlists" || (entry.ownerId === profile?.id) === owned) ?? []
  const tabs = mode === "uid" ? { playlists: libraryLabels.playlists } : libraryLabels

  return <LibraryAccess title="我的收藏" publicOnly={kind === "playlists"}>
    <CatalogNavigation root="/like" tabs={tabs} />
    {kind === "playlists" && <div className="flex flex-wrap items-center justify-between gap-2">
      <ToggleGroup aria-label="歌单归属" variant="outline" value={[owned ? "owned" : "saved"]}
        onValueChange={([value]) => { if (value) setOwned(value === "owned") }}>
        <ToggleGroupItem value="owned">我创建的</ToggleGroupItem>
        <ToggleGroupItem value="saved">我收藏的</ToggleGroupItem>
      </ToggleGroup>
      {canManageLibrary && <CreatePlaylistButton />}
    </div>}
    <CatalogState pending={collection.isPending} error={collection.error} empty={entries.length === 0} retry={collection.refetch}>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {entries.map((item) => <li key={item.id} className="min-w-0">
          <Link href={itemUrl(kind, item)} className="group block h-full rounded-md focus-visible:outline-2 focus-visible:outline-ring">
            <Card size="sm" className="h-full">
              <CardContent>
                {kind === "artists" ? <ArtistAvatar url={item.image} className="mx-auto size-20" />
                  : <Cover url={item.image} className={kind === "videos" ? "aspect-video rounded-md" : "aspect-square rounded-md"} />}
              </CardContent>
              <CardHeader>
                <CardTitle className="truncate group-hover:underline" title={item.name}>{item.name}</CardTitle>
                {item.detail && <CardDescription className="truncate">{item.detail}</CardDescription>}
              </CardHeader>
            </Card>
          </Link>
        </li>)}
      </ul>
    </CatalogState>
  </LibraryAccess>
}

interface SongListProps {
  tracks?: PlayerTrack[]
  pending?: boolean
  error?: Error | null
  refresh?: () => unknown
  commands?: ReactNode
  onRemove?: (tracks: readonly PlayerTrack[]) => void | Promise<void>
  onMatch?: (track: PlayerTrack) => void
  onDislike?: (track: PlayerTrack) => Promise<void>
}

function LibrarySongRowActions({ track, onRemove, onMatch, onDislike }: {
  track: PlayerTrack
  onRemove?: SongListProps["onRemove"]
  onMatch?: SongListProps["onMatch"]
  onDislike?: SongListProps["onDislike"]
}) {
  const { likedSongIds, toggleSongLike, canManageLibrary } = useLibrary()
  const liked = likedSongIds.has(track.id)
  return <>
    {canManageLibrary && <Button variant="ghost" size="icon-sm" aria-label={liked ? "取消喜欢" : "喜欢"} aria-pressed={liked} onClick={() => void toggleSongLike(track.id)}>
      <Heart className={liked ? "fill-current text-primary" : ""} />
    </Button>}
    <SongActions track={track} onRemoveFromPlaylist={onRemove} onMatchCloudTrack={onMatch} onDislike={onDislike} />
  </>
}

function LibrarySongList({ tracks = [], pending, error, refresh, commands, onRemove, onMatch, onDislike }: SongListProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>歌曲</CardTitle>
        <CardDescription>{tracks.length} 首</CardDescription>
        {(commands || refresh) && <div className="flex flex-wrap items-center gap-2">
          {commands}
          {refresh && <Button aria-label="刷新" variant="outline" size="icon-sm" onClick={() => void refresh()}><RefreshCw /></Button>}
        </div>}
      </CardHeader>
      <CardContent>
        <CatalogState pending={pending} error={error} empty={tracks.length === 0} retry={refresh}>
          <CatalogTracks tracks={tracks} filterable onRemoveFromPlaylist={onRemove}
            trackActions={(track) => <LibrarySongRowActions track={track} onRemove={onRemove} onMatch={onMatch} onDislike={onDislike} />} />
        </CatalogState>
      </CardContent>
    </Card>
  )
}

function dailyDate() {
  const date = new Date()
  date.setHours(date.getHours() - 6)
  return date.toDateString()
}

export function DailySongsPage() {
  const { profile, mode, canManageLibrary, isRestoring, requireAccount, getActiveAccount, showNotice } = useLibrary()
  const queryClient = useQueryClient()
  const key = ["library", profile?.id, mode, "daily", dailyDate()] as const
  const daily = useQuery({
    queryKey: key, queryFn: ({ signal }) => fetchDailySongs(signal),
    enabled: canManageLibrary && !isRestoring, staleTime: Infinity,
  })

  async function dislike(song: PlayerTrack) {
    if (!requireAccount()) return
    const account = getActiveAccount()
    if (!account) return
    await axios.get("/recommend/songs/dislike", {
      params: { id: song.id, cookie: account.cookie, timestamp: Date.now() }, netease: { checkCode: "library" },
    })
    queryClient.setQueryData<PlayerTrack[]>(key, (previous) => previous?.filter((track) => track.id !== song.id))
    showNotice("已减少此类歌曲推荐")
  }

  return <LibraryAccess title="每日推荐">
    <LibrarySongList tracks={daily.data} pending={daily.isPending} error={daily.error} refresh={daily.refetch} onDislike={dislike} />
  </LibraryAccess>
}

export function LikedSongsPage() {
  const { profile, mode, canManageLibrary, isRestoring, requireAccount, getActiveAccount, showNotice } = useLibrary()
  const queryClient = useQueryClient()
  const playlists = useLibraryCollection("playlists")
  const liked = playlists.data?.find((item) => item.ownerId === profile?.id && item.specialType === 5) ?? playlists.data?.[0]
  const key = ["library", profile?.id, mode, "likedTracks", liked?.id] as const
  const tracks = useQuery({
    queryKey: key, queryFn: ({ signal }) => fetchLikedSongs(liked!.id, signal, mode === "uid"),
    enabled: !!liked && !isRestoring, staleTime: 60_000,
  })

  async function remove(songs: readonly PlayerTrack[]) {
    if (!liked || !requireAccount()) return
    const account = getActiveAccount()
    if (!account) return
    await changePlaylistTracks(liked.id, songs, "del", account.cookie)
    await queryClient.invalidateQueries({ queryKey: ["library", profile?.id] })
    showNotice("已从我喜欢的音乐移除")
  }

  async function refresh() {
    await playlists.refetch()
    if (liked) await tracks.refetch()
  }

  return <LibraryAccess title="我喜欢的音乐" publicOnly>
    <LibrarySongList tracks={tracks.data} pending={playlists.isPending || (!!liked && tracks.isPending)}
      error={playlists.error ?? tracks.error} refresh={refresh} onRemove={canManageLibrary ? remove : undefined}
      commands={canManageLibrary && liked && <>
        <PlaylistLibraryActions playlistId={liked.id} ownerId={liked.ownerId} name={liked.name} />
        {(tracks.data?.length ?? 0) > 0 && <HeartbeatModeButton playlistId={liked.id} track={tracks.data?.[0]} />}
        <PlaylistSortButton tracks={tracks.data ?? []} playlistId={liked.id} />
      </>}
    />
  </LibraryAccess>
}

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
      showNotice("歌曲信息纠正成功")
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
              const invalid = !field.state.meta.isValid || !!error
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
                <FieldError id="match-target-error" errors={field.state.meta.errors}>{error}</FieldError>
              </Field>
            }}
          </form.Field>}
        </form.Subscribe>
      </FieldGroup>
    </form>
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
      if (!getActiveAccount()) return
      for (let index = player.queue.length - 1; index >= 0; index--) {
        if (player.queue[index].source === "netease" && ids.includes(player.queue[index].id)) player.removeAt(index)
      }
      setRemoving(null)
      showNotice("已从云盘删除")
      await cloud.refetch()
    },
  })

  return <LibraryAccess title="我的云盘">
    {cloud.data && <Card>
      <CardHeader>
        <CardTitle>存储空间</CardTitle>
        <CardDescription>{cloud.data.count || cloud.data.tracks.length} 首歌曲</CardDescription>
      </CardHeader>
      <CardContent>
        <Progress value={cloud.data.maxSize ? cloud.data.size / cloud.data.maxSize * 100 : 0}>
          <ProgressLabel>{(cloud.data.size / gibibyte).toFixed(2)} GB / {(cloud.data.maxSize / gibibyte).toFixed(0)} GB</ProgressLabel>
        </Progress>
      </CardContent>
    </Card>}
    <LibrarySongList tracks={cloud.data?.tracks} error={cloud.error} pending={cloud.isPending} refresh={cloud.refetch}
      onMatch={setMatching} onRemove={(tracks) => { remove.reset(); setRemoving(tracks) }} />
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
