# Data Model: 多文档标签页

对应 spec User Story 1 / FR-001 ~ FR-006。

## Tab（标签页运行时视图）

一个已打开文档的运行时容器；多标签并存、互不干扰。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `string` | 标签 ID，取文档会话 ID（`DocumentPayload.id`），全局唯一 |
| `doc` | `DocumentPayload` | 文档载荷（path / name / dir / content / version） |
| `chunks` | `string[]` | 已解析的 HTML 分块；切标签时保留，不重解析 |
| `headings` | `Heading[]` | 目录数据 |
| `frontMatter` | `Record<string, unknown> \| null` | front matter |
| `parsing` | `boolean` | 是否仍在解析 |
| `sourceFallback` | `boolean` | 是否降级为源码视图 |
| `pendingReload` | `boolean` | 外部变更待刷新横幅 |
| `invalid` | `boolean` | 文件失效（保留只读快照） |

## Store 形状（重构后 `useDocumentStore`）

**真相源**：
- `tabs: Tab[]` — 所有打开的标签
- `activeTabId: string \| null` — 当前活动标签

**活动投影**（与现有消费者兼容，随 `activeTabId` 自动刷新）：
`doc`, `chunks`, `headings`, `frontMatter`, `parsing`, `sourceFallback`, `pendingReload`, `invalid`

**保留的顶层字段**：`status`, `error`, `failedPath`, `notice`, `recent`

**不变式**：
- `activeTabId === null  ⟺  tabs.length === 0`
- 活动投影字段恒等于 `tabs.find(t => t.id === activeTabId)` 的对应值
- 所有写操作（新增/更新/移除标签、切换活动）结束时统一刷新投影

## 状态变迁

| 触发 | 变迁 |
| --- | --- |
| `openFile(path)` 无同路径标签 | push 新 Tab → 设为 active → 启动解析 |
| `openFile(path)` 有同路径标签 | `activateTab(existingId)`（复用，不重复） |
| `navigateInCurrentTab(path)` | 替换当前 active Tab 的 doc → 重新解析（标签 id 不变） |
| `activateTab(id)` | flush 离开标签位置 → 改 activeTabId → 刷新投影 |
| `closeTab(id)` | flush → 移除 Tab；若关闭的是 active 则激活相邻标签；无剩余 → `activeTabId = null` → 起始页 |
| worker 消息（chunk/done/error） | 按 `docId` 找到对应 Tab 更新；若该 Tab active 则同步刷新投影 |

## 阅读位置（沿用现有模块，不重构）

`src/reader/position.ts` 已按 `path.toLowerCase()` 为 key 存储位置，天然支持多文档共存。
- `current` 为单槽：切标签 / 关标签前显式调用 `flushPosition()` 落盘离开标签。
- Reader 恢复 effect 读取 `getStoredPosition(activeDoc.path)`，active doc 引用变化即重跑恢复。

## 搜索状态（本期取舍）

搜索不做「每标签独立会话」。切换 active 标签时清空 `useSearchStore` 的 query / matches / 高亮并关闭搜索条，保证标签间搜索结果不串扰。
