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
  // 仅检测尚未渲染的占位块：渲染后保留 data-katex-src（供复制源码），
  // 用 is-rendered class 标记，避免重复渲染。
  return (
    root.querySelector(
      ".math-inline[data-katex-src]:not(.is-rendered), .math-block[data-katex-src]:not(.is-rendered)",
    ) !== null
  );
}

export async function renderMathBlocks(root: HTMLElement): Promise<void> {
  const blocks = Array.from(
    root.querySelectorAll<HTMLElement>(
      ".math-inline[data-katex-src]:not(.is-rendered), .math-block[data-katex-src]:not(.is-rendered)",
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
      // 幂等：并发重复调用（如 StrictMode dev 下 effect 双执行）时，requests
      // 序号较大的一方才会写入；先到的一方序号已过期，跳过写入，避免用空结果
      // 覆盖已正确渲染的内容。
      if (requests.get(block) !== request || !block.isConnected) continue;
      block.innerHTML = html;
      block.classList.add("is-rendered");
      // 保留 data-katex-src / data-katex-display：供“复制源码”按钮读取，
      // 同时 is-rendered class 让 hasMathBlocks 不再选中它，避免重复渲染。
    } catch {
      if (requests.get(block) !== request || !block.isConnected) continue;
      // 回退为源码展示（throwOnError:false 时极少触发）。
      block.classList.add("is-failed");
    }
    block.classList.remove("is-loading");
  }
}

/**
 * 为已渲染的块级公式注入“复制 LaTeX 源码”按钮。
 * 幂等：已有按钮的块跳过；按钮点击由 DocumentChunk 的事件委托统一处理。
 */
export function injectMathCopyButtons(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>(".math-block.is-rendered").forEach((block) => {
    if (block.querySelector(".math-copy")) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "math-copy";
    button.setAttribute("aria-label", "复制 LaTeX 源码");
    button.textContent = "复制";
    block.appendChild(button);
  });
}
