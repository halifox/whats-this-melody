'use client'

import { useId } from "react"
import { useForm } from "@tanstack/react-form"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { updatePreferences, usePreferences } from "@/features/settings/preferences"

interface CommentFilterEditorProps {
  onSaved?: () => void
  settingName?: string
}

export function CommentFilterEditor(props: CommentFilterEditorProps) {
  const terms = usePreferences((preferences) => preferences.excludedCommentTerms).join("\n")
  return <CommentFilterForm key={terms} terms={terms} {...props} />
}

function CommentFilterForm({ terms, onSaved, settingName }: CommentFilterEditorProps & { terms: string }) {
  const id = useId()
  const form = useForm({
    defaultValues: { terms },
    onSubmit: ({ value }) => {
      const excludedCommentTerms = [...new Set(value.terms.split("\n").map((term) => term.trim()).filter(Boolean))]
      updatePreferences({ excludedCommentTerms })
      onSaved?.()
    },
  })

  return (
    <form onSubmit={(event) => { event.preventDefault(); void form.handleSubmit() }}>
      <FieldGroup>
        <form.Field name="terms">
          {(field) => (
            <Field data-setting-name={settingName}>
              <FieldLabel htmlFor={id}>评论排除规则</FieldLabel>
              <Textarea id={id} name={field.name} placeholder="每行一个关键词或正则表达式，例如 /关键词/i" rows={3} value={field.state.value} onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.currentTarget.value)} />
              <Button size="sm" variant="outline" className="self-start" type="submit">保存评论规则</Button>
            </Field>
          )}
        </form.Field>
      </FieldGroup>
    </form>
  )
}
