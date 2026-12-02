import { redirect } from 'next/navigation'
import { RequireQuery } from '@/app/require-query'
import { ArtistPage } from '@/features/catalog/catalog-details'

const sections = ['songs', 'albums', 'videos'] as const

export function generateStaticParams() {
  return sections.map((section) => ({ section }))
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const requested = (await params).section
  const section = sections.find((value) => value === requested)
  if (!section) redirect('/404')
  return <RequireQuery names={['id']}><ArtistPage /></RequireQuery>
}
