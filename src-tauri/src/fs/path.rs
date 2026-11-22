use crate::error::AppError;
use std::path::{Path, PathBuf};

const MD: &[&str] = &["md", "markdown", "mdown", "mkd", "mkdn"];

/// 校验扩展名与可读性，返回规范化后的绝对路径。
pub fn validate_path(raw: &str) -> Result<PathBuf, AppError> {
    let input = raw.trim();
    if input.is_empty() {
        return Err(AppError::not_found("未选择文件"));
    }

    let path = Path::new(input);
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();

    if ext == "mdx" {
        return Err(AppError::unsupported_type("MDX 文档，本期不支持"));
    }
    if !MD.contains(&ext.as_str()) {
        return Err(AppError::unsupported_type(
            "仅支持 .md、.markdown、.mdown、.mkd、.mkdn 文件",
        ));
    }

    // canonicalize 同时完成存在性校验，并消除相对路径与符号链接。
    let full = std::fs::canonicalize(path)?;
    let meta = std::fs::metadata(&full)?;
    if !meta.is_file() {
        return Err(AppError::not_found("该路径不是文件"));
    }

    Ok(full)
}
