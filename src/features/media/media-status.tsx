import { AlertCircle } from "lucide-react"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

export function MediaStatus({ pending, error, retry, empty }: {
  pending?: boolean
  error?: Error | null
  retry?: () => void
  empty?: string
}) {
  if (pending) return <div role="status" aria-live="polite" aria-busy="true"><span className="sr-only">正在加载</span><Skeleton className="h-20 w-full" /></div>
  if (error) return (
    <Alert variant="destructive">
      <AlertCircle />
      <AlertDescription>{error.message}</AlertDescription>
      {retry && <AlertAction><Button variant="outline" size="sm" onClick={retry}>重试</Button></AlertAction>}
    </Alert>
  )
  if (empty) return <Empty><EmptyHeader><EmptyTitle>{empty}</EmptyTitle></EmptyHeader></Empty>
}
