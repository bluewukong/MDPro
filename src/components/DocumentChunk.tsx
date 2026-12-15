import { useEffect, useRef } from "react";
import { convertFileSrc, openExternal } from "../lib/bridge";
import { hasMermaidBlocks, renderMermaidBlocks } from "../renderer/mermaid";
import { resolveAssetPath } from "../renderer/resolveAssetPath";
import { useSettingsStore } from "../stores/settings";
import { useUiStore } from "../stores/ui";

interface Props {
  html: string;
  docDir: string;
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

export function DocumentChunk({ html, docDir }: Props) {
  const ref = useRef<HTMLElement>(null);
  const theme = useSettingsStore((state) => state.settings.theme);

  // Mermaid 占位块出现后按需加载渲染；主题切换时用新主题重绘。
  useEffect(() => {
    const root = ref.current;
    if (!root || !hasMermaidBlocks(root)) return;
    void renderMermaidBlocks(root);
  }, [html, theme]);

  // 图片路径相对文档目录解析，远程图片默认不发起请求（PRD FR-02 / FR-11）。
  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    root.querySelectorAll<HTMLImageElement>("img[data-md-src]").forEach((img) => {
      const raw = img.getAttribute("data-md-src") ?? "";
      img.removeAttribute("data-md-src");

      const path = resolveAssetPath(docDir, raw);
      if (!path) {
        img.classList.add("image-blocked");
        if (!img.alt) img.alt = "已阻止加载的图片";
        return;
      }

      img.loading = "lazy";
      img.src = convertFileSrc(path);
    });
  }, [html, docDir]);

  // 代码块复制按钮：内容取原始文本，不破坏高亮结构（PRD FR-03）。
  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    root.querySelectorAll<HTMLElement>("pre").forEach((pre) => {
      if (pre.parentElement?.classList.contains("code-block")) return;

      const wrapper = document.createElement("div");
      wrapper.className = "code-block";
      pre.replaceWith(wrapper);
      wrapper.appendChild(pre);

      const button = document.createElement("button");
      button.type = "button";
      button.className = "code-copy";
      button.textContent = "复制";
      wrapper.appendChild(button);
    });
  }, [html]);

  // 复制用事件委托，避免副作用重跑后按钮丢失监听器（React StrictMode）。
  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    const onClick = (event: MouseEvent) => {
      const button = (event.target as HTMLElement | null)?.closest(
        ".code-copy",
      ) as HTMLButtonElement | null;
      if (!button) return;

      const pre = button.parentElement?.querySelector("pre");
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

  // 链接不改变应用页面；站内锚点滚动，外链交给系统浏览器，点击图片放大。
  useEffect(() => {
    const root = ref.current;
    if (!root) return;

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;

      const image = target?.closest("img") as HTMLImageElement | null;
      if (image?.src) {
        event.preventDefault();
        useUiStore.getState().setZoomSrc(image.src);
        return;
      }

      const anchor = target?.closest("a");
      if (!anchor) return;

      event.preventDefault();
      const href = anchor.getAttribute("href") ?? "";

      if (href.startsWith("#")) {
        try {
          root.querySelector(href)?.scrollIntoView({ block: "start" });
        } catch {
          // 非法的选择器直接忽略
        }
        return;
      }

      if (href) void openExternal(href).catch(() => undefined);
    };

    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, [html]);

  return (
    <section
      ref={ref}
      className="doc-chunk"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
