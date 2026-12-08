import { z } from "zod";
import { createStore } from "zustand/vanilla";
import { defaultEqualizer, normalizeEqualizer, type Equalizer } from "./browser-audio";
import { decodeFFmpegAudio, supportsFFmpegAudio, type AudioEngine } from "./ffmpeg-audio";
import { playerTrackSchema, type PlayerTrack } from "./player-track";

export type { PlayerTrack } from "./player-track";

type Status = "idle" | "loading" | "paused" | "playing" | "error";
type Repeat = "off" | "all" | "one";
type AudioPort = Pick<HTMLAudioElement,
  "src" | "currentTime" | "duration" | "volume" | "muted" | "playbackRate" |
  "paused" | "error" | "play" | "pause" | "load" | "removeAttribute"
> & EventTarget & {
  setEqualizer?(equalizer: Equalizer): void;
  canApplyEqualizer?(): boolean;
  equalizerActive?(): boolean;
  getSpectrumData?(): Uint8Array | undefined;
  getLowFrequencyLevel?(): number | undefined;
  setAnalysisEnabled?(enabled: boolean): boolean;
  setTrackGain?(decibels: number): void;
  setLatencyHint?(hint: AudioContextLatencyCategory): void;
  releaseResources?(): void;
  getOutputLatency?(): number;
  fadeTo?(destination: number, seconds: number, complete?: () => void): void;
};

interface Snapshot {
  queue: readonly PlayerTrack[];
  index: number;
  current: PlayerTrack | undefined;
  status: Status;
  activeAudioEngine: AudioEngine | "fallback" | undefined;
  mode: "normal" | "fm" | "heartbeat";
  error: string | undefined;
  position: number;
  playbackId: number;
  seekRevision: number;
  duration: number;
  repeat: Repeat;
  history: readonly PlayerTrack[];
  volume: number;
  muted: boolean;
  rate: number;
  shuffle: boolean;
  range: { start: number; end: number } | undefined;
  pauseAfterTrack: boolean;
  equalizer: Equalizer;
  equalizerActive: boolean;
  outputLatency: number;
}

type Queue = Pick<Snapshot, "queue" | "index" | "current">;

function withoutTracks(view: Queue, matches: (track: PlayerTrack) => boolean): Queue {
  const queue: PlayerTrack[] = [];
  let index = -1;
  for (const [offset, track] of view.queue.entries()) {
    if (offset === view.index) index = queue.length;
    if (!matches(track)) queue.push(track);
  }
  index = Math.min(index, queue.length - 1);
  return { queue, index, current: queue[index] };
}

function shuffledQueue(queue: readonly PlayerTrack[], index: number): Queue {
  const reordered = [...queue];
  const current = index >= 0 ? reordered.splice(index, 1)[0] : undefined;
  for (let position = 0; position < reordered.length - 1; position += 1) {
    const chosen = position + Math.floor(Math.random() * (reordered.length - position));
    [reordered[position], reordered[chosen]] = [reordered[chosen], reordered[position]];
  }
  if (current) reordered.unshift(current);
  return { queue: reordered, index: current ? 0 : -1, current };
}

function originalIndices(queue: readonly PlayerTrack[], original: readonly PlayerTrack[]) {
  const slots = new Map<PlayerTrack, number[]>();
  queue.forEach((track, index) => {
    const indices = slots.get(track);
    if (indices) indices.push(index);
    else slots.set(track, [index]);
  });
  return original.flatMap((track) => slots.get(track)?.shift() ?? []);
}

function insertNext(queue: readonly PlayerTrack[], index: number, track: PlayerTrack) {
  const next: PlayerTrack[] = [];
  let activeIndex = -1;
  let inserted = false;
  if (index < 0) {
    next.push(track);
    inserted = true;
  }
  for (const [offset, entry] of queue.entries()) {
    if (offset === index) {
      activeIndex = next.length;
      next.push(entry, track);
      inserted = true;
    } else if (!sameTrack(entry, track)) {
      next.push(entry);
    }
  }
  if (!inserted) next.push(track);
  return { queue: next, index: activeIndex };
}

function sameTrack(left: PlayerTrack | undefined, right: PlayerTrack) {
  return left?.id === right.id && left.source === right.source;
}

