use crate::error::AppError;
use crate::fs::{has_viewable_ext, read_document, validate_path, DocumentPayload};
use std::collections::hash_map::DefaultHasher;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, UNIX_EPOCH};
use serde::Deserialize;
use tauri::State;

/// 记录每个文档当前版本号，保证前端可以丢弃过期消息。
pub struct DocRegistry(Mutex<HashMap<String, u64>>);

impl DocRegistry {
    pub fn new() -> Self {
        Self(Mutex::new(Default::default()))
    }

    fn next_version(&self, id: &str) -> u64 {
        let mut map = self.0.lock().unwrap_or_else(|e| e.into_inner());
        let version = map.entry(id.to_string()).or_insert(0);
        *version += 1;
        *version
    }
}

struct DirScopeEntry {
    dir: String,
    count: usize,
}

/// 已打开文档所在目录的引用计数：首个标签打开时放行 asset 协议，
/// 最后一个标签关闭时回收，避免白名单随使用时长无限累积。
pub struct DirScope(Mutex<HashMap<String, DirScopeEntry>>);

impl DirScope {
    pub fn new() -> Self {
        Self(Mutex::new(Default::default()))
    }

    fn key(dir: &str) -> String {
        dir.trim_end_matches(['\\', '/']).to_lowercase()
    }

    /// 计数 +1，返回是否为该目录的首次放行。
    pub fn acquire(&self, dir: &str) -> bool {
        if dir.is_empty() {
            return false;
        }
        let mut map = self.0.lock().unwrap_or_else(|e| e.into_inner());
        let entry = map
            .entry(Self::key(dir))
            .or_insert_with(|| DirScopeEntry {
                dir: dir.to_string(),
                count: 0,
            });
        entry.count += 1;
        entry.count == 1
    }

    /// 计数 -1；归零时移除并返回原始目录路径，供调用方禁止访问。
    pub fn release(&self, dir: &str) -> Option<String> {
        if dir.is_empty() {
            return None;
        }
        let key = Self::key(dir);
        let mut map = self.0.lock().unwrap_or_else(|e| e.into_inner());
        let entry = map.get_mut(&key)?;
        if entry.count > 1 {
            entry.count -= 1;
            return None;
        }
        map.remove(&key).map(|removed| removed.dir)
    }
}

fn doc_id(path: &Path) -> String {
    let mut hasher = DefaultHasher::new();
    path.to_string_lossy().to_lowercase().hash(&mut hasher);
    format!("doc-{:x}", hasher.finish())
}

fn modified_at(path: &Path) -> u64 {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command(async)]
pub fn open_document(
    app: tauri::AppHandle,
    path: String,
    force_encoding: Option<String>,
    registry: State<'_, DocRegistry>,
    scope: State<'_, DirScope>,
    state: State<'_, crate::state::AppState>,
) -> Result<DocumentPayload, AppError> {
    let full = validate_path(&path)?;
    let decoded = read_document(&full, force_encoding.as_deref())?;
    let size = std::fs::metadata(&full).map(|m| m.len()).unwrap_or(0);
    let id = doc_id(&full);
    let dir = full
        .parent()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();

    // 仅允许加载该文档目录及其子目录内的资源（TECH_DESIGN 6.7）；
    // 同目录多标签共享一次放行，关闭标签时由 release_document_dir 回收。
    if !dir.is_empty() && scope.acquire(&dir) {
        use tauri::Manager;
        let _ = app.asset_protocol_scope().allow_directory(&dir, true);
    }

    let name = full
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let full_path = full.to_string_lossy().into_owned();

    state.remember(&full_path, &name, &dir);

    Ok(DocumentPayload {
        version: registry.next_version(&id),
        id,
        name,
        dir,
        path: full_path,
        content: decoded.content,
        encoding: decoded.encoding,
        size,
        modified_at: modified_at(&full),
    })
}

/// 外部变更后重读文档，携带新 version；不重置最近记录、不重复配置 asset 作用域。
#[tauri::command(async)]
pub fn reload_document(
    doc_id: String,
    reason: Option<String>,
    registry: State<'_, DocRegistry>,
    watcher: State<'_, crate::watcher::DocWatcher>,
) -> Result<DocumentPayload, AppError> {
    let _ = reason; // 预留：前端可传 "external" / "manual" 用于日志，当前不输出。
    let path = watcher
        .path_of(&doc_id)
        .ok_or_else(|| AppError::new("not_watched", "未找到该文档的监视器，请重新打开"))?;
    let full = validate_path(&path.to_string_lossy())?;
    let decoded = read_document(&full, None)?;
    let size = std::fs::metadata(&full).map(|m| m.len()).unwrap_or(0);
    let mtime = modified_at(&full);
    let dir = full
        .parent()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();
    let name = full
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let full_path = full.to_string_lossy().into_owned();
    let version = registry.next_version(&doc_id);
    watcher.update_meta(&doc_id, mtime, size);

    Ok(DocumentPayload {
        version,
        id: doc_id,
        name,
        dir,
        path: full_path,
        content: decoded.content,
        encoding: decoded.encoding,
        size,
        modified_at: mtime,
    })
}

#[tauri::command]
pub fn get_bootstrap_state(state: State<'_, crate::state::AppState>) -> crate::state::BootstrapState {
    let settings = state
        .settings
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone();
    let positions = state
        .positions
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone();

    crate::state::BootstrapState {
        settings,
        recent: state.recent_items(),
        positions,
    }
}

