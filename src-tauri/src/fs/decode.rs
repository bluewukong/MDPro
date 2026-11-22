use crate::error::AppError;
use encoding_rs::{Encoding, GB18030, UTF_16BE, UTF_16LE, UTF_8};
use std::borrow::Cow;
use std::path::Path;

pub struct Decoded {
    pub content: String,
    pub encoding: String,
}

/// 读取文件并识别编码。识别策略见 PRD 7.2 / TECH_DESIGN 5.4。
pub fn read_document(path: &Path, force: Option<&str>) -> Result<Decoded, AppError> {
    let bytes = std::fs::read(path)?;
    decode(&bytes, force)
}

fn decode(bytes: &[u8], force: Option<&str>) -> Result<Decoded, AppError> {
    if let Some(label) = force {
        let (encoding, name) = match label {
            "gb18030" => (GB18030, "gb18030"),
            "utf-16le" => (UTF_16LE, "utf-16le"),
            "utf-16be" => (UTF_16BE, "utf-16be"),
            _ => (UTF_8, "utf-8"),
        };
        return Ok(Decoded {
            content: encoding.decode_with_bom_removal(bytes).0.into_owned(),
            encoding: name.to_string(),
        });
    }

    if let Some(rest) = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        return Ok(Decoded {
            content: String::from_utf8_lossy(rest).into_owned(),
            encoding: "utf-8-bom".into(),
        });
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        return Ok(Decoded {
            content: UTF_16LE.decode(rest).0.into_owned(),
            encoding: "utf-16le".into(),
        });
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFE, 0xFF]) {
        return Ok(Decoded {
            content: UTF_16BE.decode(rest).0.into_owned(),
            encoding: "utf-16be".into(),
        });
    }

    if let Ok(text) = std::str::from_utf8(bytes) {
        return Ok(Decoded {
            content: text.to_string(),
            encoding: "utf-8".into(),
        });
    }

    // 无 BOM 且非 UTF-8：按 PRD 顺序尝试 GB18030、UTF-16 大小端。
    let mut detector = chardetng::EncodingDetector::new();
    detector.feed(bytes, true);
    let guessed: &'static Encoding = detector.guess(None, true);

    let mut candidates: Vec<(&'static Encoding, &'static str)> = Vec::new();
    if is_supported(guessed) {
        candidates.push((guessed, encoding_label(guessed)));
    }
    candidates.push((GB18030, "gb18030"));
    candidates.push((UTF_16LE, "utf-16le"));
    candidates.push((UTF_16BE, "utf-16be"));

    for (encoding, name) in candidates {
        if let Some(text) = strict_decode(encoding, bytes) {
            return Ok(Decoded {
                content: text,
                encoding: name.into(),
            });
        }
    }

    Err(AppError::encoding_unknown("无法识别文件编码"))
}

fn is_supported(encoding: &'static Encoding) -> bool {
    std::ptr::eq(encoding, GB18030)
        || std::ptr::eq(encoding, UTF_16LE)
        || std::ptr::eq(encoding, UTF_16BE)
}

fn encoding_label(encoding: &'static Encoding) -> &'static str {
    if std::ptr::eq(encoding, GB18030) {
        "gb18030"
    } else if std::ptr::eq(encoding, UTF_16LE) {
        "utf-16le"
    } else if std::ptr::eq(encoding, UTF_16BE) {
        "utf-16be"
    } else {
        "utf-8"
    }
}

/// 严格解码：存在非法字节或解码结果不像文本时返回 None。
fn strict_decode(encoding: &'static Encoding, bytes: &[u8]) -> Option<String> {
    let decoded: Cow<'_, str> = encoding.decode_without_bom_handling_and_without_replacement(bytes)?;
    let text = decoded.into_owned();
    if looks_like_text(&text) {
        Some(text)
    } else {
        None
    }
}

/// 排除二进制内容：控制字符（除换行、制表）比例过高时判定为非文本。
fn looks_like_text(text: &str) -> bool {
    if text.is_empty() {
        return true;
    }
    let mut control = 0usize;
    let mut total = 0usize;
    for ch in text.chars() {
        total += 1;
        if ch.is_control() && !matches!(ch, '\n' | '\r' | '\t') {
            control += 1;
        }
        // 早期退出，避免为超大二进制串做全量扫描。
        if control > 32 && control * 200 > total {
            return false;
        }
    }
    control * 200 <= total
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = "# 标题\n\n中文正文，包含标点。\n";

    #[test]
    fn decodes_plain_utf8() {
        let decoded = decode(SAMPLE.as_bytes(), None).unwrap();
        assert_eq!(decoded.content, SAMPLE);
        assert_eq!(decoded.encoding, "utf-8");
    }

    #[test]
    fn strips_utf8_bom() {
        let mut bytes = vec![0xEF, 0xBB, 0xBF];
        bytes.extend_from_slice(SAMPLE.as_bytes());
        let decoded = decode(&bytes, None).unwrap();
        assert_eq!(decoded.content, SAMPLE);
        assert_eq!(decoded.encoding, "utf-8-bom");
    }

    #[test]
    fn decodes_gb18030_without_bom() {
        let (bytes, _, _) = GB18030.encode(SAMPLE);
        let decoded = decode(&bytes, None).unwrap();
        assert_eq!(decoded.content, SAMPLE);
        assert_eq!(decoded.encoding, "gb18030");
    }

    #[test]
    fn rejects_binary() {
        // PNG 文件头片段：非法 UTF-8、非法 GB18030，且字节数为奇数无法按 UTF-16 解码。
        let bytes: [u8; 13] = [
            0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0xFF,
        ];
        assert!(decode(&bytes, None).is_err());
    }

    #[test]
    fn force_utf8_is_lossy_but_always_succeeds() {
        let (bytes, _, _) = GB18030.encode("中文");
        let decoded = decode(&bytes, Some("utf-8")).unwrap();
        assert_eq!(decoded.encoding, "utf-8");
        assert!(!decoded.content.is_empty());
    }
}
