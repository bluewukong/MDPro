//! MDPro 解析性能基准（阶段一 P0 配套）。
//!
//! 用法：node scripts/bench.mjs   （或 npm run bench）
//!
//! 用 esbuild（vite / vitest 的传递依赖，不新增依赖）把 scripts/bench-pipeline.ts
//! 打包成 Node 可直接 import 的 ESM，复刻 Worker 的解析配置后，对不同体量的合成
//! Markdown 测量 front-matter 提取 + 解析 + 渲染 + 切块的耗时（中位数，5 次）。
//!
//! 测量范围与已知局限见 doc/PERF.md。

import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);

const SCRIPTS_DIR = import.meta.dirname;
const SIZES = [1_000, 100_000, 500_000, 1_000_000, 2_000_000];
const RUNS = 5;

// 一段覆盖真实渲染要素的合成内容：标题、段落、callout、列表、任务列表、
// 行内/块级公式、代码块、mermaid。重复拼接到目标体量。
function buildSeedTemplate() {
  return [
    "# Section {n}",
    "",
    "This is a paragraph with **bold**, *italic*, and `inline code`.",
    "It also references a [link](https://example.com/doc).",
    "",
    "> [!NOTE] GitHub callout with a custom title.",
    "> Second line of the callout body with `code`.",
    "",
    "- item one",
    "- item **two** with `code`",
    "- [x] a completed task",
    "- [ ] an open task",
    "",
    "Inline math $a^2 + b^2 = c^2$ and a display formula:",
    "",
    "$$",
    "\\int_0^\\infty e^{-x}\\,dx = 1",
    "\\tag{n}",
    "$$",
    "",
    "A code block:",
    "",
    "```js",
    "function fib(n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }",
    "console.log(fib(20));",
    "```",
    "",
    "A mermaid diagram:",
    "",
    "```mermaid",
    "flowchart LR",
    "  A[Start] --> B{Check} --> C[End]",
    "```",
    "",
  ].join("\n");
}

const SEED_TEMPLATE = buildSeedTemplate();

function generateInput(targetChars) {
  let out = "";
  let n = 0;
  while (out.length < targetChars) {
    n += 1;
    out += SEED_TEMPLATE.replaceAll("{n}", String(n));
  }
  return out.slice(0, targetChars);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}
function mean(values) {
  return values.reduce((a, b) => a + b, 0) / values.length;
}
const fmt = (n) => (n >= 100 ? n.toFixed(0) : n.toFixed(2));

async function main() {
  const tmp = mkdtempSync(join(tmpdir(), "mdpro-bench-"));
  // 输出 CJS：yaml 等依赖内含 require("process") 等 node 内建调用，
  // ESM 打包会触发 "Dynamic require of ... is not supported"；CJS 原生支持。
  const outfile = join(tmp, "pipeline.cjs");
  let cleanup = () => {};
  try {
    await build({
      entryPoints: [join(SCRIPTS_DIR, "bench-pipeline.ts")],
      bundle: true,
      format: "cjs",
      platform: "node",
      outfile,
      logLevel: "silent",
    });
    cleanup = () => rmSync(tmp, { recursive: true, force: true });

    const { runPipeline } = require(outfile);

    const rows = [];
    const breakdown = {};
    const subKeys = [
      "frontMatter",
      "parse",
      "prepareImages",
      "render",
      "headings",
      "split",
    ];

    for (const size of SIZES) {
      const input = generateInput(size);
      runPipeline(input); // 预热一次（JIT）

      const totals = [];
      const sub = Object.fromEntries(subKeys.map((k) => [k, []]));
      let last;
      for (let i = 0; i < RUNS; i += 1) {
        last = runPipeline(input);
        totals.push(last.timingsMs.total);
        for (const k of subKeys) sub[k].push(last.timingsMs[k]);
      }
      rows.push({
        size,
        input: last.inputLength,
        html: last.htmlLength,
        chunks: last.chunkCount,
        headings: last.headingCount,
        medianMs: median(totals),
        meanMs: mean(totals),
      });
      breakdown[size] = Object.fromEntries(
        subKeys.map((k) => [k, mean(sub[k])]),
      );
    }

    console.log("# MDPro 解析性能基准");
    console.log("");
    console.log(
      `Runs per size: ${RUNS} (median); platform: ${process.platform}; node ${process.version}`,
    );
    console.log("");
    console.log(
      "| 输入大小 | 输入字符 | 输出字符 | 分块数 | 标题数 | 中位数 ms | 均值 ms |",
    );
    console.log("| --- | ---: | ---: | ---: | ---: | ---: | ---: |");
    for (const r of rows) {
      console.log(
        `| ${r.size.toLocaleString()} | ${r.input.toLocaleString()} | ${r.html.toLocaleString()} | ${r.chunks} | ${r.headings} | ${fmt(r.medianMs)} | ${fmt(r.meanMs)} |`,
      );
    }
    console.log("");
    console.log("## 各阶段均值耗时（ms）");
    console.log("");
    console.log("| 输入大小 | " + subKeys.join(" | ") + " |");
    console.log("| --- " + subKeys.map(() => "| ---:").join("") + "|");
    for (const size of SIZES) {
      const b = breakdown[size];
      console.log(
        `| ${size.toLocaleString()} | ` +
          subKeys.map((k) => fmt(b[k])).join(" | ") +
          " |",
      );
    }
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
