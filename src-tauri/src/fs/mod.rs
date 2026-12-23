mod decode;
mod path;

pub use decode::read_document;
pub use path::{has_viewable_ext, validate_path};

use serde::Serialize;

/// 单次打开/重载的结果。字段与 TECH_DESIGN 5.2 保持一致。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentPayload {
    pub id: String,
    pub path: String,
    pub dir: String,
    pub name: String,
    pub content: String,
    pub encoding: String,
    pub size: u64,
    pub modified_at: u64,
    pub version: u64,
}
