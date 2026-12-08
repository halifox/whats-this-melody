import { cn } from "cn"
import { Skeleton } from "./skeleton"

export function SkeletonLine({ className }: { className?: string }) {
  return <span aria-hidden="true" className="flex h-[1lh] items-center">
    <Skeleton as="span" className={cn("h-[0.65em] rounded-full", className)} />
  </span>
}
