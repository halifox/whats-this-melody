'use client'

import { parseAsString, useQueryStates, createParser } from "nuqs"
import { useState } from "react"
import { redirect } from "next/navigation"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { HeartHandshake, Play, ThumbsUp, UserRound } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useLibrary } from "@/features/library/library-context"
import { usePreferences } from "@/features/settings/preferences"
import { usePlayer } from "@/features/player/player-context"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { getNeteaseCookie, secureMediaUrl, toNeteaseTrack, type NeteaseSong } from "@/lib/netease"
import { commentPageParams, compileCommentFilter, episodeTrack, nextCommentPage, parseCommentType, type CommentSort, type CommentType, type RadioProgram } from "./media-model"
import { MediaStatus } from "./media-status"

interface CommentUser {
  userId?: number
  nickname?: string
  avatarUrl?: string
}

interface Comment {
  commentId: number
  user?: CommentUser
  content?: string
  time?: number
  timeStr?: string
  liked?: boolean
  likedCount?: number
  ipLocation?: { location?: string }
  beReplied?: { beRepliedCommentId: number; user?: CommentUser; content?: string }[]
}

interface CommentResponse {
  code?: number
  msg?: string
  data?: { comments?: Comment[]; totalCount?: number; hasMore?: boolean; cursor?: string | number }
}

interface CommentPanelProps {
  id: string
  type: CommentType
  video?: boolean
}

export function CommentPanel(props: CommentPanelProps) {
  const { profile, mode } = useLibrary()
  return <AccountCommentPanel key={JSON.stringify([props.id, props.type, profile?.id, mode])} {...props} />
}

