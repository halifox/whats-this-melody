import { notFound } from 'next/navigation'
import { StreamingLibrary } from '@/features/streaming/library'

import { streamingSections } from "@/features/streaming/sections"

const sections = Object.keys(streamingSections) as (keyof typeof streamingSections)[]

export const dynamicParams = false

export const metadata = { title: "流媒体" }

export function generateStaticParams() {
  return sections.map((section) => ({ section }))
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const requested = (await params).section
  const section = sections.find((value) => value === requested)
  if (!section) notFound()
  return <StreamingLibrary section={section} />
}
