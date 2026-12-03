export const dynamicParams = false

export const metadata = { title: "发现音乐" }

import { notFound } from 'next/navigation'
import { DiscoverPage } from '@/features/catalog/discover-page'

import { discoverSections as sections } from "@/features/catalog/catalog-routes"

export function generateStaticParams() {
  return sections.map((section) => ({ section }))
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const requested = (await params).section
  const section = sections.find((value) => value === requested)
  if (!section) notFound()
  return <DiscoverPage section={section} />
}
