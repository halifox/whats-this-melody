import { AlertCircle } from "lucide-react"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Button } from "@/components/ui/button"
import type { ReactNode } from "react"
import { LoadingStatus } from "@/components/ui/loading-status"

export function MediaStatus({ pending, fallback, error, retry, empty }: {
  pending?: boolean
  fallback?: ReactNode
  error?: Error | null
  retry?: () => void
  empty?: string
}) {
  if (pending) return fallback ?? <LoadingStatus />
  if (error) return (
    <Alert variant="destructive">
      <AlertCircle />
      <AlertDescription>{error.message}</AlertDescription>
      {retry && <AlertAction><Button variant="outline" size="sm" onClick={retry}>重试</Button></AlertAction>}
    </Alert>
  )
  if (empty) return <Empty><EmptyHeader><EmptyTitle>{empty}</EmptyTitle></EmptyHeader></Empty>
}
