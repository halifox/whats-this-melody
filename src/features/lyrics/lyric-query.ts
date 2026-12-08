import { useMemo } from "react";
import { isAxiosError } from "axios";
import { useQuery } from "@tanstack/react-query";
import { usePreferences } from "@/features/settings/preferences";
import { createBrowserClient } from "@/lib/browser-http";
import { neteaseAxios } from "@/features/netease/protocol/client";
import type { PlayerTrack } from "@/features/player/engine/player";
import { getQqLyrics } from "@/features/qq/qq-api";
import { loadStreamingLyrics } from "@/features/streaming/servers";
import { buildLyrics, matchesLyricFilter, parseTtml, type LyricResponse } from "./lyrics";
import { uncensorLyricLine } from "./lyric-profanity";
import { useLyricPreferences } from "./lyric-preferences";

const externalAxios = createBrowserClient({}, { decode: "text" });

export async function loadTrackLyrics(track: PlayerTrack, signal?: AbortSignal) {
  if (track.source && track.source !== "netease") {
    const lyric = await loadStreamingLyrics(track, signal);
    const parsed = buildLyrics({ lrc: { lyric: lyric ?? "" } });
    if (lyric && !parsed.lines.length) {
      parsed.lines.push({ start: 0, text: lyric });
    }
    return parsed;
  }
  if (track.source === "qq") return buildLyrics(await getQqLyrics(track.id, signal));
  const { data } = await neteaseAxios.get<LyricResponse>("/lyric/new", { params: { id: track.id }, signal });
  return buildLyrics(data);
}

function getTtmlUrl(template: string, id: string) {
  if (!template.includes("%s")) return undefined;
  try {
    const url = new URL(template.replace("%s", encodeURIComponent(id)));
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function useTrackLyrics(track?: PlayerTrack, enabled = true) {
  const settings = useLyricPreferences();
  const url = track && (!track.source || track.source === "netease")
    && (settings.source === "ttml" || (settings.source === "auto" && settings.onlineTtml))
    ? getTtmlUrl(settings.ttmlUrl, track.id)
    : undefined;
  const ttmlFirst = !!url && settings.source === "ttml";
  const ttml = useQuery({
    queryKey: ["track-lyrics-ttml", url],
    enabled: !!url && enabled,
    staleTime: 30 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        const { data: content } = await externalAxios.get<string>(url!, { signal });
        const lines = parseTtml(content);
        return lines.length ? { content, lines } : null;
      } catch (error) {
        if (isAxiosError(error) && error.response) return null;
        throw error;
      }
    },
  });
  const official = useQuery({
    queryKey: ["track-lyrics", track?.source, track?.id],
    queryFn: ({ signal }) => loadTrackLyrics(track!, signal),
    enabled: !!track && enabled && (!ttmlFirst || !ttml.isPending),
    staleTime: 30 * 60 * 1000,
    retry: false,
  });
  const selectedTtml = !!ttml.data?.lines.length;
  const selectedOfficial = official.data;
  const data = !selectedTtml && !selectedOfficial ? undefined : {
    lines: selectedTtml ? ttml.data!.lines : selectedOfficial?.lines ?? [],
    wordLines: selectedTtml ? ttml.data!.lines : selectedOfficial?.wordLines ?? [],
    yrc: selectedOfficial?.yrc ?? "",
    ttml: ttml.data?.content ?? "",
  };
  return {
    ...official,
    data,
    isPending: !selectedTtml && (ttmlFirst && ttml.isPending || official.isPending || !!url && ttml.isPending && !selectedOfficial),
    isError: official.isError && !selectedTtml,
    refetch() {
      if (ttmlFirst) return ttml.refetch().then(() => official.refetch());
      if (url) void ttml.refetch();
      return official.refetch();
    },
  };
}

function compileRegex(patterns: string) {
  return patterns.split("\n").map((pattern) => pattern.trim()).filter(Boolean).flatMap((pattern) => {
    try {
      return [new RegExp(pattern, "i")];
    } catch {
      return [];
    }
  });
}

export function useFilteredLyrics(result: ReturnType<typeof useTrackLyrics>) {
  const settings = useLyricPreferences();
  const { uncensorMaskedProfanity } = usePreferences();
  const wordLines = result.data?.wordLines ?? [];
  const lineLines = result.data?.lines ?? [];
  const lines = settings.words && wordLines.length ? wordLines : lineLines.length ? lineLines : wordLines;
  const filter = result.data?.ttml ? settings.filterTtml : settings.filterOfficial;
  return useMemo(() => {
    let visible = lines;
    if (filter && (settings.keywords.trim() || settings.regex.trim())) {
      const keywords = settings.keywords.toLowerCase().split("\n").map((keyword) => keyword.trim()).filter(Boolean);
      const expressions = compileRegex(settings.regex);
      visible = lines.filter((line) => !matchesLyricFilter(line.text, keywords, expressions));
    }
    return uncensorMaskedProfanity ? visible.map(uncensorLyricLine) : visible;
  }, [filter, lines, settings.keywords, settings.regex, uncensorMaskedProfanity]);
}
