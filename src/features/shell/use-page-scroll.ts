import { useLayoutEffect, useRef, type UIEvent } from "react"

export function usePageScroll(pathname: string, pageIdentity: string) {
  const scroll = useRef<HTMLDivElement>(null)
  const homePositions = useRef(new Map<number, number>())
  const homeEntry = useRef<number | null>(null)
  const lastEntry = useRef(0)

  useLayoutEffect(() => {
    const container = scroll.current
    if (!container) return
    homeEntry.current = null
    if (pathname !== "/wyy") {
      container.scrollTop = 0
      return
    }

    // Give each homepage visit its own position so a new visit starts at the top.
    const history = window.history
    const marker = history.state?.musicHomeEntry
    const entry = typeof marker === "number" ? marker : Math.max(Date.now(), lastEntry.current + 1)
    lastEntry.current = Math.max(lastEntry.current, entry)
    if (entry !== marker) history.replaceState({ ...history.state, musicHomeEntry: entry }, "")

    const target = homePositions.current.get(entry) ?? 0
    container.scrollTop = target
    const content = container.firstElementChild
    if (!content || container.scrollTop >= target - 1) {
      homeEntry.current = entry
      return
    }

    // The saved position may be beyond the height of the loading placeholders.
    const observer = new ResizeObserver(() => {
      container.scrollTop = target
      if (container.scrollTop >= target - 1) finish()
    })
    function finish() {
      observer.disconnect()
      homeEntry.current = entry
    }
    const interactionEvents = ["wheel", "touchstart", "pointerdown", "keydown"]
    for (const event of interactionEvents) container.addEventListener(event, finish, { once: true })
    observer.observe(content)
    return () => {
      observer.disconnect()
      for (const event of interactionEvents) container.removeEventListener(event, finish)
    }
  }, [pageIdentity, pathname])

  function rememberScroll(event: UIEvent<HTMLDivElement>) {
    if (homeEntry.current !== null) homePositions.current.set(homeEntry.current, event.currentTarget.scrollTop)
  }

  return { scroll, rememberScroll }
}
