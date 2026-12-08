import { Spinner } from "@/components/ui/spinner"

export function LoadingStatus({ label = "正在加载" }: { label?: string }) {
  return <span role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground">
    <Spinner aria-hidden="true" />{label}
  </span>
}
