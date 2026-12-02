import { redirect } from 'next/navigation'
import { LibraryPage } from '@/features/library/library-pages'

const sections = ['playlists', 'albums', 'artists', 'videos', 'radios'] as const

export function generateStaticParams() {
  return sections.map((section) => ({ section }))
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const requested = (await params).section
  const section = sections.find((value) => value === requested)
  if (!section) redirect('/404')
  return <LibraryPage kind={section} />
}
