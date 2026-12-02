import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { BrowserAudio } from "./engine/browser-audio";
import { createPlayer, type PlayerPreferences, type PlayerTrack, type PrepareAudioURL } from "./engine/player";

// eslint-disable-next-line react-refresh/only-export-components -- part of the playback controls interface
export { equalizerFrequencies } from "./engine/browser-audio";
export type { PlayerPreferences, PlayerTrack } from "./engine/player";

const Context = createContext<ReturnType<typeof createPlayer> | null>(null);

type Resolver = (track: PlayerTrack, options?: { signal?: AbortSignal }) => Promise<string>;

export function PlayerProvider({ children, resolveURL, mediaSessionEnabled = true, preferences = {}, prepareURL, resolveArtwork }: {
  children: ReactNode;
  resolveURL: Resolver;
  mediaSessionEnabled?: boolean;
  preferences?: PlayerPreferences;
  prepareURL?: PrepareAudioURL;
  resolveArtwork?: (track: PlayerTrack) => string | undefined;
}) {
  const [player] = useState(() => {
    let storage: Storage | undefined;
    try {
      storage = window.localStorage;
    } catch {
      // Browsers can restrict persistence.
    }
    return createPlayer({
      audio: new BrowserAudio(),
      resolveURL,
      storage,
      prepareURL,
      preferences: () => preferences,
    });
  });

  useEffect(() => {
    player.configure(resolveURL, () => preferences, prepareURL);
  }, [player, resolveURL, preferences, prepareURL]);

  useEffect(() => {
    if (!preferences.preventSleep || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | undefined;
    let shouldHold = false;
    let pending = false;
    let disposed = false;

    async function sync(visibilityChanged = false) {
      const wasHolding = shouldHold;
      shouldHold = !disposed && document.visibilityState === "visible" && player.getSnapshot().status === "playing";
      if (!shouldHold) {
        if (lock && !lock.released) void lock.release().catch(() => {});
        lock = undefined;
        return;
      }
      if (pending || (lock && !lock.released) || (wasHolding && !visibilityChanged)) return;
      pending = true;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (shouldHold) lock = next;
        else await next.release();
      } catch {
        // Power settings and browser policy may block a screen wake lock.
      } finally {
        pending = false;
      }
    }

    const unsubscribe = player.subscribe(() => { void sync(); });
    const onVisibilityChange = () => { void sync(true); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    void sync();
    return () => {
      disposed = true;
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void sync();
    };
  }, [player, preferences.preventSleep]);

  useEffect(() => {
    window.addEventListener("pagehide", player.save);
    return () => {
      window.removeEventListener("pagehide", player.save);
      player.shutdown();
    };
  }, [player]);

  useEffect(() => {
    if (!mediaSessionEnabled || !navigator.mediaSession) return;

    const session = navigator.mediaSession;
    const actions: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => { void player.resume(); }],
      ["pause", player.pause],
      ["stop", player.pause],
      ["nexttrack", () => { void player.next(); }],
      ["previoustrack", () => { void player.previous(); }],
      ["seekto", ({ seekTime }) => { if (seekTime !== undefined) player.seek(seekTime); }],
      ["seekbackward", ({ seekOffset = 10 }) => player.seek(player.getSnapshot().position - seekOffset)],
      ["seekforward", ({ seekOffset = 10 }) => player.seek(player.getSnapshot().position + seekOffset)],
    ];

    for (const [action, handler] of actions) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Supported Media Session actions vary by browser and platform.
      }
    }

    let previousTrack: PlayerTrack | undefined;
    function sync() {
      const { current, status, position, duration, rate } = player.getSnapshot();
      if (previousTrack !== current) {
        previousTrack = current;
        if (typeof MediaMetadata !== "undefined") {
          const cover = current?.cover ?? (current ? resolveArtwork?.(current) : undefined);
          session.metadata = current ? new MediaMetadata({
            title: current.title,
            artist: current.artists.map(({ name }) => name).join(" / "),
            album: current.album?.name,
            artwork: cover ? [{ src: cover }] : [],
          }) : null;
        }
      }
      session.playbackState = current ? (status === "playing" ? "playing" : "paused") : "none";
      if (duration > 0 && Number.isFinite(duration)) {
        session.setPositionState?.({ duration, position: Math.min(position, duration), playbackRate: rate });
      } else {
        session.setPositionState?.();
      }
    }

    sync();
    const unsubscribe = player.subscribe(sync);
    return () => {
      unsubscribe();
      for (const [action] of actions) {
        try {
          session.setActionHandler(action, null);
        } catch {
          // The action was unavailable in this browser.
        }
      }
      session.metadata = null;
      session.playbackState = "none";
      session.setPositionState?.();
    };
  }, [mediaSessionEnabled, player, resolveArtwork]);

  return <Context.Provider value={player}>{children}</Context.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- keep the provider and its public hook at one import path
export function usePlayer() {
  const player = useContext(Context);
  if (!player) throw new Error("usePlayer requires PlayerProvider");
  const state = useSyncExternalStore(player.subscribe, player.getSnapshot, player.getSnapshot);
  return { ...player, ...state };
}
