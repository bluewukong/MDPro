# MDPro 技术方案

> **Just Read Markdown.** — The Best Markdown Reader for Developers · Built for the AI Coding Era.

面向开发者的只读 Markdown 阅读器技术设计文档。

| 项目 | 内容 |
| --- | --- |
| 版本 | v0.1 |
| 日期 | 2026-11-21 |
| 状态 | 待评审 |
| 关联文档 | [PRD.md](./PRD.md)、[PRD.html](./PRD.html) |

> 本文档描述实现方式。产品行为、范围与验收口径以 PRD 为准；两者冲突时先修订 PRD，再同步本文档。

---

## 1. 目标与约束

### 1.1 非功能约束

| 项目 | 约束 |
| --- | --- |
| 运行平台 | Windows 10 1803 及以上、Windows 11（已发布）；macOS 规划中；x64 为主，ARM64 待定 |
| 安装方式 | 当前用户安装，不要求管理员权限 |
| 运行形态 | 单实例、单窗口单文档；无常驻后台服务、无托盘常驻 |
| 网络 | 全部阅读功能离线可用；默认不发起任何网络请求 |
| 安装包 | 目标小于 15 MB [Assumption, TBD] |
| 冷启动 | 目标 2 秒内出现可操作窗口 [Assumption, TBD] |
| 内存 | 常规文档目标低于 200 MB [Assumption, TBD] |
| 安全 | 不执行文档内脚本，不读写用户未主动选择的文件 |

### 1.2 设计原则

1. **原生壳薄，渲染层厚**：Rust 只做文件、编码、监视、状态与系统集成；排版与交互全部交给 WebView2。
2. **主线程不做重活**：Markdown 解析、文本索引、代码高亮放进 Worker，主线程只负责 DOM 提交与用户输入。
3. **安全默认关闭**：原始 HTML、远程资源、脚本执行默认全部禁用，需要用户显式开启。
4. **状态单一来源**：设置、最近记录、阅读位置由 Rust 持久化，前端只持有当前会话的派生状态。
5. **渐进增强**：高亮、公式、图表按需加载；不存在对应语法时不为它付出启动和内存成本。

---

## 2. 技术选型

### 2.1 总表

| 层 | 选型 | 用途 |
| --- | --- | --- |
| 应用壳 | Tauri 2.x | 窗口、菜单、单实例、文件关联、更新、打包 |
| 原生层 | Rust stable | 文件读取、编码识别、文件监视、状态持久化 |
| 渲染容器 | WebView2（Chromium） | HTML/CSS 排版、滚动、搜索高亮 |
| 前端框架 | React + TypeScript + Vite | 界面与交互 |
| 状态管理 | Zustand | 文档、目录、搜索、设置状态 |
| 样式 | 原生 CSS + CSS 变量 + CSS Modules | 主题切换只改变量，避免重排 |
| Markdown | markdown-it 14.x + GFM 插件 | 解析与 HTML 生成 |
| 净化 | DOMPurify | 仅在开启原始 HTML 时使用 |
| 代码高亮 | Shiki（按语言懒加载） | 语法高亮，未知语言降级纯文本 |
| 公式 / 图表 | KaTeX、Mermaid（P1） | 按需动态加载 |
| 搜索高亮 | CSS Custom Highlight API | 不修改 DOM 的高亮，避免重排 |
| 图标 | Lucide | 统一图标语言 |

### 2.2 方案取舍

| 方案 | 结论 | 原因 |
| --- | --- | --- |
| Tauri 2 + WebView2 | **采用** | 安装包 6–10 MB、内存低、Rust 侧面积小 |
| Electron | 备选 | 前端复用最顺，但安装包 100 MB 左右、内存翻倍，与轻量定位冲突 |
| WPF + WebView2 | 备选 | 原生菜单成熟，但两套技术栈并存，打包与更新链路更碎 |
| WPF + Markdig | 不采用 | 表格、高亮、公式、图表都要自建，渲染保真度不足 |
| Avalonia + Markdig | 不采用 | 无 WebView 依赖是优点，但排版能力与生态不足 |

