import { expect, test, vi } from "vitest";

import * as ffmpegAudio from "./ffmpeg-audio";
import { createPlayer, type PlayerTrack } from "./player";

const first = { id: "1", title: "First", artists: [], duration: 120 } satisfies PlayerTrack;
const second = { id: "2", title: "Second", artists: [], duration: 140 } satisfies PlayerTrack;

class BrowserAudio extends EventTarget {
  src = "";
  currentTime = 0;
  duration = Number.NaN;
  volume = 1;
  muted = false;
  playbackRate = 1;
  paused = true;
  error: MediaError | null = null;

  async play() {
    this.paused = false;
    this.dispatchEvent(new Event("playing"));
  }

  pause() {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }

  load() {
    this.currentTime = 0;
  }

  removeAttribute(name: string) {
    if (name === "src") this.src = "";
  }
}

function setup(resolveURL: (track: PlayerTrack) => Promise<string> = async (track) =>
  `https://example.test/${track.id}.mp3`) {
  const audio = new BrowserAudio();
  const player = createPlayer({ audio, resolveURL });
  return { player, audio };
}

test("selecting a song from a list starts the selected song without losing the queue", async () => {
  const { player, audio } = setup();

  await player.play(second, [first, second]);

  expect(audio.src).toBe("https://example.test/2.mp3");
  expect(player.getSnapshot().status).toBe("playing");
  expect(player.getSnapshot().current).toBe(second);
  expect(player.getSnapshot().queue).toEqual([first, second]);
});

test("the end of a track advances through the queue and stops after the last track", async () => {
  const { player, audio } = setup();
  await player.play(first, [first, second]);

  audio.dispatchEvent(new Event("ended"));
  await Promise.resolve();
  await Promise.resolve();
  expect(player.getSnapshot().current).toBe(second);
  expect(player.getSnapshot().status).toBe("playing");

  audio.dispatchEvent(new Event("ended"));
  expect(player.getSnapshot().current).toBe(second);
  expect(player.getSnapshot().status).toBe("paused");
});

test("a slower earlier request cannot replace the track chosen after it", async () => {
  let finishFirst: (url: string) => void = () => {};
  const { player, audio } = setup((track) => track === first
    ? new Promise((resolve) => { finishFirst = resolve; })
    : Promise.resolve("https://example.test/new.mp3"));
  const pending = player.play(first);
  await player.play(second);
  finishFirst("https://example.test/stale.mp3");
  await pending;

  expect(audio.src).toBe("https://example.test/new.mp3");
  expect(player.getSnapshot().current).toBe(second);
});

test("switching the audio engine aborts an in-flight decode and ignores its result", async () => {
  const supports = vi.spyOn(ffmpegAudio, "supportsFFmpegAudio").mockReturnValue(true);
  let finishDecode: (blob: Blob) => void = () => {};
  const decode = vi.spyOn(ffmpegAudio, "decodeFFmpegAudio").mockImplementation(() =>
    new Promise((resolve) => { finishDecode = resolve; }),
  );
  try {
    const audio = new BrowserAudio();
    const resolveURL = () => Promise.resolve("https://example.test/first.mp3");
    const player = createPlayer({ audio, resolveURL, preferences: () => ({ audioEngine: "ffmpeg" }) });
    const pending = player.play({ ...first, url: "https://example.test/first.mp3" });
    expect(decode).toHaveBeenCalledOnce();
    const signal = decode.mock.calls[0][1];

    player.configure(resolveURL, () => ({ audioEngine: "browser" }));
    finishDecode(new Blob(["stale decoded media"]));
    await pending;

    expect(signal.aborted).toBe(true);
    expect(audio.src).toBe("https://example.test/first.mp3");
    expect(player.getSnapshot()).toMatchObject({ status: "playing", activeAudioEngine: "browser", playbackId: 1 });
  } finally {
    decode.mockRestore();
    supports.mockRestore();
  }
});

