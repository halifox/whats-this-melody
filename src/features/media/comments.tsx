'use client'

import { PageHeader } from "@/features/shell/page-header"
import { parseAsString, useQueryStates, createParser } from "nuqs"
import { useMemo, useState, type ReactNode } from "react"
import { redirect } from "next/navigation"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { HeartHandshake, ListFilter, Play, ThumbsUp, UserRound } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Skeleton } from "@/components/ui/skeleton"
import { SkeletonLine } from "@/components/ui/skeleton-line"
import { Badge } from "@/components/ui/badge"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useLibrary } from "@/features/library/library-context"
import { usePreferences } from "@/features/settings/preferences"
import { usePlayer } from "@/features/player/player-context"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { getNeteaseCookie, secureMediaUrl, toNeteaseTrack, type NeteaseSong } from "@/lib/netease"
import { compileCommentFilter, episodeTrack, parseCommentType, type CommentSort, type CommentType, type RadioProgram } from "./media-model"
import { commentQueryOptions, type Comment, type CommentPageData } from "./comment-queries"
import { CommentFilterEditor } from "./comment-filter-editor"
import { MediaStatus } from "./media-status"

function CommentRow({ avatar, author, details, body, actions, children }: {
  avatar?: ReactNode; author: ReactNode; details: ReactNode; body: ReactNode; actions: ReactNode; children?: ReactNode
}) {
  return <Item role="listitem" variant="outline" className="items-start">
    {avatar && <ItemMedia>{avatar}</ItemMedia>}
    <ItemContent className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <ItemTitle className="min-w-0 wrap-anywhere">{author}</ItemTitle>
        {details}
      </div>
      {body}
      {children}
      <ItemActions className="flex-wrap">{actions}</ItemActions>
    </ItemContent>
  </Item>
}

function CommentRowsSkeleton({ showAvatars, canHug }: { showAvatars: boolean; canHug: boolean }) {
  return <>
    <span role="status" className="sr-only">正在加载评论</span>
    <ItemGroup aria-hidden="true" className="gap-2">
      {[0, 1, 2].map((index) => <CommentRow key={index}
        avatar={showAvatars && <Skeleton className="size-8 rounded-full" />}
        author={<SkeletonLine className="w-20" />}
        details={<div className="text-xs"><SkeletonLine className="w-16" /></div>}
        body={<div className="text-sm"><SkeletonLine className="w-3/5" /></div>}
        actions={<><Skeleton className="h-7 w-12" />{canHug && <Skeleton className="size-7" />}</>} />)}
    </ItemGroup>
  </>
}

interface CommentPanelProps {
  id: string
  type: CommentType
  video?: boolean
  showAvatars?: boolean
}

export function CommentPanel(props: CommentPanelProps) {
  const { profile, mode } = useLibrary()
  return <AccountCommentPanel key={JSON.stringify([props.id, props.type, profile?.id, mode])} {...props} />
}