---

## 3. 总体架构

```mermaid
flowchart TB
  subgraph APP["应用进程"]
    subgraph NATIVE["Rust 原生层"]
      READ["文件读取 / 编码识别"]
      WATCH["文件监视"]
      STATE["设置 / 最近记录 / 阅读位置"]
      SYS["单实例 / 文件关联 / 更新"]
    end
    subgraph WEBVIEW["WebView2"]
      UI["React 阅读界面"]
      PARSE["解析 Worker"]
      HL["高亮 Worker"]
      SEARCH["目录 / 搜索高亮"]
    end
    IPC(["Tauri IPC"])
  end
  FILE[("本地 .md 文件")] --> READ
  READ --> IPC
  IPC --> PARSE
  PARSE --> UI
  PARSE --> SEARCH
  PARSE --> HL
  HL --> UI
  WATCH --> IPC
  STATE --> IPC
```

### 3.1 线程模型

| 执行体 | 职责 | 约束 |
| --- | --- | --- |
| Tauri 主线程 | 窗口、菜单、事件循环 | 不做文件解析 |
| Rust 异步任务 | 读取、编码、监视、写状态 | 不阻塞 UI |
| WebView 主线程 | DOM 提交、滚动、输入、快捷键 | 单次任务尽量控制在 16 ms 内 |
| 解析 Worker | Markdown → HTML 分块、目录、纯文本索引 | 每文档独立任务，可取消 |
| 高亮 Worker | 代码块 → 高亮 HTML | 语言按需加载，LRU 缓存 |

### 3.2 IPC 原则

- 只传必要数据：文档正文、编码、版本号、标题列表；不传 DOM 或大对象树。
- 每个文档带单调递增的 `version`，过期消息直接丢弃，避免快速切换文件时串内容。
- 命令全部返回结构化错误码，前端按错误码映射为 PRD FR-12 的恢复动作。
- 大文档按 6.3 分块传输，单条消息控制在 2 MB 以内。

---

## 4. 项目结构

```text
mdpro/
├─ doc/
│  ├─ PRD.md
│  ├─ PRD.html
│  └─ TECH_DESIGN.md
├─ src-tauri/
│  ├─ src/
│  │  ├─ main.rs              # 入口、插件注册、命令注册
│  │  ├─ commands/            # IPC 命令，按领域拆分
│  │  ├─ fs/                  # 读取、编码识别、路径校验
│  │  ├─ watcher.rs           # notify + 去抖
│  │  ├─ state.rs             # 设置、最近记录、阅读位置
│  │  ├─ security.rs          # 资源作用域、外链校验
│  │  └─ error.rs             # 错误码与序列化
│  ├─ capabilities/default.json
│  ├─ tauri.conf.json
│  └─ Cargo.toml
├─ src/
│  ├─ main.tsx
│  ├─ app/                    # 启动页、阅读页、设置页
│  ├─ components/             # 工具栏、目录、搜索条、提示条
│  ├─ renderer/               # HTML 提交、目录、锚点、图片重写
│  ├─ workers/
│  │  ├─ parser.worker.ts
│  │  └─ highlight.worker.ts
│  ├─ stores/                 # Zustand store
│  ├─ styles/                 # 主题变量、排版、打印样式
│  └─ shared/                 # IPC 类型与错误码
├─ package.json
└─ vite.config.ts
```

---

## 5. Rust 原生层

### 5.1 模块职责

| 模块 | 职责 |
| --- | --- |
| `fs` | 读取文件字节、识别编码、校验扩展名与路径、返回元数据 |
| `watcher` | 监听当前文档父目录，过滤目标文件，200 ms 去抖后通知前端 |
| `state` | 读写 `settings.json`、`recent.json`、`positions.json`，原子写入 |
| `security` | 生成 asset 协议允许的目录作用域，校验外链协议 |
| `commands` | 暴露最小命令集，统一错误码 |
| `main` | 注册单实例、窗口状态、对话框、opener、updater 插件 |