function AccountCommentPanel({ id, type, video = false }: CommentPanelProps) {
  const { profile, mode, requireAccount } = useLibrary()
  const cache = useQueryClient()
  const [sort, setSort] = useState<CommentSort>(video ? 2 : 3)
  const { excludedCommentTerms } = usePreferences()
  const visibleComment = compileCommentFilter(excludedCommentTerms)
  const [hugMessage, setHugMessage] = useState("")
  const canHug = /^\d+$/.test(id)
  const key = ["comments", id, type, profile?.id, mode]
  const comments = useInfiniteQuery({
    queryKey: [...key, "pages", sort],
    initialPageParam: { pageNo: 1, cursor: undefined as number | string | undefined },
    queryFn: async ({ pageParam, signal }) => {
      const { data: response } = await axios.get<CommentResponse>("/comment/new", {
        params: { ...commentPageParams(id, type, sort, pageParam), timestamp: Date.now() },
        signal,
      })
      if (response.code && response.code !== 200) throw new Error(response.msg || "无法获取评论")
      return response.data ?? {}
    },
    getNextPageParam: (last, _pages, page) => {
      const next = nextCommentPage(last, page.pageNo)
      return next ? { pageNo: next.pageNo, cursor: next.cursor } : undefined
    },
  })
  const hot = useQuery({
    queryKey: [...key, "hot"],
    queryFn: ({ signal }) => axios.get<{ hotComments?: Comment[] }>("/comment/hot", { params: { id, type, timestamp: Date.now() }, signal }).then(({ data }) => data),
    enabled: !video && sort === 3,
  })
  const like = useMutation({
    mutationFn: async ({ comment, cookie }: { comment: Comment; cookie: string }) => {
      const { data: response } = await axios.post<{ code: number; msg?: string }>("/resource/like", undefined, { params: {
        id: comment.commentId, t: comment.liked ? 2 : 1, type, cookie, timestamp: Date.now(),
      } })
      if (response.code !== 200) throw new Error(response.msg || "评论点赞失败")
    },
    onSuccess: (_response, { comment }) => {
      // The API does not consistently return the updated like state in subsequent reads.
      const updated = (item: Comment) => item.commentId === comment.commentId
        ? { ...item, liked: !comment.liked, likedCount: Math.max(0, (item.likedCount ?? 0) + (comment.liked ? -1 : 1)) }
        : item
      cache.setQueriesData<{ pages: NonNullable<CommentResponse["data"]>[] }>({ queryKey: [...key, "pages"] }, (data) => (
        data && { ...data, pages: data.pages.map((page) => ({ ...page, comments: page.comments?.map(updated) })) }
      ))
      cache.setQueryData<{ hotComments?: Comment[] }>([...key, "hot"], (data) => (
        data && { ...data, hotComments: data.hotComments?.map(updated) }
      ))
    },
  })
  const hug = useMutation({
    mutationFn: async ({ comment, cookie }: { comment: Comment; cookie: string }) => {
      setHugMessage("")
      const params = { id, cookie, uid: profile?.id, cid: comment.commentId, sid: id, timestamp: Date.now() }
      const { data: response } = await axios.post<{ code: number; msg?: string }>("/hug/comment", undefined, { params })
      if (response.code !== 200) throw new Error(response.msg || "抱一抱失败")
      const result = await axios.post<{ data?: { total?: number; count?: number; hugComments?: unknown[] } }>(
        "/comment/hug/list",
        undefined,
        { params: { ...params, page: 1, cursor: -1, idCursor: -1, pageSize: 100 } },
      ).then(({ data }) => data).catch(() => undefined)
      return result?.data?.total ?? result?.data?.count ?? result?.data?.hugComments?.length ?? 0
    },
    onSuccess: (count) => setHugMessage(count ? `抱一抱成功，已有 ${count} 人送出拥抱` : "抱一抱成功"),
  })

  function actionIfLoggedIn(action: (cookie: string) => void) {
    if (!requireAccount()) return
    const cookie = getNeteaseCookie()
    if (cookie) action(cookie)
  }

  function list(items: Comment[]) {
    if (!items.some(visibleComment)) return null
    return <ItemGroup role="list" className="gap-2">{items.filter(visibleComment).map((comment) => (
      <Item key={comment.commentId} role="listitem" variant="outline" className="items-start">
        <ItemMedia>
          <Avatar>
            {comment.user?.avatarUrl && <AvatarImage src={secureMediaUrl(comment.user.avatarUrl)} alt="" />}
            <AvatarFallback><UserRound aria-hidden /></AvatarFallback>
          </Avatar>
        </ItemMedia>
        <ItemContent className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <ItemTitle className="min-w-0 [overflow-wrap:anywhere]">{comment.user?.nickname || "网易云音乐用户"}</ItemTitle>
            <span className="text-xs text-muted-foreground">{comment.timeStr || (comment.time && new Date(comment.time).toLocaleDateString("zh-CN"))}</span>
            {comment.ipLocation?.location && <span className="text-xs text-muted-foreground">{comment.ipLocation.location}</span>}
          </div>
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm">{comment.content || "评论已删除"}</p>
          {comment.beReplied?.map((parent) => (
            <blockquote key={parent.beRepliedCommentId} className="ps-3 text-sm [overflow-wrap:anywhere]">
              <ItemDescription className="line-clamp-none"><strong>{parent.user?.nickname}</strong>{" "}{parent.content || "原评论已删除"}</ItemDescription>
            </blockquote>
          ))}
          <ItemActions className="flex-wrap">
            <Button size="sm" variant={comment.liked ? "secondary" : "ghost"} aria-pressed={!!comment.liked} aria-label={`${comment.liked ? "取消点赞" : "点赞"} ${comment.user?.nickname || "网易云音乐用户"}的评论，${comment.likedCount || 0} 赞`}
              disabled={like.isPending} onClick={() => actionIfLoggedIn((cookie) => like.mutate({ comment, cookie }))}>
              <ThumbsUp data-icon="inline-start" />{comment.likedCount || 0}
            </Button>
            {canHug && <Button size="icon-sm" variant="ghost" disabled={hug.isPending} aria-label={`抱一抱 ${comment.user?.nickname || "网易云音乐用户"}的评论`} onClick={() => actionIfLoggedIn((cookie) => hug.mutate({ comment, cookie }))}>
              <HeartHandshake />
            </Button>}
          </ItemActions>
        </ItemContent>
      </Item>
    ))}</ItemGroup>
  }

  const items = [...new Map((comments.data?.pages.flatMap((page) => page.comments ?? []) ?? []).map((item) => [item.commentId, item])).values()]
  const total = comments.data?.pages[0]?.totalCount
  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle><h2 className="flex items-center gap-2">评论 {total !== undefined && <Badge variant="secondary">{total.toLocaleString("zh-CN")}</Badge>}</h2></CardTitle>
        <ToggleGroup aria-label="评论排序" value={[String(sort)]} onValueChange={(values) => { if (values[0]) setSort(Number(values[0]) as CommentSort) }}>
          {!video && <ToggleGroupItem value="1">推荐</ToggleGroupItem>}
          <ToggleGroupItem value="2">最热</ToggleGroupItem>
          <ToggleGroupItem value="3">最新</ToggleGroupItem>
        </ToggleGroup>
      </CardHeader>
      <CardContent className="grid min-w-0 grid-cols-1 gap-4">
        <MediaStatus error={like.error || hug.error} />
        {hugMessage && <Alert role="status"><AlertDescription>{hugMessage}</AlertDescription></Alert>}
        {sort === 3 && !video && <section className="grid min-w-0 grid-cols-1 gap-2">
          <h3 className="font-medium">热门评论</h3>
          <MediaStatus pending={hot.isPending} error={hot.error} retry={() => { void hot.refetch() }} empty={!hot.data?.hotComments?.some(visibleComment) ? (hot.data?.hotComments?.length ? "热门评论已被过滤" : "暂无热门评论") : undefined} />
          {list(hot.data?.hotComments ?? [])}
        </section>}
        <MediaStatus pending={comments.isPending} error={comments.error} retry={() => { void (comments.isFetchNextPageError ? comments.fetchNextPage() : comments.refetch()) }} empty={!items.some(visibleComment) ? (items.length ? "当前排序的评论已被过滤" : "当前排序暂无评论") : undefined} />
        {list(items)}
        {comments.isFetchingNextPage && <p role="status">正在加载更多评论</p>}
        {comments.hasNextPage && !comments.isFetchNextPageError && <Button className="justify-self-start" variant="outline" disabled={comments.isFetching} onClick={() => { void comments.fetchNextPage() }}>加载更多</Button>}
      </CardContent>
    </Card>
  )
}

