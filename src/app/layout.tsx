import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { initialThemeScript } from '@/features/settings/preference-storage'
import { appName } from '@/lib/page-titles'
import MusicApp from './music-app'
import '@/index.css'

export const metadata: Metadata = {
  title: { default: appName, template: `%s | ${appName}` },
  description: '发现音乐、管理歌单，随时聆听喜欢的歌曲与播客。',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="zh-CN" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: initialThemeScript }} /></head>
    <body><MusicApp>{children}</MusicApp></body>
  </html>
}
