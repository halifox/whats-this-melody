'use client'

import { PageHeader } from "@/features/shell/page-header"
import { parseAsString, useQueryStates, parseAsStringLiteral } from "nuqs"
import { useCallback, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { AlertCircle, MessageCircle } from "lucide-react"
import { Alert, AlertAction, AlertTitle } from "@/components/ui/alert"
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SkeletonLine } from "@/components/ui/skeleton-line"
import { Skeleton } from "@/components/ui/skeleton"
import { ResourceActions } from "@/features/catalog/resource-actions"
import { useCoverVisible } from "@/features/settings/preferences"
import { usePlayer } from "@/features/player/player-context"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { secureMediaUrl } from "@/features/netease/tracks"
import { CommentPanel } from "./comments"
import { readVideoSources, type VideoUrlResponse } from "./media-model"
import { MediaStatus } from "./media-status"

interface VideoCreator {
  nickname?: string
  name?: string
  userName?: string
}

export interface VideoMetadata {
  name?: string
  title?: string
  cover?: string
  coverUrl?: string
  desc?: string
  description?: string
  publishTime?: string | number
  updateTime?: number
  createTime?: number
  playCount?: number
  praisedCount?: number
  subCount?: number
  subscribeCount?: number
  commentCount?: number
  shareCount?: number
  artistName?: string
  artists?: { id: number | string; name: string }[]
  creator?: VideoCreator | VideoCreator[]
  videoGroup?: { id?: number; name: string }[]
  tags?: ({ name: string } | string)[]
  brs?: { br: string | number }[] | Record<string, unknown>
  resolutions?: { resolution: string | number }[]
}

interface VideoStats {
  likedCount?: number
  subCount?: number
  subscribeCount?: number
  commentCount?: number
  shareCount?: number
}

export interface VideoSource {
  provider: string
  loadMetadata: (signal: AbortSignal) => Promise<VideoMetadata>
  loadUrl: (signal: AbortSignal) => Promise<string | readonly string[]>
  artistHref: (id: string | number) => string
  actions: (title: string) => ReactNode
}

