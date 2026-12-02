import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import MusicApp from './music-app'
import '@/index.css'

export const metadata: Metadata = { title: 'SPlayer Web' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="zh-CN">
    <body><MusicApp>{children}</MusicApp></body>
  </html>
}