#[tauri::command(async)]
pub fn save_settings(
    settings: crate::state::Settings,
    state: State<'_, crate::state::AppState>,
) -> crate::state::Settings {
    let sanitized = settings.sanitized();
    *state
        .settings
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = sanitized.clone();
    state.save_settings();
    sanitized
}

#[tauri::command(async)]
pub fn save_reading_state(
    path: String,
    anchor_id: Option<String>,
    offset: f64,
    percent: f64,
    state: State<'_, crate::state::AppState>,
) {
    if path.is_empty() {
        return;
    }
    state.put_position(
        &path,
        crate::state::ReadingPosition {
            anchor_id,
            offset,
            percent: percent.clamp(0.0, 1.0),
            updated_at: crate::state::now_millis(),
        },
    );
}

#[tauri::command]
pub fn remove_recent(path: String, state: State<'_, crate::state::AppState>) -> Vec<crate::state::RecentItem> {
    state.remove_recent(&path);
    state.recent_items()
}

/// 关闭标签后释放文档目录的 asset 访问许可；目录引用归零时才真正回收。
#[tauri::command]
pub fn release_document_dir(
    app: tauri::AppHandle,
    dir: String,
    scope: State<'_, DirScope>,
) {
    if let Some(dir) = scope.release(&dir) {
        use tauri::Manager;
        let _ = app.asset_protocol_scope().forbid_directory(&dir, true);
    }
}

/// 启动时由文件关联或命令行传入的文档路径。
#[tauri::command]
pub fn get_startup_path(state: State<'_, crate::StartupPath>) -> Option<String> {
    state.0.clone()
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntryInfo {
    name: String,
    path: String,
    is_dir: bool,
    is_viewable: bool,
}

/// 列出目录下可阅读的条目（子目录 + Markdown / JSON 文件），供侧栏资源管理器使用。
#[tauri::command(async)]
pub fn list_directory(dir: String) -> Result<Vec<DirEntryInfo>, AppError> {
    let canonical = Path::new(&dir)
        .canonicalize()
        .map_err(|e| AppError::io(format!("无法访问文件夹：{e}")))?;

    if !canonical.is_dir() {
        return Err(AppError::new("not_a_directory", "该路径不是文件夹"));
    }

    let mut entries = Vec::new();
    for item in std::fs::read_dir(&canonical)
        .map_err(|e| AppError::io(format!("读取文件夹失败：{e}")))?
    {
        let Ok(item) = item else { continue };
        let name = item.file_name().to_string_lossy().into_owned();
        let Ok(file_type) = item.file_type() else { continue };
        let is_dir = file_type.is_dir();
        let is_viewable = file_type.is_file() && has_viewable_ext(&name);
        if !is_dir && !is_viewable {
            continue;
        }
        entries.push(DirEntryInfo {
            name,
            path: item.path().to_string_lossy().into_owned(),
            is_dir,
            is_viewable,
        });
    }

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(entries)
}

/// 外链只允许 http / https / mailto，并交给系统默认程序（PRD FR-11）。
#[tauri::command]
pub fn open_external(url: String) -> Result<(), AppError> {
    let trimmed = url.trim();
    let scheme = trimmed
        .split(':')
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();

    if !matches!(scheme.as_str(), "http" | "https" | "mailto") {
        return Err(AppError::new(
            "blocked_url",
            "仅允许打开 http / https / mailto 链接",
        ));
    }

    tauri_plugin_opener::open_url(trimmed, None::<&str>)
        .map_err(|e| AppError::io(format!("打开链接失败：{e}")))
}

/// GitHub latest release 返回体中只取需要的字段，其余忽略。
#[derive(Deserialize)]
struct GithubRelease {
    tag_name: String,
    html_url: String,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LatestRelease {
    pub tag: String,
    pub url: String,
}

/// 复用全局 HTTP 客户端并设置超时，避免网络挂起时「检查更新」永不返回。
fn update_client() -> Result<&'static reqwest::Client, AppError> {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    if let Some(client) = CLIENT.get() {
        return Ok(client);
    }
    let built = reqwest::Client::builder()
        .user_agent("MDPro-Updater")
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| {
            AppError::new("update_check_failed", format!("无法创建网络客户端：{e}"))
        })?;
    Ok(CLIENT.get_or_init(|| built))
}

/// 拉取 GitHub 最新发布版本，供前端「检查更新」使用。
/// 网络请求在 Rust 端完成，渲染层无需放宽 CSP 的 connect-src。
#[tauri::command]
pub async fn get_latest_release() -> Result<LatestRelease, AppError> {
    let client = update_client()?;

    let resp = client
        .get("https://api.github.com/repos/bluewukong/MDPro/releases/latest")
        .send()
        .await
        .map_err(|e| {
            if e.is_timeout() {
                AppError::new("update_check_failed", "检查更新超时，请检查网络后重试")
            } else {
                AppError::new("update_check_failed", format!("网络请求失败：{e}"))
            }
        })?;

    if !resp.status().is_success() {
        return Err(AppError::new(
            "update_check_failed",
            format!("GitHub 返回状态码 {}", resp.status()),
        ));
    }

    let release: GithubRelease = resp.json().await.map_err(|e| {
        AppError::new("update_check_failed", format!("解析返回内容失败：{e}"))
    })?;

    Ok(LatestRelease {
        tag: release.tag_name,
        url: release.html_url,
    })
}