export interface PlayerPreferences {
  rememberPosition?: boolean;
  prefetchNext?: boolean;
  skipDjTracks?: boolean;
  fadeSeconds?: number;
  replayGain?: "off" | "track" | "album";
  audioLatencyHint?: "interactive" | "playback";
  audioEngine?: AudioEngine;
  audioAnalysisEnabled?: boolean;
}

const djTerms = ["DJ", "抖音", "0.9", "0.8", "网红", "车载", "热歌", "慢摇"];

const storageKey = "music.playback.v1";

const playbackSchema = z.object({
  queue: z.array(playerTrackSchema),
  history: z.array(playerTrackSchema),
  index: z.number().catch(-1),
  originalOrder: z.array(z.number()).optional().catch(undefined),
  position: z.number().catch(0),
  volume: z.number().catch(1),
  muted: z.boolean().catch(false),
  rate: z.number().catch(1),
  repeat: z.enum(["off", "all", "one"]).catch("off"),
  shuffle: z.boolean().catch(false),
  equalizer: z.object({
    enabled: z.boolean().catch(false),
    gains: z.array(z.number().catch(0)),
  }).optional().catch(undefined),
});

function persistentTrack(track: PlayerTrack) {
  return !track.url?.startsWith("blob:") && track.source !== "local";
}

function storedTrack(track: PlayerTrack): PlayerTrack {
  return track.source === "streaming" ? { ...track, url: undefined, cover: undefined } : track;
}

function directURL(track: PlayerTrack): string | undefined {
  return track.source === "streaming" ? undefined : track.url;
}

