# Research: 多文档标签页关键决策

## 决策 1：单 worker + 按 docId 路由（非每标签一 worker）

- **Decision**：保留一个共享 Web Worker 单例；`startParse` 不再在每次打开时 `stopWorker()`，worker 不存在时才创建；onmessage 按 `message.docId` 路由到对应 Tab。
- **Rationale**：`markdown.worker.ts` 已用 `docId + version` 标识消息，路由成本极低；切到已解析标签直接复用 `Tab.chunks` 瞬时呈现（满足 SC-001），不触发重解析。
- **Alternatives rejected**：每标签独立 worker（资源浪费、消息分发复杂，违背「轻量」定位）；切标签时重解析（违反 SC-001 瞬时切换）。

## 决策 2：活动投影（active projection）保持消费者零改动

- **Decision**：store 同时维护 `tabs[]`（真相源）与一组顶层镜像字段（活动标签视图），所有变更经统一提交刷新投影。
- **Rationale**：现有消费者（Reader / Toc / SearchBar / Toolbar / App / DocumentChunk 等）全部读 `state.doc` / `state.chunks` 等单数选择器。投影方式让它们零改动，大幅降低回归风险。项目记忆显示状态层曾出现 StrictMode 双调用、位置恢复等隐蔽 bug，应避免大面积触碰。
- **Alternatives rejected**：全部消费者改读 `state.activeTab?.doc`（触点过多、易漏、回归面大）。

## 决策 3：阅读位置模块不重构

- **Decision**：`position.ts` 保持现状（path-keyed map）；仅在 `activateTab` / `closeTab` 入口处显式 `flushPosition()`。
- **Rationale**：`positions` 已是 path-keyed，内存中持有各标签最新位置；恢复 effect 已按 `doc.id:version` 触发，active doc 引用变化即重跑。零改动避开历史 bug 区。
- **Risk 覆盖**：`current` 为单槽；切标签时的显式 flush 保证离开标签落盘，关窗时 `onCloseRequested` 再 flush 一次兜底。

## 决策 4：文件监视器只看活动标签（沿用现状，零改动）

- **Decision**：`useDocumentWatcher` 读活动投影 `doc.id/path`，随 active 切换自动 stop/start。
- **Rationale**：现有 effect 已 key on `[docId, docPath]`，投影切换即触发启停；事件回调 guard `store.doc.id === payload.docId` 天然只处理活动标签。完全符合 spec「非活动标签不监视，切回显示最后快照」。Rust 侧 `watcher.rs` 本就是单文件监视，无需改。

## 决策 5：切标签时清空搜索状态

- **Decision**：切换 active 标签时清空 `useSearchStore`（query / matches / 高亮），关闭搜索条。
- **Rationale**：spec 边界要求搜索结果互不串扰；搜索索引本就按 `doc.id:version` 重建（Reader effect），清空查询避免 A 的命中残留在 B。
- **Alternatives rejected**：每标签存一份搜索状态（复杂度高、使用价值低，YAGNI）。

## 决策 6：打开语义路由

| 入口 | 行为 |
| --- | --- |
| 启动路径 / 单实例转发 / 拖拽 / 文件资源管理器 / 最近列表 / 打开对话框 | `openFile`：同路径复用并激活，否则新开标签 |
| 文档内本地 `.md` 链接点击（`DocumentChunk`） | `navigateInCurrentTab`：当前标签内替换文档 |
| `reopenDocument` / `retryAsUtf8` | 重新读取当前路径，留在当前标签 |
| 拖拽多个 `.md` | 全部打开为标签（首个激活），移除「一次只能打开一个」提示 |

依据：spec Assumptions「打开文件即新开标签、文档内本地链接在当前标签内导航」。

## 决策 7：Rust 侧零改动

`open_document` / `reload_document` / watcher 均按 docId / path 工作，前端多标签不影响后端契约；`watcher.rs` 单文件监视与「只看活动标签」一致。

## 需实现的新文件 / 组件

- `src/components/TabBar.tsx` — 标签栏 UI（标签项 + 关闭按钮）
- `src/components/TabBar.css`（或并入 global.css）— 标签栏样式
- `src/stores/document.ts` — 重构为 tabs + 投影
- `src/App.tsx` — 渲染 TabBar、拖拽打开全部、标题跟随 active
- `src/components/DocumentChunk.tsx` — 本地链接改走 `navigateInCurrentTab`
- `src/stores/search.ts`（或 App）— 切标签时清空搜索
