import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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

export function LyricSettings({ compact = false }: { compact?: boolean }) {
  const settings = useLyricPreferences();
  return <div className="space-y-4">
    {toggles.slice(0, compact ? 5 : 10).map(([key, label]) => <Label key={key} className="flex items-center justify-between gap-3">
      {label}<Switch checked={settings[key]} onCheckedChange={(checked) => changeLyricPreference(key, checked)} />
    </Label>)}
    <details className="space-y-4 rounded-lg border p-3" open={compact ? undefined : true}>
      <summary className="cursor-pointer text-sm font-medium">歌词来源和样式</summary>
      <div className="space-y-3 pt-3">
        {compact && toggles.slice(5, 10).map(([key, label]) => <Label key={key} className="flex items-center justify-between gap-3">{label}<Switch checked={settings[key]} onCheckedChange={(checked) => changeLyricPreference(key, checked)} /></Label>)}
        {selects.map(([key, label, values]) => <div key={key} className="flex items-center justify-between gap-3">
          <span className="text-sm">{label}</span>
          <Select items={values.map(([value, label]) => ({ value, label }))} value={settings[key]} onValueChange={(value) => { if (value) changeLyricPreference(key, value); }}>
            <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>{values.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
          </Select>
        </div>)}
        {settings.source !== "official" && <Label className="grid gap-1.5">
          <span>TTML 地址（用 %s 代表歌曲编号）</span>
          <Input value={settings.ttmlUrl} onChange={(event) => changeLyricPreference("ttmlUrl", event.target.value)} />
        </Label>}
        <div className="grid gap-3 sm:grid-cols-2">
          {numbers.map(([key, label, min, max, step = 1]) => <Label key={key} className="grid gap-1.5">
            <span>{label}</span>
            <Input type="number" min={min} max={max} step={step} defaultValue={settings[key]}
              onBlur={(event) => {
                const numeric = event.currentTarget.valueAsNumber;
                const next = Number.isFinite(numeric) ? Math.max(min, Math.min(max, numeric)) : settings[key];
                event.currentTarget.value = String(next);
                changeLyricPreference(key, next);
              }} />
          </Label>)}
        </div>
        <Label className="grid gap-1.5">歌词字体<Input value={settings.font} placeholder="使用系统字体" onChange={(event) => changeLyricPreference("font", event.target.value)} /></Label>
      </div>
    </details>
    <details className="space-y-4 rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium">歌词过滤</summary>
      <div className="space-y-3 pt-3">
        {toggles.slice(10).map(([key, label]) => <Label key={key} className="flex items-center justify-between gap-3">
          {label}<Switch checked={settings[key]} onCheckedChange={(checked) => changeLyricPreference(key, checked)} />
        </Label>)}
        <Label className="grid gap-1.5">关键词（每行一个）<Textarea value={settings.keywords} onChange={(event) => changeLyricPreference("keywords", event.target.value)} /></Label>
        <Label className="grid gap-1.5">正则表达式（每行一个）<Textarea value={settings.regex} aria-invalid={!isValidRegex(settings.regex)} onChange={(event) => changeLyricPreference("regex", event.target.value)} /></Label>
        {!isValidRegex(settings.regex) && <p role="alert" className="text-xs text-destructive">格式无效的正则表达式已跳过。</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => {
            const content = JSON.stringify({ keywords: settings.keywords, regex: settings.regex, filterOfficial: settings.filterOfficial, filterTtml: settings.filterTtml }, null, 2);
            saveFile(new Blob([content], { type: "application/json" }), "lyric-filters.json");
          }}>导出</Button>
          <label className="flex cursor-pointer items-center rounded-lg border px-3 text-xs focus-within:ring-2 focus-within:ring-primary">
            导入<input type="file" accept=".json,application/json" aria-label="导入歌词过滤规则" className="sr-only" onChange={async (event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              if (!file) return;
              try {
                const data = importedLyricFilters.parse(JSON.parse(await file.text()));
                for (const key of ["keywords", "regex", "filterOfficial", "filterTtml"] as const) {
                  const value = data[key];
                  if (value !== undefined) changeLyricPreference(key, value);
                }
                input.setCustomValidity("");
              } catch {
                input.setCustomValidity("无法读取歌词过滤配置");
                input.reportValidity();
              }
              input.value = "";
            }} />
          </label>
        </div>
      </div>
    </details>
  </div>;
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
