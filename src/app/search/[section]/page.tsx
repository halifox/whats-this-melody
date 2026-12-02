import { redirect } from 'next/navigation'
import { RequireQuery } from '@/app/require-query'
import { SearchPage } from '@/features/catalog/search-page'

const sections = ['songs', 'playlists', 'artists', 'albums', 'videos', 'radios'] as const

export function generateStaticParams() {
  return sections.map((section) => ({ section }))
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const requested = (await params).section
  const section = sections.find((value) => value === requested)
  if (!section) redirect('/404')
  return <RequireQuery names={['keyword']}><SearchPage /></RequireQuery>
}
