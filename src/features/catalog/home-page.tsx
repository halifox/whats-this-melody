'use client'

import { useQuery } from "@tanstack/react-query"
import { CalendarDaysIcon, ChevronRightIcon, HeartIcon, HistoryIcon, PauseIcon, PlayIcon, RadioIcon } from "lucide-react"
import Link from "next/link"

import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Item, ItemActions, ItemContent, ItemMedia, ItemTitle, ItemDescription, ItemGroup } from "@/components/ui/item"
import { cn } from "cn"
import { useLibrary } from "@/features/library/library-context"
import { usePlayer } from "@/features/player/player-context"
import { Artwork, TrackListItem } from "@/features/now-playing/track-display"
import { trackRowKeys } from "@/features/now-playing/track-row-keys"
import { usePreferences } from "@/features/settings/preferences"
import { neteaseAxios as axios } from "@/lib/browser-http"

import { CatalogGrid, CatalogState, type CatalogEntry, type CatalogKind } from "./catalog-content"

const radarIds = [3136952023, 8402996200, 5320167908, 5327906368, 5362359247, 5300458264, 5341776086]
const home = {
  playlist: { heading: "推荐歌单", kind: "playlist", path: "/discover/playlists" },
  radar: { heading: "雷达歌单", kind: "playlist" },
  artist: { heading: "歌手推荐", kind: "artist", path: "/discover/artists" },
  video: { heading: "推荐 MV", kind: "video" },
  radio: { heading: "推荐播客", kind: "radio", path: "/radio-hot" },
  album: { heading: "新碟上架", kind: "album", path: "/discover/new" },
} satisfies Record<string, { heading: string; kind: CatalogKind; path?: string }>

type HomeSection = keyof typeof home

async function recommendations(section: HomeSection, signal: AbortSignal): Promise<CatalogEntry[]> {
  switch (section) {
    case "playlist": {
      const { data: { result } } = await axios.get<{ result?: CatalogEntry[] }>(
        "/personalized",
        { params: { limit: 21 }, signal, netease: { checkCode: "catalog" } },
      )
      return result?.filter((entry) => !entry.name.includes("私人雷达")).slice(0, 20) ?? []
    }
    case "radar": {
      const lists = await Promise.allSettled(radarIds.map((id) => axios.get<{ playlist?: CatalogEntry }>(
        "/playlist/detail",
        { params: { id, s: 0 }, signal, netease: { checkCode: "catalog" } },
      ).then(({ data }) => data)))
      const available = lists.flatMap((entry) => entry.status === "fulfilled" && entry.value.playlist ? [entry.value.playlist] : [])
      if (!available.length) {
        const failure = lists.find((entry) => entry.status === "rejected")
        if (failure) throw failure.reason
      }
      return available
    }
    case "artist": {
      const { data: { artists } } = await axios.get<{ artists?: CatalogEntry[] }>(
        "/top/artists",
        { params: { limit: 6 }, signal, netease: { checkCode: "catalog" } },
      )
      return artists ?? []
    }
    case "video": {
      const { data: { data: videos } } = await axios.get<{ data?: CatalogEntry[] }>(
        "/mv/all",
        { params: { limit: 12 }, signal, netease: { checkCode: "catalog" } },
      )
      return videos ?? []
    }
    case "radio": {
      const { data: { djRadios } } = await axios.get<{ djRadios?: CatalogEntry[] }>("/dj/recommend", { signal, netease: { checkCode: "catalog" } })
      return djRadios ?? []
    }
    case "album": {
      const { data: { albums } } = await axios.get<{ albums?: CatalogEntry[] }>(
        "/album/new",
        { params: { cat: "ALL", limit: 12 }, signal, netease: { checkCode: "catalog" } },
      )
      return albums ?? []
    }
  }
}

export function HomeRecommendations({ section }: { section: HomeSection }) {
  const { profile, mode } = useLibrary()
  const definition: { heading: string; kind: CatalogKind; path?: string } = home[section]
  const result = useQuery({
    queryKey: ["netease", "home", section, profile?.id, mode],
    queryFn: ({ signal }) => recommendations(section, signal),
    staleTime: 10 * 60 * 1000,
  })

  return (
    <section className="flex flex-col gap-3" aria-label={definition.heading}>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold tracking-tight">{definition.heading}</h2>
        {definition.path && (
          <Link href={definition.path} className={buttonVariants({ size: "sm", variant: "ghost" })}>
            查看全部 <ChevronRightIcon data-icon="inline-end" />
          </Link>
        )}
      </div>
      <CatalogState pending={result.isPending} error={result.error} empty={!result.data?.length} retry={result.refetch}>
        <CatalogGrid entries={result.data ?? []} kind={definition.kind} shelf />
      </CatalogState>
    </section>
  )
}

