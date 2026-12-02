import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

export function MediaStatus({ pending, error, retry, empty }: {
  pending?: boolean
  error?: Error | null
  retry?: () => void
  empty?: string
}) {
  if (pending) return <Skeleton aria-label="正在加载" className="h-20 w-full" />
  if (error) return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm text-destructive">
      {error.message}
      {retry && <Button variant="outline" size="sm" onClick={retry}>重试</Button>}
    </div>
  )
  if (empty) return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{empty}</p>
}
