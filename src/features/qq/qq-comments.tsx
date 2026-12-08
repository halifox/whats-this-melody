"use client"

import { useState } from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { ThumbsUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { CommentList, CommentPanelView, CommentRowsSkeleton, useCommentFilter, type DisplayComment } from "@/features/media/comments/comment-panel-view"
import { MediaStatus } from "@/features/media/media-status"
import { field, qqRequest, record, rows, type QqData } from "./qq-api"

function commentCount(value: unknown) {
  const raw = field(value)
  const count = Number(raw)
  return raw && Number.isSafeInteger(count) && count >= 0 ? count : undefined
}

function toComment(item: QqData, fallbackId: string): DisplayComment & { likes?: number } {
  const avatar = field(item.avatarurl).replace(/^\/\//, "https://")
  const seconds = Number(field(item.time))
  return {
    commentId: field(item.rootcommentid, item.commentid) || fallbackId,
    user: { nickname: field(item.nick, item.rootcommentnick), avatarUrl: /^https?:\/\//i.test(avatar) ? avatar : undefined },
    content: typeof item.rootcommentcontent === "string" ? item.rootcommentcontent : undefined,
    time: seconds > 0 && seconds <= 8.64e12 ? seconds * 1000 : undefined,
    likes: commentCount(item.praisenum),
  }
}

function uniqueComments(items: ReturnType<typeof toComment>[]) {
  return [...new Map(items.map((item) => [item.commentId, item])).values()]
}

const commentKinds = {
  song: { label: "歌曲评论", type: 1 },
  album: { label: "专辑评论", type: 2 },
  playlist: { label: "歌单评论", type: 3 },
} as const

export function QqComments({ id, kind = "song" }: { id: string | number; kind?: keyof typeof commentKinds }) {
  const [sort, setSort] = useState<"latest" | "hot">("latest")
  const visibleComment = useCommentFilter()
  const comments = useInfiniteQuery({
    queryKey: ["qq", "comment", kind, id], initialPageParam: { page: 0, cursor: "" }, retry: false,
    queryFn: ({ signal, pageParam }) => qqRequest("comment/list", {
      id, ...pageParam, biztype: kind === "song" ? undefined : commentKinds[kind].type,
    }, signal),
    getNextPageParam: (last, _pages, previous) => {
      const cursor = field(last.nextCursor)
      return cursor && cursor !== previous.cursor && Number(record(last.data).morecomment ?? 1) !== 0
        ? { page: previous.page + 1, cursor } : undefined
    },
  })
  const first = record(comments.data?.pages[0]?.data)
  const hot = uniqueComments(rows(record(first.hot_comment).commentlist).map((item, index) => toComment(item, `hot-${index}`)))
  const hotIds = new Set(hot.map((item) => item.commentId))
  const latest = uniqueComments(comments.data?.pages.flatMap((page, pageIndex) =>
    rows(record(record(page.data).comment).commentlist).map((item, index) => toComment(item, `latest-${pageIndex}-${index}`))) ?? [])
    .filter((item) => !hotIds.has(item.commentId))
  const shownHot = hot.filter(visibleComment)
  const shownLatest = latest.filter(visibleComment)
  const noComments = !comments.data && comments.error && "status" in comments.error && comments.error.status === 422
  const error = noComments ? undefined : comments.error
  const retry = () => { void (comments.isFetchNextPageError ? comments.fetchNextPage() : comments.refetch()) }
  const list = (items: ReturnType<typeof toComment>[]) => <CommentList items={items} defaultAuthor="QQ 音乐用户"
    actions={(comment) => comment.likes !== undefined && <span className="inline-flex items-center gap-1 px-2 py-1 text-xs text-muted-foreground"
      aria-label={`${comment.likes} 赞`}><ThumbsUp className="size-3.5" aria-hidden />{comment.likes}</span>} />

  return <CommentPanelView label={commentKinds[kind].label} total={commentCount(record(first.comment).commenttotal)}
    sort={<ToggleGroup aria-label="评论排序" size="sm" spacing={1} value={[sort]} onValueChange={([next]) => {
      if (next === "hot" || next === "latest") setSort(next)
    }}>
      <ToggleGroupItem value="hot">最热</ToggleGroupItem>
      <ToggleGroupItem value="latest">最新</ToggleGroupItem>
    </ToggleGroup>}>
    {comments.isPending ? <CommentRowsSkeleton /> : error && !comments.data ? <MediaStatus error={error} retry={retry} /> : <>
      <section className="grid min-w-0 grid-cols-1 gap-2">
        <h3 className="font-medium">热门评论</h3>
        <MediaStatus empty={!shownHot.length ? (hot.length ? "热门评论已被过滤" : "暂无热门评论") : undefined} />
        {list(shownHot)}
      </section>
      {sort === "latest" && <>
        <MediaStatus error={error} retry={retry}
          empty={!shownLatest.length ? (latest.length ? "最新评论已被过滤" : "暂无最新评论") : undefined} />
        {list(shownLatest)}
        {comments.isFetchingNextPage && <p role="status">正在加载更多评论</p>}
        {comments.hasNextPage && !comments.isFetchNextPageError && <Button className="justify-self-start" variant="outline"
          disabled={comments.isFetching} onClick={() => void comments.fetchNextPage()}>加载更多</Button>}
      </>}
    </>}
  </CommentPanelView>
}
