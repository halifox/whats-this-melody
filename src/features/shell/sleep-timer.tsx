import { Timer } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { usePlayer } from '@/features/player/player-context'

const presets = [10, 20, 30, 45, 60, 90, 120]
const timerKey = 'music.sleep-timer'

function savedTimer() {
  try {
    const saved = JSON.parse(localStorage.getItem(timerKey) ?? '{}') as { minutes?: number; deadline?: number; finishTrack?: boolean }
    return {
      minutes: saved.minutes && saved.minutes > 0 && saved.minutes <= 120 ? saved.minutes : 30,
      deadline: saved.deadline && saved.deadline > Date.now() ? saved.deadline : null,
      finishTrack: saved.finishTrack ?? true,
    }
  } catch {
    return { minutes: 30, deadline: null, finishTrack: true }
  }
}

function remainingDisplay(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

export function SleepTimer() {
  const { current, status, pause, pauseAfterTrack, setPauseAfterTrack } = usePlayer()
  const [initial] = useState(savedTimer)
  const [open, setOpen] = useState(false)
  const [minutes, setMinutes] = useState(initial.minutes)
  const [finishTrack, setFinishTrack] = useState(initial.finishTrack)
  const [deadline, setDeadline] = useState(initial.deadline)
  const [secondsRemaining, setSecondsRemaining] = useState(() => Math.max(0, Math.ceil(((initial.deadline ?? 0) - Date.now()) / 1000)))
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
      if (finishTrack && current && status !== 'error') setPauseAfterTrack(true)
      else pause()
    }
    tick()
    const interval = window.setInterval(tick, 250)
    return () => window.clearInterval(interval)
  }, [current, deadline, finishTrack, pause, setPauseAfterTrack, status])

  useEffect(() => {
    try {
      localStorage.setItem(timerKey, JSON.stringify({ minutes, finishTrack, deadline }))
    } catch {
      // The current page timer still runs without persistence.
    }
  }, [minutes, finishTrack, deadline])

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
            <FieldGroup className="gap-4">
            <Field orientation="horizontal" className="justify-between gap-3">
              <FieldLabel htmlFor={lengthId}>时长（分钟）</FieldLabel>
              <Input id={lengthId} type="number" min={1} max={120} required value={minutes || ''} className="w-24" onChange={(event) => setMinutes(event.currentTarget.valueAsNumber)} />
            </Field>
            <Field orientation="horizontal" className="justify-between rounded-lg border p-3">
              <FieldLabel htmlFor={finishId}>播放完当前歌曲再暂停</FieldLabel>
              <Switch id={finishId} checked={finishTrack} onCheckedChange={setFinishTrack} />
            </Field>
            </FieldGroup>
            <Button type="submit">开始定时</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
