import type { PlayerTrack } from "@/features/player/engine/player"

export interface RadioProgram {
  id: number
  name: string
  duration?: number
  coverUrl?: string
  createTime?: number
  listenerCount?: number
  mainTrackId?: number
  mainSong?: { id?: number }
  dj?: { userId?: number; nickname?: string }
}

export function episodeTrack(program: RadioProgram): PlayerTrack {
  return {
    id: String(program.mainTrackId || program.mainSong?.id || program.id),
    title: program.name,
    source: "netease",
    artists: program.dj?.nickname ? [{ name: program.dj.nickname }] : [],
    cover: program.coverUrl?.replace(/^http:/, "https:"),
    duration: program.duration === undefined ? undefined : program.duration / 1000,
    commentId: String(program.id),
    commentType: 4,
  }
}

export type CommentType = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
export type CommentSort = 1 | 2 | 3

export function parseCommentType(value: string | null): CommentType {
  return value && /^[0-7]$/.test(value) ? Number(value) as CommentType : 0
}

interface CommentPage {
  comments?: { time?: number; commentId: number }[]
  hasMore?: boolean
  cursor?: string | number
}

interface CommentPageParam {
  pageNo: number
  cursor?: string | number
}

export function commentPageParams(id: string, type: CommentType, sortType: CommentSort, page: CommentPageParam) {
  return {
    id, type, sortType, pageNo: page.pageNo, pageSize: 20,
    ...(sortType === 3 && page.cursor !== undefined ? { cursor: page.cursor } : {}),
  }
}

export function nextCommentPage(data: CommentPage, pageNo: number): CommentPageParam | undefined {
  const last = data.comments?.at(-1)
  if (data.hasMore && last) return { pageNo: pageNo + 1, cursor: data.cursor ?? last.time }
}

export interface VideoUrlResponse {
  data?: { url?: string } | { url?: string }[]
  urls?: { url?: string }[]
  url?: string
}

export function readVideoSources(response: VideoUrlResponse | null | undefined): string | undefined {
  if (!response) return
  const dataUrls = Array.isArray(response.data) ? response.data : [response.data]
  const candidates = [...dataUrls, ...(Array.isArray(response.urls) ? response.urls : []), response]
  const url = candidates.find((entry) => typeof entry?.url === "string" && entry.url.trim())?.url
  return url?.trim().replace(/^http:/i, "https:")
}

export function compileCommentFilter(terms: string[]) {
  const matches = terms.filter((term) => term.trim()).map((term) => {
    const literal = /^\/(.+)\/([dgimsuvy]*)$/.exec(term)
    if (literal) {
      try {
        const regex = new RegExp(literal[1], literal[2].replace(/[gy]/g, ""))
        return (value: string) => regex.test(value)
      } catch {
        return () => false
      }
    }
    const keyword = term.trim().toLocaleLowerCase()
    return (value: string) => value.toLocaleLowerCase().includes(keyword)
  })
  return (comment: { content?: string; beReplied?: { content?: string }[] }) => {
    const contents = [comment.content, ...(comment.beReplied?.map((parent) => parent.content) ?? [])]
    return !contents.some((content) => content && matches.some((match) => match(content)))
  }
}
