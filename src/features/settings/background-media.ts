import { create } from 'zustand'

export const maxBackgroundBytes = 50 * 1024 * 1024
const item = 'background'
const store = 'appearance'
const database = 'music.appearance'
export const backgroundSyncKey = 'music.background.updated'

export const useBackgroundMedia = create<{ file: File | null }>()(() => ({ file: null }))
let revision = 0

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(store)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('背景存储正在使用'))
  })
}

export function backgroundFileError(file: File) {
  if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) return '请选择图片或视频。'
  if (!file.size || file.size > maxBackgroundBytes) return '背景文件须大于 0 且不超过 50 MB。'
}

export async function readBackgroundMedia() {
  const beforeRead = revision
  const db = await openDatabase()
  try {
    const file = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction(store).objectStore(store).get(item)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    if (beforeRead === revision) {
      useBackgroundMedia.setState({ file: file instanceof File && !backgroundFileError(file) ? file : null })
    }
  } finally {
    db.close()
  }
}

export async function writeBackgroundMedia(file: File | null) {
  const error = file && backgroundFileError(file)
  if (error) throw new Error(error)
  const beforeWrite = ++revision
  const db = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(store, 'readwrite')
      const records = transaction.objectStore(store)
      if (file) records.put(file, item)
      else records.delete(item)
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
    })
    if (beforeWrite === revision) useBackgroundMedia.setState({ file })
    try {
      localStorage.setItem(backgroundSyncKey, crypto.randomUUID())
    } catch {
      // IndexedDB can remain usable when localStorage notifications are blocked.
    }
  } finally {
    db.close()
  }
}
