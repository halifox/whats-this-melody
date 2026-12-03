import type { ReactNode } from "react"

export function PageHeader({ title, description, actions, id }: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  id?: string
}) {
  return (
    <header className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 id={id} className="wrap-anywhere font-heading text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        {description && <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 wrap-anywhere text-sm text-muted-foreground *:min-w-0 *:max-w-full *:whitespace-normal">{description}</div>}
      </div>
      {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