### 5.2 命令接口

| 命令 | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `open_document` | `path` | `DocumentPayload` | 校验、读取、识别编码，返回正文与元数据 |
| `reload_document` | `docId`, `reason` | `DocumentPayload` | 外部变更后重读，携带新 `version` |
| `get_bootstrap_state` | — | `settings`, `recent`, `positions` | 启动时一次性加载 |
| `save_reading_state` | `path`, `anchorId`, `offset`, `percent` | `()` | 关闭、切换、失焦时调用 |
| `clear_recent` | — | `()` | 设置页清除记录 |
| `reset_settings` | — | `Settings` | 恢复默认 |
| `open_external` | `url` | `()` | 仅允许 `http` / `https` / `mailto` |
| `start_watch` / `stop_watch` | `docId` | `()` | 切换文档时成对调用 |

`DocumentPayload` 关键字段：

```rust
struct DocumentPayload {
    id: String,
    path: String,
    dir: String,
    name: String,
    content: String,
    encoding: String,   // utf-8 / utf-8-bom / gb18030 / utf-16le ...
    size: u64,
    modified_at: u64,
    version: u64,
}
```

### 5.3 事件

| 事件 | 载荷 | 前端处理 |
| --- | --- | --- |
| `document:changed` | `docId`, `version`, `modifiedAt` | 触发 `reload_document`，保留阅读位置 |
| `document:invalid` | `docId`, `reason` | 进入“文件失效”状态，保留只读快照 |
| `watch:error` | `docId`, `message` | 提示一次，停止重试，不影响阅读 |

### 5.4 编码识别

1. 读取前 4 KB，检测 BOM（UTF-8 / UTF-16 LE / UTF-16 BE）。
2. 无 BOM 时用 `encoding_rs` 严格解码 UTF-8。
3. 失败后用 `chardetng` 给候选，命中 GB18030 / UTF-16 时尝试解码。
4. 仍失败则返回 `EncodingUnknown`，前端提示并允许强制 UTF-8。

识别结果只影响解码，不修改源文件；重新打开时沿用同一策略。

### 5.5 持久化

存储位置：`%APPDATA%/com.mdpro.reader/`

| 文件 | 内容 |
| --- | --- |
| `settings.json` | 主题、字号、行高、宽度、字体、行为开关 |
| `recent.json` | 最近 20 条，含路径、文件名、最后打开时间 |
| `positions.json` | 路径 → `{anchorId, offset, percent, updatedAt}` |
| `window-state.json` | 由窗口状态插件管理 |

写入策略：先写临时文件，再原子替换；解析失败时备份损坏文件并使用默认值。设置文件损坏不得阻止启动。

### 5.6 文件监视

- 使用 `notify` 的推荐后端监听文档所在目录，按文件名过滤。
- 200 ms 去抖，合并编辑器保存产生的事件风暴。
- 通过 `mtime + size` 判断是否真实变化；必要时读取内容做一次哈希比对，避免无意义刷新。
- 文件被删除时先发送 `document:invalid`，前端保留当前内容为只读快照。
- 监视器随文档切换释放，不长期占用整个磁盘目录。

### 5.7 单实例与启动参数

- `tauri-plugin-single-instance` 注册，第二次启动把 `argv` 中的文件路径交给已有窗口。
- 窗口置前并聚焦；若已有文档未保存位置，先落盘再替换。
- 安装器注册文件关联，启动参数与双击行为走同一条 `open_document` 路径。

---

## 6. 渲染管线

### 6.1 处理流程

