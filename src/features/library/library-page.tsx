'use client'

import { useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { CatalogGrid, CatalogState, CatalogNavigation } from "@/features/catalog/catalog-content"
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

  return <LibraryAccess title="我的收藏" publicOnly={kind === "playlists"}>
    <CatalogNavigation root="/like" tabs={tabs} />
    {kind === "playlists" && <div className="flex flex-wrap items-center justify-between gap-2">
      <ToggleGroup aria-label="歌单归属" variant="outline" value={[owned ? "owned" : "saved"]}
        onValueChange={([value]) => { if (value) setOwned(value === "owned") }}>
        <ToggleGroupItem value="owned">我创建的</ToggleGroupItem>
        <ToggleGroupItem value="saved">我收藏的</ToggleGroupItem>
      </ToggleGroup>
      {canManageLibrary && <CreatePlaylistButton />}
    </div>}
    {collection.isFetching && !collection.isPending && <div role="status" className="flex items-center gap-2"><Spinner />正在刷新收藏…</div>}
    {collection.error && collection.data && <Alert variant="destructive"><AlertDescription>{collection.error.message}<Button variant="outline" onClick={() => void collection.refetch()}>重试</Button></AlertDescription></Alert>}
    <CatalogState pending={collection.isPending} error={collection.data ? undefined : collection.error} empty={entries.length === 0} retry={collection.refetch}>
      <CatalogGrid entries={entries.map((item) => ({ ...item, cover: item.image, artistName: item.detail }))}
        hideCover={!showCover}
        kind={kind === "playlists" ? "playlist" : kind === "albums" ? "album" : kind === "artists" ? "artist" : kind === "videos" ? "video" : "radio"}
        href={(entry) => itemUrl(kind, entries.find((item) => item.id === entry.id)!)} />
    </CatalogState>
  </LibraryAccess>
}
