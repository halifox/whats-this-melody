import { describe, expect, it } from "vitest"
import { commentPageParams, compileCommentFilter, nextCommentPage, episodeTrack, readVideoSources, parseCommentType } from "./media-model"

describe("podcast playback", () => {
  it("uses the audio id for playback and the program id for comments", () => {
    expect(episodeTrack({ id: 1, name: "Episode", mainTrackId: 2, duration: 12500, dj: { nickname: "Host" } })).toMatchObject({
      id: "2", title: "Episode", duration: 12.5, artists: [{ name: "Host" }], commentId: "1", commentType: 4,
    })
  })
})

describe("comment paging", () => {
  it("keeps video ids intact and passes the last time only for chronological pages", () => {
    const next = nextCommentPage({ comments: [{ commentId: 42, time: 925 }], hasMore: true }, 1)
    expect(commentPageParams("ABCD", 5, 3, next!)).toMatchObject({ id: "ABCD", type: 5, pageNo: 2, cursor: 925 })
    expect(commentPageParams("ABCD", 5, 2, next!)).not.toHaveProperty("cursor")
    expect(nextCommentPage({ comments: [], hasMore: true }, 1)).toBeUndefined()
  })

  it("accepts all resource types and defaults invalid types to songs", () => {
    expect(["0", "1", "2", "3", "4", "5", "6", "7"].map(parseCommentType)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(parseCommentType("8")).toBe(0)
  })
})

describe("video streams", () => {
  it("supports both MV and video payloads and upgrades HTTP sources", () => {
    expect(readVideoSources({ data: { url: "http://cdn.test/mv.mp4" } })).toBe("https://cdn.test/mv.mp4")
    expect(readVideoSources({ urls: [{ url: "https://cdn.test/video.mp4" }] })).toBe("https://cdn.test/video.mp4")
    expect(readVideoSources({ data: [{}, { url: " " }], urls: [{}, { url: " http://cdn.test/fallback.mp4 " }] })).toBe("https://cdn.test/fallback.mp4")
    expect(readVideoSources({ url: "http://cdn.test/direct.mp4" })).toBe("https://cdn.test/direct.mp4")
    expect(readVideoSources({ data: [{}] })).toBeUndefined()
  })
})

describe("comment filtering", () => {
  it("handles keywords, explicit regexes, replies, and malformed patterns", () => {
    const visible = compileCommentFilter(["spoiler", "/^广告/g", "/[invalid/"])
    expect(visible({ content: "Spoiler alert" })).toBe(false)
    expect(visible({ content: "广告一" })).toBe(false)
    expect(visible({ content: "广告二" })).toBe(false)
    expect(visible({ content: "reply", beReplied: [{ content: "spoiler" }] })).toBe(false)
    expect(visible({ content: "great song" })).toBe(true)
  })
})