```text
读取字节 → 解码 → 规范化换行 → 拆分 front matter
        → Worker 解析（markdown-it）
        → 分块 HTML + 标题锚点 + 纯文本索引
        → 主线程分块提交 DOM
        → 可见代码块异步高亮
        → 图片异步重写与加载
```

- 规范化只统一换行为 `\n`，不做其他内容改写。
- front matter 用 `yaml` 解析，仅提取标题、日期、标签等可识别字段，解析失败时按普通文本处理。
- 解析失败不抛出整页错误：返回已解析部分与错误位置，前端进入源码视图兜底。

### 6.2 Worker 协议

| 方向 | 消息 | 说明 |
| --- | --- | --- |
| 主 → Worker | `{type:"parse", docId, version, markdown, options}` | 新文档或外部变更后重新解析 |
| Worker → 主 | `{type:"chunk", docId, version, index, html, headings, textLength}` | 按一级标题切分的 HTML 块 |
| Worker → 主 | `{type:"done", docId, version, headings, frontMatter}` | 全部块发送完成 |
| Worker → 主 | `{type:"error", docId, version, message, offset}` | 解析异常，触发源码兜底 |

- 每个任务携带 `docId + version`，前端丢弃过期版本的消息。
- 切换文档时取消上一个任务，避免旧文档继续占用 CPU。

### 6.3 分块渲染

- 按一级标题切块；没有一级标题时按固定长度切块，保证首屏快速呈现。
- 主线程收到第一块即提交，后续块在 `requestIdleCallback` 中追加，追加时保持滚动锚点。
- 每个块容器使用 `content-visibility: auto` 与 `contain-intrinsic-size`，未进入视口的块不参与布局与绘制。
- 图片预留 `width` / `height` 或 `aspect-ratio`，避免加载完成后推动正文。
- 单独长代码块或超宽表格作为独立块，避免牵动整页布局。

### 6.4 目录与锚点

- 标题文本经 GitHub 风格 slug 化：保留中文、转小写、空格转连字符、去重时追加 `-1`、`-2`。
- 目录树与正文标题共用同一份 `headings` 数据，保证点击与滚动高亮使用同一锚点。
- 滚动时用 `IntersectionObserver` 维护“当前章节”，只在章节切换时更新目录高亮。
- 点击目录跳转时短暂锁定高亮约 300 ms，避免平滑滚动过程中的高亮抖动。

### 6.5 代码高亮

- 解析阶段只输出 `<pre data-lang="rust">`，不阻塞首屏。
- 高亮 Worker 根据可见性与 `IntersectionObserver` 排队，一次处理一个代码块。
- Shiki 语言按需加载，常驻语言集限制在约 20 种 [Assumption]，其余语言首次使用时加载。
- 以“语言 + 代码内容哈希”为键做 LRU 缓存，切换文档后清空。
- 高亮失败或语言不支持时保留纯文本，不改变布局。

### 6.6 搜索与高亮

- Worker 在解析时同步产出规范化纯文本索引（去标签、保留代码块文本、排除 front matter）。
- 主线程输入去抖 200 ms 后向 Worker 请求匹配，返回 `{chunkIndex, start, end}` 列表。
- 使用 CSS Custom Highlight API 注册 `search` 与 `search-current` 两个高亮组，通过 `Range` 标记文本节点，不修改 DOM 结构。
- 不支持 Highlight API 时降级为 `<mark>` 包裹，并在切换搜索时还原原文。
- 当前命中项滚动到视口中部；命中数量展示为“第 n / 共 m 项”。
- 大文档按 6.9 降级：先返回前 200 条命中 [Assumption]，继续输入或按 Enter 时再补全。

### 6.7 图片与资源

- 相对路径基于文档所在目录解析，经 Tauri asset 协议转换为可加载 URL。
- asset 作用域限定在文档目录及其子目录；越界图片显示“已阻止”占位。
- 远程图片不写入 `src`，只记录到 `data-remote-src`，显示占位与“加载图片”按钮。
- 图片使用 `loading="lazy"` 与预留尺寸；加载失败显示替代文本。
- 图片加载成功后可点击放大，放大层使用独立容器，不改变正文布局。

