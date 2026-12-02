'use client'

import { useQuery } from "@tanstack/react-query"
import { CalendarDaysIcon, ChevronRightIcon, HeartIcon, RadioIcon } from "lucide-react"
import Link from "next/link"

import { useLibrary } from "@/features/library/library-context"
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

function HomeRecommendations({ section }: { section: HomeSection }) {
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
          <Link href={definition.path} className="flex items-center gap-1 rounded-sm text-sm text-muted-foreground hover:text-foreground">
            查看全部 <ChevronRightIcon className="size-4" aria-hidden />
          </Link>
        )}
      </div>
      <CatalogState pending={result.isPending} error={result.error} empty={!result.data?.length} retry={result.refetch}>
        <CatalogGrid entries={result.data ?? []} kind={definition.kind} />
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
    <div className="flex flex-col gap-8">
      {showHomeGreeting && (
        <header className="rounded-xl bg-gradient-to-br from-accent to-muted px-6 py-8 sm:px-8">
          <h1 className="text-4xl font-semibold tracking-tight">{greeting}{profile ? `，${profile.name}` : ""}</h1>
        </header>
      )}
      {profile && (
        <nav aria-label="我的音乐" className="grid gap-3 sm:grid-cols-3">
          {[
            { href: "/daily-songs", label: "每日推荐", icon: CalendarDaysIcon, show: canManageLibrary },
            { href: "/like-songs", label: "我喜欢的音乐", icon: HeartIcon, show: true },
            { href: "/personal-fm", label: "私人 FM", icon: RadioIcon, show: canManageLibrary },
          ].filter(({ show }) => show).map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium hover:bg-muted">
              <Icon size={17} aria-hidden />{label}
            </Link>
          ))}
        </nav>
      )}
      {homePageSections.filter(({ visible, key }) => visible && Object.hasOwn(home, key)).map(({ key }) => (
        <HomeRecommendations key={key} section={key} />
      ))}
    </div>
  )
}
