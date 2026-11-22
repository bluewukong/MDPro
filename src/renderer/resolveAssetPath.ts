/** 把 Markdown 中的相对路径解析为本地绝对路径；远程与不可识别协议返回 null。 */
export function resolveAssetPath(docDir: string, rawSrc: string): string | null {
  let src = rawSrc.trim();
  if (!src) return null;

  try {
    src = decodeURIComponent(src);
  } catch {
    // 保留原字符串
  }

  const hashIndex = src.search(/[?#]/);
  if (hashIndex !== -1) src = src.slice(0, hashIndex);

  if (/^(https?:)?\/\//i.test(src) || /^(data|blob|javascript):/i.test(src)) {
    return null;
  }

  const normalized = src.replace(/\//g, "\\");

  if (/^file:\\/i.test(normalized)) {
    return normalized.slice(5);
  }
  if (/^[a-zA-Z]:\\/.test(normalized) || normalized.startsWith("\\\\")) {
    return normalizeSegments(normalized);
  }
  if (!docDir) return null;

  return normalizeSegments(`${docDir}\\${normalized}`);
}

function normalizeSegments(path: string): string {
  const parts = path.split("\\");
  const result: string[] = [];

  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (result.length > 1) result.pop();
      continue;
    }
    result.push(part);
  }

  const joined = result.join("\\");
  return path.startsWith("\\\\") ? `\\\\${joined}` : joined;
}
