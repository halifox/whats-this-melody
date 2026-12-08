'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader } from '@/components/ui/empty'
import { isQqPath, wyyHref } from '@/lib/music-platform'

export function StatusPage({ status, children }: { status: 403 | 404 | 500; children?: ReactNode }) {
  const pathname = usePathname() ?? '/'
  const home = isQqPath(pathname) ? '/qq' : wyyHref('/', pathname)
  const titles = { 403: '无法打开此页面', 404: '找不到此页面', 500: '页面加载失败' }
  const descriptions = {
    403: '链接缺少必需参数或参数无效，请检查链接后重试。',
    404: '此地址不存在，页面可能已移动或被移除。',
    500: '暂时无法显示此页面，请重试或返回首页。',
  }
  return <Empty className="min-h-[55dvh]">
    <EmptyHeader>
      <Badge variant="outline">{status}</Badge>
      <h1 className="text-3xl font-semibold tracking-tight">{titles[status]}</h1>
      <EmptyDescription>{descriptions[status]}</EmptyDescription>
    </EmptyHeader>
    <EmptyContent>{children}<Link href={home} className={buttonVariants()}>返回首页</Link></EmptyContent>
  </Empty>
}
