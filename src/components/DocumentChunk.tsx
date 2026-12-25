import { useEffect, useMemo, useRef } from "react";
import { convertFileSrc, openExternal } from "../lib/bridge";
import {
  hasMathBlocks,
  injectMathCopyButtons,
  renderMathBlocks,
} from "../renderer/katex";
import { hasMermaidBlocks, renderMermaidBlocks } from "../renderer/mermaid";
import { resolveAssetPath } from "../renderer/resolveAssetPath";
import { sanitizeHtml } from "../renderer/sanitize";
import { isViewablePath } from "../shared/formats";
import { useDocumentStore } from "../stores/document";
import { useSettingsStore } from "../stores/settings";
import { useUiStore } from "../stores/ui";

interface Props {
  html: string;
  docDir: string;
}

function decodeFragment(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** 把链接的原始 href 转换为状态栏展示的实际目标文本。 */
function describeLink(href: string, docDir: string): string {
  const raw = href.trim();
  if (!raw) return "";
  // 站内锚点直接显示。
  if (raw.startsWith("#")) return raw;
  // 远程 / mailto 等显示原文。
  if (/^(https?|mailto):/i.test(raw)) return raw;
  // 本地链接：解析为绝对路径，并保留锚点片段。
  const hashIndex = raw.indexOf("#");
  const pathPart = hashIndex === -1 ? raw : raw.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? "" : raw.slice(hashIndex);
  const resolved = resolveAssetPath(docDir, pathPart);
  return resolved ? resolved + fragment : raw;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 回退到旧接口
  }

  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  area.remove();
  return copied;
}

/** 为已成功渲染的 Mermaid 图表注入“放大 / 复制源码”浮动工具栏（幂等）。 */
function injectMermaidToolbar(root: HTMLElement): void {
  root
    .querySelectorAll<HTMLElement>(".mermaid-block:not(.is-failed)")
    .forEach((block) => {
      if (block.querySelector(".mermaid-toolbar")) return;
      // 仅在 SVG 已渲染后注入；渲染失败的块回退为代码块，不显示工具栏。
      if (!block.querySelector("svg")) return;

      const bar = document.createElement("div");
      bar.className = "mermaid-toolbar";

      const zoom = document.createElement("button");
      zoom.type = "button";
      zoom.className = "mermaid-zoom";
      zoom.setAttribute("aria-label", "放大查看图表");
      zoom.textContent = "放大";

      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "mermaid-copy";
      copy.setAttribute("aria-label", "复制 Mermaid 源码");
      copy.textContent = "复制";

      bar.append(zoom, copy);
      block.appendChild(bar);
    });
}

