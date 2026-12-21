/// <reference lib="webworker" />
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import taskLists from "markdown-it-task-lists";
import texmath from "markdown-it-texmath";
import { parse as parseYaml } from "yaml";
import type {
  Heading,
  ParseRequest,
  WorkerMessage,
} from "../shared/worker-protocol";

const md = new MarkdownIt({
  html: false, // 原始 HTML 默认按纯文本显示（PRD 7.3）
  linkify: true,
  breaks: false,
  typographer: false,
});

md.use(footnote);
// 只读展示勾选状态：复选框禁用，不提供交互（PRD FR-02）。
md.use(taskLists, { enabled: false, label: false });

// 数学公式依赖字体与 CSS，无法在 Worker 内直接渲染：这里只输出占位块，
// 由主线程在文档含公式时按需加载 KaTeX 并替换（TECH_DESIGN 2.1）。
md.use(texmath, {
  engine: {
    renderToString(tex, { displayMode }) {
      const display = displayMode === true;
      const tag = display ? "div" : "span";
      const cls = display ? "math-block" : "math-inline";
      const safe = md.utils.escapeHtml(tex);
      return (
        `<${tag} class="${cls}" data-katex-src="${safe}" ` +
        `data-katex-display="${display ? "1" : "0"}">${safe}</${tag}>`
      );
    },
  },
  // dollars：$x$ 行内 / $$x$$ 块级；brackets：\(x\) 行内 / \[x\] 块级。
  delimiters: ["dollars", "brackets"],
});

const renderDefaultFence =
  md.renderer.rules.fence ??
  ((tokens, index, options, _env, self) =>
    self.renderToken(tokens, index, options));

// Mermaid 依赖 DOM 测量文字，无法在 Worker 内渲染：这里只输出占位块，
// 由主线程在文档含图表时按需加载 mermaid 并替换为 SVG（TECH_DESIGN 2.1）。
md.renderer.rules.fence = (tokens, index, options, env, self) => {
  const token = tokens[index];
  const lang = token.info.trim().split(/\s+/)[0]?.toLowerCase();
  if (lang !== "mermaid") return renderDefaultFence(tokens, index, options, env, self);
  return `<div class="mermaid-block" data-mermaid-src="${md.utils.escapeHtml(token.content)}"></div>`;
};

const CHUNK_CHAR_LIMIT = 160_000;

self.onmessage = (event: MessageEvent<ParseRequest>) => {
  const request = event.data;
  if (request?.type !== "parse") return;
  void parseDocument(request);
};

async function parseDocument({ docId, version, markdown }: ParseRequest) {
  const post = (message: WorkerMessage) => self.postMessage(message);

  try {
    const { body, meta } = extractFrontMatter(normalizeNewlines(markdown));
    const tokens = md.parse(body, {});
    const headings = annotateHeadings(tokens);
    prepareImages(tokens);
    const html = md.renderer.render(tokens, md.options, {});

    const chunks = splitHtml(html);
    for (let index = 0; index < chunks.length; index += 1) {
      post({ type: "chunk", docId, version, index, html: chunks[index] });
      // 让出事件循环，保证首块尽快送达主线程。
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    post({ type: "done", docId, version, headings, frontMatter: meta });
  } catch (error) {
    post({
      type: "error",
      docId,
      version,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

function normalizeNewlines(source: string): string {
  return source.replace(/\r\n?/g, "\n");
}

function extractFrontMatter(source: string): {
  body: string;
  meta: Record<string, unknown> | null;
} {
  if (!source.startsWith("---\n")) {
    return { body: source, meta: null };
  }
  const end = source.indexOf("\n---", 3);
  if (end === -1) {
    return { body: source, meta: null };
  }
  const raw = source.slice(4, end);
  const rest = source.slice(end + 4).replace(/^\n/, "");
  try {
    const parsed: unknown = parseYaml(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const meta = parsed as Record<string, unknown>;
      return { body: rest, meta: Object.keys(meta).length ? meta : null };
    }
  } catch {
    // front matter 解析失败时按普通正文处理。
  }
  return { body: source, meta: null };
}

function annotateHeadings(tokens: ReturnType<MarkdownIt["parse"]>): Heading[] {
  const headings: Heading[] = [];
  const used = new Map<string, number>();

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== "heading_open") continue;

    const inline = tokens[i + 1];
    const text = (inline?.children ?? [])
      .filter((child) => child.type === "text" || child.type === "code_inline")
      .map((child) => child.content)
      .join("")
      .trim();
    const id = uniqueSlug(text, used);

    token.attrSet("id", id);
    headings.push({ id, text, level: Number(token.tag.slice(1)) });
  }

  return headings;
}

/** 图片暂不写入 src：主线程按文档目录解析后再决定是否加载（PRD FR-02）。 */
function prepareImages(tokens: ReturnType<MarkdownIt["parse"]>): void {
  for (const token of tokens) {
    if (token.type === "image") {
      const src = token.attrGet("src");
      token.attrs = (token.attrs ?? []).filter(([name]) => name !== "src");
      if (src) token.attrSet("data-md-src", src);
    }
    // 图片是行内内容，嵌套在 inline 令牌的 children 中，必须递归处理。
    if (token.children) prepareImages(token.children);
  }
}

export function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[\s]+/g, "-")
    .replace(/[^\p{L}\p{N}\-_]/gu, "");
  return base || "section";
}

function uniqueSlug(text: string, used: Map<string, number>): string {
  const base = slugify(text);
  const count = used.get(base) ?? 0;
  used.set(base, count + 1);
  return count === 0 ? base : `${base}-${count}`;
}

/** 按一级标题切块；没有一级标题时按固定长度切分。 */
function splitHtml(html: string): string[] {
  const cuts: number[] = [];
  const pattern = /<h1[\s>]/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    if (match.index > 0) cuts.push(match.index);
  }

  if (cuts.length === 0) {
    return splitByLength(html, CHUNK_CHAR_LIMIT);
  }

  const chunks: string[] = [];
  let start = 0;
  for (const cut of cuts) {
    chunks.push(html.slice(start, cut));
    start = cut;
  }
  chunks.push(html.slice(start));
  return chunks.filter((chunk) => chunk.length > 0);
}

function splitByLength(html: string, limit: number): string[] {
  if (html.length <= limit) return [html];
  const chunks: string[] = [];
  let start = 0;
  while (start < html.length) {
    let end = Math.min(start + limit, html.length);
    if (end < html.length) {
      const boundary = html.lastIndexOf("</p>", end);
      if (boundary > start) end = boundary + 4;
    }
    chunks.push(html.slice(start, end));
    start = end;
  }
  return chunks;
}
