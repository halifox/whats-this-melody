import { redirect } from 'next/navigation'
import { DiscoverPage } from '@/features/catalog/discover-page'

const sections = ['playlists', 'toplists', 'artists', 'new'] as const

export function generateStaticParams() {
  return sections.map((section) => ({ section }))
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const requested = (await params).section
  const section = sections.find((value) => value === requested)
  if (!section) redirect('/404')
  return <DiscoverPage />
}