function ContinueListening() {
  const player = usePlayer()
  const recent = player.history.slice(0, 5)
  const keys = trackRowKeys(recent)
  return <section className="flex flex-col gap-4" aria-label="继续聆听">
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-xl font-semibold tracking-tight">继续聆听</h2>
      <Link href="/history" className={buttonVariants({ variant: "ghost", size: "sm" })}><HistoryIcon data-icon="inline-start" />最近播放</Link>
    </div>
    {player.current ? <Item variant="muted" className="flex-nowrap">
      <ItemMedia variant="image"><Artwork track={player.current} className="size-full" /></ItemMedia>
      <ItemContent className="min-w-0"><ItemTitle className="truncate">{player.current.title}</ItemTitle><ItemDescription className="truncate">{player.current.artists.map(({ name }) => name).join(" / ")}</ItemDescription></ItemContent>
      <ItemActions><Button onClick={() => { if (player.status === "playing") player.pause(); else void player.resume() }}>
        {player.status === "playing" ? <PauseIcon data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}{player.status === "playing" ? "暂停" : "继续播放"}
      </Button></ItemActions>
    </Item> : <Item variant="muted"><ItemContent><ItemTitle>开始今天的聆听</ItemTitle><ItemDescription>从发现音乐挑一首喜欢的歌曲。</ItemDescription></ItemContent><ItemActions><Link href="/discover" className={buttonVariants({ variant: "outline", size: "sm" })}>发现音乐</Link></ItemActions></Item>}
    {!!recent.length && <ItemGroup className="gap-2">{recent.map((track, index) => <TrackListItem key={keys[index]} track={track} onPlay={() => { void player.play(track, recent) }}><Button variant="ghost" size="sm" onClick={() => player.enqueue(track)}>加入队列</Button></TrackListItem>)}</ItemGroup>}
  </section>
}

export function HomePage() {
  const { profile, canManageLibrary } = useLibrary()
  const { showHomeGreeting, homePageSections } = usePreferences()
  const hour = new Date().getHours()
  const greeting = hour < 6 ? "夜深了" : hour < 12 ? "早上好" : hour < 18 ? "下午好" : "晚上好"

  return (
    <div className="flex flex-col gap-6">
      {!showHomeGreeting && <h1 className="sr-only">首页</h1>}
      {showHomeGreeting && (
        <header>
          <h1 className="[overflow-wrap:anywhere] text-3xl font-semibold tracking-tight sm:text-4xl">{greeting}{profile ? `，${profile.name}` : ""}</h1>
        </header>
      )}
      <div className={cn("grid gap-6", profile && "xl:grid-cols-[minmax(0,1fr)_16rem]")}>

        <div className="flex min-w-0 flex-col gap-7">
          <ContinueListening />
          {homePageSections.filter(({ visible, key }) => visible && Object.hasOwn(home, key)).map(({ key }) => (
            <HomeRecommendations key={key} section={key} />
          ))}
        </div>
        {profile && (
          <nav aria-labelledby="home-library-title">
            <Card>
              <CardHeader><CardTitle><h2 id="home-library-title">我的音乐</h2></CardTitle></CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
                {[
                  { href: "/daily-songs", label: "每日推荐", icon: CalendarDaysIcon, show: canManageLibrary },
                  { href: "/like-songs", label: "我喜欢的音乐", icon: HeartIcon, show: true },
                  { href: "/personal-fm", label: "私人 FM", icon: RadioIcon, show: canManageLibrary },
                ].filter(({ show }) => show).map(({ href, label, icon: Icon }) => (
                  <Item key={href} variant="muted" size="sm" render={<Link href={href} />}>
                    <ItemMedia variant="icon"><Icon aria-hidden /></ItemMedia>
                    <ItemContent><ItemTitle>{label}</ItemTitle></ItemContent>
                    <ItemActions><ChevronRightIcon aria-hidden /></ItemActions>
                  </Item>
                ))}
              </CardContent>
            </Card>
          </nav>
        )}
      </div>
    </div>
  )
}
