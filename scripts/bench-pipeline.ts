//! 性能基准使用的解析管线：与 src/renderer/markdown.worker.ts 中的 Worker 配置保持一致，
//! 复用真实的 markdown-utils（splitHtml / extractFrontMatter / normalizeNewlines / uniqueSlug）
//! 与 github-alerts 规则，确保基准数字反映真实解析成本。
//!
//! 不包含：KaTeX / Mermaid 的运行时渲染（它们在主线程按需动态加载，且依赖 DOM），
//! 也不包含主线程 sanitize 与 React 渲染。范围说明见 doc/PERF.md。
//!
//! 本文件不参与主项目 tsc 检查（tsconfig 仅 include src），由 scripts/bench.mjs
//! 通过 esbuild 打包后在 Node 中运行。

import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import taskLists from "markdown-it-task-lists";
import texmath from "markdown-it-texmath";
import {
  extractFrontMatter,
  normalizeNewlines,
  splitHtml,
  uniqueSlug,
} from "../src/renderer/markdown-utils";
import { installGithubAlerts } from "../src/renderer/github-alerts";

const md = new MarkdownIt({
  html: false, // 默认设置：原始 HTML 按纯文本显示
  linkify: true,
  breaks: false,
  typographer: false,
});

md.use(footnote);
md.use(taskLists, { enabled: false, label: false });

// 与 Worker 一致：公式只输出占位块，不在这里调用 KaTeX。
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
  delimiters: ["dollars", "brackets"],
});

const renderDefaultFence =
  md.renderer.rules.fence ??
  ((tokens, index, options, _env, self) =>
    self.renderToken(tokens, index, options));

// 与 Worker 一致：mermaid 代码块只输出占位块，不在这里调用 Mermaid。
md.renderer.rules.fence = (tokens, index, options, env, self) => {
  const token = tokens[index];
  const lang = token.info.trim().split(/\s+/)[0]?.toLowerCase();
  if (lang !== "mermaid")
    return renderDefaultFence(tokens, index, options, env, self);
  return `<div class="mermaid-block" data-mermaid-src="${md.utils.escapeHtml(
    token.content,
  )}"></div>`;
};

installGithubAlerts(md);

function prepareImages(tokens: any[]): void {
  for (const token of tokens) {
    if (token.type === "image") {
      const src = token.attrGet("src");
      token.attrs = (token.attrs ?? []).filter(
        ([name]: [string]) => name !== "src",
      );
      if (src) token.attrSet("data-md-src", src);
    }
    if (token.children) prepareImages(token.children);
  }
}

function annotateHeadings(tokens: any[]): number {
  const used = new Map<string, number>();
  let count = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== "heading_open") continue;
    const inline = tokens[i + 1];
    const text = (inline?.children ?? [])
      .filter((c: any) => c.type === "text" || c.type === "code_inline")
      .map((c: any) => c.content)
      .join("")
      .trim();
    const id = uniqueSlug(text, used);
    token.attrSet("id", id);
    count += 1;
  }
  return count;
}

export interface PipelineTimings {
  frontMatter: number;
  parse: number;
  prepareImages: number;
  render: number;
  headings: number;
  split: number;
  total: number;
}

export interface PipelineResult {
  inputLength: number;
  html: string;
  htmlLength: number;
  headingCount: number;
  chunkCount: number;
  timingsMs: PipelineTimings;
}

/** 复刻 Worker 的单次解析全流程（html=false，即默认设置）。 */
export function runPipeline(markdown: string): PipelineResult {
  const now = () => performance.now();
  const t0 = now();
  const { body } = extractFrontMatter(normalizeNewlines(markdown));
  const t1 = now();
  const tokens = md.parse(body, {});
  const t2 = now();
  prepareImages(tokens);
  const t3 = now();
  const html = md.renderer.render(tokens, md.options, {});
  const t4 = now();
  const headingCount = annotateHeadings(tokens);
  const t5 = now();
  const chunks = splitHtml(html);
  const t6 = now();
  return {
    inputLength: markdown.length,
    html,
    htmlLength: html.length,
    headingCount,
    chunkCount: chunks.length,
    timingsMs: {
      frontMatter: t1 - t0,
      parse: t2 - t1,
      prepareImages: t3 - t2,
      render: t4 - t3,
      headings: t5 - t4,
      split: t6 - t5,
      total: t6 - t0,
    },
  };
}