### 6.8 原始 HTML

- 默认 `markdown-it` 设置 `html: false`，原始 HTML 按纯文本转义显示。
- 用户开启后：主线程对每个分块单独执行 DOMPurify，白名单限制在排版标签内。
- 白名单之外的内容一律移除；事件属性、`javascript:` 链接、`iframe`、`form`、`object` 始终禁止。
- 净化按块执行，避免一次性处理整篇文档造成长任务。

### 6.9 大文档降级

| 文档大小 | 实现策略 |
| --- | --- |
| ≤ 2 MB | 正常分块，全部增强开启 |
| 2–10 MB | 首屏优先，代码高亮仅按可见区域触发，搜索限量返回 |
| > 10 MB | 关闭 Mermaid / KaTeX 等重增强，分块长度减小，顶部提示“大文档模式” |

任何降级都不得关闭目录与搜索；不得出现整页空白或滚动阻塞。

---

## 7. 关键交互实现

### 7.1 阅读位置

记录：

```ts
type ReadingPosition = {
  anchorId: string | null; // 最近的标题锚点
  offset: number;          // 标题顶部到视口顶部的像素偏移
  percent: number;         // 无标题时的兜底
};
```

- 滚动时用 rAF 节流，缓存标题元素的 `offsetTop`，避免频繁读取布局。
- 关闭、切换文档、窗口失焦时通过 `save_reading_state` 落盘。
- 恢复时优先按 `anchorId` 与 `offset` 定位；锚点不存在时用 `percent`；都不可用时回到顶部并提示。
- 文档外部变更后，若锚点仍存在则恢复，否则按 PRD 提示“未能恢复原位置”。

### 7.2 主题与字号

- 主题通过根节点 `data-theme` 切换，颜色全部来自 CSS 变量；不重建 DOM。
- 字号与宽度通过根节点 CSS 变量控制，正文使用 `rem` 派生尺寸。
- “跟随系统”监听 `matchMedia('(prefers-color-scheme: dark)')` 变化。
- 切换主题后不改变滚动位置；不触发图片重新加载。

### 7.3 外部变更刷新

1. Rust 收到 `notify` 事件，去抖后发送 `document:changed`。
2. 前端记录当前阅读位置，调用 `reload_document`。
3. 新内容进入解析 Worker，旧版本消息丢弃。
4. 新首块提交后恢复位置，显示 3 秒提示条。
5. 若文件失效，保留旧内容作为只读快照，进入“文件失效”状态。

### 7.4 打印与 PDF

- 使用 WebView2 的 `window.print()` 打开系统打印对话框。
- 打印样式表固定浅色，隐藏侧栏、工具栏、搜索条与提示条。
- 代码块允许折行；表格按页面宽度收缩；图片等比缩放。
- 打印期间暂停文件监视触发的重渲染，避免输出过程中内容变化。

### 7.5 键盘

- 全局快捷键在根容器监听，输入框聚焦时只响应 `Esc`、`Ctrl+F`、`Enter` 等上下文键。
- `Ctrl` + 滚轮缩放时阻止浏览器默认页面缩放，只调整正文字号。
- 专注模式下隐藏 chrome，`Esc` 逐级退出（先关搜索，再退专注）。

---

## 8. 性能设计

| 目标 | 实现手段 | 验证方式 |
| --- | --- | --- |
| 首屏快速可读 | 解析 Worker + 按一级标题分块 + 首块优先提交 | 2 MB 样本文档计时 |
| 滚动流畅 | `content-visibility`、图片预留尺寸、rAF 节流 | Performance 面板长任务检查 |
| 跳转无跳动 | 目录/搜索跳转使用固定落点，图片与代码高亮不改变高度 | 跳转前后截图对比 |
| 主题切换即时 | 纯 CSS 变量，无 DOM 重建 | 切换耗时测量 |
| 内存可控 | 单文档常驻、LRU 高亮缓存、关闭文档释放派生数据 | 任务管理器观察 |
| 搜索不卡顿 | 去抖 + Worker 匹配 + Highlight API | 10 MB 样本输入延迟测量 |

