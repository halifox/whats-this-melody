'use client'

import { useQuery } from "@tanstack/react-query"
import { PlayIcon } from "lucide-react"
import { useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useLibrary } from "@/features/library/library-context"
import { usePlayer } from "@/features/player/player-context"
import { SongActions } from "@/features/song-actions"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { secureMediaUrl, toNeteaseTrack } from "@/lib/netease"

import { CatalogState, CatalogTracks, Cover } from "./catalog-content"
import { ResourceHeader } from "./catalog-details"
import { catalogHref, songDetails } from "./catalog-model"

interface Element {
  mainTitle?: { title?: string }
  subTitles?: { title?: string }[]
  textLinks?: { text?: string }[]
  images?: { imageUrl?: string }[]
}
interface Wiki {
  blocks?: {
    code?: string
    creatives?: {
      creativeType: string
      uiElement?: Element
      resources?: { resourceId?: number | string; uiElement?: Element }[]
    }[]
  }[]
}
interface Listening {
  musicFirstListenDto?: { date?: string; period?: string; season?: string; meetDurationDesc?: string }
  musicTotalPlayDto?: { playCount?: number; text?: string }
  musicLikeSongDto?: { like?: boolean; text?: string; redDesc?: string }
}
interface Sheet {
  id: number
  name: string
  playVersion?: string
}

function SheetPreview({ sheet }: { sheet: Sheet }) {
  const [expanded, setExpanded] = useState(false)
  type Page = string | { pageImageUrl?: string; url?: string }
  type SheetPages = Page[] | { pageList?: Page[]; pages?: Page[] }
  const preview = useQuery({
    queryKey: ["netease", "sheet-preview", sheet.id],
    enabled: expanded,
    queryFn: async ({ signal }) => {
      const { data: result } = await axios.get<{ data?: SheetPages }>(
        "/sheet/preview",
        { params: { id: sheet.id }, signal, netease: { checkCode: "catalog" } },
      )
      const data = result.data ?? result as SheetPages
      const pages = Array.isArray(data) ? data : data.pageList ?? data.pages ?? []
      return pages.map((page) => secureMediaUrl(typeof page === "string" ? page : page.pageImageUrl ?? page.url)).filter(Boolean)
    },
  })
  return (
    <details className="rounded-lg border" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
        {sheet.name}{sheet.playVersion && ` · ${sheet.playVersion}`}
      </summary>
      {expanded && (
        <div className="p-3 pt-0">
          <CatalogState pending={preview.isPending} error={preview.error} empty={!preview.data?.length} retry={preview.refetch}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {preview.data?.map((image, index) => (
                <a key={image} href={image} target="_blank" rel="noreferrer" className="block rounded-lg border p-1">
                  <img src={image} alt={`${sheet.name}第 ${index + 1} 页`} className="w-full rounded-md" loading="lazy" />
                </a>
              ))}
            </div>
          </CatalogState>
        </div>
      )}
    </details>
  )
}

