import { cn } from "cn"

function Skeleton({ as: Tag = "div", className, ...props }: React.HTMLAttributes<HTMLElement> & { as?: "div" | "span" }) {
  return (
    <Tag
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  )
}

export { Skeleton }
