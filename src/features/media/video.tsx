'use client'

import { parseAsString, useQueryStates, parseAsStringLiteral } from "nuqs"
import { useRef, useState } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { MessageCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { usePlayer } from "@/features/player/player-context"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { secureMediaUrl } from "@/lib/netease"
import { CommentPanel } from "./comments"
import { readVideoSources, type VideoUrlResponse } from "./media-model"
import { MediaStatus } from "./media-status"

interface VideoMetadata {
  name?: string
  title?: string
  cover?: string
  coverUrl?: string
  desc?: string
  description?: string
  publishTime?: string | number
  playCount?: number
  praisedCount?: number
  commentCount?: number
  shareCount?: number
  artistName?: string
  artists?: { id: number; name: string }[]
  creator?: { nickname?: string }
  videoGroup?: { id?: number; name: string }[]
  tags?: { name: string }[] | string[]
  brs?: { br: number }[] | Record<string, string>
  resolutions?: { resolution: number }[]
}

interface VideoStats {
  likedCount?: number
  commentCount?: number
  shareCount?: number
}

function VideoDetail({ id, type }: { id: string; type: "video" | "mv" }) {
  const player = usePlayer()
  const ref = useRef<HTMLVideoElement>(null)
  const restore = useRef({ position: 0, play: false })
  const [selected, setSelected] = useState<number>()
  const [failedUrl, setFailedUrl] = useState<string>()
  const detail = useQuery({
    queryKey: ["video", type, id],
    queryFn: async ({ signal }) => {
      const { data: result } = await axios.get<{ data?: VideoMetadata }>(
        "/" + type + "/detail",
        { params: type === "mv" ? { mvid: id } : { id }, signal },
      )
      if (!result.data) throw new Error("未找到视频详情")
      return result.data
    },
  })
  const stats = useQuery({
    queryKey: ["video-stats", type, id],
    queryFn: ({ signal }) => axios.get<VideoStats>("/" + type + "/detail/info", { params: type === "mv" ? { mvid: id } : { vid: id }, signal }).then(({ data }) => data),
  })
  const metadata = detail.data
  const bitrates = metadata?.brs
  const resolutions = [...new Set(
    Array.isArray(bitrates) ? bitrates.map((item) => item.br)
      : bitrates ? Object.keys(bitrates).map(Number)
      : (metadata?.resolutions ?? []).map((item) => item.resolution),
  )].filter((number) => number > 0).sort((left, right) => right - left)
  const resolution = selected ?? resolutions.find((item) => item <= 720) ?? resolutions.at(-1)
  const stream = useQuery({
    queryKey: ["video-stream", type, id, resolution],
    enabled: !!metadata,
    queryFn: async ({ signal }) => {
      const { data: response } = await axios.get<VideoUrlResponse>(
        "/" + type + "/url",
        { params: { id, r: resolution, resolution: type === "video" ? resolution : undefined }, signal },
      )
      const url = readVideoSources(response)
      if (!url) throw new Error("没有可用的视频播放地址")
      return url
    },
  })
  const name = metadata?.name || metadata?.title || (type === "mv" ? "MV" : "视频")
  const commentsType = type === "mv" ? 1 : 5
  const commentCount = stats.data?.commentCount ?? metadata?.commentCount
  const numbers = [
    [metadata?.playCount, "次播放"],
    [stats.data?.likedCount ?? metadata?.praisedCount, "赞"],
    [commentCount, "条评论"],
    [stats.data?.shareCount ?? metadata?.shareCount, "次分享"],
  ] as const
  const tags = metadata?.tags ?? metadata?.videoGroup ?? []
  return (
    <div className="grid gap-6">
      <MediaStatus pending={detail.isPending} error={detail.error} retry={() => { void detail.refetch() }} />
      {metadata && <>
        <header className="grid gap-2">
          <h1 className="text-3xl font-semibold break-words">{name}</h1>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
            {metadata.artists?.length
              ? metadata.artists.map((artist) => <Link key={artist.id} className="hover:text-foreground hover:underline" href={`/artist?id=${artist.id}`}>{artist.name}</Link>)
              : (metadata.artistName || metadata.creator?.nickname)}
            {metadata.publishTime && <time>{typeof metadata.publishTime === "number" ? new Date(metadata.publishTime).toLocaleDateString("zh-CN") : metadata.publishTime}</time>}
            {numbers.map(([value, label]) => typeof value === "number" && <span key={label}>{value.toLocaleString("zh-CN")} {label}</span>)}
          </div>
        </header>
        <section className="grid gap-3" aria-label="视频播放">
          {stream.data && (
            <video key={stream.data} ref={ref} controls playsInline className="aspect-video max-h-[70vh] w-full rounded-xl bg-black"
              aria-label={name} src={stream.data} poster={secureMediaUrl(metadata.cover || metadata.coverUrl)}
              onPlay={() => player.pause()}
              onError={() => setFailedUrl(stream.data)}
              onLoadedMetadata={(event) => {
                const video = event.currentTarget
                video.currentTime = restore.current.position
                if (restore.current.play) void video.play().catch(() => undefined)
                restore.current = { position: 0, play: false }
              }}
            />
          )}
          <MediaStatus pending={stream.isPending} error={stream.error} retry={() => { void stream.refetch() }} />
          {stream.data && failedUrl === stream.data && <div className="flex flex-wrap items-center gap-3 text-sm text-destructive" role="alert">
            视频播放失败
            <Button size="sm" variant="outline" onClick={() => {
              setFailedUrl(undefined)
              ref.current?.load()
              void stream.refetch()
            }}>重新加载</Button>
          </div>}
          <div className="flex flex-wrap items-center gap-3">
            {resolution && resolutions.length > 1 && <Select value={String(resolution)} onValueChange={(value) => {
              if (!value) return
              if (ref.current) {
                restore.current = { position: ref.current.currentTime, play: !ref.current.paused }
              }
              setFailedUrl(undefined)
              setSelected(Number(value))
            }}>
              <SelectTrigger aria-label="视频清晰度"><SelectValue>{resolution}p</SelectValue></SelectTrigger>
              <SelectContent>{resolutions.map((item) => <SelectItem value={String(item)} key={item}>{item}p</SelectItem>)}</SelectContent>
            </Select>}
            <Button nativeButton={false} render={<Link href={`/comment?${new URLSearchParams({ id, type: String(commentsType) })}`} />} variant="outline" size="sm"><MessageCircle />全部评论</Button>
          </div>
          {(metadata.description || metadata.desc) && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{metadata.description || metadata.desc}</p>}
          {!!tags.length && <div className="flex flex-wrap gap-2">{tags.map((tag) => {
            const name = typeof tag === "string" ? tag : tag.name
            return <Badge key={name} variant="secondary">{name}</Badge>
          })}</div>}
        </section>
      </>}
      <CommentPanel id={id} type={commentsType} video />
    </div>
  )
}

export function VideoPage() {
  const [{ id, type }] = useQueryStates({
    id: parseAsString,
    type: parseAsStringLiteral(["mv", "video"]).withDefault("mv"),
  })
  return id ? <VideoDetail key={`${type}:${id}`} id={id} type={type} /> : redirect("/403")
}
