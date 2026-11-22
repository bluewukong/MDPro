//! 搜索高亮：优先使用 CSS Custom Highlight API（不修改 DOM，切换主题不重建），
//! 命中项分 `search`（全部）与 `search-current`（当前）两组（TECH_DESIGN 6.6）。
//!
//! WebView2 基于 Chromium，支持 Highlight API；运行时不支持时退化为无高亮，
//! 但搜索计数与跳转仍可用（通过 Range.getBoundingClientRect 滚动）。

import { segmentAt, type Match, type TextIndex } from "./search";

interface HighlightCtor {
  new (...ranges: Range[]): HighlightLike;
}
interface HighlightLike {
  add(range: Range): void;
}

function highlightApiAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (window as unknown as { Highlight?: HighlightCtor }).Highlight !==
      "undefined" &&
    typeof CSS !== "undefined" &&
    "highlights" in CSS
  );
}

const SUPPORTS_HIGHLIGHT = highlightApiAvailable();

function rangeFor(index: TextIndex, match: Match): Range | null {
  const startSeg = segmentAt(index, match.start);
  const endSeg = segmentAt(index, match.end - 1);
  if (!startSeg || !endSeg) return null;
  const range = document.createRange();
  try {
    range.setStart(startSeg.node, match.start - startSeg.start);
    range.setEnd(endSeg.node, match.end - endSeg.start);
  } catch {
    return null;
  }
  return range;
}

export function clearHighlights() {
  if (SUPPORTS_HIGHLIGHT) {
    const highlights = (CSS as unknown as { highlights: Map<string, HighlightLike> })
      .highlights;
    highlights.delete("search");
    highlights.delete("search-current");
  }
}

/** 重建全部高亮；currentIndex 越界时只渲染 search 组。 */
export function applyHighlights(
  index: TextIndex,
  matches: Match[],
  currentIndex: number,
) {
  clearHighlights();
  if (!SUPPORTS_HIGHLIGHT || matches.length === 0) return;

  const ranges: Range[] = [];
  for (const match of matches) {
    const range = rangeFor(index, match);
    if (range) ranges.push(range);
  }
  if (ranges.length === 0) return;

  const HighlightCtor = (window as unknown as { Highlight: HighlightCtor })
    .Highlight;
  const highlights = (CSS as unknown as { highlights: Map<string, HighlightLike> })
    .highlights;

  highlights.set("search", new HighlightCtor(...ranges));

  if (currentIndex >= 0 && currentIndex < ranges.length) {
    highlights.set("search-current", new HighlightCtor(ranges[currentIndex]));
  } else {
    highlights.delete("search-current");
  }
}

/** 把指定命中滚动到阅读器视口中部；不影响命中计数之外的状态。 */
export function scrollMatchIntoView(index: TextIndex, match: Match) {
  const range = rangeFor(index, match);
  if (!range) return;
  const scroller = document.getElementById("reader");
  if (!scroller) return;

  const rect = range.getBoundingClientRect();
  // 高亮范围可能跨多个文本节点，取首/尾 rect 的并集更稳。
  const scrollerRect = scroller.getBoundingClientRect();
  const delta =
    rect.top - scrollerRect.top - (scrollerRect.height - rect.height) / 2;
  scroller.scrollBy({ top: delta, behavior: "smooth" });
}
