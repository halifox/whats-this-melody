import { useForm } from '@tanstack/react-form'
import { z } from 'zod'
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

const customCodeSchema = z.object({ customCss: z.string(), customJs: z.string() })

export function DeveloperSettings() {
  const { developerMode, customCss, customJs } = usePreferences()
  const [notice, setNotice] = useState('')
  const [confirm, setConfirm] = useState(false)
  const form = useForm({
    defaultValues: { customCss, customJs },
    validators: { onSubmit: customCodeSchema },
    onSubmit: ({ value }) => {
      if (value.customJs !== customJs) setConfirm(true)
      else {
        updatePreferences({ customCss: value.customCss })
        setNotice('已应用自定义样式')
      }
    },
  })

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
            form.reset({ customCss: '', customJs: '' })
          }}>启用</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </> : <>
      <form onSubmit={(event) => { event.preventDefault(); void form.handleSubmit() }}>
        <FieldGroup>
          <form.Field name="customCss">
            {(field) => <Field>
              <FieldLabel htmlFor="custom-css">自定义 CSS</FieldLabel>
              <Textarea id="custom-css" name={field.name} className="font-mono" value={field.state.value} rows={4} spellCheck={false} onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.currentTarget.value)} />
            </Field>}
          </form.Field>
          <form.Field name="customJs">
            {(field) => <Field>
              <FieldLabel htmlFor="custom-js">自定义 JavaScript</FieldLabel>
              <Textarea id="custom-js" name={field.name} className="font-mono" value={field.state.value} rows={4} spellCheck={false} onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.currentTarget.value)} />
            </Field>}
          </form.Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">应用自定义代码</Button>
            <Button type="button" variant="outline" onClick={disable}>关闭开发者模式</Button>
          </div>
        </FieldGroup>
      </form>
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>应用 JavaScript 并重新加载？</AlertDialogTitle><AlertDialogDescription>重新加载后会执行当前编辑的 JavaScript。关闭开发者模式可停用自定义代码。</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>取消</AlertDialogCancel><AlertDialogAction onClick={() => {
            updatePreferences(form.state.values)
            window.location.reload()
          }}>应用并重新加载</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>}
  </FieldGroup>
}