export function SongWikiPage() {
  const params = useSearchParams()
  const id = params.get("id")
  const { profile, mode, canManageLibrary } = useLibrary()
  const { play } = usePlayer()

  const details = useQuery({
    queryKey: ["netease", "song-detail", id],
    enabled: Boolean(id),
    queryFn: async ({ signal }) => (await songDetails([id ?? ""], signal))[0] ?? null,
  })
  const summary = useQuery({
    queryKey: ["netease", "song-wiki", id],
    enabled: Boolean(id),
    queryFn: async ({ signal }) => {
      const { data: result } = await axios.get<{ data?: Wiki } & Wiki>(
        "/song/wiki/summary",
        { params: { id: id ?? "" }, signal, netease: { checkCode: "catalog" } },
      )
      return result.data ?? result
    },
  })
  const story = useQuery({
    queryKey: ["netease", "song-first-listen", id, profile?.id, mode],
    enabled: Boolean(id) && canManageLibrary,
    queryFn: async ({ signal }) => {
      const { data: result } = await axios.get<{ data?: Listening & { data?: Listening } } & Listening>(
        "/music/first/listen/info",
        { params: { id: id ?? "" }, signal, netease: { checkCode: "catalog" } },
      )
      return result.data?.data ?? result.data ?? result
    },
  })
  const musicSheets = useQuery({
    queryKey: ["netease", "sheet-list", id],
    enabled: Boolean(id),
    queryFn: async ({ signal }) => {
      const { data: { data: sheets } } = await axios.get<{ data?: { musicSheetSimpleInfoVOS?: Sheet[] } }>(
        "/sheet/list",
        { params: { id: id ?? "" }, signal, netease: { checkCode: "catalog" } },
      )
      return sheets?.musicSheetSimpleInfoVOS ?? []
    },
  })
  const blocks = summary.data?.blocks ?? []
  const similarIds = blocks.filter(({ code }) => code === "SONG_PLAY_ABOUT_SIMILAR_SONG")
    .flatMap(({ creatives }) => (creatives ?? []).flatMap(({ resources }) => (resources ?? []).flatMap(({ resourceId }) => resourceId == null ? [] : [resourceId])))
  const similar = useQuery({
    queryKey: ["netease", "song-wiki-similar", id, similarIds],
    enabled: similarIds.length > 0,
    queryFn: async ({ signal }) => (await songDetails(similarIds, signal)).map(toNeteaseTrack),
  })

  const track = details.data ? toNeteaseTrack(details.data) : null
  const basic = blocks.filter(({ code }) => code === "SONG_PLAY_ABOUT_SONG_BASIC").flatMap(({ creatives }) => creatives ?? [])
  const tags = basic.filter(({ creativeType }) => ["songTag", "songBizTag", "language", "bpm"].includes(creativeType))
  const credits = basic.filter(({ creativeType }) => ["songAward", "entertainment"].includes(creativeType))
    .flatMap(({ creativeType, resources }) => (resources ?? []).map(({ uiElement }) => ({
      type: creativeType === "songAward" ? "获奖记录" : "影视与演出",
      title: uiElement?.mainTitle?.title,
      subtitle: uiElement?.subTitles?.map(({ title }) => title).filter(Boolean).join(" / "),
      image: secureMediaUrl(uiElement?.images?.[0]?.imageUrl),
    })))
  const listen = story.data
  const storyItems = [
    { label: "初次相遇", value: listen?.musicFirstListenDto?.date, description: listen?.musicFirstListenDto?.meetDurationDesc },
    { label: "播放计数", value: listen?.musicTotalPlayDto?.playCount == null ? undefined : `${listen.musicTotalPlayDto.playCount} 次`, description: listen?.musicTotalPlayDto?.text },
    { label: "红心收藏", value: listen?.musicLikeSongDto?.like ? listen.musicLikeSongDto.text : undefined, description: listen?.musicLikeSongDto?.redDesc },
  ].filter(({ value }) => value)

  if (!id) return <CatalogState empty>{null}</CatalogState>
  return (
    <section className="flex flex-col gap-6">
      <CatalogState pending={details.isPending} error={details.error} empty={!track} retry={details.refetch}>
        {track && <ResourceHeader
          name={track.title}
          cover={track.cover}
          details={<>
            {track.artists.map((artist) => artist.id
              ? <Link key={artist.id} href={catalogHref("artist", artist.id)} className="hover:underline">{artist.name}</Link>
              : <span key={artist.name}>{artist.name}</span>)}
            {track.album?.id && <Link href={catalogHref("album", track.album.id)} className="hover:underline">{track.album.name}</Link>}
          </>}
          actions={<><Button onClick={() => void play(track)}><PlayIcon data-icon="inline-start" />播放</Button><SongActions track={track} /></>}
        />}
      </CatalogState>
      {storyItems.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">音乐故事</h2>
          <dl className="grid gap-3 sm:grid-cols-3">
            {storyItems.map(({ label, value, description }) => (
              <div className="rounded-lg border p-4" key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-1 font-medium">{value}</dd>
                {description && <dd className="mt-1 text-xs text-muted-foreground">{description}</dd>}
              </div>
            ))}
          </dl>
        </section>
      )}
      {(summary.error || tags.length > 0) && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">音乐简介</h2>
          <CatalogState error={summary.error} retry={summary.refetch}>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {tags.map(({ creativeType, uiElement, resources }) => (
                <div className="rounded-lg border p-4" key={creativeType}>
                  <dt className="text-sm text-muted-foreground">{uiElement?.mainTitle?.title}</dt>
                  <dd className="mt-1 flex flex-wrap gap-1 text-sm">
                    {uiElement?.textLinks?.[0]?.text}
                    {resources?.map(({ uiElement }) => uiElement?.mainTitle?.title).filter(Boolean).map((label) => <Badge key={label} variant="secondary">{label}</Badge>)}
                  </dd>
                </div>
              ))}
            </dl>
          </CatalogState>
        </section>
      )}
      {Boolean(musicSheets.data?.length) && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">乐谱</h2>
          {musicSheets.data?.map((sheet) => <SheetPreview key={sheet.id} sheet={sheet} />)}
        </section>
      )}
      {credits.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">获奖与影视</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {credits.map(({ type, title, subtitle, image }, index) => (
              <li key={`${title}-${index}`} className="flex items-center gap-3 rounded-lg border p-3">
                <Cover url={image} className="size-12 rounded-md" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{title}</p>
                  <p className="text-xs text-muted-foreground">{type}{subtitle && ` · ${subtitle}`}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {similarIds.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">相似歌曲</h2>
          <CatalogState pending={similar.isPending} error={similar.error} empty={!similar.data?.length} retry={similar.refetch}>
            <CatalogTracks tracks={similar.data ?? []} />
          </CatalogState>
        </section>
      )}
    </section>
  )
}
