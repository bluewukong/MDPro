interface Props {
  meta: Record<string, unknown>;
}

const LABELS: Record<string, string> = {
  title: "标题",
  description: "摘要",
  date: "日期",
  author: "作者",
  tags: "标签",
};

function format(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map((item) => String(item)).join(" · ");
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") return null;
  return String(value);
}

/** front matter 信息卡：只展示可识别字段，全部不可识别时隐藏（PRD FR-02）。 */
export function FrontMatterCard({ meta }: Props) {
  const entries = Object.entries(LABELS)
    .map(([key, label]) => ({ key, label, value: format(meta[key]) }))
    .filter((entry): entry is { key: string; label: string; value: string } =>
      Boolean(entry.value),
    );

  if (entries.length === 0) return null;

  const title = entries.find((entry) => entry.key === "title");
  const rest = entries.filter((entry) => entry.key !== "title");

  return (
    <aside className="frontmatter">
      {title && <p className="frontmatter__title">{title.value}</p>}
      {rest.length > 0 && (
        <dl className="frontmatter__fields">
          {rest.map((entry) => (
            <div key={entry.key} className="frontmatter__field">
              <dt>{entry.label}</dt>
              <dd>{entry.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </aside>
  );
}
