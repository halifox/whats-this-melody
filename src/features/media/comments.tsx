'use client'

import { parseAsString, useQueryStates, createParser } from "nuqs"
import { useState } from "react"
import { redirect } from "next/navigation"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { HeartHandshake, Play, ThumbsUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
    return <ul className="divide-y">{items.filter(visibleComment).map((comment) => (
      <li key={comment.commentId} className="flex gap-3 py-4">
        {comment.user?.avatarUrl && <img className="size-9 rounded-full" src={secureMediaUrl(comment.user.avatarUrl)} alt="" loading="lazy" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <strong className="font-medium">{comment.user?.nickname || "网易云音乐用户"}</strong>
            <span className="text-xs text-muted-foreground">{comment.timeStr || (comment.time && new Date(comment.time).toLocaleDateString("zh-CN"))}</span>
            {comment.ipLocation?.location && <span className="text-xs text-muted-foreground">{comment.ipLocation.location}</span>}
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{comment.content || "评论已删除"}</p>
          {comment.beReplied?.map((parent) => (
            <blockquote key={parent.beRepliedCommentId} className="my-2 rounded-md bg-muted px-3 py-2 text-sm break-words">
              <span className="font-medium">{parent.user?.nickname}</span>{" "}{parent.content || "原评论已删除"}
            </blockquote>
          ))}
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <Button size="sm" variant={comment.liked ? "secondary" : "ghost"} aria-pressed={!!comment.liked} aria-label={comment.liked ? "取消点赞" : "点赞"}
              disabled={like.isPending} onClick={() => actionIfLoggedIn((cookie) => like.mutate({ comment, cookie }))}>
              <ThumbsUp />{comment.likedCount || 0}
            </Button>
            {canHug && <Button size="sm" variant="ghost" disabled={hug.isPending} aria-label="抱一抱" onClick={() => actionIfLoggedIn((cookie) => hug.mutate({ comment, cookie }))}>
              <HeartHandshake />
            </Button>}
          </div>
        </div>
      </li>
    ))}</ul>
  }

  const items = [...new Map((comments.data?.pages.flatMap((page) => page.comments ?? []) ?? []).map((item) => [item.commentId, item])).values()]
  const total = comments.data?.pages[0]?.totalCount
  return (
    <section className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">评论 {total !== undefined && <span className="text-sm font-normal text-muted-foreground">{total.toLocaleString("zh-CN")}</span>}</h2>
        <Tabs value={String(sort)} onValueChange={(value) => setSort(Number(value) as CommentSort)}>
          <TabsList aria-label="评论排序">
            {!video && <TabsTrigger value="1">推荐</TabsTrigger>}
            <TabsTrigger value="2">最热</TabsTrigger>
            <TabsTrigger value="3">最新</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <MediaStatus error={like.error || hug.error} />
      {hugMessage && <p role="status" className="text-sm text-muted-foreground">{hugMessage}</p>}
      {sort === 3 && !video && hot.data?.hotComments?.some(visibleComment) && <div><h3 className="font-medium">热门评论</h3>{list(hot.data.hotComments)}</div>}
      <div>
        <MediaStatus pending={comments.isPending} error={comments.error} retry={() => { void (comments.isFetchNextPageError ? comments.fetchNextPage() : comments.refetch()) }} empty={!items.some(visibleComment) ? "暂无评论" : undefined} />
        {!!items.length && list(items)}
        {comments.hasNextPage && !comments.isFetchNextPageError && <Button variant="outline" disabled={comments.isFetching} onClick={() => { void comments.fetchNextPage() }}>加载更多</Button>}
      </div>
    </section>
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
    <div className="grid gap-7">
      <header className="flex flex-wrap items-center gap-4">
        {track.data?.cover && <img className="size-20 rounded-xl object-cover" alt="" src={track.data.cover} />}
        <div className="grid gap-1">
          <h1 className="text-3xl font-semibold">{track.data?.title || `${resourceTitles[type]}评论`}</h1>
          {track.data && <p className="text-sm text-muted-foreground">{track.data.artists.map((artist) => artist.name).join(" / ")}</p>}
        </div>
        {track.data && <Button size="sm" onClick={() => track.data && player.play(track.data)}><Play />播放</Button>}
      </header>
      <CommentPanel key={`${type}:${id}`} id={id} type={type} />
    </div>
  )
}
