import { Skeleton } from '@/components/ui/skeleton'

export function LoadingPage() {
  return <div className="space-y-5 py-3" role="status" aria-label="正在加载页面">
    <Skeleton className="h-9 w-40" />
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="aspect-square w-full max-w-70" />)}
    </div>
  </div>
}
