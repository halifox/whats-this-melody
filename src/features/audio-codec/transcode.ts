export async function transcodeAudio(input: Uint8Array, outputLimit: number, signal: AbortSignal) {
  signal.throwIfAborted()
  const assets = new URL('/ffmpeg/', window.location.origin)
  // Keep the browser module and its relative worker imports together.
  const { FFmpeg } = await import(/* webpackIgnore: true */ new URL('index.js', assets).href) as typeof import('@ffmpeg/ffmpeg')
  signal.throwIfAborted()
  const ffmpeg = new FFmpeg()
  const terminate = () => ffmpeg.terminate()
  signal.addEventListener('abort', terminate, { once: true })

  try {
    await ffmpeg.load({
      coreURL: new URL('ffmpeg-core.js', assets).href,
      wasmURL: new URL('ffmpeg-core.wasm', assets).href,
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
