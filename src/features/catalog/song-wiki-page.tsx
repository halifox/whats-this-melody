'use client'

import { SkeletonLine } from "@/components/ui/skeleton-line"
import { Skeleton } from "@/components/ui/skeleton"

import { PageHeader } from "@/features/shell/page-header"
import { parseAsString, useQueryState } from "nuqs"
import { useQuery } from "@tanstack/react-query"
import { ChevronDownIcon, PlayIcon } from "lucide-react"
import { useState } from "react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Button } from "@/components/ui/button"
import { useLibrary } from "@/features/library/library-context"
import { usePlayer } from "@/features/player/player-context"
import { SongActions } from "@/features/song-actions"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { secureMediaUrl, toNeteaseTrack, type NeteaseSong } from "@/features/netease/tracks"

import { CatalogState, CatalogTracks, Cover } from "./catalog-content"
import { ResourceHeader, ResourceHeaderSkeleton } from "./resource-header"
import { catalogHref } from "./catalog-model"

async function songDetails(ids: (number | string)[], signal?: AbortSignal) {
  if (!ids.length) return []
  const { data: response } = await axios.post<{ songs?: NeteaseSong[] }>(
    "/song/detail",
    new URLSearchParams({ ids: ids.join(",") }),
    { params: { timestamp: Date.now() }, signal, netease: { checkCode: "catalog" } },
  )
  return response.songs ?? []
}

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

const sheetGridClass = "grid grid-cols-2 gap-3 sm:grid-cols-3"
const sheetPageClass = "aspect-[3/4] w-full rounded-lg"

