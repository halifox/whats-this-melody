import { useForm } from '@tanstack/react-form'
import { z } from 'zod'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { Timer } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { usePlayer } from '@/features/player/player-context'
import { localJsonStorage } from '@/lib/local-storage'

const presets = [10, 20, 30, 45, 60, 90, 120]
interface SleepTimerState {
  minutes: number | null
  deadline: number | null
  finishTrack: boolean
}

const timerSchema = z.object({
  minutes: z.number().nullable().refine(
    (minutes) => minutes !== null && Number.isInteger(minutes) && minutes >= 1 && minutes <= 120,
    '请输入 1 到 120 之间的整数分钟数',
  ),
  finishTrack: z.boolean(),
})

const useSleepTimer = create<SleepTimerState>()(persist((): SleepTimerState => ({
  minutes: 30,
  deadline: null,
  finishTrack: true,
}), {
  name: 'music.sleep-timer',
  storage: localJsonStorage<SleepTimerState>(),
  merge(saved, current) {
    const state = saved as Partial<SleepTimerState> | undefined
    return {
      minutes: typeof state?.minutes === 'number' && state.minutes > 0 && state.minutes <= 120 ? state.minutes : current.minutes,
      deadline: typeof state?.deadline === 'number' && state.deadline > Date.now() ? state.deadline : null,
      finishTrack: typeof state?.finishTrack === 'boolean' ? state.finishTrack : current.finishTrack,
    }
  },
}))

function remainingDisplay(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

export function SleepTimer() {
  const { current, status, pause, pauseAfterTrack, setPauseAfterTrack } = usePlayer()
  const [open, setOpen] = useState(false)
  const deadline = useSleepTimer((state) => state.deadline)
  const [secondsRemaining, setSecondsRemaining] = useState(0)
  const finishId = useId()
  const lengthId = useId()
  const { minutes, finishTrack } = useSleepTimer.getState()
  const form = useForm({
    defaultValues: { minutes, finishTrack },
    validators: { onSubmit: timerSchema },
    onSubmit: ({ value }) => {
      if (value.minutes === null) return
      setSecondsRemaining(value.minutes * 60)
      useSleepTimer.setState({ deadline: Date.now() + value.minutes * 60_000 })
      setOpen(false)
    },
  })

  useEffect(() => {
    if (deadline === null) return
    function tick() {
      if (deadline === null || useSleepTimer.getState().deadline !== deadline) return
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setSecondsRemaining(remaining)
      if (remaining > 0) return
      useSleepTimer.setState({ deadline: null })
      if (useSleepTimer.getState().finishTrack && current && status !== 'error') setPauseAfterTrack(true)
      else pause()
    }
    tick()
    const interval = window.setInterval(tick, 250)
    return () => window.clearInterval(interval)
  }, [current, deadline, pause, setPauseAfterTrack, status])

  const active = deadline !== null || pauseAfterTrack
  const countdown = deadline !== null ? remainingDisplay(secondsRemaining) : pauseAfterTrack ? '曲终暂停' : ''

  function cancel() {
    useSleepTimer.setState({ deadline: null })
    setPauseAfterTrack(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant={active ? 'secondary' : 'ghost'} title="定时关闭" aria-label={countdown ? `定时关闭 ${countdown}` : '定时关闭'} />}>
        <Timer data-icon="inline-start" />{active && <span className="hidden tabular-nums sm:inline">{countdown}</span>}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>定时关闭</DialogTitle>
          <DialogDescription>在设定时间后暂停音乐。</DialogDescription>
        </DialogHeader>
        {active ? (
          <>
            <p className="text-2xl font-semibold tabular-nums">{countdown}</p>
            <DialogFooter><Button variant="outline" onClick={cancel}>取消定时</Button></DialogFooter>
          </>
        ) : (
          <form noValidate className="flex flex-col gap-4" onSubmit={(event) => {
            event.preventDefault()
            void form.handleSubmit()
          }}>
            <FieldGroup>
              <form.Field name="minutes" listeners={{ onChange: ({ value }) => useSleepTimer.setState({ minutes: value }) }}>
                {(field) => {
                  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
                  return (
                    <div className="flex flex-col gap-3">
                      <ToggleGroup aria-label="定时时长预设" variant="outline" size="sm" className="flex-wrap"
                        value={field.state.value === null ? [] : [String(field.state.value)]}
                        onValueChange={([value]) => { if (value) field.handleChange(Number(value)) }}>
                        {presets.map((preset) => <ToggleGroupItem key={preset} value={String(preset)}>{preset} 分钟</ToggleGroupItem>)}
                      </ToggleGroup>
                      <Field orientation="horizontal" data-invalid={invalid}>
                        <FieldLabel htmlFor={lengthId}>时长（分钟）</FieldLabel>
                        <Input
                          id={lengthId}
                          name={field.name}
                          type="number"
                          min={1}
                          max={120}
                          required
                          value={field.state.value ?? ''}
                          className="w-24"
                          onChange={(event) => field.handleChange(event.currentTarget.value === '' ? null : event.currentTarget.valueAsNumber)}
                          onBlur={field.handleBlur}
                          aria-invalid={invalid}
                          aria-describedby={invalid ? lengthId + '-error' : undefined}
                        />
                        {invalid && <FieldError id={lengthId + '-error'} errors={field.state.meta.errors} />}
                      </Field>
                    </div>
                  )
                }}
              </form.Field>
              <form.Field name="finishTrack" listeners={{ onChange: ({ value }) => useSleepTimer.setState({ finishTrack: value }) }}>
                {(field) => (
                  <Field orientation="horizontal" className="justify-between">
                    <FieldLabel htmlFor={finishId}>播放完当前歌曲再暂停</FieldLabel>
                    <Switch id={finishId} name={field.name} checked={field.state.value} onCheckedChange={field.handleChange} onBlur={field.handleBlur} />
                  </Field>
                )}
              </form.Field>
            </FieldGroup>
            <DialogFooter><Button type="submit">开始定时</Button></DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
