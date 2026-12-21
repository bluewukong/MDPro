//! 数学公式渲染：解析 Worker 只输出 `.math-inline` / `.math-block` 占位块（源码放在
//! data-katex-src），这里按需动态加载 KaTeX 并替换为渲染结果。KaTeX 体积较大，
//! 仅在文档确实含公式时才加载（TECH_DESIGN 2.1「按需动态加载」）。

/** 每个占位块最新一次渲染请求的序号，用于丢弃过期结果。 */
const requests = new WeakMap<HTMLElement, number>();

/** KaTeX 样式表只需加载一次；字体文件随实际渲染按需下载。 */
let cssReady: Promise<void> | null = null;
function ensureKatexCss(): Promise<void> {
  if (!cssReady) {
    cssReady = import("katex/dist/katex.min.css").then(() => undefined);
  }
  return cssReady;
}

export function hasMathBlocks(root: HTMLElement): boolean {
  return (
    root.querySelector(
      ".math-inline[data-katex-src], .math-block[data-katex-src]",
    ) !== null
  );
}

export async function renderMathBlocks(root: HTMLElement): Promise<void> {
  const blocks = Array.from(
    root.querySelectorAll<HTMLElement>(
      ".math-inline[data-katex-src], .math-block[data-katex-src]",
    ),
  );
  if (blocks.length === 0) return;

  const [katex] = await Promise.all([import("katex"), ensureKatexCss()]);

  for (const block of blocks) {
    const request = (requests.get(block) ?? 0) + 1;
    requests.set(block, request);

    const tex = block.getAttribute("data-katex-src") ?? "";
    const display = block.getAttribute("data-katex-display") === "1";
    block.classList.remove("is-failed");
    block.classList.add("is-loading");

    try {
      // output: "html" 仅输出 HTML（不含 MathML），与严格 CSP 下的视觉渲染一致。
      const html = katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
        output: "html",
      });
      // 幂等：并发重复调用（如 StrictMode dev 下 effect 双执行）时，先到的一方
      // 会写入结果并移除 data-katex-src；后到的一方重新读取时占位属性已不存在，
      // 跳过写入，避免用空结果覆盖已正确渲染的内容。
      if (
        requests.get(block) !== request ||
        !block.isConnected ||
        block.getAttribute("data-katex-src") !== tex
      ) continue;
      block.innerHTML = html;
      block.classList.add("is-rendered");
      // 已渲染完成：移除占位属性避免重复渲染，保留 class 供搜索索引排除。
      block.removeAttribute("data-katex-src");
      block.removeAttribute("data-katex-display");
    } catch {
      if (requests.get(block) !== request || !block.isConnected) continue;
      // 回退为源码展示（throwOnError:false 时极少触发）。
      block.classList.add("is-failed");
    }
    block.classList.remove("is-loading");
  }
}