function AccountCommentPanel({ id, type, video = false, showAvatars = true }: CommentPanelProps) {
  const { profile, mode, requireAccount } = useLibrary()
  const cache = useQueryClient()
  const [editingFilter, setEditingFilter] = useState(false)
  const [sort, setSort] = useState<CommentSort>(video ? 2 : 3)
  const excludedCommentTerms = usePreferences((preferences) => preferences.excludedCommentTerms)
  const visibleComment = useMemo(() => compileCommentFilter(excludedCommentTerms), [excludedCommentTerms])
  const [hugMessage, setHugMessage] = useState("")
  const canHug = /^\d+$/.test(id)
  const key = ["comments", id, type, profile?.id, mode]
  const comments = useInfiniteQuery(commentQueryOptions(key, id, type, sort))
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
      cache.setQueriesData<{ pages: CommentPageData[] }>({ queryKey: [...key, "pages"] }, (data) => (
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
      <CommentRow key={comment.commentId} avatar={showAvatars && <Avatar>
        {comment.user?.avatarUrl && <AvatarImage src={secureMediaUrl(comment.user.avatarUrl)} alt="" />}
        <AvatarFallback><UserRound aria-hidden /></AvatarFallback>
      </Avatar>}
        author={comment.user?.nickname || "网易云音乐用户"}
        details={<>
          <span className="text-xs text-muted-foreground">{comment.timeStr || (comment.time && new Date(comment.time).toLocaleDateString("zh-CN"))}</span>
          {comment.ipLocation?.location && <span className="text-xs text-muted-foreground">{comment.ipLocation.location}</span>}
        </>}
        body={<p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm">{comment.content || "评论已删除"}</p>}
        actions={<>
            <Button size="sm" variant={comment.liked ? "secondary" : "ghost"} aria-pressed={!!comment.liked} aria-label={`${comment.liked ? "取消点赞" : "点赞"} ${comment.user?.nickname || "网易云音乐用户"}的评论，${comment.likedCount || 0} 赞`}
              disabled={like.isPending} onClick={() => actionIfLoggedIn((cookie) => like.mutate({ comment, cookie }))}>
              <ThumbsUp data-icon="inline-start" />{comment.likedCount || 0}
            </Button>
            {canHug && <Button size="icon-sm" variant="ghost" disabled={hug.isPending} aria-label={`抱一抱 ${comment.user?.nickname || "网易云音乐用户"}的评论`} onClick={() => actionIfLoggedIn((cookie) => hug.mutate({ comment, cookie }))}>
              <HeartHandshake />
            </Button>}
        </>}>
        {comment.beReplied?.map((parent) => (
          <blockquote key={parent.beRepliedCommentId} className="ps-3 text-sm [overflow-wrap:anywhere]">
            <ItemDescription className="line-clamp-none"><strong>{parent.user?.nickname}</strong>{" "}{parent.content || "原评论已删除"}</ItemDescription>
          </blockquote>
        ))}
      </CommentRow>
    ))}</ItemGroup>
  }

  const items = [...new Map((comments.data?.pages.flatMap((page) => page.comments ?? []) ?? []).map((item) => [item.commentId, item])).values()]
  const total = comments.data?.pages[0]?.totalCount
  return (
    <Card className="@container/comments">
      <CardHeader className="flex flex-col items-start gap-2 @min-[28rem]/comments:flex-row @min-[28rem]/comments:flex-wrap @min-[28rem]/comments:items-center @min-[28rem]/comments:justify-between">
        <CardTitle><h2 className="flex min-h-5 items-center gap-2">评论 {total !== undefined && <Badge variant="secondary">{total.toLocaleString("zh-CN")}</Badge>}</h2></CardTitle>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <ToggleGroup aria-label="评论排序" size="sm" spacing={1} value={[String(sort)]} onValueChange={(values) => { if (values[0]) setSort(Number(values[0]) as CommentSort) }}>
            {!video && <ToggleGroupItem value="1">推荐</ToggleGroupItem>}
            <ToggleGroupItem value="2">最热</ToggleGroupItem>
            <ToggleGroupItem value="3">最新</ToggleGroupItem>
          </ToggleGroup>
          <Dialog open={editingFilter} onOpenChange={setEditingFilter}>
            <DialogTrigger render={<Button variant="outline" size="sm" />}>
              <ListFilter data-icon="inline-start" />评论过滤
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>评论过滤</DialogTitle></DialogHeader>
              {editingFilter && <CommentFilterEditor onSaved={() => setEditingFilter(false)} />}
            </DialogContent>
          </Dialog>
        </div>
      </CardHeader>
      <CardContent className="grid min-w-0 grid-cols-1 gap-4">
        <MediaStatus error={like.error || hug.error} />
        {hugMessage && <Alert role="status"><AlertDescription>{hugMessage}</AlertDescription></Alert>}
        {sort === 3 && !video && <section className="grid min-w-0 grid-cols-1 gap-2">
          <h3 className="font-medium">热门评论</h3>
          <MediaStatus pending={hot.isPending} fallback={<CommentRowsSkeleton showAvatars={showAvatars} canHug={canHug} />} error={hot.error} retry={() => { void hot.refetch() }} empty={!hot.data?.hotComments?.some(visibleComment) ? (hot.data?.hotComments?.length ? "热门评论已被过滤" : "暂无热门评论") : undefined} />
          {list(hot.data?.hotComments ?? [])}
        </section>}
        <MediaStatus pending={comments.isPending} fallback={<CommentRowsSkeleton showAvatars={showAvatars} canHug={canHug} />} error={comments.error} retry={() => { void (comments.isFetchNextPageError ? comments.fetchNextPage() : comments.refetch()) }} empty={!items.some(visibleComment) ? (items.length ? "当前排序的评论已被过滤" : "当前排序暂无评论") : undefined} />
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
          {track.data?.cover && <img width={80} height={80} className="size-20 shrink-0 rounded-lg object-cover" alt="" src={track.data.cover} />}
          <div className="grid min-w-0 grid-cols-1 flex-1 basis-40 gap-1">
            <PageHeader title={track.data?.title || `${resourceTitles[type]}评论`}
              description={track.data?.artists.map((artist) => artist.name).join(" / ")} />
          </div>
          {track.data && <CardAction><Button size="sm" onClick={() => track.data && player.play(track.data)}><Play data-icon="inline-start" />播放</Button></CardAction>}
        </CardHeader>
      </Card>
      <div hidden={track.isLoading}>
        <CommentPanel key={`${type}:${id}`} id={id} type={type} />
      </div>
    </div>
  )
}
