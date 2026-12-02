import { defaultEqualizer, normalizeEqualizer, type Equalizer } from "./browser-audio";

export interface PlayerTrack {
  id: string;
  title: string;
  artists: { id?: string; name: string }[];
  aliases?: string[];
  album?: { id?: string; name: string };
  cover?: string;
  duration?: number;
  source?: string;
  url?: string;
  mvId?: string;
  playlistId?: string;
  commentId?: string;
  commentType?: number;
  replayGain?: { track?: number; album?: number };
}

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
}

export type PrepareAudioURL = (source: string, options: { signal: AbortSignal }) =>
  Promise<{ url: string; release?: () => void }>;

const djTerms = ["DJ", "抖音", "0.9", "0.8", "网红", "车载", "热歌", "慢摇"];

const storageKey = "music.playback.v1";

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

export function createPlayer({ audio, resolveURL, storage, prepareURL, preferences = () => ({}) }: {
  audio: AudioPort;
  resolveURL: (track: PlayerTrack, options?: { signal?: AbortSignal }) => Promise<string>;
  storage?: Pick<Storage, "getItem" | "setItem">;
  prepareURL?: PrepareAudioURL;
  preferences?: () => PlayerPreferences;
}) {
  const listeners = new Set<() => void>();
  let state: Snapshot = {
    queue: [],
    index: -1,
    current: undefined,
    status: "idle",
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
    const saved = JSON.parse(storage?.getItem(storageKey) ?? "null") as
      (Snapshot & { originalOrder?: number[] }) | null;
    if (saved && Array.isArray(saved.queue) && Array.isArray(saved.history)) {
      const queue = saved.queue.map(storedTrack);
      const current = queue[saved.index];
      state = {
        ...state,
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
        muted: saved.muted === true,
        rate: bounded(saved.rate, 0.25, 4, 1),
        repeat: saved.repeat === "all" || saved.repeat === "one" ? saved.repeat : "off",
        shuffle: saved.shuffle === true,
        equalizer: Array.isArray(saved.equalizer?.gains) ? normalizeEqualizer(saved.equalizer) : state.equalizer,
      };
      if (state.shuffle) {
        const indices = saved.originalOrder;
        originalQueue = Array.isArray(indices) && indices.length === state.queue.length &&
            new Set(indices).size === state.queue.length && indices.every((index) => state.queue[index])
          ? indices.map((index) => state.queue[index])
          : state.queue;
      }
    }
  } catch {
    // Storage may be disabled or unavailable.
  }

  audio.volume = state.volume;
  audio.muted = state.muted;
  audio.playbackRate = state.rate;
  audio.setEqualizer?.(state.equalizer);
  audio.setLatencyHint?.(preferences().audioLatencyHint ?? "interactive");

  let abort: AbortController | undefined;
  let releaseSource: (() => void) | undefined;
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
  let fmRefreshing = false;

  let lastSave = 0;

  function save() {
    if (!storage) return;
    const { history, volume, muted, rate, repeat, shuffle, equalizer } = state;
    const { current, position } = normalPlayback ?? state;
    const queue = (normalPlayback ?? state).queue.filter(persistentTrack);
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
    state = { ...state, ...patch };
    if (!clockTick || Date.now() - lastSave >= 5000) save();
    listeners.forEach((listener) => listener());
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
    const current = state.current;
    const index = current ? queue.indexOf(current) : -1;
    update({
      queue, index, current: queue[index], status: "error", error: "播放队列没有符合筛选条件的歌曲",
      duration: index < 0 ? 0 : state.duration, position: index < 0 ? 0 : state.position,
      equalizerActive: false, outputLatency: 0,
    });
  }

  function upcomingTrack() {
    if (!state.current || state.status !== "playing" || state.pauseAfterTrack) return undefined;
    const { current, queue, index, mode, repeat } = state;
    if (mode !== "fm" && repeat === "one" && !shouldSkip(current)) return undefined;
    return queue[eligibleIndex(queue, index + 1, 1, repeat === "all" && mode !== "fm")];
  }

  function prefetch() {
    if (!preferences().prefetchNext) return;
    const track = upcomingTrack();
    if (!track || track === state.current || directURL(track) || track.source === "streaming") {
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
    releaseSource?.();
    releaseSource = undefined;
  }

  async function select(index: number, {
    queue = state.queue,
    autoplay = true,
    start = 0,
    recovery = false,
    retainSession = false,
  }: {
    queue?: readonly PlayerTrack[];
    autoplay?: boolean;
    start?: number;
    recovery?: boolean;
    retainSession?: boolean;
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
      queue, index, current, status: "loading", error: undefined, equalizerActive: false, outputLatency: 0,
      playbackId: retainSession || (recovery && sameTrack(state.current, current))
        ? state.playbackId
        : state.playbackId + 1,
      position: start, range: current === state.current ? state.range : undefined, duration: current.duration ?? 0,
    });

    try {
      const cached = pending ? await pending : undefined;
      if (token !== request) return;
      const url = directURL(current) || cached || await resolveURL(current, { signal: controller.signal });
      if (token !== request) return;
      if (!url) throw new Error("没有可用的播放地址");
      const prepared = prepareURL ? await prepareURL(url, { signal: controller.signal }) : { url };
      if (token !== request) {
        prepared.release?.();
        return;
      }
      releaseSource = prepared.release;
      if (!prepared.url) {
        detachSource();
        throw new Error("无法准备音频来源");
      }
      audio.src = prepared.url;
      applyReplayGain(current);
      if (state.position) audio.currentTime = state.position;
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
      if (state.mode === "heartbeat" && !list && sameTrack(state.current, track)) {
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
    let queue = list ? [...list] : state.queue;
    let index = queue.indexOf(track);
    if (index < 0) index = queue.findIndex((item) => sameTrack(item, track));
    if (index < 0) {
      index = queue.length;
      queue = [...queue, track];
      if (!list && originalQueue) originalQueue = [...originalQueue, track];
    }
    if (list && state.shuffle && state.mode === "normal") {
      originalQueue = queue;
      const current = shuffledQueue(queue, index);
      queue = current.queue;
      index = current.index;
    }
    if (sameTrack(state.current, track) && !shouldSkip(track)) {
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
      if (token === request && attempt === playbackAttempt && shouldPlay && state.current) {
        audio.fadeTo?.(1, fadeDuration());
        const current = state.current;
        const history = sameTrack(state.history[0], current)
          ? state.history
          : [current, ...state.history.filter((track) => !sameTrack(track, current))].slice(0, 200);
        const duration = Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : state.duration;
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
    const { current, index, queue } = state;
    if (!current) return;

    if (shouldPlay && mediaError && !retriedMedia && !directURL(current)) {
      retriedMedia = true;
      return select(index, { queue, start: state.position, recovery: true });
    }

    failedTracks.add(current);
    if (shouldPlay && failedTracks.size < 3) {
      const next = eligibleIndex(queue, index + 1, 1, state.repeat === "all" && state.mode !== "fm", failedTracks);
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
    if (audio.src && state.current && state.status !== "error" && audio.error?.code !== 1) {
      void fail("浏览器无法读取音频，请检查网络或播放来源", audio.error?.code !== 4);
    }
  });

  function pause() {
    shouldPlay = false;
    playbackAttempt += 1;
    const token = request;
    if (state.status === "playing" && !audio.paused && audio.fadeTo && fadeDuration()) {
      audio.fadeTo(0, fadeDuration(), () => {
        if (token === request && !shouldPlay) audio.pause();
      });
    } else {
      audio.pause();
    }
    if (state.current && (state.status !== "loading" || audio.src)) update({ status: "paused" });
  }

  function resume() {
    if (state.status === "playing" && !audio.paused) return;
    shouldPlay = true;
    if (state.status === "loading") return;
    if (!state.current) return select(0);
    if (!audio.src || state.status === "error") {
      return select(state.index, { start: state.position, retainSession: state.playbackId > 0 });
    }
    if (state.duration && state.position >= state.duration) seek(0);
    return startAudio();
  }

  function seek(seconds: number) {
    if (!state.current || !Number.isFinite(seconds)) return;
    const position = Math.max(0, state.duration ? Math.min(seconds, state.duration) : seconds);
    if (position === state.position) return;
    if (audio.src) audio.currentTime = position;
    update({ position, seekRevision: state.seekRevision + 1 });
  }

  function syncTime() {
    if (!state.current || !audio.src) return;
    const looped = state.range && audio.currentTime >= state.range.end;
    if (looped && state.range) audio.currentTime = state.range.start;
    update({
      seekRevision: state.seekRevision + (looped ? 1 : 0),
      position: audio.currentTime,
      outputLatency: audio.getOutputLatency?.() ?? 0,
      duration: Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : (state.current.duration ?? 0),
    }, true);
  }

  audio.addEventListener("timeupdate", syncTime);
  audio.addEventListener("durationchange", syncTime);
  audio.addEventListener("loadedmetadata", syncTime);

  function playNext(track: PlayerTrack) {
    if (sameTrack(state.current, track)) return;
    if (originalQueue) {
      const index = state.current ? originalQueue.indexOf(state.current) : -1;
      originalQueue = insertNext(originalQueue, index, track).queue;
    }
    update(insertNext(state.queue, state.index, track));
    prefetch();
  }

  function enqueue(tracks: PlayerTrack | readonly PlayerTrack[]) {
    const additions: readonly PlayerTrack[] = Array.isArray(tracks) ? tracks : [tracks as PlayerTrack];
    const queue = [...state.queue];
    for (const track of additions) {
      if (!queue.some((item) => sameTrack(item, track))) queue.push(track);
    }
    if (queue.length !== state.queue.length) {
      if (originalQueue) originalQueue = [...originalQueue, ...queue.slice(state.queue.length)];
      update({ queue });
      prefetch();
    }
  }

  function clearQueue() {
    request += 1;
    originalQueue = state.shuffle && state.mode === "normal" ? [] : undefined;
    abort?.abort();
    discardPrefetch();
    shouldPlay = false;
    detachSource();
    update({ queue: [], index: -1, current: undefined, status: "idle", error: undefined, position: 0, duration: 0, range: undefined, equalizerActive: false, outputLatency: 0 });
  }

  function removeAt(index: number) {
    const removed = state.queue[index];
    if (!removed) return;
    if (originalQueue) {
      const originalIndex = originalQueue.indexOf(removed);
      originalQueue = originalQueue.filter((_, index) => index !== originalIndex);
    }
    const queue = state.queue.filter((_, i) => i !== index);
    if (!queue.length) {
      clearQueue();
      return;
    }
    if (state.index === index) return select(Math.min(index, queue.length - 1), { queue, autoplay: shouldPlay });
    update({ queue, index: state.index > index ? state.index - 1 : state.index });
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
    const remaining = withoutTracks(state, matches);
    if (remaining.queue.length === state.queue.length) {
      save();
      return;
    }
    originalQueue = originalQueue?.filter((track) => !matches(track));
    if (!remaining.queue.length) {
      clearQueue();
      return;
    }
    if (remaining.current !== state.current) {
      return select(remaining.index, { queue: remaining.queue, autoplay: shouldPlay });
    }
    update(remaining);
    prefetch();
  }

  function move(from: number, to: number) {
    if (!state.queue[from] || !state.queue[to] || from === to) return;
    const queue = [...state.queue];
    const [track] = queue.splice(from, 1);
    queue.splice(to, 0, track);
    const active = state.index;
    const index = active === from ? to
      : from < active && to >= active ? active - 1
      : from > active && to <= active ? active + 1
      : active;
    update({ queue, index });
    prefetch();
  }

  function saveNormalQueue() {
    if (normalPlayback) return;
    const { current, index, position, queue, range } = state;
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
    const active = state.current && sameTrack(state.current, track) ? state.current : undefined;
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
      if (state.mode === "heartbeat" && sameTrack(state.current, saved.current)) {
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
    if (state.mode === "fm") return restoreNormalQueue();
  }

  function exitHeartbeat() {
    if (state.mode === "heartbeat") return restoreNormalQueue();
  }

  async function continueFm() {
    if (fmRefreshing) return;
    if (!fmContinuation) {
      pause();
      return;
    }
    fmRefreshing = true;
    const token = request;
    try {
      await fmContinuation();
    } catch {
      if (token === request) {
        pause();
        update({ status: "error", error: "无法加载更多私人 FM 歌曲" });
      }
    } finally {
      fmRefreshing = false;
      if (token === request && state.status !== "error") pause();
    }
  }

  function step(direction: 1 | -1, ended = false) {
    const { index, queue, repeat } = state;
    if (!queue.length) return;
    if (ended && state.pauseAfterTrack) {
      update({ pauseAfterTrack: false });
      pause();
      return;
    }
    const fm = state.mode === "fm";
    if (!fm && ended && repeat === "one" && state.current && !shouldSkip(state.current)) return select(index);
    const adjacent = index === -1 ? (direction === 1 ? 0 : queue.length - 1) : index + direction;
    const next = eligibleIndex(queue, adjacent, direction, !fm && (!ended || repeat !== "off"));
    if (next >= 0) return select(next);
    if (eligibleIndex(queue, 0, 1, false) < 0) return stopAfterFilter(queue);
    if (fm && direction === 1) return continueFm();
    if (ended) pause();
  }

  audio.addEventListener("ended", () => {
    if (state.status !== "playing" && state.status !== "paused") return;
    if (state.range && !state.pauseAfterTrack) {
      seek(state.range.start);
      void resume();
      return;
    }
    void step(1, true);
  });

  return {
    getSnapshot: () => state,
    save,
    configure(resolver: typeof resolveURL, nextPreferences: typeof preferences, prepare?: PrepareAudioURL) {
      if (resolveURL !== resolver || !nextPreferences().prefetchNext) discardPrefetch();
      resolveURL = resolver;
      preferences = nextPreferences;
      prepareURL = prepare;
      applyReplayGain(state.current);
      audio.setLatencyHint?.(preferences().audioLatencyHint ?? "interactive");
      prefetch();
    },
    shutdown() {
      save();
      request += 1;
      abort?.abort();
      discardPrefetch();
      shouldPlay = false;
      detachSource();
      audio.releaseResources?.();
      if (state.current) update({ status: "paused", equalizerActive: false, outputLatency: 0 });
    },
    setEqualizer(options: Equalizer) {
      const equalizer = normalizeEqualizer(options);
      audio.setEqualizer?.(equalizer);
      update({ equalizer, equalizerActive: audio.equalizerActive?.() ?? false });
      if (equalizer.enabled && audio.canApplyEqualizer?.() === false) {
        return select(state.index, { autoplay: shouldPlay, start: state.position, retainSession: true });
      }
    },
    getSpectrumData: () => audio.getSpectrumData?.(),
    setVolume(value: number) {
      const volume = bounded(value, 0, 1, state.volume);
      audio.volume = volume;
      update({ volume });
    },
    setMuted(muted: boolean) {
      audio.muted = muted;
      update({ muted });
    },
    setRate(value: number) {
      const rate = bounded(value, 0.25, 4, state.rate);
      audio.playbackRate = rate;
      update({ rate });
    },
    setShuffle(shuffle: boolean) {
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
        range.start >= 0 && range.start < range.end && range.end <= state.duration) update({ range });
    },
    setPauseAfterTrack(pauseAfterTrack: boolean) {
      update({ pauseAfterTrack });
      prefetch();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    play,
    playAt(index: number) {
      const track = state.queue[index];
      if (track) return index === state.index && !shouldSkip(track) ? resume() : select(index);
    },
    playFm,
    exitFm,
    playHeartbeat,
    exitHeartbeat,
    setFmContinuation(handler: typeof fmContinuation) { fmContinuation = handler; },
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
    reload() {
      discardPrefetch();
      return select(state.index, { autoplay: shouldPlay, start: state.position, retainSession: true });
    },
  };
}
