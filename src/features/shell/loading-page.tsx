import { Skeleton } from '@/components/ui/skeleton'

export function LoadingPage() {
  return <div className="flex flex-col gap-6" role="status" aria-label="正在加载页面">
    <Skeleton className="h-8 w-44" />
    <div className="flex flex-col gap-3">
      {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-12 w-full" />)}
    </div>
  </div>
}
