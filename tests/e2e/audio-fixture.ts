// A generated mono PCM tone, playable by the browser without external media.
export const toneDuration = 20

export function createToneWav(frequency = 440) {
  const sampleRate = 8_000
  const sampleCount = sampleRate * toneDuration
  const frameBytes = 2
  const dataBytes = sampleCount * frameBytes
  const wav = Buffer.alloc(44 + dataBytes)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(sampleRate, 24)
  wav.writeUInt32LE(sampleRate * frameBytes, 28)
  wav.writeUInt16LE(frameBytes, 32)
  wav.writeUInt16LE(frameBytes * 8, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(dataBytes, 40)

  for (let sample = 0; sample < sampleCount; sample++) {
    const signal = Math.sin(2 * Math.PI * frequency * sample / sampleRate)
    wav.writeInt16LE(Math.round(900 * signal), 44 + sample * frameBytes)
  }

  return wav
}