test.each([true, false])("enabling live analysis reuses the decoded source and stays in the same session (playing: %s)", async (playing) => {
  const supports = vi.spyOn(ffmpegAudio, "supportsFFmpegAudio").mockReturnValue(true);
  const decode = vi.spyOn(ffmpegAudio, "decodeFFmpegAudio").mockResolvedValue(new Blob(["decoded WAV"]));
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL() { return "blob:decoded"; }
  });
  try {
    class AnalysisAudio extends BrowserAudio {
      setAnalysisEnabled(enabled: boolean) { return enabled && !!this.src; }
    }
    const audio = new AnalysisAudio();
    const resolveURL = vi.fn(async () => "https://example.test/first.mp3");
    const player = createPlayer({ audio, resolveURL, preferences: () => ({ audioEngine: "ffmpeg" }) });
    await player.play(first);
    player.seek(37);
    if (!playing) player.pause();
    const play = vi.spyOn(audio, "play");

    player.configure(resolveURL, () => ({ audioEngine: "ffmpeg", audioAnalysisEnabled: true }));
    await Promise.resolve();

    expect(audio.src).toBe("blob:decoded");
    expect(audio.currentTime).toBe(37);
    expect(audio.paused).toBe(!playing);
    expect(play).toHaveBeenCalledTimes(playing ? 1 : 0);
    expect(decode).toHaveBeenCalledOnce();
    expect(resolveURL).toHaveBeenCalledOnce();
    expect(player.getSnapshot()).toMatchObject({ playbackId: 1, position: 37, activeAudioEngine: "ffmpeg" });
  } finally {
    vi.unstubAllGlobals();
    decode.mockRestore();
    supports.mockRestore();
  }
});

test("an unsupported decoded source falls back to the native URL without attempting another decode", async () => {
  const supports = vi.spyOn(ffmpegAudio, "supportsFFmpegAudio").mockReturnValue(true);
  const decode = vi.spyOn(ffmpegAudio, "decodeFFmpegAudio").mockResolvedValue(new Blob(["decoded WAV"]));
  const revoke = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL() { return "blob:decoded"; }
    static revokeObjectURL = revoke;
  });
  try {
    const audio = new BrowserAudio();
    const resolveURL = vi.fn(async () => "https://example.test/first.mp3");
    const player = createPlayer({ audio, resolveURL, preferences: () => ({ audioEngine: "ffmpeg" }) });
    await player.play(first);
    player.seek(28);
    audio.error = { code: 4 } as MediaError;
    audio.dispatchEvent(new Event("error"));

    await vi.waitFor(() => expect(player.getSnapshot()).toMatchObject({
      status: "playing", activeAudioEngine: "fallback", playbackId: 1, position: 28,
    }));
    expect(audio.src).toBe("https://example.test/first.mp3");
    expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:decoded");

    audio.error = { code: 2 } as MediaError;
    audio.dispatchEvent(new Event("error"));
    expect(player.getSnapshot().status).toBe("error");
    expect(decode).toHaveBeenCalledOnce();
    expect(resolveURL).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    decode.mockRestore();
    supports.mockRestore();
  }
});

test("the listener can pause, seek, and resume from the new position", async () => {
  const { player, audio } = setup();
  await player.play(first);
  await player.toggle();
  expect(player.getSnapshot().status).toBe("paused");
  player.seek(45);
  await player.toggle();

  expect(audio.currentTime).toBe(45);
  expect(player.getSnapshot().position).toBe(45);
  expect(player.getSnapshot().status).toBe("playing");
});

test("playing next starts the inserted track and records the listening history", async () => {
  const { player } = setup();
  const priority = { id: "3", title: "Priority", artists: [] };
  await player.play(first, [first, second]);
  player.playNext(priority);
  await player.next();

  expect(player.getSnapshot().current).toBe(priority);
  expect(player.getSnapshot().history).toEqual([priority, first]);
});

test("removing a queued song and reordering the others preserves the active track", async () => {
  const { player } = setup();
  const third = { id: "3", title: "Third", artists: [] };
  player.enqueue([first, second, third]);
  await player.playAt(1);
  player.move(1, 2);
  player.removeAt(0);
  expect(player.getSnapshot().current).toBe(second);
  expect(player.getSnapshot().index).toBe(1);
  expect(player.getSnapshot().queue).toEqual([third, second]);
});

test("one-track repeat applies to natural endings, while skipping still advances", async () => {
  const { player, audio } = setup();
  await player.play(first, [first, second]);
  player.setRepeat("one");
  audio.dispatchEvent(new Event("ended"));
  await Promise.resolve();
  expect(player.getSnapshot().current).toBe(first);
  await player.next();
  expect(player.getSnapshot().current).toBe(second);
});

test("reopening the player restores the same track and position without auto-playing", async () => {
  const records = new Map<string, string>();
  const storage = {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
  };
  const resolveURL = async () => "https://example.test/audio.mp3";
  const player = createPlayer({ audio: new BrowserAudio(), resolveURL, storage });
  await player.play(second, [first, second]);
  player.seek(37);
  player.setVolume(0.35);
  player.save();

  const audio = new BrowserAudio();
  const reopened = createPlayer({ audio, resolveURL, storage });
  expect(reopened.getSnapshot().status).toBe("paused");
  expect(reopened.getSnapshot().current?.id).toBe(second.id);
  expect(reopened.getSnapshot().volume).toBe(0.35);
  expect(audio.src).toBe("");
  await reopened.resume();
  expect(audio.currentTime).toBe(37);
});

