import { copyFile, mkdir } from 'node:fs/promises'

const destination = new URL('../public/ffmpeg/', import.meta.url)
const core = new URL(import.meta.resolve('@ffmpeg/core'))
const worker = new URL(import.meta.resolve('@ffmpeg/ffmpeg/worker'))
const assets = [core, new URL(import.meta.resolve('@ffmpeg/core/wasm')), worker]
for (const name of ['const.js', 'errors.js']) assets.push(new URL(name, worker))

await mkdir(destination, { recursive: true })
await Promise.all(assets.map((asset) => copyFile(asset, new URL(asset.pathname.split('/').at(-1), destination))))
