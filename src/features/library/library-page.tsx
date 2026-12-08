'use client'

import { pageTitles } from "@/lib/page-titles"
import { useState, type ReactNode } from "react"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { CatalogGrid, CatalogState } from "@/features/catalog/catalog-content"
import { CatalogNavigation } from "@/features/shell/catalog-navigation"
import { useCoverVisible } from "@/features/settings/preferences"
import { useLibrary } from "./library-context"
import { CreatePlaylistButton } from "./playlist-library-actions"
import { libraryLabels, useLibraryCollection, useLibraryCollectionCounts, type LibraryItem, type LibraryKind } from "./library-queries"
import { LibraryAccess } from "./library-access"
const detailPath: Record<LibraryKind, string> = {
  playlists: "/playlist", albums: "/album", artists: "/artist", videos: "/video", radios: "/radio",
}

function itemUrl(kind: LibraryKind, item: LibraryItem) {
  const params = new URLSearchParams({ id: item.id })
  if (kind === "videos") params.set("type", typeof item.videoType === "number" && item.videoType !== 0 ? "video" : "mv")
  return `${detailPath[kind]}${kind === "artists" ? "/songs" : ""}?${params}`
}

export function PlaylistCollectionToolbar({ owned, onChange, actions }: {
  owned: boolean; onChange: (owned: boolean) => void; actions?: ReactNode
}) {
  return <div className="flex flex-wrap items-center justify-between gap-2">
    <ToggleGroup aria-label="歌单归属" variant="outline" value={[owned ? "owned" : "saved"]}
      onValueChange={([value]) => { if (value) onChange(value === "owned") }}>
      <ToggleGroupItem value="owned">我创建的</ToggleGroupItem>
      <ToggleGroupItem value="saved">我收藏的</ToggleGroupItem>
    </ToggleGroup>
    {actions}
  </div>
}

export function LibraryPage({ kind }: { kind: LibraryKind }) {
  const { profile, mode, canManageLibrary } = useLibrary()
  const collection = useLibraryCollection(kind)
  const counts = useLibraryCollectionCounts()
  const showCover = useCoverVisible("like")
  const [owned, setOwned] = useState(true)
  const entries = collection.data?.filter((entry) => kind !== "playlists" || (entry.ownerId === profile?.id) === owned) ?? []
  const tabs = mode === "uid" ? { playlists: libraryLabels.playlists } : Object.fromEntries(
    (Object.keys(libraryLabels) as LibraryKind[]).map((key) => {
      const count = counts[key] ?? (key === kind ? collection.data?.length : undefined)
      return [key, count === undefined ? libraryLabels[key] : `${libraryLabels[key]} ${count}`]
    }),
  )

  const cardKind = kind === "playlists" ? "playlist" : kind === "albums" ? "album" : kind === "artists" ? "artist" : kind === "videos" ? "video" : "radio"

  return <LibraryAccess title={pageTitles.collection} publicOnly={kind === "playlists"}>
    <CatalogNavigation root="/like" tabs={tabs} active={kind} />
    {kind === "playlists" && <PlaylistCollectionToolbar owned={owned} onChange={setOwned}
      actions={canManageLibrary && <CreatePlaylistButton />} />}
    {collection.isFetching && !collection.isPending && <div role="status" className="sr-only">正在刷新收藏…</div>}
    {collection.error && collection.data && <Alert variant="destructive">
      <AlertDescription className="wrap-anywhere">{collection.error.message}</AlertDescription>
      <AlertAction><Button variant="outline" size="sm" onClick={() => void collection.refetch()}>重试</Button></AlertAction>
    </Alert>}
    <CatalogState pending={collection.isPending} fallback={<CatalogGrid kind={cardKind} loadingCount={6} hideCover={!showCover} />} error={collection.data ? undefined : collection.error} empty={entries.length === 0} retry={collection.refetch}>
      <CatalogGrid entries={entries.map((item) => ({ ...item, cover: item.image }))}
        hideCover={!showCover}
        kind={cardKind}
        href={(entry) => itemUrl(kind, entry)} />
    </CatalogState>
  </LibraryAccess>
}