test("shuffle visits every queued song once and respects play-next priority", async () => {
  const { player } = setup();
  const third = { id: "3", title: "Third", artists: [] };
  await player.play(first, [first, second]);
  player.setShuffle(true);
  player.playNext(third);
  await player.next();
  expect(player.getSnapshot().current).toBe(third);
  await player.next();
  expect(player.getSnapshot().current).toBe(second);
});

test("shuffle can choose a non-adjacent track and previous retraces that choice", async () => {
  const { player } = setup();
  const third = { id: "3", title: "Third", artists: [] };
  const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
  try {
    await player.play(first, [first, second, third]);
    player.setShuffle(true);
    await player.next();
    expect(player.getSnapshot().current).toBe(third);
    await player.previous();
    expect(player.getSnapshot().current).toBe(first);
  } finally {
    random.mockRestore();
  }
});

test("an unavailable track is skipped and playback continues at the next playable entry", async () => {
  const { player, audio } = setup(async (track) => {
    if (track === first) throw new Error("Unavailable");
    return "https://example.test/2.mp3";
  });
  await player.play(first, [first, second]);

  expect(player.getSnapshot().current).toBe(second);
  expect(player.getSnapshot().status).toBe("playing");
  expect(audio.src).toBe("https://example.test/2.mp3");
});

test("personal FM can refill its queue and restore the normal track and position on exit", async () => {
  const { player, audio } = setup();
  const radio = { ...first, id: "fm-1" };
  const refill = { ...second, id: "fm-2" };
  await player.play(second, [first, second]);
  player.seek(41);
  await player.playFm(radio, [radio]);
  expect(player.getSnapshot().mode).toBe("fm");
  player.setFmContinuation(() => player.playFm(refill, [refill]));
  await player.next();
  expect(player.getSnapshot().current).toBe(refill);
  await player.exitFm();

  expect(player.getSnapshot().mode).toBe("normal");
  expect(player.getSnapshot().queue).toEqual([first, second]);
  expect(player.getSnapshot().current).toBe(second);
  expect(audio.currentTime).toBe(41);
});

test("next-track prefetch reuses the ready URL, while reload asks for a fresh one", async () => {
  const audio = new BrowserAudio();
  const resolveURL = vi.fn(async (track: PlayerTrack) => `https://example.test/${track.id}.mp3`);
  const player = createPlayer({ audio, resolveURL, preferences: () => ({ prefetchNext: true }) });
  await player.play(first, [first, second]);
  expect(resolveURL.mock.calls.map(([track]) => track.id)).toEqual(["1", "2"]);
  await player.next();
  expect(resolveURL).toHaveBeenCalledTimes(2);
  await player.reload();
  expect(resolveURL.mock.calls.map(([track]) => track.id)).toEqual(["1", "2", "2"]);
});

test("pause-after-track consumes the timer on the natural end, before repeat-one", async () => {
  const { player, audio } = setup();
  await player.play(first, [first, second]);
  player.setRepeat("one");
  player.setPauseAfterTrack(true);
  audio.dispatchEvent(new Event("ended"));
  expect(player.getSnapshot().status).toBe("paused");
  expect(player.getSnapshot().pauseAfterTrack).toBe(false);
  expect(player.getSnapshot().current).toBe(first);
});

test("an active A–B loop seeks back to A when the playhead reaches B", async () => {
  const { player, audio } = setup();
  await player.play(first);
  player.setRange({ start: 20, end: 30 });
  audio.currentTime = 30;
  audio.dispatchEvent(new Event("timeupdate"));
  expect(audio.currentTime).toBe(20);
  expect(player.getSnapshot().position).toBe(20);
});

test("a browser autoplay restriction leaves a loaded track paused and available to retry", async () => {
  const { player, audio } = setup();
  vi.spyOn(audio, "play").mockRejectedValueOnce(new DOMException("Blocked", "NotAllowedError"));
  await player.play(first);
  expect(player.getSnapshot().status).toBe("paused");
  await player.resume();
  expect(player.getSnapshot().status).toBe("playing");
  expect(audio.src).toBe("https://example.test/1.mp3");
});

