'use client'

import { useQuery } from "@tanstack/react-query"
import { CalendarDaysIcon, ChevronRightIcon, HeartIcon, RadioIcon } from "lucide-react"
import Link from "next/link"

import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Item, ItemActions, ItemContent, ItemMedia, ItemTitle } from "@/components/ui/item"
import { cn } from "cn"
import { useLibrary } from "@/features/library/library-context"
import { usePreferences, type HomeSection } from "@/features/settings/preferences"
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
} satisfies Record<HomeSection, { heading: string; kind: CatalogKind; path?: string }>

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
        { params: { cat: "ALL", limit: 20 }, signal, netease: { checkCode: "catalog" } },
      )
      return albums ?? []
    }
  }
}

export function HomeRecommendations({ section }: { section: HomeSection }) {
  const { profile, mode } = useLibrary()
  const definition: { heading: string; kind: CatalogKind; path?: string } = home[section]
  const heading = section === "playlist" && profile ? "专属歌单" : definition.heading
  const result = useQuery({
    queryKey: ["netease", "home", section, profile?.id, mode],
    queryFn: ({ signal }) => recommendations(section, signal),
    staleTime: 10 * 60 * 1000,
  })

  return (
    <section className="flex flex-col gap-3" aria-label={heading}>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold tracking-tight">{heading}</h2>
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

export function HomePage() {
  const { profile, canManageLibrary } = useLibrary()
  const { showHomeGreeting, homePageSections } = usePreferences()
  const hour = new Date().getHours()
  const greeting = hour < 6 ? "夜深了" : hour < 12 ? "早上好" : hour < 18 ? "下午好" : "晚上好"

  return (
    <div className="flex flex-col gap-6">
      {!showHomeGreeting && <h1 className="sr-only">为我推荐</h1>}
      {showHomeGreeting && (
        <header>
          <h1 className="[overflow-wrap:anywhere] text-3xl font-semibold tracking-tight sm:text-4xl">{greeting}{profile ? `，${profile.name}` : ""}</h1>
        </header>
      )}
      <div className={cn("grid gap-6", profile && "xl:grid-cols-[minmax(0,1fr)_16rem]")}>
        {profile && (
          <nav aria-labelledby="home-library-title" className="xl:order-last">
            <Card>
              <CardHeader><CardTitle><h2 id="home-library-title">我的音乐</h2></CardTitle></CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-3 xl:grid-cols-1">
                {[
                  { href: "/daily-songs", label: "每日推荐", icon: CalendarDaysIcon, show: canManageLibrary },
                  { href: "/like-songs", label: "我喜欢的音乐", icon: HeartIcon, show: true },
                  { href: "/personal-fm", label: "私人漫游", icon: RadioIcon, show: canManageLibrary },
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
        <div className="flex min-w-0 flex-col gap-7">
          {homePageSections.filter(({ visible }) => visible).map(({ key }) => (
            <HomeRecommendations key={key} section={key} />
          ))}
        </div>
      </div>
    </div>
  )
}
