import { createReadStream, createWriteStream } from 'node:fs'
import { copyFile, mkdir, rename, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'

const require = createRequire(import.meta.url)
const output = new URL('../public/ffmpeg/', import.meta.url)
const core = import.meta.resolve('@ffmpeg/core')
const wasm = new URL(import.meta.resolve('@ffmpeg/core/wasm'))
const workerDirectory = dirname(require.resolve('@ffmpeg/ffmpeg').replace('/umd/', '/esm/'))

await mkdir(output, { recursive: true })
await Promise.all([
  copyFile(new URL(core), new URL('ffmpeg-core.js', output)),
  ...['worker.js', 'const.js', 'errors.js'].map((file) =>
    copyFile(`${workerDirectory}/${file}`, new URL(file, output)),
  ),
])

// Cloudflare Workers static assets have a 25 MiB per-file limit.
const compressed = new URL('ffmpeg-core.wasm.gz', output)
const original = await stat(wasm)
const previous = await stat(compressed).catch(() => undefined)
if (!previous || previous.mtimeMs < original.mtimeMs) {
  const temporary = new URL(`ffmpeg-core.wasm.${process.pid}.temp`, output)
  await pipeline(createReadStream(wasm), createGzip(), createWriteStream(temporary))
  await rename(temporary, compressed)
}
