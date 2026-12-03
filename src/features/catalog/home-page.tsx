'use client'

import { PageHeader } from "@/features/shell/page-header"
import { useQuery } from "@tanstack/react-query"
import { ChevronRightIcon } from "lucide-react"
import Link from "next/link"
import { useSyncExternalStore } from "react"

import { Button, buttonVariants } from "@/components/ui/button"
import { useLibrary } from "@/features/library/library-context"
import { useCoverVisible, usePreferences, type HomeSection } from "@/features/settings/preferences"
import { neteaseAxios as axios } from "@/lib/browser-http"

import { CatalogCard, CatalogGrid, CatalogState, catalogGridClass, type CatalogEntry, type CatalogKind } from "./catalog-content"

const radarIds = [3136952023, 8402996200, 5320167908, 5327906368, 5362359247, 5300458264, 5341776086]
type HomeDefinition = { heading: string; kind: CatalogKind; browse?: { href: string; label: string } }

const home: Record<HomeSection, HomeDefinition> = {
  playlist: { heading: "推荐歌单", kind: "playlist", browse: { href: "/discover/playlists", label: "浏览歌单广场" } },
  radar: { heading: "雷达歌单", kind: "playlist" },
  artist: { heading: "歌手推荐", kind: "artist", browse: { href: "/discover/artists", label: "浏览歌手" } },
  video: { heading: "推荐 MV", kind: "video" },
  radio: { heading: "推荐播客", kind: "radio", browse: { href: "/radio-hot", label: "浏览播客电台" } },
  album: { heading: "新碟上架", kind: "album", browse: { href: "/discover/new", label: "浏览最新音乐" } },
}

const homeSectionsChange = "music-home-sections-change"

function subscribeToExpandedSections(onChange: () => void) {
  window.addEventListener(homeSectionsChange, onChange)
  window.addEventListener("popstate", onChange)
  return () => {
    window.removeEventListener(homeSectionsChange, onChange)
    window.removeEventListener("popstate", onChange)
  }
}

function getExpandedSections(): string {
  return window.history.state?.musicHomeExpanded ?? ""
}

function toggleHomeSection(section: HomeSection) {
  const expanded = new Set(getExpandedSections().split(",").filter(Boolean))
  if (expanded.has(section)) expanded.delete(section)
  else expanded.add(section)
  const history = window.history
  history.replaceState({ ...history.state, musicHomeExpanded: [...expanded].join(",") }, "")
  window.dispatchEvent(new Event(homeSectionsChange))
}

// Match the breakpoint steps in catalogGridClass.
const gridBreakpoints = ["40rem", "64rem", "80rem", "96rem"]
const minimumWidth = (width: string) => `(width >= ${width})`

function subscribeToGridWidth(onChange: () => void) {
  if (!window.matchMedia) return () => {}
  const queries = gridBreakpoints.map((width) => window.matchMedia(minimumWidth(width)))
  for (const query of queries) query.addEventListener("change", onChange)
  return () => {
    for (const query of queries) query.removeEventListener("change", onChange)
  }
}

function getGridStep() {
  return gridBreakpoints.filter((width) => window.matchMedia?.(minimumWidth(width)).matches).length
}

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

export function HomeRecommendations({ section, preview }: {
  section: HomeSection
  preview?: { limit: number; expanded: boolean; toggle: () => void }
}) {
  const { profile, mode } = useLibrary()
  const coverVisible = useCoverVisible("home")
  const definition = home[section]
  const heading = section === "playlist" && profile ? "专属歌单" : definition.heading
  const result = useQuery({
    queryKey: ["netease", "home", section, profile?.id, mode],
    queryFn: ({ signal }) => recommendations(section, signal),
    staleTime: 10 * 60 * 1000,
  })
  const entries = result.data ?? []
  const canExpand = preview && entries.length > preview.limit
  const visibleEntries = preview && !preview.expanded ? entries.slice(0, preview.limit) : entries
  const gridId = `home-recommendations-${section}`

  return (
    <section className="flex flex-col gap-3" aria-label={heading}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight">{heading}</h2>
        {(canExpand || definition.browse) && <div className="flex flex-wrap items-center gap-1">
          {canExpand && (
            <Button variant="ghost" size="sm" aria-controls={gridId} aria-expanded={preview.expanded}
              aria-label={preview.expanded ? `收起${heading}` : `展开${heading}`} onClick={preview.toggle}>
              {preview.expanded ? "收起" : "展开"}
            </Button>
          )}
          {definition.browse && (
            <Link href={definition.browse.href} className={buttonVariants({ size: "sm", variant: "ghost" })}>
              {definition.browse.label} <ChevronRightIcon data-icon="inline-end" />
            </Link>
          )}
        </div>}
      </div>
      <CatalogState pending={result.isPending} error={result.error} empty={!entries.length} retry={result.refetch}>
        {preview ? (
          <ul id={gridId} className={catalogGridClass(definition.kind)}>
            {visibleEntries.map((entry) => (
              <li key={entry.id} className="min-w-0"><CatalogCard entry={entry} kind={definition.kind} coverVisible={coverVisible} recommendation /></li>
            ))}
          </ul>
        ) : <CatalogGrid entries={entries} kind={definition.kind} coverSection="home" />}
      </CatalogState>
    </section>
  )
}

export function HomePage() {
  const { profile } = useLibrary()
  const { showHomeGreeting, homePageSections } = usePreferences()
  const expanded = useSyncExternalStore(subscribeToExpandedSections, getExpandedSections, () => "").split(",")
  const gridStep = useSyncExternalStore(subscribeToGridWidth, getGridStep, () => 0)
  const hour = new Date().getHours()
  const greeting = hour < 6 ? "夜深了" : hour < 12 ? "早上好" : hour < 18 ? "下午好" : "晚上好"

  return (
    <div className="flex flex-col gap-6">
      {!showHomeGreeting && <h1 className="sr-only">为我推荐</h1>}
      {showHomeGreeting && (
        <PageHeader title={greeting + (profile ? `，${profile.name}` : "")} />
      )}
      <div className="flex flex-col gap-7">
        {homePageSections.filter(({ visible }) => visible).map(({ key }) => (
            <HomeRecommendations key={key} section={key} preview={{
              limit: 2 * (home[key].kind === "video" ? Math.min(gridStep + 1, 4) : gridStep + 2),
              expanded: expanded.includes(key),
              toggle: () => toggleHomeSection(key),
            }} />
        ))}
      </div>
    </div>
  )
}
