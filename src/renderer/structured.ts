/**
 * 结构化文本（JSON / JSONC / JSONL）的格式化与轻量语法着色。
 * 纯字符串处理，运行在解析 Worker 内，不依赖 DOM。
 */

import type { StructuredFormat } from "../shared/formats";

export interface FormattedDocument {
  text: string;
  language: string;
  notice?: string;
}

class JsonFormatError extends Error {}

interface JsonToken {
  kind: "string" | "number" | "literal" | "punct";
  value: string;
}

const NUMBER_CHARS = /[0-9+\-.eE]/;
const NUMBER_PATTERN = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const MAX_DEPTH = 200;

/**
 * 词法扫描：只识别 JSON 语法令牌，保留原始字面量（数字不做数值转换，
 * 避免大整数精度丢失，也保留重复键与键顺序）。
 */
function tokenize(source: string): JsonToken[] {
  const tokens: JsonToken[] = [];
  const length = source.length;
  let i = 0;

  while (i < length) {
    const ch = source[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\ufeff") {
      i += 1;
      continue;
    }

    if (ch === '"') {
      let j = i + 1;
      let closed = false;
      while (j < length) {
        const c = source[j];
        if (c === "\\") {
          j += 2;
          continue;
        }
        if (c === '"') {
          j += 1;
          closed = true;
          break;
        }
        if (c === "\n" || c === "\r") break;
        j += 1;
      }
      if (!closed) throw new JsonFormatError("字符串未正确结束");
      tokens.push({ kind: "string", value: source.slice(i, j) });
      i = j;
      continue;
    }

    if (ch === "-" || (ch >= "0" && ch <= "9")) {
      let j = i + 1;
      while (j < length && NUMBER_CHARS.test(source[j])) j += 1;
      const raw = source.slice(i, j);
      if (!NUMBER_PATTERN.test(raw)) throw new JsonFormatError(`无法识别的数字：${raw}`);
      tokens.push({ kind: "number", value: raw });
      i = j;
      continue;
    }

    if (
      source.startsWith("true", i) ||
      source.startsWith("false", i) ||
      source.startsWith("null", i)
    ) {
      const literal = source.startsWith("false", i)
        ? "false"
        : source.startsWith("true", i)
          ? "true"
          : "null";
      tokens.push({ kind: "literal", value: literal });
      i += literal.length;
      continue;
    }

    if ("{}[]:,".includes(ch)) {
      tokens.push({ kind: "punct", value: ch });
      i += 1;
      continue;
    }

    throw new JsonFormatError(`意外的字符：${ch}`);
  }

  return tokens;
}

function pad(depth: number): string {
  return "  ".repeat(depth);
}

