//! GitHub 风格的 callout / alert 解析（> [!NOTE] 等）。
//!
//! 设计要点（TECH_DESIGN 2.1 渲染管线）：
//! - 在 markdown-it 的 inline 规则之前拦截 blockquote：此时 inline.content 还是
//!   原始文本，改写它即可让后续 inline 规则重新解析正文，保留行内格式。
//! - 用 <blockquote> 承载 callout（而非 <div>），因为长文档分块时
//!   </blockquote> 已是安全切分点（markdown-utils.BLOCK_CLOSE_TAGS），
//!   不会把一个 callout 切成两半。
//! - 标题以 html_block 注入，内容经 escapeHtml 转义，可通过主线程白名单净化。

import type MarkdownIt from "markdown-it";

export type AlertType = "note" | "tip" | "important" | "warning" | "caution";

export const ALERT_DEFAULT_TITLES: Record<AlertType, string> = {
  note: "Note",
  tip: "Tip",
  important: "Important",
  warning: "Warning",
  caution: "Caution",
};

const ALERT_TYPES = Object.keys(ALERT_DEFAULT_TITLES) as AlertType[];
const ALERT_RE = new RegExp(`^\\s*\\[!(${ALERT_TYPES.join("|")})\\](.*)$`, "i");

/**
 * 检测引用块首行是否为 GitHub alert 标记（[!NOTE] / [!TIP] 等，大小写不敏感）。
 * 命中返回归一化类型与标题（未自定义时用默认标题），否则返回 null。
 */
export function parseAlertFirstLine(
  firstLine: string,
): { type: AlertType; title: string } | null {
  const match = ALERT_RE.exec(firstLine);
  if (!match) return null;
  const type = match[1].toLowerCase() as AlertType;
  const titleRaw = match[2].trim();
  return { type, title: titleRaw || ALERT_DEFAULT_TITLES[type] };
}

/** 向 markdown-it 注册 alert 拦截规则。 */
export function installGithubAlerts(md: MarkdownIt): void {
  md.core.ruler.before("inline", "github_alerts", (state) => {
    const tokens = state.tokens;
    const out: typeof state.tokens = [];

    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (token.type !== "blockquote_open") {
        out.push(token);
        continue;
      }

      // 配对的 blockquote_close。
      let depth = 0;
      let close = -1;
      for (let j = i; j < tokens.length; j += 1) {
        if (tokens[j].type === "blockquote_open") depth += 1;
        else if (tokens[j].type === "blockquote_close") {
          depth -= 1;
          if (depth === 0) {
            close = j;
            break;
          }
        }
      }

      // 首个段落的 inline 令牌：此阶段 inline.content 为原始文本，children 尚未填充。
      let paragraphOpen = -1;
      let inlineIdx = -1;
      let paragraphClose = -1;
      for (let j = i + 1; j < close; j += 1) {
        if (tokens[j].type === "paragraph_open" && paragraphOpen === -1) {
          paragraphOpen = j;
        } else if (
          tokens[j].type === "inline" &&
          paragraphOpen !== -1 &&
          inlineIdx === -1
        ) {
          inlineIdx = j;
        } else if (
          tokens[j].type === "paragraph_close" &&
          inlineIdx !== -1
        ) {
          paragraphClose = j;
          break;
        }
      }

      if (inlineIdx !== -1) {
        const inline = tokens[inlineIdx];
        const newline = inline.content.indexOf("\n");
        const firstLine =
          newline === -1 ? inline.content : inline.content.slice(0, newline);
        const alert = parseAlertFirstLine(firstLine);
        if (alert) {
          const body =
            newline === -1 ? "" : inline.content.slice(newline + 1);
          const bodyTrimmed = body.replace(/^\n+/, "");

          token.attrSet("class", `callout callout--${alert.type}`);

          const titleToken = new state.Token("html_block", "", 0);
          titleToken.content = `<div class="callout__title">${md.utils.escapeHtml(
            alert.title,
          )}</div>\n`;

          out.push(token);
          out.push(titleToken);
          if (bodyTrimmed.trim() === "") {
            // 无正文：丢弃整个段落，仅保留标题行。
            i = paragraphClose;
          } else {
            // 改写正文，后续 inline 规则会重新解析（保留粗体/代码等行内格式）。
            inline.content = bodyTrimmed;
          }
          continue;
        }
      }

      out.push(token);
    }

    state.tokens = out;
  });
}
