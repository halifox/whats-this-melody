import { Timer } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { usePlayer } from '@/features/player/player-context'

const presets = [15, 30, 45, 60, 90]

function remainingDisplay(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

export function SleepTimer() {
  const { current, status, pause, pauseAfterTrack, setPauseAfterTrack } = usePlayer()
  const [open, setOpen] = useState(false)
  const [minutes, setMinutes] = useState(30)
  const [finishTrack, setFinishTrack] = useState(true)
  const [deadline, setDeadline] = useState<number | null>(null)
  const [secondsRemaining, setSecondsRemaining] = useState(0)
  const finishId = useId()
  const lengthId = useId()

  useEffect(() => {
    if (deadline === null) return
    function tick() {
      if (deadline === null) return
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setSecondsRemaining(remaining)
      if (remaining > 0) return
      setDeadline(null)
      if (finishTrack && current && status === 'playing') setPauseAfterTrack(true)
      else pause()
    }
    tick()
    const interval = window.setInterval(tick, 250)
    return () => window.clearInterval(interval)
  }, [current, deadline, finishTrack, pause, setPauseAfterTrack, status])

  const active = deadline !== null || pauseAfterTrack
  const countdown = deadline !== null ? remainingDisplay(secondsRemaining) : pauseAfterTrack ? '曲终暂停' : ''

  function cancel() {
    setDeadline(null)
    setPauseAfterTrack(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant={active ? 'secondary' : 'ghost'} title="定时关闭" aria-label={countdown ? `定时关闭 ${countdown}` : '定时关闭'} />}>
        <Timer />{active && <span className="hidden tabular-nums sm:inline">{countdown}</span>}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>定时关闭</DialogTitle>
          <DialogDescription>在设定时间后暂停音乐。</DialogDescription>
        </DialogHeader>
        {active ? (
          <div className="space-y-4">
            <p className="text-2xl font-semibold tabular-nums">{countdown}</p>
            <Button variant="outline" onClick={cancel}>取消定时</Button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault()
            setSecondsRemaining(minutes * 60)
            setDeadline(Date.now() + minutes * 60_000)
            setOpen(false)
          }}>
            <div className="flex flex-wrap gap-2" aria-label="定时时长预设">
              {presets.map((preset) => <Button key={preset} type="button" size="sm" variant={minutes === preset ? 'default' : 'outline'} onClick={() => setMinutes(preset)}>{preset} 分钟</Button>)}
            </div>
            <div className="flex items-center gap-3">
              <Label htmlFor={lengthId}>时长（分钟）</Label>
              <Input id={lengthId} type="number" min={1} max={1440} required value={minutes || ''} className="w-24" onChange={(event) => setMinutes(event.currentTarget.valueAsNumber)} />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <Label htmlFor={finishId}>播放完当前歌曲再暂停</Label>
              <Switch id={finishId} checked={finishTrack} onCheckedChange={setFinishTrack} />
            </div>
            <Button type="submit">开始定时</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