/** 递归下降重排缩进，不做任何数值或字符串转换。 */
function prettyPrint(tokens: JsonToken[]): string {
  let pos = 0;

  const peek = (): string | undefined => tokens[pos]?.value;

  function parseValue(depth: number): string {
    if (depth > MAX_DEPTH) throw new JsonFormatError("嵌套层级过深");
    const token = tokens[pos];
    if (!token) throw new JsonFormatError("内容意外结束");
    if (token.kind === "string" || token.kind === "number" || token.kind === "literal") {
      pos += 1;
      return token.value;
    }
    if (token.kind === "punct" && token.value === "{") return parseObject(depth);
    if (token.kind === "punct" && token.value === "[") return parseArray(depth);
    throw new JsonFormatError(`意外的符号：${token.value}`);
  }

  function parseObject(depth: number): string {
    pos += 1; // {
    if (peek() === "}") {
      pos += 1;
      return "{}";
    }
    const lines: string[] = [];
    for (;;) {
      const key = tokens[pos];
      if (!key || key.kind !== "string") throw new JsonFormatError("对象的键必须是字符串");
      pos += 1;
      if (peek() !== ":") throw new JsonFormatError("键后缺少冒号");
      pos += 1;
      const value = parseValue(depth + 1);
      lines.push(`${pad(depth + 1)}${key.value}: ${value}`);
      const sep = peek();
      if (sep === ",") {
        pos += 1;
        continue;
      }
      if (sep === "}") {
        pos += 1;
        break;
      }
      throw new JsonFormatError("对象成员之间缺少逗号或右花括号");
    }
    return `{\n${lines.join(",\n")}\n${pad(depth)}}`;
  }

  function parseArray(depth: number): string {
    pos += 1; // [
    if (peek() === "]") {
      pos += 1;
      return "[]";
    }
    const lines: string[] = [];
    for (;;) {
      const value = parseValue(depth + 1);
      lines.push(`${pad(depth + 1)}${value}`);
      const sep = peek();
      if (sep === ",") {
        pos += 1;
        continue;
      }
      if (sep === "]") {
        pos += 1;
        break;
      }
      throw new JsonFormatError("数组元素之间缺少逗号或右方括号");
    }
    return `[\n${lines.join(",\n")}\n${pad(depth)}]`;
  }

  const result = parseValue(0);
  if (pos < tokens.length) throw new JsonFormatError("JSON 末尾存在多余内容");
  return result;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

function wrapToken(cls: string, raw: string): string {
  // 注释等令牌可能跨行：拆成逐行 span，保证每个 span 不跨越换行，
  // 便于后续按行分块而不破坏标签结构。
  const lines = raw.split("\n").map(escapeHtml);
  return `<span class="${cls}">${lines.join(`</span>\n<span class="${cls}">`)}</span>`;
}

/** JSON 系列（含 jsonc/jsonl）的容错着色：不抛异常，遇到不认识的字符按原样输出。 */
function highlightJsonLike(source: string): string {
  let html = "";
  const length = source.length;
  let i = 0;

  while (i < length) {
    const ch = source[i];

    if (ch === '"') {
      let j = i + 1;
      let closed = false;
      while (j < length) {
        const c = source[j];
        if (c === "\\" && j + 1 < length && source[j + 1] !== "\n") {
          j += 2;
          continue;
        }
        if (c === '"') {
          j += 1;
          closed = true;
          break;
        }
        if (c === "\n" || c === "\r") break;
        j += 1;
      }
      const raw = source.slice(i, j);
      // 字符串后紧跟冒号视为对象的键。
      let k = j;
      while (k < length && (source[k] === " " || source[k] === "\t" || source[k] === "\n")) {
        k += 1;
      }
      const cls = closed && source[k] === ":" ? "tok-key" : "tok-string";
      html += wrapToken(cls, raw);
      i = j;
      continue;
    }

    if (ch === "/" && source[i + 1] === "/") {
      let j = i;
      while (j < length && source[j] !== "\n") j += 1;
      html += wrapToken("tok-comment", source.slice(i, j));
      i = j;
      continue;
    }

    if (ch === "/" && source[i + 1] === "*") {
      let j = i + 2;
      while (j < length && !(source[j] === "*" && source[j + 1] === "/")) j += 1;
      j = Math.min(length, j + 2);
      html += wrapToken("tok-comment", source.slice(i, j));
      i = j;
      continue;
    }

    if (ch === "-" || (ch >= "0" && ch <= "9")) {
      let j = i + 1;
      while (j < length && NUMBER_CHARS.test(source[j])) j += 1;
      const raw = source.slice(i, j);
      html += NUMBER_PATTERN.test(raw)
        ? wrapToken("tok-number", raw)
        : escapeHtml(raw);
      i = j;
      continue;
    }

    if (
      source.startsWith("true", i) ||
      source.startsWith("false", i) ||
      source.startsWith("null", i)
    ) {
      const literal = source.startsWith("false", i)
        ? "false"
        : source.startsWith("true", i)
          ? "true"
          : "null";
      const next = source[i + literal.length];
      if (next && /[\w]/.test(next)) {
        html += escapeHtml(literal);
      } else {
        html += wrapToken("tok-literal", literal);
      }
      i += literal.length;
      continue;
    }

    if ("{}[]:,".includes(ch)) {
      html += wrapToken("tok-punct", ch);
      i += 1;
      continue;
    }

    html += escapeHtml(ch);
    i += 1;
  }

  return html;
}

/* ---------- 通用行内值扫描（YAML / INI / TOML 共用） ---------- */

interface ValueScanOptions {
  commentChars: string;
  punctChars?: string;
  /** YAML 专属：锚点 & 别名 * 标签 ! 与块标量指示符 | > */
  yamlExtras?: boolean;
  /** TOML 专属：三引号多行字符串与各类数字/日期字面量 */
  tomlExtras?: boolean;
  onMultilineStart?: (delim: string) => void;
}

const TOML_NUMBER_PATTERN =
  /^[+-]?(?:0x[0-9a-fA-F_]+|0o[0-7_]+|0b[01_]+|inf|nan|[0-9][0-9_]*(?:\.[0-9_]+)?(?:[eE][+-]?[0-9_]+)?)$/;
const TOML_DATETIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}(?:[Tt ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})?)?$/;
const TOML_TIME_PATTERN = /^\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?$/;
const LITERAL_WORD_PATTERN = /^(?:true|false|null|none|yes|no|on|off|~)$/i;

