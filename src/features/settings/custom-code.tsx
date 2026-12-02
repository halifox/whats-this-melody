import { useEffect, useState } from 'react'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { updatePreferences, usePreferences } from './preferences'

let scriptExecuted = false

export function CustomCodeEffects() {
  const { developerMode, customCss, customJs } = usePreferences()
  useEffect(() => {
    if (!developerMode || !customCss.trim()) return
    const style = document.createElement('style')
    style.textContent = customCss
    document.head.append(style)
    return () => style.remove()
  }, [customCss, developerMode])

  useEffect(() => {
    if (!developerMode || !customJs.trim() || scriptExecuted) return
    scriptExecuted = true
    const script = document.createElement('script')
    script.textContent = customJs
    document.body.append(script)
    script.remove()
  }, [customJs, developerMode])

  return null
}

export function DeveloperSettings() {
  const { developerMode, customCss, customJs } = usePreferences()
  const [css, setCss] = useState(customCss)
  const [js, setJs] = useState(customJs)
  const [notice, setNotice] = useState('')
  const [confirm, setConfirm] = useState(false)
  const changesScript = js !== customJs

  function disable() {
    updatePreferences({ developerMode: false })
    if (customJs.trim()) window.location.reload()
  }

  return <FieldGroup className="py-4">
    {!developerMode ? <>
      <FieldDescription>开发者模式可为当前浏览器配置自定义 CSS 和 JavaScript。</FieldDescription>
      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="outline" className="w-fit" />}>启用开发者模式</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>启用开发者模式</AlertDialogTitle><AlertDialogDescription>自定义 JavaScript 与音乐页面共享访问权限。请只应用自己编写并审阅过的代码。</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>取消</AlertDialogCancel><AlertDialogAction onClick={() => {
            updatePreferences({ developerMode: true, customJs: '', customCss: '' })
            setJs('')
            setCss('')
          }}>启用</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </> : <>
      <Field><FieldLabel htmlFor="custom-css">自定义 CSS</FieldLabel><Textarea id="custom-css" className="font-mono" value={css} rows={4} spellCheck={false} onChange={(event) => setCss(event.currentTarget.value)} /></Field>
      <Field><FieldLabel htmlFor="custom-js">自定义 JavaScript</FieldLabel><Textarea id="custom-js" className="font-mono" value={js} rows={4} spellCheck={false} onChange={(event) => setJs(event.currentTarget.value)} /></Field>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => {
          if (changesScript) setConfirm(true)
          else {
            updatePreferences({ customCss: css })
            setNotice('已应用自定义样式')
          }
        }}>应用自定义代码</Button>
        <Button variant="outline" onClick={disable}>关闭开发者模式</Button>
      </div>
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>应用 JavaScript 并重新加载？</AlertDialogTitle><AlertDialogDescription>重新加载后会执行当前编辑的 JavaScript。关闭开发者模式可停用自定义代码。</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>取消</AlertDialogCancel><AlertDialogAction onClick={() => {
            updatePreferences({ customCss: css, customJs: js })
            window.location.reload()
          }}>应用并重新加载</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>}
  </FieldGroup>
}
