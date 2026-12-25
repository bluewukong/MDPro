//! 启动页内置示例文档（阶段一 P0）：集中展示 MDPro 作为专业技术文档阅读器的核心能力，
//! 包括 GitHub Callout、带编号的数学公式、可放大的 Mermaid 图表、代码块、表格与任务列表。
//!
//! 设计约束：
//! - 纯文本，不含图片（避免 CSP data: 与资源加载问题）。
//! - 走完整的 Worker 解析 + 主线程渲染管线，与真实文档行为一致。
//! - 不读磁盘、不进最近记录、不记阅读位置（由 stores/document / reader/watcher / Reader 联合兜底）。

import type { DocumentPayload } from "../shared/ipc";

export const SAMPLE_DOCUMENT_ID = "mdpro-sample-doc";
export const SAMPLE_DOCUMENT_PATH = "mdpro://sample";
export const SAMPLE_DOCUMENT_NAME = "示例文档.md";

// 用常量插值代码围栏，避免在模板字符串里转义反引号。
const F = "```";

export const SAMPLE_MARKDOWN = `# MDPro 示例文档

欢迎使用 **MDPro**。这份示例集中展示专业技术文档阅读器的核心能力，可直接体验渲染效果；如需打开自己的文档，点击启动页的「打开文件」即可。

---

## 1. GitHub Callout

MDPro 兼容 GitHub 风格的提示语法（\`> [!NOTE]\` 等），并提供本地化标题与三套主题配色。

> [!NOTE]
> 这是一条 NOTE 提示，用于补充说明性信息。

> [!TIP] 高效技巧
> 这是一条带自定义标题的 TIP，方括号后可跟任意文本作为标题。

> [!IMPORTANT]
> 重要信息：关键结论或必须遵守的约定，请务必阅读。

> [!WARNING]
> 警告：此操作可能产生预期之外的副作用。

> [!CAUTION]
> 危险：可能导致数据丢失或不可恢复的后果。

提示块与普通引用块一样支持 **加粗**、\`行内代码\` 与 [链接](#链接)。

## 2. 数学公式

行内公式：质能方程 $E = mc^2$，欧拉恒等式 $e^{i\\pi} + 1 = 0$。

块级公式支持 \\tag 编号与 \\begin{aligned} 对齐：

$$
\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}
\\tag{1}
$$

麦克斯韦方程组：

$$
\\begin{aligned}
\\nabla \\cdot \\mathbf{E} &= \\frac{\\rho}{\\varepsilon_0} \\\\
\\nabla \\cdot \\mathbf{B} &= 0 \\\\
\\nabla \\times \\mathbf{E} &= -\\frac{\\partial \\mathbf{B}}{\\partial t} \\\\
\\nabla \\times \\mathbf{B} &= \\mu_0 \\mathbf{J} + \\mu_0 \\varepsilon_0 \\frac{\\partial \\mathbf{E}}{\\partial t}
\\end{aligned}
\\tag{2}
$$

> 悬停块级公式，右上角会出现「复制」按钮，可一键复制 LaTeX 源码。

## 3. Mermaid 图表

MDPro 原生渲染 Mermaid 图表，无需额外配置。

流程图：

${F}mermaid
flowchart LR
    A[开始] --> B{条件判断}
    B -->|是| C[执行]
    B -->|否| D[结束]
    C --> D
${F}

时序图：

${F}mermaid
sequenceDiagram
    participant U as 用户
    participant A as 应用
    participant W as Worker
    U->>A: 打开文档
    A->>W: 解析 Markdown
    W-->>A: 返回 HTML 分块
    A-->>U: 渲染内容
${F}

> 悬停图表，可「放大」全屏查看（支持拖拽与滚轮缩放），或「复制」Mermaid 源码。

## 4. 代码块

代码块支持语法高亮、行号、折叠与一键复制（仅复制纯源码，不含行号）：

${F}rust
fn main() {
    let name = "MDPro";
    println!("Hello, {}!", name);
}
${F}

长代码块可折叠，避免占用过多阅读空间。

## 5. 表格与任务列表

| 能力 | 状态 | 说明 |
| --- | :---: | --- |
| 数学公式 | 支持 | 行内 / 块级、\\tag 编号、复制源码 |
| Mermaid 图表 | 支持 | 放大查看、复制源码 |
| GitHub Callout | 支持 | 五种类型、自定义标题 |
| 代码块 | 支持 | 行号、折叠、复制源码 |

- [x] 打开 Markdown / JSON / YAML 等文档
- [x] 渲染公式与图表
- [x] 多标签、阅读位置恢复
- [ ] 开始你的创作

---

享受纯粹的阅读体验。`;

/** 构造一个虚拟的示例文档负载，绕过磁盘读取与文件监视。 */
export function buildSampleDocument(): DocumentPayload {
  return {
    id: SAMPLE_DOCUMENT_ID,
    path: SAMPLE_DOCUMENT_PATH,
    dir: "",
    name: SAMPLE_DOCUMENT_NAME,
    content: SAMPLE_MARKDOWN,
    encoding: "utf-8",
    size: SAMPLE_MARKDOWN.length,
    modifiedAt: 0,
    version: 1,
    sample: true,
  };
}
