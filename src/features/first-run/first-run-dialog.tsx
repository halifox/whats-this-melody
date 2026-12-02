import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { acceptFirstRun, hasAcceptedFirstRun } from "./acceptance"

export function FirstRunDialog() {
  const [accepted, setAccepted] = useState(hasAcceptedFirstRun)
  const [reachedEnd, setReachedEnd] = useState(false)
  const [endMarker, setEndMarker] = useState<HTMLParagraphElement | null>(null)
  const jumpButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!endMarker || reachedEnd) return

    const viewport = endMarker.closest('[data-slot="scroll-area-viewport"]')
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setReachedEnd(true)
    }, { root: viewport, threshold: 1 })
    observer.observe(endMarker)
    return () => observer.disconnect()
  }, [endMarker, reachedEnd])

  return (
    <Dialog open={!accepted} disablePointerDismissal>
      <DialogContent showCloseButton={false} initialFocus={jumpButton} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>首次使用说明</DialogTitle>
          <DialogDescription>请阅读以下说明，再进入播放器。</DialogDescription>
        </DialogHeader>
        <ScrollArea className="h-[min(38dvh,13rem)]">
          <div className="flex flex-col gap-3 pr-4 leading-relaxed">
            <section className="flex flex-col gap-1">
              <h2 className="font-medium">在线音乐</h2>
              <p>搜索、播放、歌词、评论和账号功能使用配置中的网易云音乐兼容接口。可播放和可下载的内容由服务提供方及账号权限决定。</p>
            </section>
            <section className="flex flex-col gap-1">
              <h2 className="font-medium">外部连接</h2>
              <p>连接个人流媒体服务器时，播放器会请求你配置的服务器。启用 Last.fm 后，播放器会按你的设置发送当前播放或播放记录。</p>
            </section>
            <section className="flex flex-col gap-1">
              <h2 className="font-medium">浏览器数据</h2>
              <p>偏好、播放队列、最近播放及账号和连接配置保存在当前浏览器。清除站点数据会移除这些记录。</p>
            </section>
            <section className="flex flex-col gap-1">
              <h2 className="font-medium">参考项目</h2>
              <p>网页功能参考 <a className="underline underline-offset-3" href="https://github.com/ITManCHINA/SPlayer-Server" target="_blank" rel="noreferrer">ITManCHINA/SPlayer-Server</a>。</p>
            </section>
            <p ref={setEndMarker} tabIndex={-1} className="text-muted-foreground">说明结束。</p>
          </div>
        </ScrollArea>
        <DialogFooter>
          <Button ref={jumpButton} variant="outline" onClick={() => {
            endMarker?.scrollIntoView({ block: "nearest" })
            endMarker?.focus({ preventScroll: true })
          }}>
            跳到说明末尾
          </Button>
          <Button disabled={!reachedEnd} onClick={() => {
            acceptFirstRun()
            setAccepted(true)
          }}>
            知晓并继续
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
