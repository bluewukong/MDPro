import { useEffect, useRef } from "react";
import { applyHighlights, clearHighlights } from "../reader/highlight";
import { getStoredPosition, trackPosition } from "../reader/position";
import {
  buildTextIndex,
  getActiveIndex,
  setActiveIndex,
} from "../reader/search";
import type { ReadingPosition } from "../shared/ipc";
import type { Heading } from "../shared/worker-protocol";
import { useDocumentStore } from "../stores/document";
import { useSearchStore } from "../stores/search";
import { useSettingsStore } from "../stores/settings";
import { useUiStore } from "../stores/ui";
import { DocumentChunk } from "./DocumentChunk";
import { FrontMatterCard } from "./FrontMatterCard";

function currentPosition(
  scroller: HTMLElement,
  headings: Heading[],
): { anchorId: string | null; offset: number; percent: number } {
  const viewportTop = scroller.getBoundingClientRect().top;
  let anchor: Heading | null = null;

  for (const heading of headings) {
    const element = document.getElementById(heading.id);
    if (!element) continue;
    if (element.getBoundingClientRect().top - viewportTop <= 8) anchor = heading;
    else break;
  }

  const scrollable = scroller.scrollHeight - scroller.clientHeight;
  const percent = scrollable > 0 ? scroller.scrollTop / scrollable : 0;

  let offset = scroller.scrollTop;
  if (anchor) {
    const element = document.getElementById(anchor.id);
    if (element) {
      offset = element.getBoundingClientRect().top - viewportTop;
    }
  }

  return { anchorId: anchor?.id ?? null, offset, percent };
}

export function Reader() {
  const doc = useDocumentStore((state) => state.doc);
  const chunks = useDocumentStore((state) => state.chunks);
  const headings = useDocumentStore((state) => state.headings);
  const frontMatter = useDocumentStore((state) => state.frontMatter);
  const sourceFallback = useDocumentStore((state) => state.sourceFallback);
  const parsing = useDocumentStore((state) => state.parsing);
  const searchMatches = useSearchStore((state) => state.matches);
  const searchCurrent = useSearchStore((state) => state.currentIndex);
  const scrollerRef = useRef<HTMLElement>(null);
  // 打开文档时先快照目标位置，恢复期间不会被新的滚动记录覆盖。
  const targetRef = useRef<ReadingPosition | null>(null);
  const restoringRef = useRef(false);
  const restoredKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!doc) {
      targetRef.current = null;
      restoringRef.current = false;
      restoredKeyRef.current = null;
      return;
    }
    // 文档内链接携带的锚点优先于阅读位置恢复（如 xxx.md#section）。
    const pendingAnchor = useUiStore.getState().pendingAnchor;
    if (pendingAnchor) {
      useUiStore.getState().setPendingAnchor(null);
      targetRef.current = {
        anchorId: pendingAnchor,
        offset: 0,
        percent: 0,
        updatedAt: Date.now(),
      };
      restoringRef.current = true;
      restoredKeyRef.current = null;
      return;
    }
    const target =
      !doc.sample && useSettingsStore.getState().settings.restorePosition
        ? getStoredPosition(doc.path)
        : null;
    targetRef.current = target;
    restoringRef.current = target !== null;
    restoredKeyRef.current = null;
  }, [doc?.id, doc?.version]);

  // 内容渲染完成后恢复阅读位置；分块与图片会让布局继续收敛，因此反复校正
  // 直到目标锚点出现、或正文高度稳定（PRD FR-06）。
  useEffect(() => {
    if (!doc || parsing) return;
    const scroller = scrollerRef.current;
    const target = targetRef.current;
    const key = `${doc.id}:${doc.version}`;
    if (!scroller || !target || restoredKeyRef.current === key) {
      restoringRef.current = false;
      return;
    }
    restoredKeyRef.current = key;

    let cancelled = false;
    let timer = 0;
    let attempts = 0;
    let lastHeight = -1;
    let anchorApplied = false;

    const applyAnchor = (anchor: HTMLElement) => {
      const delta =
        anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      scroller.scrollTo({
        top: scroller.scrollTop + delta - target.offset,
        behavior: "instant",
      });
    };

    const finish = (delay: number) => {
      timer = window.setTimeout(() => {
        restoringRef.current = false;
      }, delay);
    };

    const tick = () => {
      if (cancelled) return;

      const anchor = target.anchorId
        ? document.getElementById(target.anchorId)
        : null;

      if (anchor) {
        applyAnchor(anchor);
        if (!anchorApplied) {
          // 首轮之后再校正一次，覆盖字体与图片带来的高度变化。
          anchorApplied = true;
          attempts = 0;
          timer = window.setTimeout(tick, 200);
          return;
        }
        finish(100);
        return;
      }

      // 锚点所在内容尚未渲染时，等待正文高度稳定后再按百分比回退。
      if (target.percent > 0) {
        const height = scroller.scrollHeight;
        if (height > scroller.clientHeight && height === lastHeight) {
          scroller.scrollTo({
            top: target.percent * (height - scroller.clientHeight),
            behavior: "instant",
          });
          finish(100);
          return;
        }
        lastHeight = height;
      }

      attempts += 1;
      if (attempts > 20) {
        restoringRef.current = false;
        return;
      }
      timer = window.setTimeout(tick, 80);
    };

    timer = window.setTimeout(tick, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [doc?.id, doc?.version, parsing]);

  // 滚动时持续记录位置，去抖后落盘（PRD 7.5）。
  // 打开文档时不主动记录，且恢复期间不记录，避免覆盖恢复目标。
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !doc) return;
    if (doc.sample) return; // 示例文档不记录阅读位置，避免污染 positions.json

    let raf = 0;
    const update = () => {
      raf = 0;
      if (restoringRef.current) return;
      const position = currentPosition(scroller, headings);
      trackPosition(doc.path, { ...position, updatedAt: Date.now() });
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [doc?.id, doc?.version, headings]);

  // 正文渲染完成后构建纯文本索引；文档/版本变化先清空旧索引与高亮，
  // 避免命中指向已分离的 DOM 节点（TECH_DESIGN 6.6）。
  useEffect(() => {
    clearHighlights();
    setActiveIndex(null);
    if (!doc || parsing) return;

    const key = `${doc.id}:${doc.version}`;
    const index = buildTextIndex(key);
    if (index) {
      setActiveIndex(index);
      // 搜索条打开时用当前查询词重新计算命中（PRD FR-05）。
      useSearchStore.getState().recompute();
    }
    return () => {
      clearHighlights();
      setActiveIndex(null);
    };
  }, [doc?.id, doc?.version, parsing, chunks.length, sourceFallback]);

  // 命中或当前项变化时刷新高亮。
  useEffect(() => {
    const index = getActiveIndex();
    if (!index || searchMatches.length === 0) {
      clearHighlights();
      return;
    }
    applyHighlights(index, searchMatches, searchCurrent);
  }, [searchMatches, searchCurrent]);

  if (!doc) return null;

  return (
    <main className="reader" id="reader" ref={scrollerRef}>
      <article className="markdown-body">
        {frontMatter && <FrontMatterCard meta={frontMatter} />}

        {sourceFallback ? (
          <pre className="source-view">{doc.content}</pre>
        ) : (
          chunks.map((html, index) => (
            <DocumentChunk
              key={`${doc.id}-${index}`}
              html={html}
              docDir={doc.dir}
            />
          ))
        )}

        {!sourceFallback && chunks.length === 0 && parsing && (
          <p className="reader__hint">正在渲染…</p>
        )}
      </article>
    </main>
  );
}
