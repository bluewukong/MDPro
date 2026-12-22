# Implementation Plan: 阅读体验增强（多标签 / 代码块 / 图片缩放 / macOS）

**Branch**: `main` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-reader-enhancements/spec.md`

> 本 spec 覆盖 4 个用户故事，按优先级分批落地。本计划当前仅记录 **User Story 1（多文档标签页，P1）** 的实现；User Story 2–4 待后续迭代时在此追加。

## Summary

在一个窗口内同时打开多份 Markdown 文档，以顶部标签页切换：切换瞬时呈现已解析内容（不重新解析），各标签独立保留阅读位置与目录；重复打开同一路径复用标签；文档内本地 `.md` 链接在当前标签内导航。核心做法是把单文档状态重构为「`tabs[]` 真相源 + 活动投影」，单 worker 按 `docId + version` 路由消息，现有消费者（Reader / Toc / Search / watcher / print）读投影零改动。详见 [research.md](./research.md)、[data-model.md](./data-model.md)、[quickstart.md](./quickstart.md)。

## Technical Context

**Language/Version**: TypeScript 5.7（前端）、Rust 1.77+（Tauri 后端）、React 19

**Primary Dependencies**: Tauri 2、React 19、Zustand 5、markdown-it（Worker 内解析）、Vite 6

**Storage**: 本地文件 `%APPDATA%\com.mdpro.reader\`（`settings.json` / `recent.json` / `positions.json`）；阅读位置按 `path.toLowerCase()` 为 key，天然支持多文档共存

**Testing**: 无自动化测试框架；以 `npx tsc --noEmit`、`npm run build` 与 [quickstart.md](./quickstart.md) 手动场景验证

**Target Platform**: Windows（WebView2）；macOS 为后续故事（User Story 4）

**Project Type**: desktop-app（Tauri 2 只读 Markdown 阅读器）

**Performance Goals**: 切换到已加载标签正文 1 秒内可见（SC-001，复用已解析 `chunks`，不触发重解析）

**Constraints**: 只读、不引入编辑能力；不引入重型 UI 依赖（TabBar 用原生 CSS + CSS 变量）；严格 CSP 不放宽；React StrictMode 下不出现状态回归

**Scale/Scope**: 单窗口多标签，不做标签拖拽排序 / 分屏（本期范围之外，见 spec Assumptions）

## Constitution Check

`.specify/memory/constitution.md` 仅含占位模板内容，无实际门禁条款；本改动遵循「只读、面向开发者、安全默认」定位，无违规项。检查通过（Phase 0 前 / Phase 1 后均通过）。

## Project Structure

### Documentation (this feature)

```text
specs/001-reader-enhancements/
├── spec.md          # 特性规格（4 个用户故事）
├── plan.md          # 本文件（实现计划与进度记录）
├── research.md      # 7 项关键架构决策
├── data-model.md    # Tab 数据模型与状态变迁
└── quickstart.md    # 手动验证场景
```

### Source Code (repository root)

```text
src/
├── components/
│   ├── TabBar.tsx        # 新增：标签栏 UI
│   ├── App.tsx           # 改：渲染 TabBar、拖拽打开全部、切标签清搜索
│   └── DocumentChunk.tsx # 改：本地链接走当前标签导航
├── stores/
│   └── document.ts       # 改：核心重构——tabs + 活动投影 + worker 路由
├── reader/
│   ├── position.ts       # 未改（path-keyed，切/关标签前 flushPosition）
│   └── watcher.ts        # 未改（读活动投影，只监视活动标签）
└── styles/
    └── global.css        # 改：追加 .tab-bar 样式
src-tauri/                # 未改（Rust 侧契约按 docId/path，不受多标签影响）
```

**Structure Decision**: 保持单项目结构。状态层采用「真相源 `tabs[]` + `activeTabId` + 顶层活动投影」折中：既获得多标签并存能力，又让所有现有消费者零改动，把回归面压到最小（详见 research.md 决策 2）。

## Implementation Tasks (User Story 1)

1. 重构 `src/stores/document.ts`：引入 `Tab` 类型、`tabs` / `activeTabId`、`projectionFor` 投影刷新；`openFile` 改为复用或新开；新增 `navigateInCurrentTab` / `activateTab` / `closeTab`；worker 改为单例按 `docId + version` 路由；用 `openSeq` 单调序号保证「最后打开的标签获得激活」。
2. 新增 `src/components/TabBar.tsx`：标签项（文件名 + 状态点 + 关闭按钮），活动态高亮。
3. `src/styles/global.css` 追加 `.tab-bar` 样式，跟随主题变量。
4. `src/App.tsx`：渲染 TabBar（专注模式隐藏）；拖拽打开全部 `.md`（首个激活、其余后台）；`activeTabId` 变化时清空搜索。
5. `src/components/DocumentChunk.tsx`：文档内本地 `.md` 链接改走 `navigateInCurrentTab`。
6. 验证：`npx tsc --noEmit`、`npm run build` 通过；对照 quickstart 手动场景回归。
7. 更新 README（中英文）特性列表与已知限制、spec.md 状态；重建 exe；提交推送。

## Complexity Tracking

无 Constitution 违规，无需填写。
