import { infiniteQueryOptions, useInfiniteQuery } from "@tanstack/react-query"
import { useLibrary } from "@/features/library/library-context"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { commentPageParams, nextCommentPage, type CommentSort, type CommentType } from "../media-model"

interface CommentUser {
  userId?: number
  nickname?: string
  avatarUrl?: string
}

export interface Comment {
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

export interface CommentPageData {
  comments?: Comment[]
  totalCount?: number
  hasMore?: boolean
  cursor?: string | number
}

interface CommentResponse {
  code?: number
  msg?: string
  data?: CommentPageData
}

export function commentQueryOptions(key: readonly unknown[], id: string, type: CommentType, sort: CommentSort, enabled = true) {
  return infiniteQueryOptions({
    queryKey: [...key, "pages", sort],
    enabled,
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
}

export function useSongCommentCount(id: string, type: CommentType, enabled: boolean) {
  const { profile, mode } = useLibrary()
  const key = ["comments", id, type, profile?.id, mode]
  return useInfiniteQuery(commentQueryOptions(key, id, type, 3, enabled && !!id)).data?.pages[0]?.totalCount
}