约束：主线程单次任务尽量不超过 16 ms；任何超过 50 ms 的任务都应拆分为 Worker 或分块处理。

---

## 9. 安全设计

### 9.1 CSP

```text
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';
img-src 'self' asset: data:;
font-src 'self';
connect-src 'self' ipc: http://ipc.localhost;
object-src 'none';
frame-src 'none';
base-uri 'none';
form-action 'none';
```

`style-src 'unsafe-inline'` 仅用于 Shiki 生成的行内样式；若可改为类名方案，应进一步收紧。

### 9.2 能力与作用域

- `capabilities/default.json` 只开放：对话框、opener、窗口状态、更新；文件系统不开放通用读写。
- 文件读取走自定义命令，命令内部校验扩展名与路径，并记录本次会话允许的目录。
- asset 协议作用域按当前文档目录动态生成，切换文档时重建。
- 发布版关闭 devtools，关闭全局 `window.__TAURI__` 注入。

### 9.3 内容安全

| 风险 | 处理 |
| --- | --- |
| 文档内脚本 | 不执行；开启 HTML 后仍由 DOMPurify 移除 |
| 事件属性 | 一律移除 |
| `javascript:` 链接 | 拦截，不交给系统浏览器 |
| iframe / form / object | 禁止渲染 |
| 远程图片 | 默认不请求，用户显式加载 |
| 远程样式/字体/脚本 | 永不加载 |
| 外链 | 仅 `http` / `https` / `mailto`，交系统浏览器 |
| 路径穿越 | 解析后的规范化路径必须位于文档目录内 |

### 9.4 隐私

- 不采集使用行为数据，不内置统计 SDK。
- 更新检查仅在用户主动点击时发起，请求不携带文档内容。
- 崩溃信息默认不自动上传，可在本地日志中查看 [TBD]。

---

## 10. 打包与发布

### 10.1 打包配置要点

```json
{
  "bundle": {
    "targets": ["nsis", "msi"],
    "windows": {
      "webviewInstallMode": {
        "type": "downloadBootstrapper",
        "silent": true
      },
      "nsis": {
        "installMode": "currentUser"
      }
    },
    "fileAssociations": [
      {
        "ext": ["md", "markdown", "mdown", "mkd", "mkdn"],
        "name": "Markdown Document",
        "role": "Viewer"
      }
    ]
  }
}
```

> 字段以 Tauri 2 当前稳定版为准，实施时对照官方 schema 校验。

### 10.2 发布流水线

1. 检出代码，安装 Node、pnpm、Rust stable 与 Windows 构建工具。
2. `pnpm install` → `pnpm build`（TypeScript 检查 + Vite 构建）。
3. `cargo tauri build` 输出 NSIS 与 MSI。
4. 使用代码签名证书签名安装包与可执行文件。
5. 生成更新清单并用 minisign 私钥签名。
6. 上传安装包、签名与更新清单，发布版本说明。

### 10.3 WebView2 交付

- 默认安装包内置在线 bootstrapper，联网环境自动补齐。
- 额外产出离线安装包，供内网或无法访问微软服务器的环境使用。
- 启动时检测 WebView2 是否可用；不可用时给出明确指引，而不是白屏。

### 10.4 更新

- P0 只做手动检查与跳转下载。
- P1 接入 `tauri-plugin-updater`：签名校验失败拒绝安装，安装失败保留当前版本可继续使用。

---

## 11. 测试策略

