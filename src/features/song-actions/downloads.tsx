import { useId, useState, type ComponentProps } from "react";
import { CircleAlert, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { PlayerTrack } from "@/features/player/engine/player";
import { effectiveNeteaseQuality, isAiEnhancedQuality } from "@/features/netease/quality";
import { songLevels, usePreferences, type SongLevel } from "@/features/settings/preferences";
import { createBrowserClient, discardResponseBody } from "@/lib/browser-http";
import { neteaseAxios } from "@/features/netease/protocol/client";
import { secureMediaUrl } from "@/features/netease/tracks";
import { exportLrc } from "@/features/lyrics/lyrics";
import { loadTrackLyrics } from "@/features/lyrics/lyric-query";
import { resolveStreamingUrl } from "@/features/streaming/servers";
import { saveFile } from "@/lib/file-download";

const downloadAxios = createBrowserClient({ fetchOptions: { referrerPolicy: "no-referrer" } }, {
  decode: "blob",
  onError(error) {
    discardResponseBody(error);
    if (error.response) throw new Error(`下载失败（${error.response.status}）`, { cause: error });
  },
});

function filename(name: string) {
  return name.replace(/[\\/:*?"<>|]/g, "_").slice(0, 150);
}

async function downloadTrack(track: PlayerTrack, options: { quality: SongLevel; lyrics: boolean }) {
  let url = track.source === "streaming" ? resolveStreamingUrl(track) : track.url;
  let extension = url?.match(/\.([a-z0-9]{1,5})(?:[?#]|$)/i)?.[1];
  if ((!track.source || track.source === "netease") && !url) {
    const { data: result } = await neteaseAxios.get<{ message?: string; data?: { url?: string; type?: string } }>("/song/download/url/v1", {
      params: { id: track.id, level: options.quality, timestamp: Date.now() },
    });
    url = secureMediaUrl(result.data?.url);
    extension = result.data?.type;
    if (!url) throw new Error(result.message ?? "当前音质没有可用的下载地址");
  }
  if (!url) throw new Error("音乐来源未提供下载地址");
  const { data } = await downloadAxios.get<Blob>(url);
  const name = filename([track.artists.map(({ name }) => name).join("、"), track.title].filter(Boolean).join(" - "));
  saveFile(data, `${name}.${extension?.replace(/[^a-z0-9]/gi, "").toLowerCase() || "mp3"}`);
  if (options.lyrics) {
    const lyrics = await loadTrackLyrics(track);
    const lines = lyrics.lines.length ? lyrics.lines : lyrics.wordLines;
    if (lines.length) {
      const content = exportLrc(lines, { translation: true, romanization: true });
      saveFile(new Blob([content], { type: "text/plain;charset=utf-8" }), `${name}.lrc`);
    }
  }
}

export function DownloadTracksButton({ tracks, compact = false, size = compact ? "icon" : "default", open, onOpenChange, hideTrigger }: {
  tracks: readonly PlayerTrack[];
  compact?: boolean;
  size?: ComponentProps<typeof Button>["size"];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}) {
  const id = useId();
  const { disableAiAudio } = usePreferences();
  const qualities = disableAiAudio ? songLevels.filter(({ value }) => !isAiEnhancedQuality(value)) : songLevels;
  const [requestedQuality, setQuality] = useState<SongLevel>("exhigh");
  const quality = effectiveNeteaseQuality(requestedQuality, disableAiAudio);
  const [lyrics, setLyrics] = useState(false);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [failed, setFailed] = useState(false);

  async function download() {
    setRunning(true);
    setFailed(false);
    const failures: string[] = [];
    for (const [index, track] of tracks.entries()) {
      setFeedback(`正在处理 ${index + 1} / ${tracks.length}：${track.title}`);
      try {
        await downloadTrack(track, { quality, lyrics });
      } catch (error) {
        failures.push(`${track.title}：${error instanceof Error ? error.message : "下载失败"}`);
      }
    }
    setFailed(failures.length > 0);
    setFeedback(failures.length ? failures.join("\n") : `已将 ${tracks.length} 首歌曲交给浏览器保存。`);
    setRunning(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {!hideTrigger && <DialogTrigger aria-label="下载歌曲" title="下载歌曲" disabled={!tracks.length} render={<Button variant="outline" size={size} />}>
        <Download data-icon={compact ? undefined : "inline-start"} />{!compact && "下载"}
      </DialogTrigger>}
      <DialogContent>
        <DialogHeader><DialogTitle>下载歌曲</DialogTitle><DialogDescription>共 {tracks.length} 首歌曲，文件将由浏览器保存。</DialogDescription></DialogHeader>
        <FieldGroup className="gap-4">
          {tracks.some((track) => !track.source || track.source === "netease") && <Field orientation="horizontal" data-disabled={running}>
            <FieldLabel htmlFor={`${id}-quality`}>下载音质</FieldLabel>
            <Select value={quality} items={qualities} onValueChange={(value) => { if (value) setQuality(value); }} disabled={running}>
              <SelectTrigger id={`${id}-quality`} aria-label="下载音质"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>{qualities.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
            </Select>
          </Field>}
          <Field orientation="horizontal" data-disabled={running}>
            <FieldLabel htmlFor={`${id}-lyrics`}>同时下载歌词</FieldLabel>
            <Switch id={`${id}-lyrics`} checked={lyrics} onCheckedChange={setLyrics} disabled={running} />
          </Field>
        </FieldGroup>
        {feedback && <Alert variant={failed ? "destructive" : "default"} role={failed ? "alert" : "status"}>
          {failed && <CircleAlert />}
          <AlertDescription className="max-h-40 overflow-y-auto whitespace-pre-line">{feedback}</AlertDescription>
        </Alert>}
        <DialogFooter><Button disabled={running || !tracks.length} onClick={() => { void download(); }}>{running && <Spinner data-icon="inline-start" />}{running ? "下载中…" : "开始下载"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
