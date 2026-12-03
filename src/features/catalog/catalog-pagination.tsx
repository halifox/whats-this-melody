"use client"

import { Button } from "@/components/ui/button"
import { CatalogState } from "./catalog-content"

export function LoadMore({ more, busy, failed, load }: { more: boolean; busy: boolean; failed?: boolean; load: () => unknown }) {
  if (!more) return null
  return (
    <div className="flex flex-col items-center gap-2">
      {failed && <CatalogState error={new Error("加载更多失败，已保留现有内容")} retry={load}>{null}</CatalogState>}
      {busy && <p role="status">正在加载更多</p>}
      <Button variant="outline" disabled={busy} onClick={() => void load()}>
        {busy ? "正在加载" : failed ? "重试加载" : "加载更多"}
      </Button>
    </div>
  )
}
