import { describe, expect, it } from "vitest";
import { trackRowKeys } from "./track-row-keys";
import type { PlayerTrack } from "@/features/player/engine/player";

const track = (): PlayerTrack => ({ id: "same", title: "重复歌曲", artists: [] });

describe("playback row identity", () => {
  it("keeps each distinct duplicate instance stable when reordered", () => {
    const a = track();
    const b = track();
    const before = trackRowKeys([a, b]);
    expect(new Set(before).size).toBe(2);
    expect(trackRowKeys([b, a])).toEqual([before[1], before[0]]);
    expect(trackRowKeys([b])).toEqual([before[1]]);
  });

  it("renders the same track reference more than once without duplicate keys", () => {
    const a = track();
    const keys = trackRowKeys([a, a]);
    expect(new Set(keys).size).toBe(2);
    expect(trackRowKeys([a, a])).toEqual(keys);
  });
});
