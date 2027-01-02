import { embeds } from "./embeds";
import { tr } from "../i18n";
import {
  BlockNoteSchema,
  createBlockSpec,
  defaultBlockSpecs,
} from "@blocknote/core";
import { codeSpec } from "./code";
import { valid } from "../io";
export type Plugin = {
  type: string;
  label: string;
  /** Extra slash-menu search terms for workspace-provided blocks. */
  aliases?: string[];
  /** Optional custom insertion flow; called from the insert/slash menu. */
  insert?: () => any;
  version: number;
  defaults: Record<string, string | number | boolean>;
  inline?: boolean;
  shortcut?: string;
  validate?: (props: any) => boolean;
  migrate?: (props: any, version: number) => any;
  markdown?: (block: any) => string;
  render: (
    block: any,
    api: any,
  ) => { dom: HTMLElement; contentDOM?: HTMLElement; destroy?: () => void };
};
const div = () => document.createElement("div");
export const builtin: Plugin[] = [
  ...embeds,
  {
    type: "callout",
    label: tr("提示块"),
    inline: true,
    version: 1,
    defaults: { symbol: "💡" },
    render(b) {
      let dom = div(),
        contentDOM = div(),
        symbol = div();
      dom.className = "ink-callout";
      symbol.textContent = b.props.symbol;
      symbol.contentEditable = "false";
      dom.append(symbol, contentDOM);
      return { dom, contentDOM };
    },
  },
  {
    type: "linkCard",
    label: tr("链接卡片"),
    version: 1,
    defaults: { url: "", title: "", description: "" },
    markdown: (b) =>
      "[" + (b.props.title || b.props.url) + "](" + b.props.url + ")",
    render(b, api) {
      let dom = div(),
        a = document.createElement("a"),
        sub = div(),
        p = b.props;
      dom.className = "ink-card";
      if (valid(p.url, false)) {
        a.href = p.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        let u = new URL(p.url);
        a.textContent = p.title || u.hostname;
        sub.textContent = p.description || u.pathname + u.search + u.hash;
        if (!p.description && sub.textContent === "/") sub.textContent = p.url;
        if (a.textContent === sub.textContent) sub.textContent = "";
        a.append(sub);
        dom.append(a);
        if (!p.title && api.resolveLink) {
          let controller = new AbortController();
          let t = setTimeout(() => controller.abort(), 8000);
          Promise.resolve()
            .then(() => api.resolveLink(p.url, { signal: controller.signal }))
            .then((data: any) => {
              if (data && !controller.signal.aborted) {
                a.firstChild!.textContent = data.title || u.hostname;
                sub.textContent = data.description || p.url;
              }
            })
            .catch(() => {})
            .finally(() => clearTimeout(t));
          return {
            dom,
            destroy() {
              clearTimeout(t);
              controller.abort();
            },
          };
        }
      } else dom.textContent = tr("无效链接");
      return { dom };
    },
  },
  {
    type: "missing",
    label: tr("未知块"),
    version: 1,
    defaults: { raw: "" },
    render() {
      const dom = div();
      dom.className = "ink-card";
      dom.textContent = tr("此块需要扩展插件 · 已保留原始内容");
      return { dom };
    },
  },
];
export function schemaFor(plugins: Plugin[], api: any) {
  const specs: any = { ...defaultBlockSpecs, codeBlock: codeSpec() };
  const image = specs.image;
  specs.image = {
    ...image,
    config: {
      ...image.config,
      propSchema: { ...image.config.propSchema, framed: { default: false } },
    },
  };
  for (const p of plugins) {
    if (!/^[a-zA-Z][\w]*$/.test(p.type) || p.type in specs)
      throw Error(tr("重复或非法插件类型 ") + p.type);
    specs[p.type] = createBlockSpec(
      {
        type: p.type,
        propSchema: Object.fromEntries(
          Object.entries(p.defaults).map(([k, v]) => [k, { default: v }]),
        ),
        content: p.inline ? "inline" : "none",
      },
      {
        render: (b: any, e: any) =>
          p.render(b, { ...api, editor: e, readOnly: !e.isEditable }),
      } as any,
    )();
  }
  return BlockNoteSchema.create({ blockSpecs: specs });
}
