import { pageTitles } from '@/lib/page-titles'

export const metadata = { title: pageTitles.settings }

import { notFound } from 'next/navigation'
import { SettingsPage } from '@/features/settings/settings-page'
import { isSettingsSection, settingTabs } from '@/features/settings/settings-tabs'

export const dynamicParams = false

export function generateStaticParams() {
  return [{ section: [] }, ...settingTabs.map(([section]) => ({ section: [section] }))]
}

export default async function Page({ params }: { params: Promise<{ section?: string[] }> }) {
  const { section = [] } = await params
  const selected = section[0] ?? 'general'
  if (section.length > 1 || !isSettingsSection(selected)) notFound()
  return <SettingsPage section={selected} />
}
