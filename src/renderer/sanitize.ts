import DOMPurify from "dompurify";

/**
 * 原始 HTML 白名单：限制在排版标签内（TECH_DESIGN 6.8）。
 * 覆盖 markdown-it 自身产出的全部标签（标题、表格、任务列表复选框、脚注）
 * 以及常见排版 HTML，脚本 / iframe / 表单 / 对象等一律不在白名单中。
 */
const ALLOWED_TAGS = [
  "a",
  "abbr",
  "b",
  "blockquote",
  "br",
  "code",
  "dd",
  "del",
  "details",
  "div",
  "dl",
  "dt",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "input",
  "ins",
  "kbd",
  "li",
  "mark",
  "ol",
  "p",
  "pre",
  "s",
  "section",
  "small",
  "span",
  "strong",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
];

const FORBID_TAGS = [
  "script",
  "style",
  "iframe",
  "frame",
  "object",
  "embed",
  "form",
  "button",
  "select",
  "textarea",
  "link",
  "meta",
  "base",
];

const config = {
  ALLOWED_TAGS,
  FORBID_TAGS,
  // 事件属性（on*）与 javascript: 链接由 DOMPurify 默认规则移除；
  // style 属性会破坏阅读器主题与布局，一并移除。
  FORBID_ATTR: ["style"],
  ALLOW_DATA_ATTR: true,
};

// 原始 HTML 中的 <img> 不能直接带 src 加载：统一转为 data-md-src，
// 交给 DocumentChunk 复用已有的本地路径解析、远程图片开关与预览逻辑。
let hookInstalled = false;
function installImgHook() {
  if (hookInstalled) return;
  hookInstalled = true;
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.nodeName !== "IMG") return;
    if (node.hasAttribute("data-md-src")) {
      node.removeAttribute("src");
      node.removeAttribute("srcset");
      return;
    }
    const src = node.getAttribute("src");
    node.removeAttribute("src");
    node.removeAttribute("srcset");
    if (src) node.setAttribute("data-md-src", src);
  });
}

/** 对单个渲染分块执行白名单净化（按块执行，避免长文档造成长任务）。 */
export function sanitizeHtml(html: string): string {
  installImgHook();
  return DOMPurify.sanitize(html, config);
}
