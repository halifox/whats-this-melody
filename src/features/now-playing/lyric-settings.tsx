import { useId, useRef, useState } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { saveFile } from "./file-download";
import { lyricFilterSchema } from "./lyric-filter-schema";
import { changeLyricPreference, useLyricPreferences, type LyricPreferences } from "./lyric-preferences";

const importedLyricFilters = lyricFilterSchema.extend({
  keywords: lyricFilterSchema.shape.keywords.optional().catch(undefined),
  regex: lyricFilterSchema.shape.regex.optional().catch(undefined),
  filterOfficial: lyricFilterSchema.shape.filterOfficial.optional().catch(undefined),
  filterTtml: lyricFilterSchema.shape.filterTtml.optional().catch(undefined),
});

type KeysOfType<T> = { [K in keyof LyricPreferences]: LyricPreferences[K] extends T ? K : never }[keyof LyricPreferences];

const toggles = [
  ["words", "逐字高亮"],
  ["translation", "显示翻译"],
  ["romanization", "显示音译"],
  ["romanizeWords", "显示逐字音译"],
  ["follow", "跟随播放进度"],
  ["adaptive", "自适应字号"],
  ["spring", "平滑跟随"],
  ["blur", "模糊未播放歌词"],
  ["swap", "先显示音译"],
  ["punctuation", "移除歌词括号"],
  ["filterOfficial", "过滤官方歌词"],
  ["filterTtml", "过滤 TTML 歌词"],
] satisfies readonly [KeysOfType<boolean>, string][];

const numbers = [
  ["size", "主歌词字号", 16, 72],
  ["translationSize", "翻译字号", 10, 40],
  ["romanizationSize", "音译字号", 10, 40],
  ["weight", "主歌词字重", 300, 900, 100],
  ["anchor", "滚动锚点 (%)", 0, 70, 5],
  ["padding", "左右边距 (px)", 0, 60, 2],
  ["lineSpacing", "歌词行距 (px)", 0, 48, 2],
] satisfies readonly [KeysOfType<number>, string, number, number, number?][];

const selects = [
  ["source", "歌词来源", [["auto", "优先在线 TTML"], ["official", "网易云官方歌词"]]],
  ["layout", "歌词布局", [["animated", "动态同步"], ["standard", "普通歌词"]]],
  ["align", "歌词对齐", [["left", "左"], ["center", "居中"], ["right", "右"]]],
  ["animation", "歌词动画", [["slide", "滑动"], ["fade", "淡入淡出"], ["none", "关闭"]]],
  ["blend", "歌词混合", [["normal", "正常"], ["difference", "差值"], ["overlay", "叠加"]]],
  ["traditional", "简繁显示", [["original", "原文"], ["simplified", "简体"], ["traditional", "繁体"], ["hong-kong", "香港繁体"], ["taiwan", "台湾繁体"]]],
] satisfies readonly [KeysOfType<string>, string, [string, string][]][];

