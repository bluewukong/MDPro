//! 监听当前文档所在目录，过滤目标文件，200 ms 去抖后通知前端（TECH_DESIGN 5.6 / 7.3）。
//!
//! 单文档阅读器：同一时刻只监视一个文档，切换文档时释放旧监视器。

use notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{new_debouncer, DebounceEventResult};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

const DEBOUNCE_MS: u64 = 200;

#[derive(Clone)]
struct WatchEntry {
    doc_id: String,
    path: PathBuf,
    last_mtime: u64,
    last_size: u64,
    invalid: bool,
}

#[derive(Default)]
struct Inner {
    /// 以规范化文件路径为键，单文档阅读器通常只有一条。
    entries: HashMap<PathBuf, WatchEntry>,
}

/// 受 Tauri 管理的全局监视器状态。
pub struct DocWatcher {
    inner: Arc<Mutex<Inner>>,
    debouncer: Mutex<Option<notify_debouncer_mini::Debouncer<RecommendedWatcher>>>,
}

impl DocWatcher {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(Inner::default())),
            debouncer: Mutex::new(None),
        }
    }

    /// 根据 docId 反查规范化文件路径，供 reload_document 使用。
    pub fn path_of(&self, doc_id: &str) -> Option<PathBuf> {
        let inner = self.inner.lock().ok()?;
        inner
            .entries
            .values()
            .find(|e| e.doc_id == doc_id)
            .map(|e| e.path.clone())
    }

    /// 重载成功后更新基线 mtime/size，避免重复触发。
    pub fn update_meta(&self, doc_id: &str, mtime: u64, size: u64) {
        if let Ok(mut inner) = self.inner.lock() {
            for entry in inner.entries.values_mut() {
                if entry.doc_id == doc_id {
                    entry.last_mtime = mtime;
                    entry.last_size = size;
                    entry.invalid = false;
                }
            }
        }
    }
}

#[tauri::command]
pub fn start_watch(
    app: AppHandle,
    doc_id: String,
    path: String,
    expected_mtime: Option<u64>,
    expected_size: Option<u64>,
    watcher: tauri::State<'_, DocWatcher>,
) -> Result<(), String> {
    let canonical = match PathBuf::from(&path).canonicalize() {
        Ok(path) => path,
        Err(e) => {
            // 文档在后台期间已被删除/移动：前端传入预期基线时通知标记失效，
            // 避免切回标签后静默展示过期内容。
            if expected_mtime.is_some() {
                let _ = app.emit(
                    "document:invalid",
                    &InvalidPayload {
                        doc_id: doc_id.clone(),
                        reason: "deleted".to_string(),
                    },
                );
                return Ok(());
            }
            return Err(format!("无法解析文件路径：{e}"));
        }
    };
    let parent = canonical
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| canonical.clone());

    let (current_mtime, current_size) = file_meta(&canonical).unwrap_or((0, 0));
    // 以后台标签上次读取时的元数据作为基线，注册后立即比对一次（见下方
    // process_change），从而发现标签未激活期间发生的外部修改。
    let mtime = expected_mtime.unwrap_or(current_mtime);
    let size = expected_size.unwrap_or(current_size);

    // 单文档阅读器：启动新监视前清空旧条目，保证回调里不会误匹配。
    {
        let mut inner = watcher
            .inner
            .lock()
            .map_err(|e| format!("监视器状态损坏：{e}"))?;
        inner.entries.clear();
        inner.entries.insert(
            canonical.clone(),
            WatchEntry {
                doc_id: doc_id.clone(),
                path: canonical.clone(),
                last_mtime: mtime,
                last_size: size,
                invalid: false,
            },
        );
    }

    let inner = Arc::clone(&watcher.inner);
    let app_for_cb = app.clone();
    let mut debouncer = new_debouncer(
        Duration::from_millis(DEBOUNCE_MS),
        move |res: DebounceEventResult| {
            handle_events(res, &app_for_cb, &inner);
        },
    )
    .map_err(|e| format!("创建文件监视器失败：{e}"))?;

    debouncer
        .watcher()
        .watch(&parent, RecursiveMode::NonRecursive)
        .map_err(|e| format!("监视目录失败：{e}"))?;

    {
        let mut slot = watcher
            .debouncer
            .lock()
            .map_err(|e| format!("监视器状态损坏：{e}"))?;
        *slot = Some(debouncer);
    }

    // 立即与基线比对一次：文件未变则无事件；离开期间被修改或删除则发出
    // document:changed / document:invalid，交给前端按现有逻辑处理。
    let inner_for_check = Arc::clone(&watcher.inner);
    process_change(&app, &inner_for_check, &doc_id, &canonical);
    Ok(())
}