function scanValueLine(line: string, start: number, opts: ValueScanOptions): string {
  let out = "";
  const length = line.length;
  let i = start;

  while (i < length) {
    const ch = line[i];

    if (ch === " " || ch === "\t") {
      out += ch;
      i += 1;
      continue;
    }

    if (opts.commentChars.includes(ch)) {
      out += wrapToken("tok-comment", line.slice(i));
      break;
    }

    if (opts.yamlExtras) {
      if (ch === "&" || ch === "*" || ch === "!") {
        let j = i + 1;
        while (j < length && !/[\s,[\]{}]/.test(line[j])) j += 1;
        out += wrapToken("tok-literal", line.slice(i, j));
        i = j;
        continue;
      }
      if (ch === "|" || ch === ">") {
        let j = i + 1;
        while (j < length && /[+\-\d]/.test(line[j])) j += 1;
        if (j === length || /\s/.test(line[j])) {
          out += wrapToken("tok-literal", line.slice(i, j));
          i = j;
          continue;
        }
      }
    }

    if (opts.tomlExtras && (line.startsWith('"""', i) || line.startsWith("'''", i))) {
      const delim = line.slice(i, i + 3);
      const close = line.indexOf(delim, i + 3);
      if (close === -1) {
        out += wrapToken("tok-string", line.slice(i));
        opts.onMultilineStart?.(delim);
        return out;
      }
      const stop = close + 3;
      out += wrapToken("tok-string", line.slice(i, stop));
      i = stop;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < length) {
        const c = line[j];
        if (quote === '"' && c === "\\" && j + 1 < length) {
          j += 2;
          continue;
        }
        // YAML 单引号用 '' 转义
        if (quote === "'" && c === "'" && line[j + 1] === "'") {
          j += 2;
          continue;
        }
        if (c === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      out += wrapToken("tok-string", line.slice(i, j));
      i = j;
      continue;
    }

    if (opts.punctChars && opts.punctChars.includes(ch)) {
      out += wrapToken("tok-punct", ch);
      i += 1;
      continue;
    }

    // 普通词：数字 / 布尔 / 纯文本
    let j = i;
    while (j < length) {
      const c = line[j];
      if (c === " " || c === "\t") break;
      if (opts.punctChars && opts.punctChars.includes(c)) break;
      j += 1;
    }
    const word = line.slice(i, j);
    if (
      NUMBER_PATTERN.test(word) ||
      (opts.tomlExtras &&
        (TOML_NUMBER_PATTERN.test(word) ||
          TOML_DATETIME_PATTERN.test(word) ||
          TOML_TIME_PATTERN.test(word)))
    ) {
      out += wrapToken("tok-number", word);
    } else if (LITERAL_WORD_PATTERN.test(word)) {
      out += wrapToken("tok-literal", word);
    } else {
      out += escapeHtml(word);
    }
    i = j;
  }

  return out;
}

/* ---------- YAML ---------- */

const YAML_VALUE_OPTS: ValueScanOptions = {
  commentChars: "#",
  punctChars: "[]{},:",
  yamlExtras: true,
};

/** 查找行内映射键的冒号位置（跳过引号内内容，遇到流式集合或注释提前放弃）。 */
function findYamlKeyColon(line: string, start: number): number {
  const length = line.length;
  let quote: string | null = null;
  for (let i = start; i < length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (quote === '"' && ch === "\\") {
        i += 1;
        continue;
      }
      if (quote === "'" && ch === "'" && line[i + 1] === "'") {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "#" && (i === start || line[i - 1] === " " || line[i - 1] === "\t")) {
      return -1;
    }
    if (ch === "[" || ch === "{" || ch === "|" || ch === ">") return -1;
    if (ch === ":" && (i + 1 === length || line[i + 1] === " " || line[i + 1] === "\t")) {
      return i;
    }
  }
  return -1;
}

function highlightYamlLine(line: string): string {
  const length = line.length;
  let out = "";
  let i = 0;

  while (i < length && (line[i] === " " || line[i] === "\t")) {
    out += line[i];
    i += 1;
  }
  if (i >= length) return out;

  if (/^(?:---|\.\.\.)(?:\s|$)/.test(line.slice(i))) {
    out += wrapToken("tok-punct", line.slice(i, i + 3));
    return out + scanValueLine(line, i + 3, YAML_VALUE_OPTS);
  }

  // 列表标记 "- " 可连续出现（嵌套列表）
  while (line[i] === "-" && (i + 1 === length || line[i + 1] === " " || line[i + 1] === "\t")) {
    out += wrapToken("tok-punct", "-");
    i += 1;
    while (i < length && (line[i] === " " || line[i] === "\t")) {
      out += line[i];
      i += 1;
    }
  }
  if (i >= length) return out;

  if (line[i] === "#") return out + wrapToken("tok-comment", line.slice(i));

  const colon = findYamlKeyColon(line, i);
  if (colon !== -1) {
    const rawKey = line.slice(i, colon);
    const trimmedKey = rawKey.replace(/\s+$/, "");
    if (trimmedKey.length > 0) {
      out += wrapToken("tok-key", trimmedKey);
      out += rawKey.slice(trimmedKey.length);
      out += wrapToken("tok-punct", ":");
      return out + scanValueLine(line, colon + 1, YAML_VALUE_OPTS);
    }
  }

  return out + scanValueLine(line, i, YAML_VALUE_OPTS);
}

function highlightYaml(source: string): string {
  return source.split("\n").map(highlightYamlLine).join("\n");
}

/* ---------- INI / cfg / conf / properties ---------- */

const INI_VALUE_OPTS: ValueScanOptions = {
  commentChars: "#;",
};

function highlightIniLine(line: string): string {
  const length = line.length;
  let out = "";
  let i = 0;

  while (i < length && (line[i] === " " || line[i] === "\t")) {
    out += line[i];
    i += 1;
  }
  if (i >= length) return out;

  if (line[i] === "#" || line[i] === ";" || line[i] === "!") {
    return out + wrapToken("tok-comment", line.slice(i));
  }

  if (line[i] === "[") {
    const close = line.indexOf("]", i);
    const innerEnd = close === -1 ? length : close;
    out += wrapToken("tok-punct", "[");
    const inner = line.slice(i + 1, innerEnd);
    if (inner.length > 0) out += wrapToken("tok-tag", inner);
    if (close !== -1) out += wrapToken("tok-punct", "]");
    return out + scanValueLine(line, close === -1 ? length : close + 1, INI_VALUE_OPTS);
  }

  let sep = -1;
  for (let j = i; j < length; j += 1) {
    const ch = line[j];
    if (ch === "=" || ch === ":") {
      sep = j;
      break;
    }
    if (ch === "#" || ch === ";") break;
  }
  if (sep === -1) return out + scanValueLine(line, i, INI_VALUE_OPTS);

  const rawKey = line.slice(i, sep);
  const trimmedKey = rawKey.replace(/\s+$/, "");
  if (trimmedKey.length > 0) {
    out += wrapToken("tok-key", trimmedKey);
    out += rawKey.slice(trimmedKey.length);
  }
  out += wrapToken("tok-punct", line[sep]);
  return out + scanValueLine(line, sep + 1, INI_VALUE_OPTS);
}

function highlightIni(source: string): string {
  return source.split("\n").map(highlightIniLine).join("\n");
}

/* ---------- TOML ---------- */

const TOML_VALUE_OPTS: ValueScanOptions = {
  commentChars: "#",
  punctChars: "[]{},=",
  tomlExtras: true,
};

function findTomlEquals(line: string, start: number): number {
  const length = line.length;
  let quote: string | null = null;
  for (let i = start; i < length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (quote === '"' && ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "#") return -1;
    if (ch === "=") return i;
  }
  return -1;
}

function highlightTomlHeader(line: string, start: number): string {
  const length = line.length;
  const double = line[start + 1] === "[";
  const openLen = double ? 2 : 1;
  const closeToken = double ? "]]" : "]";
  const close = line.indexOf(closeToken, start + openLen);
  const innerEnd = close === -1 ? length : close;
  let out = wrapToken("tok-punct", line.slice(start, start + openLen));

  let i = start + openLen;
  while (i < innerEnd) {
    const ch = line[i];
    if (ch === ".") {
      out += wrapToken("tok-punct", ".");
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < innerEnd) {
        if (quote === '"' && line[j] === "\\") {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      out += wrapToken("tok-string", line.slice(i, j));
      i = j;
      continue;
    }
    let j = i;
    while (j < innerEnd && line[j] !== ".") j += 1;
    const part = line.slice(i, j);
    const trimmed = part.trim();
    if (trimmed.length > 0) {
      const lead = part.length - part.trimStart().length;
      out += escapeHtml(part.slice(0, lead));
      out += wrapToken("tok-tag", trimmed);
      out += escapeHtml(part.slice(lead + trimmed.length));
    } else {
      out += escapeHtml(part);
    }
    i = j;
  }

  if (close !== -1) {
    out += wrapToken("tok-punct", closeToken);
    return out + scanValueLine(line, close + closeToken.length, TOML_VALUE_OPTS);
  }
  return out;
}

function highlightTomlLine(
  line: string,
  onMultilineStart: (delim: string) => void,
): string {
  const length = line.length;
  let out = "";
  let i = 0;

  while (i < length && (line[i] === " " || line[i] === "\t")) {
    out += line[i];
    i += 1;
  }
  if (i >= length) return out;
  if (line[i] === "#") return out + wrapToken("tok-comment", line.slice(i));
  if (line[i] === "[") return out + highlightTomlHeader(line, i);

  const opts: ValueScanOptions = { ...TOML_VALUE_OPTS, onMultilineStart };
  const eq = findTomlEquals(line, i);
  if (eq === -1) return out + scanValueLine(line, i, opts);

  const rawKey = line.slice(i, eq);
  const trimmedKey = rawKey.replace(/\s+$/, "");
  if (trimmedKey.length > 0) {
    out += wrapToken("tok-key", trimmedKey);
    out += rawKey.slice(trimmedKey.length);
  }
  out += wrapToken("tok-punct", "=");
  return out + scanValueLine(line, eq + 1, opts);
}

function highlightToml(source: string): string {
  const out: string[] = [];
  let triple: string | null = null;

  for (const line of source.split("\n")) {
    if (triple) {
      const close = line.indexOf(triple);
      if (close === -1) {
        out.push(wrapToken("tok-string", line));
        continue;
      }
      const stop = close + 3;
      out.push(
        wrapToken("tok-string", line.slice(0, stop)) +
          scanValueLine(line, stop, TOML_VALUE_OPTS),
      );
      triple = null;
      continue;
    }
    out.push(
      highlightTomlLine(line, (delim) => {
        triple = delim;
      }),
    );
  }

  return out.join("\n");
}

/* ---------- XML ---------- */

function highlightXmlText(text: string): string {
  if (text.length === 0) return "";
  let out = "";
  const pattern = /&(?:[a-zA-Z][\w.-]*|#\d+|#x[0-9a-fA-F]+);/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    out += escapeHtml(text.slice(last, match.index));
    out += wrapToken("tok-literal", match[0]);
    last = match.index + match[0].length;
  }
  out += escapeHtml(text.slice(last));
  return out;
}

/** 标签结束位置：跳过引号内的 ">"。 */
function findXmlTagEnd(source: string, start: number): number {
  const length = source.length;
  let quote: string | null = null;
  let i = start + 1;
  while (i < length) {
    const ch = source[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return i + 1;
    }
    i += 1;
  }
  return length;
}

function scanXmlTag(tag: string): string {
  let out = "";
  const length = tag.length;
  let i = 0;

  const openMatch = /^(<\/|<\?|<)/.exec(tag);
  if (openMatch) {
    out += wrapToken("tok-punct", openMatch[1]);
    i = openMatch[1].length;
  }

  let nameEnd = i;
  while (nameEnd < length && !/[\s/>?]/.test(tag[nameEnd])) nameEnd += 1;
  if (nameEnd > i) {
    out += wrapToken("tok-tag", tag.slice(i, nameEnd));
    i = nameEnd;
  }

  while (i < length) {
    const ch = tag[i];
    if (ch === "/" && tag[i + 1] === ">") {
      out += wrapToken("tok-punct", "/>");
      i += 2;
      continue;
    }
    if (ch === ">" || ch === "?" || ch === "/") {
      out += wrapToken("tok-punct", ch);
      i += 1;
      continue;
    }
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      let sp = i + 1;
      while (sp < length && /\s/.test(tag[sp])) sp += 1;
      out += escapeHtml(tag.slice(i, sp));
      i = sp;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let valueEnd = i + 1;
      while (valueEnd < length && tag[valueEnd] !== quote) valueEnd += 1;
      if (valueEnd < length) valueEnd += 1;
      out += wrapToken("tok-string", tag.slice(i, valueEnd));
      i = valueEnd;
      continue;
    }
    if (ch === "=") {
      out += wrapToken("tok-punct", "=");
      i += 1;
      continue;
    }
    let attrEnd = i;
    while (attrEnd < length && !/[\s=/>?"']/.test(tag[attrEnd])) attrEnd += 1;
    if (attrEnd === i) {
      out += escapeHtml(ch);
      i += 1;
      continue;
    }
    out += wrapToken("tok-key", tag.slice(i, attrEnd));
    i = attrEnd;
  }

  return out;
}

function highlightXml(source: string): string {
  let html = "";
  const length = source.length;
  let i = 0;

  while (i < length) {
    if (source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      const stop = end === -1 ? length : end + 3;
      html += wrapToken("tok-comment", source.slice(i, stop));
      i = stop;
      continue;
    }
    if (source.startsWith("<![CDATA[", i)) {
      const end = source.indexOf("]]>", i + 9);
      const stop = end === -1 ? length : end + 3;
      html += wrapToken("tok-string", source.slice(i, stop));
      i = stop;
      continue;
    }
    if (source.startsWith("<?", i)) {
      const end = source.indexOf("?>", i + 2);
      const stop = end === -1 ? length : end + 2;
      html += scanXmlTag(source.slice(i, stop));
      i = stop;
      continue;
    }
    if (source.startsWith("<!", i)) {
      const end = source.indexOf(">", i + 2);
      const stop = end === -1 ? length : end + 1;
      html += wrapToken("tok-comment", source.slice(i, stop));
      i = stop;
      continue;
    }
    if (source[i] === "<") {
      const stop = findXmlTagEnd(source, i);
      html += scanXmlTag(source.slice(i, stop));
      i = stop;
      continue;
    }
    const next = source.indexOf("<", i);
    const stop = next === -1 ? length : next;
    html += highlightXmlText(source.slice(i, stop));
    i = stop;
  }

  return html;
}

/** 按格式选择着色器；所有输出保证 span 不跨越换行。 */
export function highlightStructured(source: string, format: StructuredFormat): string {
  switch (format) {
    case "yaml":
      return highlightYaml(source);
    case "xml":
      return highlightXml(source);
    case "ini":
      return highlightIni(source);
    case "toml":
      return highlightToml(source);
    default:
      return highlightJsonLike(source);
  }
}

/**
 * 按格式处理源文本：
 * - json 保真重排缩进；解析失败时回退原文并附带提示；
 * - 其余格式（jsonc/jsonl/yaml/xml/ini/toml）原样展示，仅做着色，
 *   避免重排破坏注释、键顺序或逐行记录结构。
 */
export function formatStructured(source: string, format: StructuredFormat): FormattedDocument {
  const normalized = source.replace(/\r\n?/g, "\n");
  if (format === "json") {
    try {
      const text = prettyPrint(tokenize(normalized));
      return { text, language: "json" };
    } catch {
      return { text: normalized, language: "json", notice: "JSON 解析失败，已按原文显示" };
    }
  }
  return { text: normalized, language: format };
}