function bounded(value: number, min: number, max: number, fallback: number) {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

export function createPlayer({ audio, resolveURL, storage, preferences = () => ({}) }: {
  audio: AudioPort;
  resolveURL: (track: PlayerTrack, options?: { signal?: AbortSignal }) => Promise<string>;
  storage?: Pick<Storage, "getItem" | "setItem">;
  preferences?: () => PlayerPreferences;
}) {
  let initial: Snapshot = {
    queue: [],
    index: -1,
    current: undefined,
    status: "idle",
    activeAudioEngine: undefined,
    mode: "normal",
    error: undefined,
    position: 0,
    playbackId: 0,
    seekRevision: 0,
    duration: 0,
    repeat: "off",
    history: [],
    volume: 1,
    muted: false,
    rate: 1,
    shuffle: false,
    range: undefined,
    pauseAfterTrack: false,
    equalizer: defaultEqualizer(),
    equalizerActive: false,
    outputLatency: 0,
  };
  let originalQueue: readonly PlayerTrack[] | undefined;
  try {
    const stored = playbackSchema.safeParse(JSON.parse(storage?.getItem(storageKey) ?? "null"));
    if (stored.success) {
      const saved = stored.data;
      const queue = saved.queue.map(storedTrack);
      const current = queue[saved.index];
      initial = {
        ...initial,
        queue,
        current,
        index: current ? saved.index : -1,
        history: saved.history.map(storedTrack),
        status: current ? "paused" : "idle",
        duration: current?.duration ?? 0,
        position: current && preferences().rememberPosition !== false
          ? bounded(saved.position, 0, current.duration || Infinity, 0)
          : 0,
        volume: bounded(saved.volume, 0, 1, 1),
        muted: saved.muted,
        rate: bounded(saved.rate, 0.25, 4, 1),
        repeat: saved.repeat,
        shuffle: saved.shuffle,
        equalizer: saved.equalizer ? normalizeEqualizer(saved.equalizer) : initial.equalizer,
      };
      if (initial.shuffle) {
        const indices = saved.originalOrder;
        originalQueue = Array.isArray(indices) && indices.length === initial.queue.length &&
            new Set(indices).size === initial.queue.length && indices.every((index) => initial.queue[index])
          ? indices.map((index) => initial.queue[index])
          : initial.queue;
      }
    }
  } catch {
    // Storage may be disabled or unavailable.
  }

  const { getState, setState, subscribe } = createStore(() => initial);

  audio.volume = initial.volume;
  audio.muted = initial.muted;
  audio.playbackRate = initial.rate;
  audio.setEqualizer?.(initial.equalizer);
  audio.setLatencyHint?.(preferences().audioLatencyHint ?? "interactive");
  audio.setAnalysisEnabled?.(preferences().audioAnalysisEnabled === true);

  let abort: AbortController | undefined;
  let decodedURL: string | undefined;
  let prefetched: {
    track: PlayerTrack;
    abort: AbortController;
    result: Promise<string | undefined>;
    expiresAt: number;
  } | undefined;
  let request = 0;
  let playbackAttempt = 0;
  let shouldPlay = false;
  let failedTracks = new Set<PlayerTrack>();
  let retriedMedia = false;
  let normalPlayback: Queue & {
    position: number;
    range: Snapshot["range"];
    original: readonly PlayerTrack[] | undefined;
    playing: boolean;
  } | undefined;
  let fmContinuation: (() => void | Promise<void>) | undefined;
  let qqFmContinuation: typeof fmContinuation;
  let fmRefreshing = false;

  let lastSave = 0;
  let persistenceSuspended = false;

  function save(snapshot = getState()) {
    if (persistenceSuspended || !storage) return;
    const { history, volume, muted, rate, repeat, shuffle, equalizer } = snapshot;
    const { current, position } = normalPlayback ?? snapshot;
    const queue = (normalPlayback ?? snapshot).queue.filter(persistentTrack);
    const index = current ? queue.indexOf(current) : -1;
    const original = normalPlayback ? normalPlayback.original : originalQueue;
    const originalOrder = original ? originalIndices(queue, original) : undefined;
    try {
      storage.setItem(storageKey, JSON.stringify({
        queue: queue.map(storedTrack), originalOrder, index, history: history.filter(persistentTrack).map(storedTrack),
        position: preferences().rememberPosition === false ? 0 : position,
        volume, muted, rate, repeat, shuffle, equalizer,
      }));
      lastSave = Date.now();
    } catch {
      // A full storage quota still allows playback.
    }
  }

  function update(patch: Partial<Snapshot>, clockTick = false) {
    const next = { ...getState(), ...patch };
    if (!clockTick || Date.now() - lastSave >= 5000) save(next);
    setState(next, true);
  }

  function discardPrefetch() {
    prefetched?.abort.abort();
    prefetched = undefined;
  }

  function shouldSkip(track: PlayerTrack) {
    if (!preferences().skipDjTracks) return false;
    const titles = (track.title + (track.aliases?.join("") ?? "")).toUpperCase();
    return djTerms.some((keyword) => titles.includes(keyword));
  }

  function eligibleIndex(
    queue: readonly PlayerTrack[], start: number, direction: 1 | -1, wrap: boolean,
    excluded?: ReadonlySet<PlayerTrack>,
  ) {
    const length = queue.length;
    for (let offset = 0; offset < length; offset += 1) {
      const next = start + offset * direction;
      if (!wrap && (next < 0 || next >= length)) break;
      const index = (next + length) % length;
      const track = queue[index];
      if (!excluded?.has(track) && !shouldSkip(track)) return index;
    }
    return -1;
  }

  function stopAfterFilter(queue: readonly PlayerTrack[]) {
    request += 1;
    abort?.abort();
    discardPrefetch();
    shouldPlay = false;
    detachSource();
    const current = getState().current;
    const index = current ? queue.indexOf(current) : -1;
    update({
      queue, index, current: queue[index], status: "error", error: "播放队列没有符合筛选条件的歌曲",
      duration: index < 0 ? 0 : getState().duration, position: index < 0 ? 0 : getState().position,
      equalizerActive: false, outputLatency: 0,
    });
  }

  function upcomingTrack() {
    const { current, queue, index, mode, repeat, status, pauseAfterTrack } = getState();
    if (!current || status !== "playing" || pauseAfterTrack) return undefined;
    if (mode !== "fm" && repeat === "one" && !shouldSkip(current)) return undefined;
    return queue[eligibleIndex(queue, index + 1, 1, repeat === "all" && mode !== "fm")];
  }

  function prefetch() {
    if (!preferences().prefetchNext) return;
    const track = upcomingTrack();
    if (!track || track === getState().current || directURL(track) || track.source === "streaming") {
      discardPrefetch();
      return;
    }
    if (prefetched?.track === track && prefetched.expiresAt > Date.now()) return;
    discardPrefetch();
    const controller = new AbortController();
    prefetched = {
      track,
      abort: controller,
      result: Promise.resolve().then(() => controller.signal.aborted
        ? undefined
        : resolveURL(track, { signal: controller.signal })).catch(() => undefined),
      expiresAt: Date.now() + 60_000,
    };
  }

  function detachSource() {
    audio.fadeTo?.(1, 0);
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    if (decodedURL) URL.revokeObjectURL(decodedURL);
    decodedURL = undefined;
  }

  async function select(index: number, {
    queue = getState().queue,
    autoplay = true,
    start = 0,
    recovery = false,
    retainSession = false,
    fallback = false,
    resolvedUrl,
  }: {
    queue?: readonly PlayerTrack[];
    autoplay?: boolean;
    start?: number;
    recovery?: boolean;
    retainSession?: boolean;
    fallback?: boolean;
    resolvedUrl?: string;
  } = {}): Promise<void> {
    if (!queue[index]) return;
    if (!retainSession && !recovery && shouldSkip(queue[index])) {
      index = eligibleIndex(queue, index, 1, true);
      if (index < 0) return stopAfterFilter(queue);
    }
    const current = queue[index];
    if (!recovery) {
      failedTracks = new Set();
      retriedMedia = false;
    }
    const token = ++request;
    abort?.abort();
    abort = new AbortController();
    const controller = abort;
    const pending = !recovery && prefetched?.track === current && prefetched.expiresAt > Date.now()
      ? prefetched.result
      : undefined;
    if (!pending) discardPrefetch();
    shouldPlay = autoplay;
    detachSource();
    update({
      queue, index, current, status: "loading", error: undefined, activeAudioEngine: undefined, equalizerActive: false, outputLatency: 0,
      playbackId: retainSession || (recovery && sameTrack(getState().current, current))
        ? getState().playbackId
        : getState().playbackId + 1,
      position: start, range: current === getState().current ? getState().range : undefined, duration: current.duration ?? 0,
    });

    try {
      const cached = pending ? await pending : undefined;
      if (token !== request) return;
      const url = resolvedUrl || directURL(current) || cached || await resolveURL(current, { signal: controller.signal });
      if (token !== request) return;
      if (!url) throw new Error("没有可用的播放地址");
      const useFFmpeg = preferences().audioEngine === "ffmpeg";
      const decoded = useFFmpeg && !fallback && current.source !== "streaming" && supportsFFmpegAudio()
        ? await decodeFFmpegAudio(url, controller.signal).catch(() => undefined)
        : undefined;
      if (token !== request) return;
      if (decoded) decodedURL = URL.createObjectURL(decoded);
      audio.src = decodedURL ?? url;
      update({ activeAudioEngine: decodedURL ? "ffmpeg" : useFFmpeg ? "fallback" : "browser" });
      applyReplayGain(current);
      if (getState().position) audio.currentTime = getState().position;
      if (shouldPlay) await startAudio(token);
      else update({
        status: "paused",
        equalizerActive: audio.equalizerActive?.() ?? false,
        outputLatency: audio.getOutputLatency?.() ?? 0,
      });
    } catch (error) {
      if (token === request) await fail(error instanceof Error ? error.message : "无法播放这首歌曲");
    }
  }

  function play(track: PlayerTrack, list?: readonly PlayerTrack[]) {
    if (normalPlayback) {
      const saved = normalPlayback;
      if (getState().mode === "heartbeat" && !list && sameTrack(getState().current, track)) {
        exitHeartbeat();
        return resume();
      }
      normalPlayback = undefined;
      clearQueue();
      originalQueue = saved.original;
      update({ mode: "normal", queue: saved.queue });
    }
    return playFrom(track, list);
  }

  function playFrom(track: PlayerTrack, list?: readonly PlayerTrack[]) {
    let queue = list ? [...list] : getState().queue;
    let index = queue.indexOf(track);
    if (index < 0) index = queue.findIndex((item) => sameTrack(item, track));
    if (index < 0) {
      index = queue.length;
      queue = [...queue, track];
      if (!list && originalQueue) originalQueue = [...originalQueue, track];
    }
    if (list && getState().shuffle && getState().mode === "normal") {
      originalQueue = queue;
      const current = shuffledQueue(queue, index);
      queue = current.queue;
      index = current.index;
    }
    if (sameTrack(getState().current, track) && !shouldSkip(track)) {
      update({ queue, index, current: queue[index] });
      prefetch();
      return resume();
    }
    return select(index, { queue });
  }

  function fadeDuration() {
    return bounded(preferences().fadeSeconds ?? 0, 0, 2, 0);
  }

  function applyReplayGain(track: PlayerTrack | undefined) {
    const mode = preferences().replayGain;
    const gain = mode === "album"
      ? track?.replayGain?.album ?? track?.replayGain?.track
      : mode === "track" ? track?.replayGain?.track : undefined;
    audio.setTrackGain?.(bounded(gain ?? 0, -24, 12, 0));
  }

  async function startAudio(token = request) {
    const attempt = ++playbackAttempt;
    try {
      if (fadeDuration()) audio.fadeTo?.(0, 0);
      await audio.play();
      const { current, history: previousHistory } = getState();
      if (token === request && attempt === playbackAttempt && shouldPlay && current) {
        audio.fadeTo?.(1, fadeDuration());
        const history = sameTrack(previousHistory[0], current)
          ? previousHistory
          : [current, ...previousHistory.filter((track) => !sameTrack(track, current))].slice(0, 200);
        const duration = Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : getState().duration;
        update({
          status: "playing", history, duration,
          equalizerActive: audio.equalizerActive?.() ?? false,
          outputLatency: audio.getOutputLatency?.() ?? 0,
        });
        prefetch();
      }
    } catch (error) {
      if (token !== request || attempt !== playbackAttempt || !shouldPlay) return;
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        pause();
        return;
      }
      await fail("浏览器无法播放这首歌曲", true);
    }
  }

  async function fail(message: string, mediaError = false) {
    const { current, index, queue } = getState();
    if (!current) return;

    if (decodedURL) {
      retriedMedia = true;
      return select(index, { queue, start: getState().position, autoplay: shouldPlay, recovery: true, fallback: true });
    }
    if (shouldPlay && mediaError && !retriedMedia && !directURL(current)) {
      retriedMedia = true;
      return select(index, {
        queue, start: getState().position, recovery: true, fallback: getState().activeAudioEngine === "fallback",
      });
    }

    failedTracks.add(current);
    if (shouldPlay && failedTracks.size < 3) {
      const next = eligibleIndex(queue, index + 1, 1, getState().repeat === "all" && getState().mode !== "fm", failedTracks);
      if (next >= 0) {
        retriedMedia = false;
        return select(next, { queue, recovery: true });
      }
    }

    shouldPlay = false;
    audio.pause();
    update({ status: "error", error: message });
  }

  audio.addEventListener("error", () => {
    if (audio.src && getState().current && getState().status !== "error" && audio.error?.code !== 1) {
      void fail("浏览器无法读取音频，请检查网络或播放来源", audio.error?.code !== 4);
    }
  });

  function pause() {
    shouldPlay = false;
    playbackAttempt += 1;
    const token = request;
    if (getState().status === "playing" && !audio.paused && audio.fadeTo && fadeDuration()) {
      audio.fadeTo(0, fadeDuration(), () => {
        if (token === request && !shouldPlay) audio.pause();
      });
    } else {
      audio.pause();
    }
    if (getState().current && (getState().status !== "loading" || audio.src)) update({ status: "paused" });
  }

  function resume() {
    if (getState().status === "playing" && !audio.paused) return;
    shouldPlay = true;
    if (getState().status === "loading") return;
    if (!getState().current) return select(0);
    if (!audio.src || getState().status === "error") {
      return select(getState().index, { start: getState().position, retainSession: getState().playbackId > 0 });
    }
    if (getState().duration && getState().position >= getState().duration) seek(0);
    return startAudio();
  }

  function seek(seconds: number) {
    if (!getState().current || !Number.isFinite(seconds)) return;
    const position = Math.max(0, getState().duration ? Math.min(seconds, getState().duration) : seconds);
    if (position === getState().position) return;
    if (audio.src) audio.currentTime = position;
    update({ position, seekRevision: getState().seekRevision + 1 });
  }

  function syncTime() {
    const { current, range, seekRevision } = getState();
    if (!current || !audio.src) return;
    const looped = range && audio.currentTime >= range.end;
    if (looped) audio.currentTime = range.start;
    update({
      seekRevision: seekRevision + (looped ? 1 : 0),
      position: audio.currentTime,
      outputLatency: audio.getOutputLatency?.() ?? 0,
      duration: Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : (current.duration ?? 0),
    }, true);
  }

  audio.addEventListener("timeupdate", syncTime);
  audio.addEventListener("durationchange", syncTime);
  audio.addEventListener("loadedmetadata", syncTime);

  function playNext(track: PlayerTrack) {
    const { current, queue, index } = getState();
    if (sameTrack(current, track)) return;
    if (originalQueue) {
      const originalIndex = current ? originalQueue.indexOf(current) : -1;
      originalQueue = insertNext(originalQueue, originalIndex, track).queue;
    }
    update(insertNext(queue, index, track));
    prefetch();
  }

  function enqueue(tracks: PlayerTrack | readonly PlayerTrack[]) {
    const additions: readonly PlayerTrack[] = Array.isArray(tracks) ? tracks : [tracks as PlayerTrack];
    const queue = [...getState().queue];
    for (const track of additions) {
      if (!queue.some((item) => sameTrack(item, track))) queue.push(track);
    }
    if (queue.length !== getState().queue.length) {
      if (originalQueue) originalQueue = [...originalQueue, ...queue.slice(getState().queue.length)];
      update({ queue });
      prefetch();
    }
  }

  function clearQueue() {
    request += 1;
    originalQueue = getState().shuffle && getState().mode === "normal" ? [] : undefined;
    abort?.abort();
    discardPrefetch();
    shouldPlay = false;
    detachSource();
    update({ queue: [], index: -1, current: undefined, status: "idle", error: undefined, position: 0, duration: 0, range: undefined, activeAudioEngine: undefined, equalizerActive: false, outputLatency: 0 });
  }

  function removeAt(index: number) {
    const removed = getState().queue[index];
    if (!removed) return;
    if (originalQueue) {
      const originalIndex = originalQueue.indexOf(removed);
      originalQueue = originalQueue.filter((_, index) => index !== originalIndex);
    }
    const queue = getState().queue.filter((_, i) => i !== index);
    if (!queue.length) {
      clearQueue();
      return;
    }
    if (getState().index === index) return select(Math.min(index, queue.length - 1), { queue, autoplay: shouldPlay });
    update({ queue, index: getState().index > index ? getState().index - 1 : getState().index });
    prefetch();
  }

  function removeTracks(matches: (track: PlayerTrack) => boolean) {
    if (normalPlayback) {
      const remaining = withoutTracks(normalPlayback, matches);
      const selectedChanged = remaining.current !== normalPlayback.current;
      normalPlayback = {
        ...normalPlayback,
        ...remaining,
        original: normalPlayback.original?.filter((track) => !matches(track)),
        position: selectedChanged ? 0 : normalPlayback.position,
        range: selectedChanged ? undefined : normalPlayback.range,
      };
    }
    const remaining = withoutTracks(getState(), matches);
    if (remaining.queue.length === getState().queue.length) {
      save();
      return;
    }
    originalQueue = originalQueue?.filter((track) => !matches(track));
    if (!remaining.queue.length) {
      clearQueue();
      return;
    }
    if (remaining.current !== getState().current) {
      return select(remaining.index, { queue: remaining.queue, autoplay: shouldPlay });
    }
    update(remaining);
    prefetch();
  }

  function move(from: number, to: number) {
    if (!getState().queue[from] || !getState().queue[to] || from === to) return;
    const queue = [...getState().queue];
    const [track] = queue.splice(from, 1);
    queue.splice(to, 0, track);
    const active = getState().index;
    const index = active === from ? to
      : from < active && to >= active ? active - 1
      : from > active && to <= active ? active + 1
      : active;
    update({ queue, index });
    prefetch();
  }

  function saveNormalQueue() {
    if (normalPlayback) return;
    const { current, index, position, queue, range } = getState();
    normalPlayback = { current, index, position, queue, range, playing: shouldPlay, original: originalQueue };
    originalQueue = undefined;
  }

  function playFm(track: PlayerTrack, queue: readonly PlayerTrack[]) {
    saveNormalQueue();
    update({ mode: "fm" });
    return playFrom(track, queue);
  }

  function playHeartbeat(track: PlayerTrack, recommendations: readonly PlayerTrack[]) {
    saveNormalQueue();
    const active = getState().current && sameTrack(getState().current, track) ? getState().current : undefined;
    const queue = [active ?? track, ...recommendations.filter((entry) => !sameTrack(entry, track))];
    if (active) {
      update({ mode: "heartbeat", queue, index: 0 });
      prefetch();
      return;
    }
    update({ mode: "heartbeat" });
    return playFrom(track, queue);
  }

  function restoreNormalQueue() {
    const saved = normalPlayback;
    if (!saved) return;
    normalPlayback = undefined;
    originalQueue = saved.original;
    if (saved.current) {
      if (getState().mode === "heartbeat" && sameTrack(getState().current, saved.current)) {
        update({ mode: "normal", queue: saved.queue, index: saved.index, current: saved.current });
        prefetch();
        return;
      }
      update({ mode: "normal" });
      const restore = select(saved.index, { queue: saved.queue, autoplay: saved.playing, start: saved.position });
      if (saved.range) update({ range: saved.range });
      return restore;
    }
    clearQueue();
    originalQueue = saved.original;
    update({ mode: "normal", queue: saved.queue });
  }

  function exitFm() {
    if (getState().mode === "fm") return restoreNormalQueue();
  }

  function exitHeartbeat() {
    if (getState().mode === "heartbeat") return restoreNormalQueue();
  }

  async function continueFm() {
    if (fmRefreshing) return;
    const continuation = getState().current?.source === "qq" ? qqFmContinuation : fmContinuation;
    if (!continuation) {
      pause();
      return;
    }
    fmRefreshing = true;
    const token = request;
    try {
      await continuation();
    } catch {
      if (token === request) {
        pause();
        update({ status: "error", error: "无法加载更多私人 FM 歌曲" });
      }
    } finally {
      fmRefreshing = false;
      if (token === request && getState().status !== "error") pause();
    }
  }

  function step(direction: 1 | -1, ended = false) {
    const { index, queue, repeat, current, pauseAfterTrack, mode } = getState();
    if (!queue.length) return;
    if (ended && pauseAfterTrack) {
      update({ pauseAfterTrack: false });
      pause();
      return;
    }
    const fm = mode === "fm";
    if (!fm && ended && repeat === "one" && current && !shouldSkip(current)) return select(index);
    const adjacent = index === -1 ? (direction === 1 ? 0 : queue.length - 1) : index + direction;
    const next = eligibleIndex(queue, adjacent, direction, !fm && (!ended || repeat !== "off"));
    if (next >= 0) return select(next);
    if (eligibleIndex(queue, 0, 1, false) < 0) return stopAfterFilter(queue);
    if (fm && direction === 1) return continueFm();
    if (ended) pause();
  }

  audio.addEventListener("ended", () => {
    const { status, range, pauseAfterTrack } = getState();
    if (status !== "playing" && status !== "paused") return;
    if (range && !pauseAfterTrack) {
      seek(range.start);
      void resume();
      return;
    }
    void step(1, true);
  });

  return {
    getSnapshot: getState,
    save: () => save(),
    // A data reset removes storage before reload, which can still fire pagehide and shutdown.
    suspendPersistence() { persistenceSuspended = true; },
    configure(resolver: typeof resolveURL, nextPreferences: typeof preferences) {
      const engineChanged = (preferences().audioEngine ?? "browser") !== (nextPreferences().audioEngine ?? "browser");
      if (resolveURL !== resolver || !nextPreferences().prefetchNext) discardPrefetch();
      resolveURL = resolver;
      preferences = nextPreferences;
      applyReplayGain(getState().current);
      audio.setLatencyHint?.(preferences().audioLatencyHint ?? "interactive");
      const enableCurrentAnalysis = audio.setAnalysisEnabled?.(preferences().audioAnalysisEnabled === true);
      const { index, position, status } = getState();
      if (engineChanged && (status === "loading" || audio.src)) {
        void select(index, { autoplay: shouldPlay, start: position, retainSession: true });
      } else if (enableCurrentAnalysis && status !== "error") {
        // Reuse the resolved URL, including a decoded Blob, when requesting CORS
        // and attaching Web Audio to a source loaded before analysis was enabled.
        const { src, currentTime } = audio;
        audio.src = src;
        if (currentTime) audio.currentTime = currentTime;
        if (shouldPlay) void startAudio();
        else update({ outputLatency: audio.getOutputLatency?.() ?? 0 });
      } else {
        prefetch();
      }
    },
    shutdown() {
      save();
      request += 1;
      abort?.abort();
      discardPrefetch();
      shouldPlay = false;
      detachSource();
      audio.releaseResources?.();
      if (getState().current) update({ status: "paused", activeAudioEngine: undefined, equalizerActive: false, outputLatency: 0 });
    },
    setEqualizer(options: Equalizer) {
      const equalizer = normalizeEqualizer(options);
      audio.setEqualizer?.(equalizer);
      update({ equalizer, equalizerActive: audio.equalizerActive?.() ?? false });
      if (equalizer.enabled && audio.canApplyEqualizer?.() === false) {
        return select(getState().index, { autoplay: shouldPlay, start: getState().position, retainSession: true });
      }
    },
    getSpectrumData: () => audio.getSpectrumData?.(),
    getLowFrequencyLevel: () => audio.getLowFrequencyLevel?.(),
    setVolume(value: number) {
      const volume = bounded(value, 0, 1, getState().volume);
      audio.volume = volume;
      update({ volume });
    },
    setMuted(muted: boolean) {
      audio.muted = muted;
      update({ muted });
    },
    setRate(value: number) {
      const rate = bounded(value, 0.25, 4, getState().rate);
      audio.playbackRate = rate;
      update({ rate });
    },
    setShuffle(shuffle: boolean) {
      const state = getState();
      if (state.shuffle === shuffle) return;
      if (normalPlayback) {
        if (shuffle) {
          normalPlayback = { ...normalPlayback, original: normalPlayback.queue,
            ...shuffledQueue(normalPlayback.queue, normalPlayback.index) };
        } else if (normalPlayback.original) {
          const original = normalPlayback.original;
          normalPlayback = {
            ...normalPlayback, original: undefined, queue: original,
            index: normalPlayback.current ? original.indexOf(normalPlayback.current) : -1,
          };
        }
        update({ shuffle });
      } else if (shuffle) {
        originalQueue = state.queue;
        update({ shuffle, ...shuffledQueue(state.queue, state.index) });
      } else {
        const queue = originalQueue ?? state.queue;
        originalQueue = undefined;
        update({ shuffle, queue, index: state.current ? queue.indexOf(state.current) : -1 });
      }
      prefetch();
    },
    setRange(range: Snapshot["range"]) {
      if (!range) update({ range });
      else if (Number.isFinite(range.start) && Number.isFinite(range.end) &&
        range.start >= 0 && range.start < range.end && range.end <= getState().duration) update({ range });
    },
    setPauseAfterTrack(pauseAfterTrack: boolean) {
      update({ pauseAfterTrack });
      prefetch();
    },
    subscribe,
    play,
    playAt(index: number) {
      const track = getState().queue[index];
      if (track) return index === getState().index && !shouldSkip(track) ? resume() : select(index);
    },
    playFm,
    exitFm,
    playHeartbeat,
    exitHeartbeat,
    setFmContinuation(handler: typeof fmContinuation, source?: "qq") {
      if (source === "qq") qqFmContinuation = handler;
      else fmContinuation = handler;
    },
    next: () => step(1),
    previous: () => step(-1),
    setRepeat(repeat: Repeat) {
      update({ repeat });
      prefetch();
    },
    pause,
    resume,
    toggle: () => shouldPlay ? pause() : resume(),
    seek,
    playNext,
    enqueue,
    clearQueue,
    clearHistory: () => update({ history: [] }),
    removeAt,
    removeTracks,
    move,
    reload(resolvedUrl?: string) {
      discardPrefetch();
      return select(getState().index, { autoplay: shouldPlay, start: getState().position, retainSession: true, resolvedUrl });
    },
  };
}