export function VideoDetail({ id, type, autoplay, source }: { id: string; type: "video" | "mv"; autoplay: boolean; source?: VideoSource }) {
  const player = usePlayer()
  const ref = useRef<HTMLVideoElement>(null)
  const restore = useRef({ position: 0, play: autoplay })
  const coverVisible = useCoverVisible("videoDetail")
  const attachVideo = useCallback((video: HTMLVideoElement | null) => {
    ref.current = video
    if (!video) return
    return () => {
      // Capture at replacement so playback can continue while the URL request is pending.
      if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
        restore.current = { position: video.currentTime, play: !video.paused }
      }
      ref.current = null
    }
  }, [])
  const [retainedUrl, setRetainedUrl] = useState<string>()
  const [selected, setSelected] = useState<number>()
  const [failedUrl, setFailedUrl] = useState<string>()
  const detail = useQuery({
    queryKey: ["video", type, id, source?.provider],
    queryFn: async ({ signal }) => {
      if (source) return source.loadMetadata(signal)
      const { data: result } = await axios.get<{ data?: VideoMetadata }>(
        "/" + type + "/detail",
        { params: type === "mv" ? { mvid: id } : { id }, signal },
      )
      if (!result.data) throw new Error("未找到视频详情")
      return result.data
    },
  })
  const stats = useQuery({
    queryKey: ["video-stats", type, id, source?.provider],
    enabled: !source,
    queryFn: async ({ signal }) => {
      const { data } = await axios.get<VideoStats & { data?: VideoStats }>("/" + type + "/detail/info", {
        params: type === "mv" ? { mvid: id } : { vid: id },
        signal,
      })
      return { ...data, ...data.data }
    },
  })
  const metadata = detail.data
  const bitrates = metadata?.brs
  const resolutions = [...new Set(
    [
      ...(Array.isArray(bitrates) ? bitrates.map((item) => item?.br) : Object.keys(bitrates ?? {})),
      ...(metadata?.resolutions ?? []).map((item) => item?.resolution),
    ].map(Number).filter((number) => Number.isFinite(number) && number > 0),
  )].sort((left, right) => right - left)
  const resolution = selected && resolutions.includes(selected)
    ? selected
    : resolutions.find((item) => item <= 720) ?? resolutions.at(-1)
  const stream = useQuery({
    queryKey: ["video-stream", type, id, resolution, source?.provider],
    placeholderData: keepPreviousData,
    enabled: !!metadata,
    queryFn: async ({ signal }) => {
      if (source) return source.loadUrl(signal)
      const { data: response } = await axios.get<VideoUrlResponse>(
        "/" + type + "/url",
        { params: { id, r: resolution, resolution: type === "video" ? resolution : undefined }, signal },
      )
      const url = readVideoSources(response)
      if (!url) throw new Error("没有可用的视频播放地址")
      return url
    },
  })
  const currentSource = stream.data || retainedUrl
  const currentUrl = typeof currentSource === "string" ? currentSource : currentSource?.[0]
  const name = metadata?.name || metadata?.title || (type === "mv" ? "MV" : "视频")
  const commentsType = type === "mv" ? 1 : 5
  const commentCount = stats.data?.commentCount ?? metadata?.commentCount
  const numbers = [
    [metadata?.playCount, "次播放"],
    [stats.data?.likedCount ?? metadata?.praisedCount, "赞"],
    [commentCount, "条评论"],
    [stats.data?.subCount ?? stats.data?.subscribeCount ?? metadata?.subCount ?? metadata?.subscribeCount, "次收藏"],
    [stats.data?.shareCount ?? metadata?.shareCount, "次分享"],
  ] as const
  const tags = [...new Set((metadata?.tags?.length ? metadata.tags : metadata?.videoGroup ?? [])
    .map((tag) => typeof tag === "string" ? tag : tag?.name).filter(Boolean))]
  const creator = Array.isArray(metadata?.creator) ? metadata.creator[0] : metadata?.creator
  const date = metadata?.publishTime || metadata?.updateTime || metadata?.createTime
  const streamName = resolution ? `${resolution}p 清晰度` : "视频"
  const streamError = stream.error && currentUrl ? new Error(`${streamName}加载失败，已保留当前画面。${stream.error.message}`) : stream.error
  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      {!metadata && !detail.isPending && <PageHeader title={name} />}
      <MediaStatus error={detail.error} retry={() => { void detail.refetch() }} />
      {(metadata || detail.isPending) && <Card aria-busy={detail.isPending}>
        <CardHeader>
          <PageHeader title={metadata ? name : <SkeletonLine className="w-40 sm:w-64" />} description={metadata ? <>
            {metadata.artists?.length
              ? metadata.artists.map((artist) => <Link key={artist.id} className="hover:text-foreground hover:underline"
                href={source ? source.artistHref(artist.id) : `/wyy/artist/songs?id=${artist.id}`}>{artist.name}</Link>)
              : (metadata.artistName || creator?.nickname || creator?.name || creator?.userName)}
            {date && <time>{typeof date === "number" ? new Date(date).toLocaleDateString("zh-CN") : date}</time>}
            {numbers.map(([value, label]) => typeof value === "number" && <span key={label}>{value.toLocaleString("zh-CN")} {label}</span>)}
          </> : <SkeletonLine className="w-32" />} />
          <CardAction>{metadata ? (source ? source.actions(name) : <ResourceActions kind={type} id={id} name={name} />) : <Skeleton className="h-8 w-24" />}</CardAction>
        </CardHeader>
        <CardContent className="grid min-w-0 grid-cols-1 gap-3" aria-label="视频播放" aria-busy={detail.isPending || stream.isFetching}>
          <div className="relative aspect-video max-h-[70vh] overflow-hidden rounded-lg bg-muted">
            {currentUrl && <video key={currentUrl} ref={attachVideo} controls playsInline className="block size-full"
              aria-label={name} src={typeof currentSource === "string" ? currentUrl : undefined}
              poster={coverVisible ? secureMediaUrl(metadata?.cover || metadata?.coverUrl) : undefined}
              onPlay={() => player.pause()}
              onError={() => setFailedUrl(currentUrl)}
              onLoadedMetadata={(event) => {
                const video = event.currentTarget
                video.currentTime = restore.current.position
                if (restore.current.play) void video.play().catch(() => undefined)
                restore.current = { position: 0, play: false }
              }}
            >{typeof currentSource !== "string" && currentSource?.map((url) => <source key={url} src={url} type="video/mp4" />)}</video>}
            {!currentUrl && (detail.isPending || stream.isPending
              ? <div role="status" aria-label="正在加载视频" className="size-full"><Skeleton className="size-full" /></div>
              : <div className="grid size-full place-items-center p-3"><MediaStatus error={streamError} retry={() => { void stream.refetch() }} /></div>)}
            {currentUrl && stream.isFetching && <p role="status" className="pointer-events-none absolute start-2 top-2 rounded-md bg-background px-2 py-1 text-sm">
              正在加载 {streamName}，暂时保留当前画面
            </p>}
            {currentUrl && streamError && <div className="absolute inset-x-2 top-2">
              <MediaStatus error={streamError} retry={() => { void stream.refetch() }} />
            </div>}
            {currentUrl && failedUrl === currentUrl && <Alert variant="destructive" className="absolute inset-x-2 bottom-10 w-auto">
              <AlertCircle />
              <AlertTitle>视频播放失败</AlertTitle>
              <AlertAction><Button size="sm" variant="outline" onClick={() => {
                setFailedUrl(undefined)
                ref.current?.load()
                void stream.refetch()
              }}>重新加载</Button></AlertAction>
            </Alert>}
          </div>
          <div role="group" aria-label="视频操作" className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden">
            {resolution && resolutions.length > 1 && (
              <FieldGroup className="w-24">
                <Field>
                  <FieldLabel className="sr-only" htmlFor="video-resolution">视频清晰度</FieldLabel>
                  <Select value={String(resolution)} onValueChange={(value) => {
                    if (!value) return
                    if (ref.current) {
                      setRetainedUrl(ref.current.getAttribute("src") || undefined)
                    }
                    setFailedUrl(undefined)
                    setSelected(Number(value))
                  }}>
                    <SelectTrigger id="video-resolution" aria-busy={detail.isPending || stream.isFetching}><SelectValue>{resolution}p</SelectValue></SelectTrigger>
                    <SelectContent>
                      <SelectGroup>{resolutions.map((item) => <SelectItem value={String(item)} key={item}>{item}p</SelectItem>)}</SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </FieldGroup>
            )}
            {!source && <Link className={buttonVariants({ variant: "outline", size: "sm" })} href={`/wyy/comment?${new URLSearchParams({ id, type: String(commentsType) })}`}>
              <MessageCircle data-icon="inline-start" />全部评论
            </Link>}
          </div>
          <MediaStatus error={stats.error} retry={() => { void stats.refetch() }} />
          {(metadata?.description || metadata?.desc) && <p className="whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">{metadata.description || metadata.desc}</p>}
          {!!tags.length && <div className="flex flex-wrap gap-2">{tags.map((tag) => (
            <Badge className="max-w-full whitespace-normal [overflow-wrap:anywhere]" key={tag} variant="secondary">{tag}</Badge>
          ))}</div>}
        </CardContent>
      </Card>}
      {!source && <div hidden={detail.isPending || stats.isPending}>
        <CommentPanel id={id} type={commentsType} video showAvatars={coverVisible} />
      </div>}
    </div>
  )
}

export function VideoPage() {
  const [{ id, type, autoplay }] = useQueryStates({
    id: parseAsString,
    type: parseAsStringLiteral(["mv", "video"]).withDefault("mv"),
    autoplay: parseAsStringLiteral(["0", "1"]).withDefault("1"),
  })
  return id ? <VideoDetail key={`${type}:${id}`} id={id} type={type} autoplay={autoplay === "1"} /> : redirect("/wyy/403")
}
