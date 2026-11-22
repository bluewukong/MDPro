use serde::Serialize;
use std::io::ErrorKind;

/// 前端按 `code` 映射到 PRD FR-12 的恢复动作，`message` 仅用于展示。
#[derive(Debug, Clone, Serialize)]
pub struct AppError {
    pub code: String,
    pub message: String,
}

impl AppError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
        }
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new("not_found", message)
    }

    pub fn permission_denied(message: impl Into<String>) -> Self {
        Self::new("permission_denied", message)
    }

    pub fn unsupported_type(message: impl Into<String>) -> Self {
        Self::new("unsupported_type", message)
    }

    pub fn encoding_unknown(message: impl Into<String>) -> Self {
        Self::new("encoding_unknown", message)
    }

    pub fn io(message: impl Into<String>) -> Self {
        Self::new("io_error", message)
    }
}

impl From<std::io::Error> for AppError {
    fn from(err: std::io::Error) -> Self {
        match err.kind() {
            ErrorKind::NotFound => AppError::not_found("文件不存在或已被移动"),
            ErrorKind::PermissionDenied => AppError::permission_denied("无法读取该文件"),
            _ => {
                // Windows 上文件被其他程序独占打开时返回 OS 错误 32 / 33。
                let busy = matches!(err.raw_os_error(), Some(32) | Some(33));
                if busy {
                    AppError::new("file_busy", "文件正被其他程序占用")
                } else {
                    AppError::io(format!("读取文件失败：{err}"))
                }
            }
        }
    }
}