function SheetImage({ image, name, page }: { image: string; name: string; page: number }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <CatalogState error={new Error(`乐谱第 ${page} 页图片加载失败`)} retry={() => setFailed(false)}>{null}</CatalogState>
  return <a href={image} target="_blank" rel="noreferrer" className="block">
    <img src={image} alt={`${name}第 ${page} 页`} className={`${sheetPageClass} object-contain`} loading="lazy" decoding="async" onError={() => setFailed(true)} />
  </a>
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
      return pages.map((page) => secureMediaUrl(typeof page === "string" ? page : page.pageImageUrl ?? page.url)).filter((url): url is string => Boolean(url))
    },
  })
  return (
    <Collapsible open={expanded} onOpenChange={setExpanded}>
      <CollapsibleTrigger
        render={<Button variant="outline" className="w-full justify-between" />}
      >
        <span className="truncate">{sheet.name}{sheet.playVersion && ` · ${sheet.playVersion}`}</span>
        <ChevronDownIcon data-icon="inline-end" />
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">
        {expanded && (
          <CatalogState pending={preview.isPending} fallback={<div className={sheetGridClass} role="status" aria-label="正在加载乐谱预览">
            {[0, 1, 2].map((index) => <Skeleton key={index} className={sheetPageClass} />)}
          </div>} error={preview.error} empty={!preview.data?.length} retry={preview.refetch}>
            <div className={sheetGridClass}>
              {preview.data?.map((image, index) => (
                <SheetImage key={image} image={image} name={sheet.name} page={index + 1} />
              ))}
            </div>
          </CatalogState>
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}

const wikiFactClass = "grid gap-1 sm:grid-cols-[7rem_minmax(0,1fr)]"

function WikiFactsSkeleton() {
  return <div className="flex flex-col gap-3" role="status" aria-label="正在加载百科内容">
    {[0, 1, 2].map((index) => <div key={index} className={wikiFactClass + " text-sm"}>
      <SkeletonLine className="w-20" /><SkeletonLine className="w-3/5" />
    </div>)}
  </div>
}

export function SongWikiPage() {
  const [id] = useQueryState("id", parseAsString)
  const { profile, mode, canManageLibrary, isRestoring } = useLibrary()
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
  const storyReady = !isRestoring && (!canManageLibrary || !story.isPending || story.isFetched)
  const showSections = storyReady && (!details.isPending || details.isFetched) && (!summary.isPending || summary.isFetched)
  return (
    <section className="flex flex-col gap-6">
      {!track && !details.isPending && <PageHeader title="歌曲百科" />}
      <CatalogState pending={details.isPending} fallback={<ResourceHeaderSkeleton label="歌曲百科" actions={2} />} error={details.error} empty={!track} retry={details.refetch}>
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
      {showSections && <>
        <div className="grid items-start gap-4 xl:grid-cols-[repeat(2,minmax(0,1fr))]">
          {canManageLibrary && (
            <Card>
              <CardHeader><CardTitle><h2>音乐故事</h2></CardTitle></CardHeader>
              <CardContent>
                <CatalogState pending={story.isPending} fallback={<WikiFactsSkeleton />} error={story.error} empty={!storyItems.length} retry={story.refetch}>
                <dl className="flex flex-col gap-3">
                  {storyItems.map(({ label, value, description }) => (
                    <div key={label} className={wikiFactClass}>
                      <dt className="text-sm text-muted-foreground">{label}</dt>
                      <dd className="flex flex-col gap-1 text-sm">
                        <span className="font-medium">{value}</span>
                        {description && <span className="text-muted-foreground">{description}</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
                </CatalogState>
              </CardContent>
            </Card>
          )}
          {(summary.isPending || summary.error || tags.length > 0) && (
            <Card>
              <CardHeader><CardTitle><h2>音乐简介</h2></CardTitle></CardHeader>
              <CardContent>
                <CatalogState pending={summary.isPending} fallback={<WikiFactsSkeleton />} error={summary.error} retry={summary.refetch}>
                  <dl className="flex flex-col gap-3">
                    {tags.map(({ creativeType, uiElement, resources }) => (
                      <div key={creativeType} className={wikiFactClass}>
                        <dt className="break-words text-sm text-muted-foreground">{uiElement?.mainTitle?.title}</dt>
                        <dd className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
                          {uiElement?.textLinks?.[0]?.text}
                          {resources?.map(({ uiElement }) => uiElement?.mainTitle?.title).filter(Boolean).map((label) => <Badge key={label} variant="secondary">{label}</Badge>)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </CatalogState>
              </CardContent>
            </Card>
          )}
          <>
            <Card>
              <CardHeader><CardTitle><h2>乐谱</h2></CardTitle></CardHeader>
              <CardContent className="flex flex-col gap-2">
                <CatalogState pending={musicSheets.isPending} fallback={<div className="flex flex-col gap-2" role="status" aria-label="正在加载乐谱">
                  {[0, 1, 2].map((index) => <Skeleton key={index} className="h-8 w-full" />)}
                </div>} error={musicSheets.error} empty={!musicSheets.data?.length} retry={musicSheets.refetch}>
                  {musicSheets.data?.map((sheet) => <SheetPreview key={sheet.id} sheet={sheet} />)}
                </CatalogState>
              </CardContent>
            </Card>
          </>
          {credits.length > 0 && (
            <Card>
              <CardHeader><CardTitle><h2>获奖与影视</h2></CardTitle></CardHeader>
              <CardContent>
                <ul className="flex flex-col gap-2">
                  {credits.map(({ type, title, subtitle, image }, index) => (
                    <li key={`${title}-${index}`}>
                      <Item variant="muted" size="sm">
                        <ItemMedia><Cover url={image} className="size-10 rounded-md" /></ItemMedia>
                        <ItemContent className="min-w-0">
                          <ItemTitle className="min-w-0"><span className="truncate">{title}</span></ItemTitle>
                          <ItemDescription>{type}{subtitle && ` · ${subtitle}`}</ItemDescription>
                        </ItemContent>
                      </Item>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
        {similarIds.length > 0 && (
          <Card>
            <CardHeader><CardTitle><h2>相似歌曲</h2></CardTitle></CardHeader>
            <CardContent>
              <CatalogState pending={similar.isPending} fallback={<CatalogTracks loading />} error={similar.error} empty={!similar.data?.length} retry={similar.refetch}>
                <CatalogTracks tracks={similar.data ?? []} />
              </CatalogState>
            </CardContent>
          </Card>
        )}
      </>}
    </section>
  )
}