test("pausing during browser buffering allows a later resume", async () => {
  const { player, audio } = setup();
  let finishPlay: () => void = () => {};
  vi.spyOn(audio, "play").mockImplementationOnce(() =>
    new Promise((resolve) => { finishPlay = resolve; }));
  const starting = player.play(first);
  await Promise.resolve();
  expect(audio.src).not.toBe("");
  player.pause();
  expect(player.getSnapshot().status).toBe("paused");
  finishPlay();
  await starting;
  await player.resume();
  expect(player.getSnapshot().status).toBe("playing");
});

test("shuffle displays the next order and restores the updated original playlist on disable", async () => {
  const { player } = setup();
  const third = { id: "3", title: "Third", artists: [] };
  const fourth = { id: "4", title: "Fourth", artists: [] };
  const added = { id: "5", title: "Added", artists: [] };
  const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
  try {
    await player.play(first, [first, second, third, fourth]);
    player.setShuffle(true);
    expect(player.getSnapshot().queue).toEqual([first, fourth, second, third]);
    player.move(3, 1);
    expect(player.getSnapshot().queue).toEqual([first, third, fourth, second]);
    player.removeAt(2);
    player.enqueue(added);
    await player.next();
    expect(player.getSnapshot().current).toBe(third);
    player.setShuffle(false);
    expect(player.getSnapshot().queue).toEqual([first, second, third, added]);
    expect(player.getSnapshot().index).toBe(2);
    expect(player.getSnapshot().current).toBe(third);
  } finally {
    random.mockRestore();
  }
});

test("entering and leaving heartbeat mode with the same song preserves ongoing playback", async () => {
  const { player, audio } = setup();
  const recommendation = { id: "recommended", title: "Recommendation", artists: [] };
  await player.play(first, [first, second]);
  player.seek(29);
  const nativePlay = vi.spyOn(audio, "play");
  await player.playHeartbeat(first, [recommendation]);
  expect(player.getSnapshot().mode).toBe("heartbeat");
  expect(player.getSnapshot().queue).toEqual([first, recommendation]);
  expect(audio.currentTime).toBe(29);
  expect(nativePlay).not.toHaveBeenCalled();
  await player.exitHeartbeat();
  expect(player.getSnapshot().mode).toBe("normal");
  expect(player.getSnapshot().queue).toEqual([first, second]);
  expect(audio.currentTime).toBe(29);
});

test("reordering the shuffled queue prefetches the new next track", async () => {
  const audio = new BrowserAudio();
  const third = { id: "3", title: "Third", artists: [] };
  const resolveURL = vi.fn(async (track: PlayerTrack) => `https://example.test/${track.id}.mp3`);
  const player = createPlayer({ audio, resolveURL, preferences: () => ({ prefetchNext: true }) });
  const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
  try {
    await player.play(first, [first, second, third]);
    player.setShuffle(true);
    await Promise.resolve();
    expect(resolveURL.mock.calls.map(([track]) => track.id)).toEqual(["1", "2", "3"]);
    await player.next();
    expect(player.getSnapshot().current).toBe(third);
    expect(audio.src).toBe("https://example.test/3.mp3");
    expect(resolveURL.mock.calls.map(([track]) => track.id)).toEqual(["1", "2", "3", "2"]);
  } finally {
    random.mockRestore();
  }
});

test("a shuffle session restores the same visible order and original list after reopening", async () => {
  const records = new Map<string, string>();
  const storage = {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
  };
  const third = { id: "3", title: "Third", artists: [] };
  const resolveURL = async () => "https://example.test/audio.mp3";
  const player = createPlayer({ audio: new BrowserAudio(), resolveURL, storage });
  await player.play(second, [first, second, third]);
  player.setShuffle(true);
  const shuffled = player.getSnapshot().queue.map((track) => track.id);
  const reopened = createPlayer({ audio: new BrowserAudio(), resolveURL, storage });
  expect(reopened.getSnapshot().queue.map((track) => track.id)).toEqual(shuffled);
  expect(reopened.getSnapshot().current?.id).toBe(second.id);
  reopened.setShuffle(false);
  expect(reopened.getSnapshot().queue.map((track) => track.id)).toEqual(["1", "2", "3"]);
  expect(reopened.getSnapshot().index).toBe(1);
});

test("heartbeat leaves a paused song paused when entering and exiting the mode", async () => {
  const { player } = setup();
  await player.play(second, [first, second]);
  player.pause();
  player.seek(44);
  await player.playHeartbeat(second, [first]);
  expect(player.getSnapshot().status).toBe("paused");
  await player.exitHeartbeat();
  expect(player.getSnapshot().status).toBe("paused");
  expect(player.getSnapshot().position).toBe(44);
});