#[tauri::command]
pub fn stop_watch(watcher: tauri::State<'_, DocWatcher>) {
    if let Ok(mut slot) = watcher.debouncer.lock() {
        slot.take();
    }
    if let Ok(mut inner) = watcher.inner.lock() {
        inner.entries.clear();
    }
}

/// 去抖回调：在 notify 线程执行，只做路径过滤与状态比较，不读文件内容。
fn handle_events(res: DebounceEventResult, app: &AppHandle, inner: &Mutex<Inner>) {
    let events = match res {
        Ok(events) => events,
        Err(err) => {
            let _ = app.emit(
                "watch:error",
                &WatchErrorPayload {
                    doc_id: String::new(),
                    message: format!("文件监视错误：{err}"),
                },
            );
            return;
        }
    };
    if events.is_empty() {
        return;
    }

    let mut affected: Vec<(String, PathBuf)> = Vec::new();
    if let Ok(guard) = inner.lock() {
        for event in &events {
            // 不能用 canonicalize 匹配：文件被删除后它必然失败，删除事件会被漏掉。
            for entry in guard.entries.values() {
                if same_path(&event.path, &entry.path)
                    && !affected.iter().any(|(id, _)| id == &entry.doc_id)
                {
                    affected.push((entry.doc_id.clone(), entry.path.clone()));
                }
            }
        }
    }

    for (doc_id, path) in affected {
        process_change(app, inner, &doc_id, &path);
    }
}

fn process_change(app: &AppHandle, inner: &Mutex<Inner>, doc_id: &str, path: &Path) {
    match file_meta(path) {
        Some((mtime, size)) => {
            let (prev_mtime, prev_size, was_invalid) = {
                let guard = inner.lock().unwrap_or_else(|e| e.into_inner());
                guard
                    .entries
                    .values()
                    .find(|e| e.doc_id == doc_id)
                    .map(|e| (e.last_mtime, e.last_size, e.invalid))
                    .unwrap_or((0, 0, false))
            };
            // mtime/size 变化，或文件刚从失效状态恢复，都触发刷新。
            if mtime != prev_mtime || size != prev_size || was_invalid {
                let _ = app.emit(
                    "document:changed",
                    &ChangedPayload {
                        doc_id: doc_id.to_string(),
                        modified_at: mtime,
                    },
                );
            }
        }
        None => {
            let already_invalid = {
                let guard = inner.lock().unwrap_or_else(|e| e.into_inner());
                guard
                    .entries
                    .values()
                    .find(|e| e.doc_id == doc_id)
                    .map(|e| e.invalid)
                    .unwrap_or(false)
            };
            if !already_invalid {
                if let Ok(mut guard) = inner.lock() {
                    for entry in guard.entries.values_mut() {
                        if entry.doc_id == doc_id {
                            entry.invalid = true;
                        }
                    }
                }
                let _ = app.emit(
                    "document:invalid",
                    &InvalidPayload {
                        doc_id: doc_id.to_string(),
                        reason: "deleted".to_string(),
                    },
                );
            }
        }
    }
}

/// 路径比较键：去掉 Windows 的 `\\?\` 前缀、统一分隔符并忽略大小写。
fn normalize_path(path: &Path) -> String {
    let raw = path.to_string_lossy();
    let s = raw.as_ref();
    let trimmed = s.strip_prefix(r"\\?\").unwrap_or(s);
    trimmed.replace('/', "\\").to_lowercase()
}

fn same_path(a: &Path, b: &Path) -> bool {
    normalize_path(a) == normalize_path(b)
}

fn file_meta(path: &Path) -> Option<(u64, u64)> {
    let meta = std::fs::metadata(path).ok()?;
    let mtime = meta
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_millis() as u64;
    Some((mtime, meta.len()))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ChangedPayload {
    doc_id: String,
    modified_at: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InvalidPayload {
    doc_id: String,
    reason: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WatchErrorPayload {
    doc_id: String,
    message: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_path_strips_windows_prefix_and_unifies_separators() {
        assert_eq!(
            normalize_path(Path::new(r"\\?\D:\Docs\Readme.MD")),
            r"d:\docs\readme.md"
        );
        assert_eq!(
            normalize_path(Path::new("/Users/a/Doc.md")),
            r"\users\a\doc.md"
        );
    }

    #[test]
    fn same_path_ignores_prefix_and_case() {
        assert!(same_path(
            Path::new(r"\\?\C:\A\b.md"),
            Path::new(r"c:\a\B.MD")
        ));
        assert!(!same_path(Path::new(r"C:\A\b.md"), Path::new(r"C:\A\c.md")));
    }
}
