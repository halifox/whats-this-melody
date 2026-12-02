const maxInputSize = 24 * 1024 * 1024
const maxOutputSize = 24 * 1024 * 1024
const conversionTimeout = 20_000

interface PreparedAudio {
  url: string
  release?: () => void
}

export function supportsFfmpeg() {
  return typeof WebAssembly !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof Audio !== 'undefined' &&
    typeof AbortSignal.any === 'function' &&
    typeof AbortSignal.timeout === 'function' &&
    Boolean(document.createElement('audio').canPlayType('audio/flac'))
}

async function fetchAudio(source: string, signal: AbortSignal) {
  const response = await fetch(source, { signal })
  if (!response.ok || !response.body) throw new Error('无法读取音源')
  if (Number(response.headers.get('content-length')) > maxInputSize) {
    await response.body.cancel()
    throw new Error('音源超过转换大小上限')
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0

  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      length += value.length
      if (length > maxInputSize) {
        await reader.cancel()
        throw new Error('音源超过转换大小上限')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const audio = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    audio.set(chunk, offset)
    offset += chunk.length
  }
  return audio
}

export async function prepareAudioURL(
  source: string,
  { signal }: { signal: AbortSignal },
): Promise<PreparedAudio> {
  signal.throwIfAborted()
  if (!supportsFfmpeg()) return { url: source }

  const deadline = AbortSignal.timeout(conversionTimeout)
  const conversion = AbortSignal.any([signal, deadline])
  try {
    const input = await fetchAudio(source, conversion)
    const { transcodeAudio } = await import('./transcode')
    conversion.throwIfAborted()
    const audio = await transcodeAudio(input, maxOutputSize, conversion)
    conversion.throwIfAborted()

    const url = URL.createObjectURL(audio)
    return { url, release: () => URL.revokeObjectURL(url) }
  } catch {
    signal.throwIfAborted()
    return { url: source }
  }
}
