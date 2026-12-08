import { notFound } from "next/navigation"
import { QqPage } from "@/features/qq/qq-page"

const sections = new Set([
  "", "search", "search/songs", "search/playlists", "search/albums", "search/artists",
  "playlists", "toplists", "toplist", "new", "mvs", "mv", "playlist", "album", "artist",
  "daily", "fm", "liked", "library", "account", "artists", "cloud", "song",
])

export const dynamicParams = false

export function generateStaticParams() {
  return [...sections].map((section) => ({ section: section ? section.split("/") : [] }))
}

export default async function Page({ params }: { params: Promise<{ section?: string[] }> }) {
  const section = (await params).section?.join("/") ?? ""
  if (!sections.has(section)) notFound()
  return <QqPage section={section} />
}