export function DocumentChunk({ html, docDir }: Props) {
  const ref = useRef<HTMLElement>(null);
  const theme = useSettingsStore((state) => state.settings.theme);
  const renderHtml = useSettingsStore((state) => state.settings.renderHtml);
  // 开启“渲染原始 HTML”后，按块执行白名单净化（TECH_DESIGN 6.8）。
  const safeHtml = useMemo(
    () => (renderHtml ? sanitizeHtml(html) : html),
    [html, renderHtml],
  );

  // Mermaid 占位块出现后按需加载渲染；主题切换时用新主题重绘。
  // 渲染完成后注入“放大 / 复制源码”工具栏（StrictMode 下用 cancelled 丢弃过期注入）。
  useEffect(() => {
    const root = ref.current;
    if (!root || !hasMermaidBlocks(root)) return;
    let cancelled = false;
    void renderMermaidBlocks(root).then(() => {
      if (cancelled || !root.isConnected) return;
      injectMermaidToolbar(root);
    });
    return () => {
      cancelled = true;
    };
  }, [html, theme]);

  // 数学公式占位块出现后按需加载 KaTeX 渲染；颜色继承正文，无需随主题重绘。
  // 渲染完成后为块级公式注入“复制源码”按钮（StrictMode 下用 cancelled 丢弃过期注入）。
  useEffect(() => {
    const root = ref.current;
    if (!root || !hasMathBlocks(root)) return;
    let cancelled = false;
    void renderMathBlocks(root).then(() => {
      if (cancelled || !root.isConnected) return;
      injectMathCopyButtons(root);
    });
    return () => {
      cancelled = true;
    };
  }, [html]);

  // 图片路径相对文档目录解析；远程图片默认不发起请求，开启“加载远程图片”
  // 后直连加载（PRD FR-02 / FR-11）。保留 data-md-src 以便切换设置时重算。
  const loadRemoteImages = useSettingsStore(
    (state) => state.settings.loadRemoteImages,
  );
  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    root.querySelectorAll<HTMLImageElement>("img[data-md-src]").forEach((img) => {
      const raw = img.getAttribute("data-md-src") ?? "";
      const path = resolveAssetPath(docDir, raw);

      if (path) {
        img.classList.remove("image-blocked");
        img.loading = "lazy";
        img.src = convertFileSrc(path);
        return;
      }

      if (loadRemoteImages && /^https?:\/\//i.test(raw)) {
        img.classList.remove("image-blocked");
        img.loading = "lazy";
        img.src = raw;
        return;
      }

      img.classList.add("image-blocked");
      img.removeAttribute("src");
      if (!img.alt) img.alt = "已阻止加载的图片";
    });
  }, [html, docDir, loadRemoteImages]);

  // 代码块增强：包裹 pre，构建「标题栏（折叠/语言/复制）+ 行号槽 + 代码主体」。
  // 行号放在独立元素中，保证复制仍取原始源码（FR-009）；每次 html 变化重建，
  // 默认展开（FR-010）。
  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    root.querySelectorAll<HTMLElement>("pre").forEach((pre) => {
      if (pre.parentElement?.classList.contains("code-block")) return;

      // 语言标签：取 <code class="language-xxx"> 的类名。
      const codeEl = pre.querySelector("code");
      const langMatch = codeEl
        ? /language-([\w+-]+)/.exec(codeEl.className)
        : null;
      const lang = langMatch ? langMatch[1] : "";

      // 行号：按换行切分，去掉末尾空行，避免多出一行。
      const source = (codeEl ?? pre).textContent ?? "";
      const lines = source.replace(/\n$/, "").split("\n");
      const lineCount = lines.length;

      // 结构化文本分块时携带起始行号与总行数，保证跨块行号连续。
      const startAttr = Number.parseInt(pre.dataset.lineStart ?? "", 10);
      const startLine = Number.isFinite(startAttr) && startAttr > 0 ? startAttr : 1;
      const totalAttr = Number.parseInt(pre.dataset.totalLines ?? "", 10);
      const totalLines = Number.isFinite(totalAttr) && totalAttr > 0 ? totalAttr : lineCount;

      const wrapper = document.createElement("div");
      wrapper.className = "code-block";

      const bar = document.createElement("div");
      bar.className = "code-block__bar";

      const fold = document.createElement("button");
      fold.type = "button";
      fold.className = "code-fold";
      fold.setAttribute("aria-label", "折叠代码块");
      fold.setAttribute("aria-expanded", "true");
      fold.textContent = "▾";

      const label = document.createElement("span");
      label.className = "code-block__label";
      label.textContent = lang || "代码";

      const hint = document.createElement("span");
      hint.className = "code-block__hint";
      hint.textContent = `已折叠 · ${totalLines} 行`;

      const copy = document.createElement("button");
      copy.type = "button";
      copy.className = "code-copy";
      copy.textContent = "复制";

      bar.append(fold, label, hint, copy);

      const body = document.createElement("div");
      body.className = "code-block__body";

      const gutter = document.createElement("div");
      gutter.className = "code-gutter";
      gutter.setAttribute("aria-hidden", "true");
      gutter.textContent = lines.map((_, i) => String(startLine + i)).join("\n");

      pre.replaceWith(wrapper);
      body.append(gutter, pre);
      wrapper.append(bar, body);
    });
  }, [html]);

  // 折叠 / 复制用事件委托，避免副作用重跑后按钮丢失监听器（React StrictMode）。
  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;

      const fold = target?.closest(".code-fold") as HTMLButtonElement | null;
      if (fold) {
        const block = fold.closest(".code-block");
        if (!block) return;
        const folded = block.classList.toggle("is-folded");
        fold.setAttribute("aria-expanded", String(!folded));
        fold.setAttribute("aria-label", folded ? "展开代码块" : "折叠代码块");
        fold.textContent = folded ? "▸" : "▾";
        return;
      }

      const mathCopy = target?.closest(".math-copy") as HTMLButtonElement | null;
      if (mathCopy) {
        const block = mathCopy.closest(".math-block");
        const tex = block?.getAttribute("data-katex-src") ?? "";
        if (!tex) return;
        void copyText(tex).then((ok) => {
          mathCopy.textContent = ok ? "已复制" : "复制失败";
          mathCopy.classList.toggle("is-done", ok);
          window.setTimeout(() => {
            mathCopy.textContent = "复制";
            mathCopy.classList.remove("is-done");
          }, 1400);
        });
        return;
      }

      const button = target?.closest(".code-copy") as HTMLButtonElement | null;
      if (!button) return;

      // 复制取 <pre> 内原始文本；行号槽在 pre 之外，不会混入（FR-009）。
      const block = button.closest(".code-block");
      const pre = block?.querySelector("pre");
      if (!pre) return;

      const code = pre.querySelector("code");
      void copyText((code ?? pre).innerText.replace(/\n$/, "")).then((ok) => {
        button.textContent = ok ? "已复制" : "复制失败";
        button.classList.toggle("is-done", ok);
        window.setTimeout(() => {
          button.textContent = "复制";
          button.classList.remove("is-done");
        }, 1400);
      });
    };

    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, [html]);

  // 链接：站内锚点全局滚动，http(s)/mailto 交给系统浏览器，本地 Markdown
  // 链接在应用内打开；未被链接包裹的图片点击放大（PRD FR-02 / FR-11）。
  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    const scrollToAnchor = (id: string) => {
      // 文档按 h1 分块渲染，锚点目标可能位于其他块，必须全局查找。
      document.getElementById(id)?.scrollIntoView({ block: "start" });
    };

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) {
        // Mermaid：复制源码优先处理，其次点击图表区域放大查看。
        const mermaidCopy = target?.closest(".mermaid-copy") as HTMLButtonElement | null;
        if (mermaidCopy) {
          const block = mermaidCopy.closest(".mermaid-block");
          const source = block?.getAttribute("data-mermaid-src") ?? "";
          if (source) {
            void copyText(source).then((ok) => {
              mermaidCopy.textContent = ok ? "已复制" : "复制失败";
              mermaidCopy.classList.toggle("is-done", ok);
              window.setTimeout(() => {
                mermaidCopy.textContent = "复制";
                mermaidCopy.classList.remove("is-done");
              }, 1400);
            });
          }
          return;
        }

        const mermaidBlock = target?.closest(".mermaid-block") as HTMLElement | null;
        if (mermaidBlock && !mermaidBlock.classList.contains("is-failed")) {
          const svg = mermaidBlock.querySelector("svg");
          if (svg) {
            event.preventDefault();
            useUiStore.getState().setZoomSrc({ kind: "svg", html: svg.outerHTML });
          }
          return;
        }

        const image = target?.closest("img") as HTMLImageElement | null;
        if (image?.src) {
          event.preventDefault();
          useUiStore.getState().setZoomSrc({ kind: "image", src: image.src });
        }
        return;
      }

      event.preventDefault();
      const href = anchor.getAttribute("href") ?? "";
      if (!href) return;

      if (href.startsWith("#")) {
        scrollToAnchor(decodeFragment(href.slice(1)));
        return;
      }

      if (/^(https?|mailto):/i.test(href)) {
        void openExternal(href).catch(() => undefined);
        return;
      }

      // 其余按本地链接处理：解析为绝对路径，仅允许打开可阅读的文档。
      const hashIndex = href.indexOf("#");
      const path = resolveAssetPath(
        docDir,
        hashIndex === -1 ? href : href.slice(0, hashIndex),
      );
      if (!path) {
        useDocumentStore.getState().setNotice("链接协议不受支持，已阻止打开");
        return;
      }

      if (!isViewablePath(path)) {
        useDocumentStore.getState().setNotice("仅支持打开 Markdown、JSON、YAML、XML 等文档链接");
        return;
      }

      if (hashIndex !== -1) {
        useUiStore
          .getState()
          .setPendingAnchor(decodeFragment(href.slice(hashIndex + 1)));
      }
      // 文档内本地链接在当前标签内打开，不新开标签（spec Assumptions）。
      void useDocumentStore.getState().navigateInCurrentTab(path);
    };

    const onMouseOver = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href") ?? "";
      if (!href) return;
      useUiStore.getState().setHoveredLink(describeLink(href, docDir));
    };

    const onMouseOut = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      // 仍在链接内部（子元素间移动）时不隐藏，避免闪烁。
      const related = event.relatedTarget as Node | null;
      if (related && anchor.contains(related)) return;
      useUiStore.getState().setHoveredLink(null);
    };

    root.addEventListener("click", onClick);
    root.addEventListener("mouseover", onMouseOver);
    root.addEventListener("mouseout", onMouseOut);
    return () => {
      root.removeEventListener("click", onClick);
      root.removeEventListener("mouseover", onMouseOver);
      root.removeEventListener("mouseout", onMouseOut);
    };
  }, [html, docDir]);

  return (
    <section
      ref={ref}
      className="doc-chunk"
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
