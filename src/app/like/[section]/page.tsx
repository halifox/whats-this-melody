import { pageTitles } from '@/lib/page-titles'

export const metadata = { title: pageTitles.collection }

import { notFound } from 'next/navigation'
import { LibraryPage } from '@/features/library/library-page'

const sections = ['playlists', 'albums', 'artists', 'videos', 'radios'] as const

export const dynamicParams = false

export function generateStaticParams() {
  return sections.map((section) => ({ section }))
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const requested = (await params).section
  const section = sections.find((value) => value === requested)
  if (!section) notFound()
  return <LibraryPage kind={section} />
}
