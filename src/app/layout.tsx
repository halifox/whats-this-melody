import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import MusicApp from './music-app'
import '@/index.css'

export const metadata: Metadata = {
  title: { default: '音乐空间', template: '%s · 音乐空间' },
  description: '发现音乐、管理歌单，随时聆听喜欢的歌曲与播客。',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="zh-CN">
    <body><MusicApp>{children}</MusicApp></body>
  </html>
}
