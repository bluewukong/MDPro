//! 从已渲染的正文 DOM 构建纯文本索引，并在主线程做不区分大小写匹配。
//!
//! 选择在主线程基于真实 DOM 建索引，而不是在 Worker 侧预估文本：这样匹配偏移
//! 与实际文本节点严格对应，高亮与跳转不会错位（TECH_DESIGN 6.6）。大文档限量
//! 返回前 200 条命中（PRD FR-05 / 6.9）。

export interface TextSegment {
  node: Text;
  /** 全局偏移（含） */
  start: number;
  /** 全局偏移（不含） */
  end: number;
}

export interface TextIndex {
  text: string;
  segments: TextSegment[];
  /** docId:version，用于检测索引是否过期 */
  docKey: string;
}

export interface Match {
  start: number;
  end: number;
}

/** 大文档单次最多返回的命中数（PRD FR-05 / 6.9）。 */
export const MAX_MATCHES = 200;

let activeIndex: TextIndex | null = null;

export function setActiveIndex(index: TextIndex | null) {
  activeIndex = index;
}

export function getActiveIndex(): TextIndex | null {
  return activeIndex;
}

/** 遍历 #reader 下的正文容器（.doc-chunk 或源码视图 .source-view），拼接纯文本。 */
export function buildTextIndex(docKey: string): TextIndex | null {
  const scroller = document.getElementById("reader");
  if (!scroller) return null;

  const sourceView = scroller.querySelector<HTMLElement>(".source-view");
  const hasChunks = scroller.querySelector(".doc-chunk") !== null;
  if (!sourceView && !hasChunks) return null;

  const segments: TextSegment[] = [];
  let text = "";

  const walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const el = node.parentElement;
      if (!el) return NodeFilter.FILTER_REJECT;
      const tag = el.tagName;
      if (tag === "SCRIPT" || tag === "STYLE") return NodeFilter.FILTER_REJECT;
      // 仅索引正文容器：排除 front matter 信息卡与其它非正文节点。
      const inBody = el.closest(".doc-chunk, .source-view") !== null;
      if (!inBody) return NodeFilter.FILTER_REJECT;
      // 排除代码块的复制按钮、行号槽与标题栏（折叠/语言/提示等非正文文本），
      // 否则搜“1”会命中行号、搜语言名会命中标题。
      if (el.classList.contains("code-copy")) return NodeFilter.FILTER_REJECT;
      if (el.closest(".code-gutter, .code-block__bar"))
        return NodeFilter.FILTER_REJECT;
      // Mermaid 图表内容会被异步替换为 SVG，不纳入索引，避免命中指向已分离的节点。
      if (el.closest(".mermaid-block")) return NodeFilter.FILTER_REJECT;
      // 数学公式渲染后文本节点为 KaTeX 内部结构，不纳入索引。
      if (el.closest(".math-inline, .math-block")) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let node = walker.nextNode();
  while (node) {
    const textNode = node as Text;
    const value = textNode.nodeValue ?? "";
    if (value.length > 0) {
      const start = text.length;
      text += value;
      segments.push({ node: textNode, start, end: text.length });
    }
    node = walker.nextNode();
  }

  return { text, segments, docKey };
}

/** 不区分大小写匹配，支持中英文混排；返回前 MAX_MATCHES 条及是否被截断。 */
export function findMatches(
  index: TextIndex,
  query: string,
): { matches: Match[]; truncated: boolean } {
  const needle = query.trim().toLowerCase();
  if (!needle) return { matches: [], truncated: false };

  const haystack = index.text.toLowerCase();
  const matches: Match[] = [];
  let from = 0;
  // 多字符按非重叠匹配，单字符逐位推进以找出全部出现位置。
  const step = needle.length;
  while (matches.length <= MAX_MATCHES) {
    const idx = haystack.indexOf(needle, from);
    if (idx === -1) break;
    matches.push({ start: idx, end: idx + needle.length });
    from = idx + step;
  }

  const truncated = matches.length > MAX_MATCHES;
  if (truncated) matches.pop();
  return { matches, truncated };
}

/** 二分查找包含全局偏移 offset 的文本段。 */
export function segmentAt(index: TextIndex, offset: number): TextSegment | null {
  const segs = index.segments;
  let lo = 0;
  let hi = segs.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const seg = segs[mid];
    if (offset < seg.start) hi = mid - 1;
    else if (offset >= seg.end) lo = mid + 1;
    else return seg;
  }
  return null;
}
