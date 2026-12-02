import coreURL from '@ffmpeg/core?url'
import wasmURL from '@ffmpeg/core/wasm?url'
import { FFmpeg } from '@ffmpeg/ffmpeg'

export async function transcodeAudio(input: Uint8Array, outputLimit: number, signal: AbortSignal) {
  signal.throwIfAborted()
  const ffmpeg = new FFmpeg()
  const terminate = () => ffmpeg.terminate()
  signal.addEventListener('abort', terminate, { once: true })

  try {
    await ffmpeg.load({
      coreURL: new URL(coreURL, document.baseURI).href,
      wasmURL: new URL(wasmURL, document.baseURI).href,
    })
    await ffmpeg.writeFile('input', input)
    const status = await ffmpeg.exec([
      '-i', 'input', '-map', '0:a:0', '-map_metadata', '-1',
      '-c:a', 'flac', '-compression_level', '0', '-fs', String(outputLimit), 'audio.flac',
    ])
    if (status !== 0) throw new Error('音频转换失败')

    const data = await ffmpeg.readFile('audio.flac')
    if (typeof data === 'string' || !data.length || data.length >= outputLimit) {
      throw new Error('转换后的音频大小超出上限')
    }
    return new Blob([new Uint8Array(data)], { type: 'audio/flac' })
  } finally {
    signal.removeEventListener('abort', terminate)
    terminate()
  }
}
