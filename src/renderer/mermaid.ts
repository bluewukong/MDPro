//! Mermaid 图表渲染：解析 Worker 只输出 `.mermaid-block` 占位块（源码放在
//! data-mermaid-src），这里按需动态加载 mermaid 并替换为 SVG。mermaid 体积较大，
//! 仅在文档确实含图表时才加载（TECH_DESIGN 2.1「按需动态加载」）。

/** 应用主题 → mermaid 内置主题。 */
const MERMAID_THEME: Record<string, "default" | "dark" | "neutral"> = {
  light: "default",
  dark: "dark",
  sepia: "neutral",
};

/** 每个占位块最新一次渲染请求的序号，用于丢弃过期结果。 */
const requests = new WeakMap<HTMLElement, number>();
let diagramSeq = 0;

export function hasMermaidBlocks(root: HTMLElement): boolean {
  return root.querySelector(".mermaid-block[data-mermaid-src]") !== null;
}

export async function renderMermaidBlocks(root: HTMLElement): Promise<void> {
  const blocks = Array.from(
    root.querySelectorAll<HTMLElement>(".mermaid-block[data-mermaid-src]"),
  );
  if (blocks.length === 0) return;

  const { default: mermaid } = await import("mermaid");
  const appTheme = document.documentElement.dataset.theme ?? "light";
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    logLevel: "error",
    theme: MERMAID_THEME[appTheme] ?? "default",
    fontFamily: getComputedStyle(document.documentElement)
      .getPropertyValue("--font-sans")
      .trim(),
  });

  for (const block of blocks) {
    const request = (requests.get(block) ?? 0) + 1;
    requests.set(block, request);
    const source = block.getAttribute("data-mermaid-src") ?? "";
    block.classList.remove("is-failed");
    block.classList.add("is-loading");

    try {
      const { svg } = await mermaid.render(
        `mdpro-mermaid-${(diagramSeq += 1)}`,
        source,
      );
      if (requests.get(block) !== request || !block.isConnected) continue;
      block.innerHTML = svg;
    } catch {
      if (requests.get(block) !== request || !block.isConnected) continue;
      showSourceFallback(block, source);
    }
    block.classList.remove("is-loading");
  }
}

/** 语法有误的图表回退为源码展示，并保留复制所需的纯文本。 */
function showSourceFallback(block: HTMLElement, source: string): void {
  block.classList.add("is-failed");

  const note = document.createElement("p");
  note.className = "mermaid-error";
  note.textContent = "图表语法有误，已按源码显示";

  const pre = document.createElement("pre");
  pre.textContent = source.replace(/\n$/, "");

  block.replaceChildren(note, pre);
}
