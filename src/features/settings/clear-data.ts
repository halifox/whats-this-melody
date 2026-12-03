import { toast } from '@/components/ui/toast'
import { writeBackgroundMedia } from './background-media'

const warningKey = 'music.clear-data-warning'
const storageAccessors = [() => window.sessionStorage, () => window.localStorage]

export async function clearSettingsData() {
  const failures: string[] = []
  try {
    await writeBackgroundMedia(null)
  } catch {
    failures.push('背景文件')
  }
  try {
    localStorage.clear()
  } catch {
    failures.push('本地数据')
  }
  try {
    sessionStorage.clear()
  } catch {
    failures.push('会话数据')
  }

  if (failures.length) {
    const description = `无法清除${failures.join('、')}。`
    const saved = storageAccessors.some((getStorage) => {
      try {
        getStorage().setItem(warningKey, description)
        return true
      } catch {
        return false
      }
    })
    if (!saved) {
      toast.add({ title: '部分数据未清除', description, type: 'error' })
      window.setTimeout(() => window.location.reload(), 4000)
      return
    }
  }
  window.location.reload()
}

export function reportClearDataResult() {
  for (const getStorage of storageAccessors) {
    try {
      const storage = getStorage()
      const description = storage.getItem(warningKey)
      if (!description) continue
      storage.removeItem(warningKey)
      toast.add({ title: '部分数据未清除', description, type: 'error' })
      return
    } catch {
      // The other storage may still be available.
    }
  }
}
