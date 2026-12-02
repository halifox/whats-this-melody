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
  if (pending) return <Skeleton aria-label="正在加载" className="h-20 w-full" />
  if (error) return (
    <Alert variant="destructive">
      <AlertCircle />
      <AlertDescription>{error.message}</AlertDescription>
      {retry && <AlertAction><Button variant="outline" size="sm" onClick={retry}>重试</Button></AlertAction>}
    </Alert>
  )
  if (empty) return <Empty><EmptyHeader><EmptyTitle>{empty}</EmptyTitle></EmptyHeader></Empty>
}
