import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '@/components/ui/empty'

export function StatusPage({ status }: { status: 403 | 404 | 500 }) {
  const titles = { 403: '无法打开此页面', 404: '找不到此页面', 500: '页面加载失败' }
  return <Empty className="min-h-[55dvh]">
    <EmptyHeader>
      <Badge variant="outline">{status}</Badge>
      <EmptyTitle><h1>{titles[status]}</h1></EmptyTitle>
    </EmptyHeader>
    <EmptyContent><Link href="/" className={buttonVariants()}>返回首页</Link></EmptyContent>
  </Empty>
}
