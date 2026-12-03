import { useId } from 'react'
import { Field, FieldContent, FieldDescription, FieldTitle } from '@/components/ui/field'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { supportsFFmpegAudio } from '@/features/player/engine/ffmpeg-audio'
import { usePlayer } from '@/features/player/player-context'
import { updatePreferences, usePreferences } from './preferences'

export function AudioEngineSettings() {
  const title = useId()
  const description = useId()
  const audioEngine = usePreferences((preferences) => preferences.audioEngine)
  const { activeAudioEngine, status } = usePlayer()
  const supported = supportsFFmpegAudio()
  const detail = !supported
    ? '当前浏览器缺少 FFmpeg (WASM) 所需的能力，播放时使用浏览器引擎。'
    : audioEngine === 'ffmpeg' && activeAudioEngine === 'fallback'
      ? '当前音源无法使用 FFmpeg 解码，已切换为浏览器引擎。'
      : audioEngine === 'ffmpeg' && status === 'loading'
        ? '正在准备音频…'
        : 'FFmpeg 会先下载文件，再用 WebAssembly 解码。流媒体和无法解码的音源由浏览器播放。'

  return (
    <Field orientation="responsive" data-setting-name="音频引擎" data-setting-id="audio-engine">
      <FieldContent>
        <FieldTitle id={title}>音频引擎</FieldTitle>
        <FieldDescription id={description} aria-live="polite">{detail}</FieldDescription>
      </FieldContent>
      <ToggleGroup
        aria-labelledby={title}
        aria-describedby={description}
        value={[audioEngine]}
        variant="outline"
        onValueChange={([value]) => {
          if (value === 'browser' || (value === 'ffmpeg' && supported)) updatePreferences({ audioEngine: value })
        }}
      >
        <ToggleGroupItem value="browser">浏览器</ToggleGroupItem>
        <ToggleGroupItem value="ffmpeg" disabled={!supported}>FFmpeg (WASM)</ToggleGroupItem>
      </ToggleGroup>
    </Field>
  )
}
