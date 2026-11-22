declare module "markdown-it-footnote" {
  // 该插件未自带类型声明，签名与 markdown-it 插件一致。
  const footnote: (md: unknown) => void;
  export default footnote;
}

declare module "markdown-it-task-lists" {
  // 该插件未自带类型声明；默认只读渲染（复选框禁用）。
  const taskLists: (md: unknown, options?: Record<string, unknown>) => void;
  export default taskLists;
}
