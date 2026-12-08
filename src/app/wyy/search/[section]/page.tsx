export const dynamicParams = false

export const metadata = { title: "搜索" }

import { notFound } from 'next/navigation'
import { RequireQuery } from '@/app/wyy/require-query'
import { SearchPage } from '@/features/catalog/search-page'

import { searchSections as sections } from "@/features/catalog/catalog-routes"

export function generateStaticParams() {
  return sections.map((section) => ({ section }))
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const requested = (await params).section
  const section = sections.find((value) => value === requested)
  if (!section) notFound()
  return <RequireQuery names={['keyword']}><SearchPage section={section} /></RequireQuery>
}