test("removing a streaming server's tracks advances once and preserves unrelated queue entries", async () => {
  const { player, audio } = setup();
  const removed = { ...first, id: "server-a:1", source: "streaming" };
  const removedNext = { ...first, id: "server-a:2", source: "streaming" };
  const otherServer = { ...second, id: "server-b:1", source: "streaming" };
  await player.play(removed, [first, removed, removedNext, otherServer, second]);
  const nativePlay = vi.spyOn(audio, "play");
  await player.removeTracks((track) => track.id.startsWith("server-a:"));

  expect(player.getSnapshot().queue).toEqual([first, otherServer, second]);
  expect(player.getSnapshot().current).toBe(otherServer);
  expect(player.getSnapshot().index).toBe(1);
  expect(nativePlay).toHaveBeenCalledTimes(1);
});

test("listening sessions survive reloads, while seeking and advancing are distinguishable", async () => {
  const { player } = setup();
  await player.play(first, [first, second]);
  const started = player.getSnapshot();
  player.seek(27);
  const sought = player.getSnapshot();
  expect(sought.playbackId).toBe(started.playbackId);
  expect(sought.seekRevision).toBeGreaterThan(started.seekRevision);

  await player.reload();
  expect(player.getSnapshot().playbackId).toBe(started.playbackId);
  expect(player.getSnapshot().seekRevision).toBe(sought.seekRevision);
  await player.next();
  expect(player.getSnapshot().playbackId).toBeGreaterThan(started.playbackId);
});

test("the optional DJ filter skips titles and aliases on selection and navigation", async () => {
  const { player, audio } = setup();
  const flaggedTitle = { ...first, id: "dj", title: "Slow dJ mix" };
  const flaggedAlias = { ...first, id: "alias", aliases: ["抖音版"] };
  player.configure(async (track) => `https://example.test/${track.id}.mp3`,
    () => ({ skipDjTracks: true }));
  await player.play(flaggedTitle, [flaggedTitle, first, flaggedAlias, second]);
  expect(player.getSnapshot().current).toBe(first);
  await player.next();
  expect(player.getSnapshot().current).toBe(second);
  await player.previous();
  expect(player.getSnapshot().current).toBe(first);
  expect(audio.src).toBe("https://example.test/1.mp3");
});

test("turning on DJ filtering leaves the current song alone until navigation and stops on an excluded queue", async () => {
  const audio = new BrowserAudio();
  const resolveURL = vi.fn(async (track: PlayerTrack) => `https://example.test/${track.id}.mp3`);
  let skipDjTracks = false;
  const player = createPlayer({ audio, resolveURL, preferences: () => ({ skipDjTracks }) });
  const flagged = { ...first, title: "车载版" };
  const flaggedNext = { ...second, aliases: ["慢摇"] };
  await player.play(flagged, [flagged, flaggedNext]);
  skipDjTracks = true;
  player.configure(resolveURL, () => ({ skipDjTracks }));
  expect(player.getSnapshot().status).toBe("playing");
  expect(audio.src).toBe("https://example.test/1.mp3");
  await player.next();
  expect(player.getSnapshot().status).toBe("error");
  expect(player.getSnapshot().queue).toEqual([flagged, flaggedNext]);
  expect(audio.src).toBe("");
  expect(resolveURL).toHaveBeenCalledTimes(1);
});

test("every time update changes the snapshot while playback storage writes at five-second intervals", async () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(1000);
  try {
    const audio = new BrowserAudio();
    const storage = { getItem: () => null, setItem: vi.fn<(key: string, value: string) => void>() };
    const player = createPlayer({ audio, resolveURL: async () => "https://example.test/audio.mp3", storage });
    await player.play(first);
    storage.setItem.mockClear();

    const listener = vi.fn();
    const unsubscribe = player.subscribe(listener);
    audio.currentTime = 4;
    now.mockReturnValue(5999);
    audio.dispatchEvent(new Event("timeupdate"));

    expect(player.getSnapshot().position).toBe(4);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(storage.setItem).not.toHaveBeenCalled();

    audio.currentTime = 5;
    now.mockReturnValue(6000);
    audio.dispatchEvent(new Event("timeupdate"));

    expect(listener).toHaveBeenCalledTimes(2);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    const [key, value] = storage.setItem.mock.calls[0];
    expect(key).toBe("music.playback.v1");
    expect(JSON.parse(value)).toMatchObject({ position: 5, queue: [first] });
    unsubscribe();
  } finally {
    now.mockRestore();
  }
});
