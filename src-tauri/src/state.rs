use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

pub const MAX_RECENT: usize = 20;
/// 阅读位置记录上限：超出时按 updated_at 保留最近的一批。
pub const MAX_POSITIONS: usize = 200;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub theme: String,
    pub font_size: u8,
    pub line_height: String,
    pub width: String,
    pub font_family: String,
    pub restore_position: bool,
    pub auto_reload: bool,
    pub load_remote_images: bool,
    pub render_html: bool,
    pub sidebar_open: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "system".into(),
            font_size: 16,
            line_height: "normal".into(),
            width: "medium".into(),
            font_family: "sans".into(),
            restore_position: true,
            auto_reload: true,
            load_remote_images: false,
            render_html: false,
            sidebar_open: true,
        }
    }
}

impl Settings {
    /// 前端传入的值不可信：越界值回落到默认值。
    pub fn sanitized(mut self) -> Self {
        let defaults = Settings::default();
        self.font_size = self.font_size.clamp(14, 22);
        if !["system", "light", "dark", "sepia"].contains(&self.theme.as_str()) {
            self.theme = defaults.theme;
        }
        if !["compact", "normal", "loose"].contains(&self.line_height.as_str()) {
            self.line_height = defaults.line_height;
        }
        if !["narrow", "medium", "wide"].contains(&self.width.as_str()) {
            self.width = defaults.width;
        }
        if !["sans", "serif"].contains(&self.font_family.as_str()) {
            self.font_family = defaults.font_family;
        }
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub path: String,
    pub name: String,
    pub dir: String,
    pub opened_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadingPosition {
    pub anchor_id: Option<String>,
    pub offset: f64,
    pub percent: f64,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentItem {
    pub path: String,
    pub name: String,
    pub dir: String,
    pub opened_at: u64,
    pub missing: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapState {
    pub settings: Settings,
    pub recent: Vec<RecentItem>,
    pub positions: HashMap<String, ReadingPosition>,
}

pub struct AppState {
    pub settings: Mutex<Settings>,
    pub recent: Mutex<Vec<RecentEntry>>,
    pub positions: Mutex<HashMap<String, ReadingPosition>>,
    dir: PathBuf,
}

impl AppState {
    pub fn load(dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&dir);

        let settings = read_json::<Settings>(&dir.join("settings.json"))
            .map(Settings::sanitized)
            .unwrap_or_default();
        let recent = read_json::<Vec<RecentEntry>>(&dir.join("recent.json")).unwrap_or_default();
        let mut positions =
            read_json::<HashMap<String, ReadingPosition>>(&dir.join("positions.json"))
                .unwrap_or_default();
        prune_positions(&mut positions);

        Self {
            settings: Mutex::new(settings),
            recent: Mutex::new(recent),
            positions: Mutex::new(positions),
            dir,
        }
    }

    pub fn save_settings(&self) {
        let value = self.settings.lock().unwrap_or_else(|e| e.into_inner()).clone();
        write_json(&self.dir.join("settings.json"), &value);
    }

    fn save_recent(&self) {
        let value = self.recent.lock().unwrap_or_else(|e| e.into_inner()).clone();
        write_json(&self.dir.join("recent.json"), &value);
    }

    pub fn save_positions(&self) {
        let value = self.positions.lock().unwrap_or_else(|e| e.into_inner()).clone();
        write_json(&self.dir.join("positions.json"), &value);
    }

    /// 记录最近打开：去重后置顶，最多保留 20 条。
    pub fn remember(&self, path: &str, name: &str, dir: &str) {
        let key = path.to_lowercase();
        {
            let mut list = self.recent.lock().unwrap_or_else(|e| e.into_inner());
            list.retain(|entry| entry.path.to_lowercase() != key);
            list.insert(
                0,
                RecentEntry {
                    path: path.to_string(),
                    name: name.to_string(),
                    dir: dir.to_string(),
                    opened_at: now_millis(),
                },
            );
            list.truncate(MAX_RECENT);
        }
        self.save_recent();
    }

    pub fn recent_items(&self) -> Vec<RecentItem> {
        let list = self.recent.lock().unwrap_or_else(|e| e.into_inner());
        list.iter()
            .map(|entry| RecentItem {
                path: entry.path.clone(),
                name: entry.name.clone(),
                dir: entry.dir.clone(),
                opened_at: entry.opened_at,
                missing: !Path::new(&entry.path).is_file(),
            })
            .collect()
    }

    pub fn remove_recent(&self, path: &str) {
        let key = path.to_lowercase();
        {
            let mut list = self.recent.lock().unwrap_or_else(|e| e.into_inner());
            list.retain(|entry| entry.path.to_lowercase() != key);
        }
        self.save_recent();
    }

    pub fn put_position(&self, path: &str, position: ReadingPosition) {
        {
            let mut positions = self.positions.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(prev) = positions.get(&path.to_lowercase()) {
                // 位置无实质变化时不重写 positions.json（滚动停止后仍可能反复上报）。
                if !position_changed(prev, &position) {
                    return;
                }
            }
            positions.insert(path.to_lowercase(), position);
            prune_positions(&mut positions);
        }
        self.save_positions();
    }
}

/// 位置是否发生需要落盘的实质变化（锚点或像素/百分比精度超出容差）。
fn position_changed(prev: &ReadingPosition, next: &ReadingPosition) -> bool {
    prev.anchor_id != next.anchor_id
        || (prev.offset - next.offset).abs() >= 1.0
        || (prev.percent - next.percent).abs() >= 0.0005
}

/// 只保留 updated_at 最新的 MAX_POSITIONS 条，避免 positions.json 无限增长。
fn prune_positions(map: &mut HashMap<String, ReadingPosition>) {
    if map.len() <= MAX_POSITIONS {
        return;
    }
    let mut keys: Vec<(String, u64)> = map
        .iter()
        .map(|(key, position)| (key.clone(), position.updated_at))
        .collect();
    keys.sort_by(|a, b| b.1.cmp(&a.1));
    for (key, _) in keys.into_iter().skip(MAX_POSITIONS) {
        map.remove(&key);
    }
}

pub fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// 原子写入：先写临时文件，再整体替换目标文件。
fn write_json<T: Serialize>(path: &Path, value: &T) {
    let Ok(text) = serde_json::to_string_pretty(value) else {
        return;
    };
    let tmp = path.with_extension("tmp");
    if fs::write(&tmp, text).is_err() {
        return;
    }
    if fs::rename(&tmp, path).is_err() {
        let _ = fs::remove_file(&tmp);
    }
}

/// 读取失败时备份损坏文件并返回 None，绝不阻止启动。
fn read_json<T: DeserializeOwned>(path: &Path) -> Option<T> {
    let text = fs::read_to_string(path).ok()?;
    match serde_json::from_str(&text) {
        Ok(value) => Some(value),
        Err(_) => {
            let _ = fs::rename(path, path.with_extension("corrupt"));
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn position(
        anchor: Option<&str>,
        offset: f64,
        percent: f64,
        updated_at: u64,
    ) -> ReadingPosition {
        ReadingPosition {
            anchor_id: anchor.map(str::to_string),
            offset,
            percent,
            updated_at,
        }
    }

    #[test]
    fn position_change_respects_tolerance() {
        let prev = position(Some("intro"), 100.0, 0.25, 1);
        assert!(!position_changed(
            &prev,
            &position(Some("intro"), 100.4, 0.2502, 2)
        ));
        assert!(position_changed(
            &prev,
            &position(Some("intro"), 101.5, 0.25, 3)
        ));
        assert!(position_changed(
            &prev,
            &position(Some("next"), 100.0, 0.25, 4)
        ));
    }

    #[test]
    fn prune_positions_keeps_latest() {
        let mut map = HashMap::new();
        for index in 0..(MAX_POSITIONS + 5) {
            map.insert(
                format!("doc-{index}"),
                position(None, 0.0, 0.0, index as u64),
            );
        }
        prune_positions(&mut map);
        assert_eq!(map.len(), MAX_POSITIONS);
        assert!(!map.contains_key("doc-0"));
        assert!(map.contains_key(&format!("doc-{}", MAX_POSITIONS + 4)));
    }
}