export function LyricSettings({ compact = false, focus }: { compact?: boolean; focus?: string }) {
  const settings = useLyricPreferences();
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState("");
  const filterNames = ["歌词过滤", "正则表达式", "关键词（每行一个）", "过滤官方歌词", "过滤 TTML 歌词"];
  const focusedGroup = focus ? filterNames.includes(focus) ? "filters" : "appearance" : undefined;
  const [openGroups, setOpenGroups] = useState<string[]>(() => focusedGroup ? Array.from(new Set([...(compact ? [] : ["appearance"]), focusedGroup])) : compact ? [] : ["appearance"]);
  const [previousFocus, setPreviousFocus] = useState(focus);
  if (previousFocus !== focus) {
    setPreviousFocus(focus);
    if (focusedGroup && !openGroups.includes(focusedGroup)) setOpenGroups([...openGroups, focusedGroup]);
  }
  const invalidRegex = !isValidRegex(settings.regex);

  async function importFilters(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const data = importedLyricFilters.parse(JSON.parse(await file.text()));
      for (const key of ["keywords", "regex", "filterOfficial", "filterTtml"] as const) {
        const value = data[key];
        if (value !== undefined) changeLyricPreference(key, value);
      }
      setImportError("");
    } catch {
      setImportError("无法读取歌词过滤配置");
    }
    input.value = "";
  }

  function toggleFields(fields: typeof toggles) {
    return fields.map(([key, label]) => <Field key={key} orientation="horizontal" data-setting-name={label}>
      <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
      <Switch id={`${id}-${key}`} checked={settings[key]} onCheckedChange={(checked) => changeLyricPreference(key, checked)} />
    </Field>);
  }

  return <FieldGroup className="gap-4">
    {toggleFields(toggles.slice(0, compact ? 5 : 10))}
    <Accordion multiple value={openGroups} onValueChange={setOpenGroups}>
      <AccordionItem value="appearance">
        <AccordionTrigger>歌词来源和样式</AccordionTrigger>
        <AccordionContent>
          <FieldGroup className="gap-4">
            {compact && toggleFields(toggles.slice(5, 10))}
            {selects.map(([key, label, values]) => <Field key={key} orientation="responsive" data-setting-name={label}>
              <FieldLabel id={`${id}-${key}-label`}>{label}</FieldLabel>
              <ToggleGroup className="flex-wrap" id={`${id}-${key}`} aria-labelledby={`${id}-${key}-label`} variant="outline" value={[settings[key]]}
                onValueChange={(values) => { if (values[0]) changeLyricPreference(key, values[0]); }}>
                {values.map(([value, label]) => <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>)}
              </ToggleGroup>
            </Field>)}
            {settings.source !== "official" && <Field data-setting-name="TTML 地址（用 %s 代表歌曲编号）">
              <FieldLabel htmlFor={`${id}-ttml`}>TTML 地址（用 %s 代表歌曲编号）</FieldLabel>
              <Input id={`${id}-ttml`} value={settings.ttmlUrl} onChange={(event) => changeLyricPreference("ttmlUrl", event.target.value)} />
            </Field>}
            <FieldGroup className="grid gap-3 sm:grid-cols-2">
              {numbers.map(([key, label, min, max, step = 1]) => <Field key={key} data-setting-name={label}>
                <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
                <Input id={`${id}-${key}`} key={settings[key]} type="number" min={min} max={max} step={step} defaultValue={settings[key]}
                  onBlur={(event) => {
                    const numeric = event.currentTarget.valueAsNumber;
                    const next = Number.isFinite(numeric) ? Math.max(min, Math.min(max, numeric)) : settings[key];
                    event.currentTarget.value = String(next);
                    changeLyricPreference(key, next);
                  }} />
              </Field>)}
            </FieldGroup>
            <Field data-setting-name="歌词字体">
              <FieldLabel htmlFor={`${id}-font`}>歌词字体</FieldLabel>
              <Input id={`${id}-font`} value={settings.font} placeholder="使用系统字体" onChange={(event) => changeLyricPreference("font", event.target.value)} />
            </Field>
          </FieldGroup>
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="filters" data-setting-name="歌词过滤">
        <AccordionTrigger>歌词过滤</AccordionTrigger>
        <AccordionContent>
          <FieldGroup className="gap-4">
            {toggleFields(toggles.slice(10))}
            <Field data-setting-name="关键词（每行一个）">
              <FieldLabel htmlFor={`${id}-keywords`}>关键词（每行一个）</FieldLabel>
              <Textarea id={`${id}-keywords`} value={settings.keywords} onChange={(event) => changeLyricPreference("keywords", event.target.value)} />
            </Field>
            <Field data-invalid={invalidRegex} data-setting-name="正则表达式">
              <FieldLabel htmlFor={`${id}-regex`}>正则表达式（每行一个）</FieldLabel>
              <Textarea id={`${id}-regex`} value={settings.regex} aria-invalid={invalidRegex} aria-describedby={invalidRegex ? `${id}-regex-error` : undefined} onChange={(event) => changeLyricPreference("regex", event.target.value)} />
              {invalidRegex && <FieldError id={`${id}-regex-error`}>格式无效的正则表达式已跳过。</FieldError>}
            </Field>
            <Field>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => {
                  const content = JSON.stringify({ keywords: settings.keywords, regex: settings.regex, filterOfficial: settings.filterOfficial, filterTtml: settings.filterTtml }, null, 2);
                  saveFile(new Blob([content], { type: "application/json" }), "lyric-filters.json");
                }}>导出</Button>
                <Button size="sm" variant="outline" aria-label="导入歌词过滤规则" onClick={() => fileInput.current?.click()}>导入</Button>
                <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={(event) => { void importFilters(event.currentTarget); }} />
              </div>
              {importError && <FieldError>{importError}</FieldError>}
            </Field>
          </FieldGroup>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  </FieldGroup>;
}

function isValidRegex(content: string) {
  return content.split("\n").every((pattern) => {
    try {
      new RegExp(pattern);
      return true;
    } catch {
      return false;
    }
  });
}
