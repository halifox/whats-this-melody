import { useRef, useState } from 'react'
import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'

export const agreementVersion = 'v2.0'
const agreementKey = 'music.agreement.version'

function initialAcceptance() {
  try {
    return localStorage.getItem(agreementKey)
  } catch {
    return null
  }
}

function persistAcceptance(version: string) {
  try { localStorage.setItem(agreementKey, version) } catch {
    // The open page still retains the agreement in memory.
  }
}

export function AgreementText() {
  return <ul className="flex list-disc flex-col gap-2 pl-5 text-sm text-muted-foreground">
    <li>音乐空间是一款浏览器音乐播放器。音乐、歌词、封面及评论由所连接的服务提供，请遵守服务条款并尊重版权。</li>
    <li>设置和登录信息保存在当前浏览器。仅在可信设备上登录，退出后可在设置中清除本地数据。</li>
    <li>播放和搜索会向内容服务发出请求。流媒体服务器与 Last.fm 仅在配置并启用后使用。</li>
  </ul>
}

export function UserAgreement() {
  const [accepted, setAccepted] = useState(initialAcceptance)
  const agree = useRef<HTMLButtonElement>(null)
  return <AlertDialog open={accepted !== agreementVersion}>
    <AlertDialogContent initialFocus={agree}>
      <AlertDialogHeader>
        <AlertDialogTitle>首次使用说明</AlertDialogTitle>
        <AlertDialogDescription>使用协议 {agreementVersion}</AlertDialogDescription>
      </AlertDialogHeader>
      <AgreementText />
      <AlertDialogFooter>
        <AlertDialogAction ref={agree} onClick={() => {
          persistAcceptance(agreementVersion)
          setAccepted(agreementVersion)
        }}>同意并继续</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
}
