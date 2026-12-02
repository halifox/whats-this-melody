import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const destination = new URL('../public/ffmpeg/', import.meta.url)
const moduleDirectory = new URL('./', import.meta.resolve('@ffmpeg/ffmpeg/worker'))
const moduleFiles = await readdir(moduleDirectory)
const assets = [
  new URL(import.meta.resolve('@ffmpeg/core')),
  new URL(import.meta.resolve('@ffmpeg/core/wasm')),
  ...moduleFiles.filter((name) => name.endsWith('.js')).map((name) => new URL(name, moduleDirectory)),
]

await mkdir(destination, { recursive: true })
await Promise.all(assets.map((asset) => copyFile(asset, new URL(basename(fileURLToPath(asset)), destination))))