const resourceTitles = ["歌曲", "MV", "歌单", "专辑", "播客节目", "视频", "动态", "播客"]

const commentTypeParser = createParser({ parse: parseCommentType, serialize: String }).withDefault(0)

export function CommentPage() {
  const [{ id, type }] = useQueryStates({
    id: parseAsString.withDefault(""),
    type: commentTypeParser,
  })
  const player = usePlayer()
  const track = useQuery({
    queryKey: ["comment-track", id, type],
    enabled: !!id && (type === 0 || type === 4),
    queryFn: async ({ signal }) => {
      if (type === 4) {
        const { data: { program } } = await axios.get<{ program?: RadioProgram }>("/dj/program/detail", { params: { id }, signal })
        return program ? episodeTrack(program) : null
      }
      const { data: { songs } } = await axios.get<{ songs?: NeteaseSong[] }>("/song/detail", { params: { ids: id }, signal })
      return songs?.[0] ? toNeteaseTrack(songs[0]) : null
    },
  })
  if (!id) redirect("/403")
  return (
    <div className="grid min-w-0 grid-cols-1 gap-7">
      <Card>
        <CardHeader className="flex flex-wrap items-center gap-4">
          {track.data?.cover && <img width={80} height={80} className="size-20 shrink-0 object-cover" alt="" src={track.data.cover} />}
          <div className="grid min-w-0 grid-cols-1 flex-1 basis-40 gap-1">
            <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{track.data?.title || `${resourceTitles[type]}评论`}</h1>
            {track.data && <CardDescription className="[overflow-wrap:anywhere]">{track.data.artists.map((artist) => artist.name).join(" / ")}</CardDescription>}
          </div>
          {track.data && <CardAction><Button size="sm" onClick={() => track.data && player.play(track.data)}><Play data-icon="inline-start" />播放</Button></CardAction>}
        </CardHeader>
      </Card>
      <CommentPanel key={`${type}:${id}`} id={id} type={type} />
    </div>
  )
}
