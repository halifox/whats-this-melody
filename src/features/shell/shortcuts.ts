type Action = 'toggle' | 'previous' | 'next' | 'seekBack' | 'seekForward' | 'volumeUp' | 'volumeDown' | 'player' | 'queue' | 'close' | 'search'

const withCommand: Record<string, Action> = {
  Space: 'toggle', ArrowLeft: 'previous', ArrowRight: 'next', ArrowUp: 'volumeUp', ArrowDown: 'volumeDown',
}
const withoutCommand: Record<string, Action> = {
  ArrowLeft: 'seekBack', ArrowRight: 'seekForward', KeyP: 'player', KeyL: 'queue', Escape: 'close', Slash: 'search',
}

export function shortcutAction(event: KeyboardEvent): Action | undefined {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey) return
  const target = event.target
  if (target instanceof Element && target.closest('input, textarea, select, [contenteditable], [role="slider"], [role="combobox"]')) return
  if (target instanceof Element && target.closest('[role="dialog"]') && event.code !== 'Escape') return
  return (event.ctrlKey || event.metaKey ? withCommand : withoutCommand)[event.code]
}
