import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'

export function StatusPage({ status }: { status: 403 | 404 | 500 }) {
  const titles = { 403: '无法打开此页面', 404: '找不到此页面', 500: '页面加载失败' }
  return <div className="mx-auto flex min-h-[55dvh] max-w-xl flex-col items-center justify-center gap-4 p-8 text-center">
    <span className="text-sm font-semibold text-muted-foreground tabular-nums">{status}</span>
    <h1 className="text-2xl font-semibold">{titles[status]}</h1>
    <Link className={buttonVariants()} href="/">返回首页</Link>
  </div>
}
