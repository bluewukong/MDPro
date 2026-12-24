use crate::error::AppError;
use std::path::{Path, PathBuf};

/// 应用内可阅读的文档扩展名（Markdown + 结构化文本），与前端 shared/formats.ts 保持一致。
pub const VIEWABLE_EXTS: &[&str] = &[
    // Markdown
    "md", "markdown", "mdown", "mkd", "mkdn",
    // JSON
    "json", "jsonc", "jsonl",
    // YAML
    "yaml", "yml",
    // XML 及常见衍生后缀
    "xml", "xsd", "xsl", "xslt", "plist", "xaml", "csproj", "props", "targets", "nuspec",
    // 配置
    "ini", "cfg", "conf", "properties", "toml",
];

/// 单文档大小上限：避免超大文件一次性读入内存并跨 IPC 传输。
pub const MAX_DOCUMENT_BYTES: u64 = 20 * 1024 * 1024;

/// 判断路径或文件名是否为可阅读文档。
pub fn has_viewable_ext(path: &str) -> bool {
    Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| VIEWABLE_EXTS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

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
    if !VIEWABLE_EXTS.contains(&ext.as_str()) {
        return Err(AppError::unsupported_type(
            "仅支持 Markdown、JSON、YAML、XML、TOML、INI 等文本文件",
        ));
    }

    // canonicalize 同时完成存在性校验，并消除相对路径与符号链接。
    let full = std::fs::canonicalize(path)?;
    let meta = std::fs::metadata(&full)?;
    if !meta.is_file() {
        return Err(AppError::not_found("该路径不是文件"));
    }
    if meta.len() > MAX_DOCUMENT_BYTES {
        return Err(AppError::new(
            "file_too_large",
            "文件超过 20 MB，暂不支持打开",
        ));
    }

    Ok(full)
}
