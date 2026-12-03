'use client'

import { StatusPage } from '@/app/status-page'
import { Button } from '@/components/ui/button'

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <StatusPage status={500}>
    <Button variant="outline" onClick={reset}>重试</Button>
  </StatusPage>
}
