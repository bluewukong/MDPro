import { describe, expect, it } from "vitest";
import { formatStructured, highlightStructured } from "./structured";

describe("formatStructured", () => {
  it("JSON 格式化后语义不变", () => {
    const source = '{"b":[1,2],"a":"x"}';
    const result = formatStructured(source, "json");
    expect(result.language).toBe("json");
    expect(result.notice).toBeUndefined();
    expect(JSON.parse(result.text)).toEqual(JSON.parse(source));
    expect(result.text).toContain("\n");
  });

  it("非法 JSON 回退原文并给出提示", () => {
    const result = formatStructured("{bad", "json");
    expect(result.text).toBe("{bad");
    expect(result.notice).toBeTruthy();
  });

  it("非 JSON 格式保持原文（仅统一换行符）", () => {
    const result = formatStructured("a: 1\r\nb: 2", "yaml");
    expect(result.text).toBe("a: 1\nb: 2");
    expect(result.language).toBe("yaml");
    expect(result.notice).toBeUndefined();
  });
});

describe("highlightStructured", () => {
  it("输出带 span 的 HTML 且不跨越换行", () => {
    const json = '{\n  "a": 1,\n  "b": "text"\n}';
    const html = highlightStructured(json, "json");
    expect(html).toContain("<span");
    expect(html.split("\n")).toHaveLength(json.split("\n").length);

    const yaml = "key: value\n# comment\nlist:\n  - 1\n";
    const yamlHtml = highlightStructured(yaml, "yaml");
    expect(yamlHtml).toContain("<span");
    expect(yamlHtml.split("\n")).toHaveLength(yaml.split("\n").length);
  });
});
