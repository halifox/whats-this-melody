import { notFound } from 'next/navigation'
import { DiscoverPage } from '@/features/catalog/discover-page'
import { discoverSections, discoverSectionTitles } from '@/features/catalog/catalog-routes'

export const dynamicParams = false

type DiscoverPageProps = { params: Promise<{ section: string }> }

export function generateStaticParams() {
  return discoverSections.map((section) => ({ section }))
}

async function resolveSection(params: DiscoverPageProps['params']) {
  const { section: requested } = await params
  const section = discoverSections.find((value) => value === requested)
  if (!section) notFound()
  return section
}

export async function generateMetadata({ params }: DiscoverPageProps) {
  return { title: discoverSectionTitles[await resolveSection(params)] }
}

export default async function Page({ params }: DiscoverPageProps) {
  const section = await resolveSection(params)
  return <DiscoverPage section={section} />
}
