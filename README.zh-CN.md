# MDPro

> **Just Read Markdown.**
>
> The Best Markdown Reader for Developers · Built for the AI Coding Era.

面向开发者的只读 Markdown 阅读器，为 AI 编程时代而生。不做编辑、不建库、不联网，双击 `.md` 即读，关掉即走。同一个窗口也能打开常伴文档左右的 JSON、YAML、XML、TOML、INI 文件。

[English](README.md) | 简体中文

[GitHub](https://github.com/bluewukong/MDPro) · [Gitee 镜像](https://gitee.com/bluewukong/MDPro)

[![release](https://img.shields.io/github/v/release/bluewukong/MDPro?label=release&logo=github)](https://github.com/bluewukong/MDPro/releases/latest)
[![Gitee 发行版](https://img.shields.io/badge/Gitee-v0.2.0-C71D23)](https://gitee.com/bluewukong/MDPro/releases)
[![下载安装包](https://img.shields.io/badge/Download-x64_setup.exe-24C8DB?logo=windows&logoColor=white)](#下载与安装)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS-lightgrey)
![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)

![MDPro 阅读视图](docs/images/reading.png)

## 为什么选择 MDPro

AI 编程时代，Agent 每天生成大量 Markdown——PRD、技术方案、变更日志、架构图说明。想读这些文档时，往往要启动一个重型 IDE：界面复杂、容易误改、还得等它加载。MDPro 只做阅读：不做编辑、不建库、不联网，双击 `.md` 就呈现排版良好的正文，关掉即走。

## 特性

- **排版可控**：字号 14–22 px、三档行高、三档内容宽度，另有等宽与衬线字体可选
- **四套主题**：跟随系统 / 浅色 / 深色 / 护眼，全部为手工调校的配色变量
- **目录联动**：侧栏目录随滚动高亮当前章节，支持折叠与点击跳转
- **多文档标签页**：一个窗口内可同时打开多份文档，顶部标签切换瞬时呈现且不重新解析，各标签独立保留阅读位置与目录；重复打开同一路径复用标签（文档内本地 `.md` 链接指向已打开文档时同样复用原标签，不再产生重复标签），一次拖拽多个文件可全部打开，标签栏支持完整键盘操作（`←` / `→` 切换、`Home` / `End` 跳首尾）
- **数学公式**：支持行内 `$...$` 与块级 `$$...$$` 公式（KaTeX 渲染），技术文档与学习资料中的方程、矩阵可正确显示；块级公式支持 `\tag{}` 编号，悬停显示复制 LaTeX 源码按钮
- **Mermaid 图表**：识别 ` ```mermaid ` 代码块并渲染流程图、时序图、类图等，切换主题时自动重绘配色；点击图表可全屏放大（拖动 / 滚轮缩放 / 双击复位），悬停可复制 Mermaid 源码
- **GitHub 提示块（Callout）**：兼容 `> [!NOTE]`、`[!TIP]`、`[!IMPORTANT]`、`[!WARNING]`、`[!CAUTION]` 语法，渲染为带样式的提示块（支持自定义标题），三套主题配色与 GitHub 对齐
- **代码块增强**：每个代码块左侧显示连续行号，标题栏可一键折叠/展开并复制纯源码（不含行号与折叠标记）；打印时自动隐藏行号与操作栏
- **结构化配置文件**：JSON / JSONC / JSONL、YAML、XML（含 `.xsd` `.xsl` `.plist` `.xaml` `.csproj` `.props` `.targets` `.nuspec`）、TOML 与 INI / `.cfg` / `.conf` / `.properties` 自动格式化并语法高亮，复用代码块的行号、折叠、复制与搜索能力；JSON 解析失败时按原文显示并给出提示
- **图片预览缩放与拖动**：支持本地相对路径图片解析，点击图片打开全屏预览，滚轮以光标为中心缩放（0.25×–8×），按住拖动平移，双击复位，Esc 或点击背景关闭
- **全文搜索**：`Ctrl+F` 检索全文，命中项高亮，显示「第 n / 共 m 项」，回车逐项跳转
- **链接悬停预览**：鼠标悬停在链接上时，左下角显示该链接的实际目标——本地相对路径解析为绝对路径，远程链接与锚点原样展示
- **外部变更刷新**：文件被其他工具修改后自动重载并保持阅读位置；标签在后台期间发生的修改会在切回时被检测并提示，文件被删除时保留只读快照
- **阅读位置记忆**：按文件记住滚动位置与所在章节，下次打开直接回到原处；可在「设置 → 阅读行为」中关闭
- **打印 / 导出 PDF**：`Ctrl+P` 调用系统打印，打印样式固定浅色并自动隐藏界面装饰
- **文件浏览**：侧栏「文件」标签可在当前目录内逐级浏览，列出子目录（含隐藏目录）与所有可阅读文件，随时返回文档所在文件夹
- **最近打开**：起始页与侧栏「最近」标签共享最近阅读记录，支持移除
- **内置示例文档**：启动页提供一份示例，集中展示提示块、带编号公式、可放大 Mermaid 图表、代码块、表格与任务列表，打开自己的文件前即可体验渲染效果
- **安全默认**：文档内容中的 JavaScript 永不执行，不上传任何数据，远程图片与资源默认拦截（可在设置中显式开启）；外部链接交给系统浏览器打开，源文件绝不被修改
- **跨平台**：提供 Windows 安装包与 macOS `.dmg`/`.app`，核心阅读功能在两个平台行为一致

支持 CommonMark 常规语法，以及表格、任务列表、脚注与 YAML front matter。自动识别 UTF-8 / GBK 等编码。

## 截图

| 全文搜索 | 文件浏览 |
| --- | --- |
| ![全文搜索](docs/images/search.png) | ![文件浏览](docs/images/files.png) |

| 深色主题 | 排版设置 |
| --- | --- |
| ![深色主题](docs/images/dark.png) | ![排版设置](docs/images/settings.png) |

## 下载与安装

Release 同时发布在 GitHub 与 Gitee，任选可访问的一方下载：

| 下载 | GitHub | Gitee | 说明 |
| --- | --- | --- | --- |
| `MDPro_0.2.0_x64-setup.exe` | [下载](https://github.com/bluewukong/MDPro/releases/download/v0.2.0/MDPro_0.2.0_x64-setup.exe) | [下载](https://gitee.com/bluewukong/MDPro/releases/download/v0.2.0/MDPro_0.2.0_x64-setup.exe) | NSIS 安装包，按当前用户安装，注册 `.md` `.markdown` `.mdown` `.mkd` `.mkdn` 文件关联，无需管理员权限 |
| `mdpro.exe` | [下载](https://github.com/bluewukong/MDPro/releases/download/v0.2.0/mdpro.exe) | [下载](https://gitee.com/bluewukong/MDPro/releases/download/v0.2.0/mdpro.exe) | 免安装单文件，下载后直接运行，不写入注册表 |
| macOS `.dmg` / `.app` | [最新 Release](https://github.com/bluewukong/MDPro/releases/latest) | [发行版列表](https://gitee.com/bluewukong/MDPro/releases) | 从最新 Release 获取；未签名，首次打开按下方指引放行 |

Windows 版依赖 WebView2 运行时（Windows 11 与较新的 Windows 10 已内置）。安装包未做代码签名，首次运行可能出现 SmartScreen「未知发布者」提示，选择「仍要运行」即可。

macOS 版未做代码签名与公证，首次打开会被 Gatekeeper 拦截：右键应用选择「打开」，或在「系统设置 → 隐私与安全性」中点击「仍要打开」，之后即可正常运行。

## 使用

| 操作 | 快捷键 |
| --- | --- |
| 打开文件 | `Ctrl+O` |
| 全文搜索 | `Ctrl+F`，`Enter` 下一个 / `Shift+Enter` 上一个 |
| 打印 / 导出 PDF | `Ctrl+P` |
| 设置 | `Ctrl+,` |
| 专注模式 | `Ctrl+Shift+F` |
| 重置字号 | `Ctrl+0` |
| 调整字号 | `Ctrl + 滚轮` |
| 跳到文首 / 文末 | `Ctrl+Home` / `Ctrl+End` |
| 切换标签页 | 焦点在标签栏时按 `←` / `→`（`Home` / `End` 跳首尾） |
| 逐层关闭弹层 | `Esc` |

文件还可以通过拖拽入窗、命令行参数或文件关联直接打开（文件关联注册 Markdown 扩展名）。结构化文件（JSON、YAML、XML、TOML、INI）可从打开对话框、侧栏文件浏览、拖拽或命令行打开。

## 从源码构建

### 环境要求

- Windows 10 及以上，或 macOS 12 及以上
- [Node.js](https://nodejs.org/) 20+
- [Rust](https://www.rust-lang.org/tools/install) 1.77+
- Windows：WebView2 运行时；macOS：Xcode Command Line Tools（`xcode-select --install`）

### 命令

```bash
npm install

# 开发模式（前端热更新 + Tauri 窗口）
npm run tauri dev

# 生产构建，产出可执行文件与安装包
npm run tauri build
```

构建产物：

- Windows：`src-tauri/target/release/mdpro.exe`（免安装单文件）、`src-tauri/target/release/bundle/nsis/MDPro_x.y.z_x64-setup.exe`（NSIS 安装包）
- macOS：`src-tauri/target/release/bundle/macos/MDPro.app`、`src-tauri/target/release/bundle/dmg/MDPro_x.y.z_{arch}.dmg`

提交前请确保类型检查、测试与 Rust 编译通过：

```bash
npx tsc --noEmit
npm test                                   # 前端单元测试（Vitest）
cd src-tauri && cargo test                 # Rust 单元测试
```

CI 中的 `Check` 工作流会在每次 push 与 pull request 时，在 Windows 与 macOS 上运行同样的类型检查与测试。

## 项目结构

```
src/
  components/     界面组件（工具栏、标签页、侧栏、目录、搜索条、设置面板等）
  stores/         zustand 状态（文档、设置、搜索、界面）
  reader/         Worker 通信、阅读位置、搜索高亮、打印、文件监视
  renderer/       Markdown 解析 Worker 与分块工具、Mermaid、KaTeX、结构化文本格式化与着色
  shared/         IPC 类型定义与可读格式列表
  styles/         全局样式与主题变量
src-tauri/
  src/commands/   IPC 命令（打开、保存位置、列目录、重载、回收目录资源许可）
  src/fs/         文档读取、编码识别、路径校验
  src/watcher.rs  基于 notify 的文件监视
  src/state.rs    设置 / 最近记录 / 阅读位置的持久化
doc/              PRD 与技术设计文档
docs/images/      README 截图
```

### 实现要点

- Markdown 在 Web Worker 中解析，长文档按字符上限切块流式渲染（切点优先选块级闭合标签，避免切断表格与代码块），确保输入始终不阻塞
- 结构化文件在同一个 Worker 内完成格式化与着色，输出为代码块 HTML，直接复现行号、折叠、复制与搜索能力，无需额外代码路径
- 搜索基于渲染后提取的纯文本索引，用 CSS Custom Highlight API 标记命中区间，不修改 DOM
- 文件监视监听父目录并做去抖，通过 `mtime + size` 判定真实变化；切回后台标签时会与上次保存的基线比对一次，避免遗漏未激活期间的修改
- 文件读写与持久化命令在非主线程执行；asset 协议目录许可按目录引用计数，在目录下最后一个标签关闭时回收
- 阅读位置写入做了防抖与去重，`positions.json` 仅保留最近更新的 200 条记录

## 数据存储

配置与状态在 Windows 上存放于 `%APPDATA%\com.mdpro.reader\`（macOS 上为 `~/Library/Application Support/com.mdpro.reader/`）：

| 文件 | 内容 |
| --- | --- |
| `settings.json` | 主题、排版、开关类设置 |
| `recent.json` | 最近打开记录（最多 20 条） |
| `positions.json` | 各文档的阅读位置（仅保留最近更新的 200 条） |

删除该目录即可恢复默认状态。

## 已知限制

- 定位为只读阅读器，不提供任何编辑能力
- 预编译版本覆盖 Windows 与 macOS（Linux 暂不在范围内）
- 超过 20 MB 的文档暂不支持打开
- 安装包未签名

## 文档

- [产品需求文档](doc/PRD.md)
- [技术设计文档](doc/TECH_DESIGN.md)
- [性能基准](doc/PERF.md)

## 贡献

欢迎 issue 与 pull request。提交前请：

1. 从 `master` 切出特性分支
2. 保证 `npx tsc --noEmit`、`npm test` 与 `cargo test`（在 `src-tauri` 下）通过
3. 在 PR 描述中说明改动动机与验证方式

引入新功能前，建议先在 issue 中讨论，避免与「只读、面向开发者、安全默认」的产品定位冲突。

## 许可证

[MIT](LICENSE)
