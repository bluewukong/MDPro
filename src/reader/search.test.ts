import { describe, expect, it } from "vitest";
import {
  MAX_MATCHES,
  findMatches,
  segmentAt,
  type TextIndex,
} from "./search";

function makeIndex(text: string): TextIndex {
  return { text, segments: [], docKey: "doc:1" };
}

describe("findMatches", () => {
  it("不区分大小写返回全部匹配位置", () => {
    const { matches, truncated } = findMatches(
      makeIndex("Hello hello HELLO"),
      "hello",
    );
    expect(matches).toEqual([
      { start: 0, end: 5 },
      { start: 6, end: 11 },
      { start: 12, end: 17 },
    ]);
    expect(truncated).toBe(false);
  });

  it("空查询返回空结果", () => {
    expect(findMatches(makeIndex("abc"), "   ")).toEqual({
      matches: [],
      truncated: false,
    });
  });

  it("超过上限时截断并标记 truncated", () => {
    const { matches, truncated } = findMatches(
      makeIndex("a".repeat(MAX_MATCHES + 50)),
      "a",
    );
    expect(matches).toHaveLength(MAX_MATCHES);
    expect(truncated).toBe(true);
    expect(matches[0].start).toBe(0);
    expect(matches[MAX_MATCHES - 1].start).toBe(MAX_MATCHES - 1);
  });
});

describe("segmentAt", () => {
  it("按全局偏移二分定位文本段", () => {
    const fakeNode = null as unknown as Text;
    const index: TextIndex = {
      text: "abcdef",
      docKey: "doc:1",
      segments: [
        { node: fakeNode, start: 0, end: 3 },
        { node: fakeNode, start: 3, end: 6 },
      ],
    };
    expect(segmentAt(index, 0)?.start).toBe(0);
    expect(segmentAt(index, 2)?.start).toBe(0);
    expect(segmentAt(index, 3)?.start).toBe(3);
    expect(segmentAt(index, 5)?.start).toBe(3);
    expect(segmentAt(index, 6)).toBeNull();
    expect(segmentAt(index, -1)).toBeNull();
  });
});