| 层级 | 工具 | 覆盖内容 |
| --- | --- | --- |
| Rust 单测 | `cargo test` | 编码识别、路径校验、状态读写、错误码 |
| 渲染快照 | Vitest | CommonMark / GFM 样例、front matter、异常输入 |
| 组件测试 | Vitest + Testing Library | 目录、搜索条、设置、提示条 |
| UI 端到端 | Playwright | 打开、跳转、搜索、主题切换、专注模式 |
| 打包后 e2e | `tauri-driver` | 安装包启动、文件关联、单实例、外部变更 |
| 性能 | 自定义基准脚本 | 2 MB / 10 MB 样本的首屏、滚动、搜索延迟 |
| 安全 | 恶意 Markdown 样本集 | 脚本、事件属性、`javascript:` 链接、路径穿越、远程资源 |

兼容性矩阵：Windows 10 1803 / 22H2、Windows 11；100% / 150% / 200% 缩放；浅色与深色系统主题。

---

## 12. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| WebView2 缺失或被企业策略禁用 | 无法启动 | 安装时检测 + bootstrapper + 离线安装包 + 明确提示 |
| Shiki 语言与主题缓存占用内存 | 长时间阅读内存上涨 | 限制常驻语言集、LRU、切换文档释放 |
| 超大文档 IPC 与 DOM 压力 | 卡顿、白屏 | 分块传输、首块优先、大文档模式 |
| 开启 HTML 后净化成本高 | 打开变慢 | 按块净化、白名单收紧、默认关闭 |
| 中文字体与高 DPI 排版差异 | 行高与宽度观感不一致 | 系统字体族兜底、在 150% / 200% 缩放下回归 |
| SmartScreen 与杀软误报 | 用户无法安装 | 代码签名、稳定构建、尽早提交微软 |
| 更新密钥管理失误 | 更新链断裂 | 私钥离线保存，CI 通过密钥服务签名 |

---

## 13. 实施顺序

| 阶段 | 内容 | 完成标志 |
| --- | --- | --- |
| M0 骨架 | Tauri + Vite + React 工程、打开文件、编码识别、基础渲染 | 双击样例文档可读 |
| M1 阅读 | 目录、主题、排版、专注模式、阅读位置 | 关闭再打开可续读 |
| M2 定位与变更 | 搜索、文件监视、打印 / PDF | 搜索可跳转，外部修改可刷新 |
| M3 分发 | 安装包、文件关联、签名、错误页与安全加固 | 干净机器可安装并使用 |
| M4 P1 | 多标签、文件夹浏览、KaTeX、Mermaid、自动更新 | 按 PRD P1 逐项验收 |

---

## 14. 依赖清单

| 依赖 | 版本约束 | 用途 |
| --- | --- | --- |
| `tauri` | 2.x | 应用壳 |
| `tauri-plugin-single-instance` | 2.x | 单实例 |
| `tauri-plugin-window-state` | 2.x | 窗口状态 |
| `tauri-plugin-dialog` | 2.x | 文件选择 |
| `tauri-plugin-opener` | 2.x | 外链打开 |
| `tauri-plugin-updater` | 2.x | 更新（P1） |
| `notify` + `notify-debouncer-mini` | 最新稳定 | 文件监视 |
| `encoding_rs` + `chardetng` | 最新稳定 | 编码识别 |
| `serde` / `serde_json` | 1.x | 状态序列化 |
| `react` / `react-dom` | 18 或 19 | 界面 |
| `typescript` | 5.x | 类型 |
| `vite` | 最新稳定 | 构建 |
| `markdown-it` + GFM 插件 | 14.x | 解析 |
| `dompurify` | 3.x | HTML 净化 |
| `shiki` | 最新稳定 | 代码高亮 |
| `yaml` | 2.x | front matter |
| `zustand` | 5.x | 状态管理 |

> 版本以初始化项目时的稳定版为准；升级前跑完渲染快照与端到端用例。

---

*本文档描述实现方案，产品行为以 PRD 为准。*
