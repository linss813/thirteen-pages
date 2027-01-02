import { sqlFormat } from "./sql";
import { tr } from "../i18n";
import { picker, themes } from "./picker";
import { defaultBlockSpecs } from "@blocknote/core";
import { createElement, Copy, WrapText, Palette } from "lucide";
import { bundledLanguages, bundledLanguagesInfo } from "shiki/langs";
const langs: Record<string, string> = {
  text: tr("纯文本"),
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  shellscript: "Shell",
  sql: "SQL",
  json: "JSON",
  xml: "XML",
  yaml: "YAML",
  git: tr("Git 命令"),
  diff: "Git Diff / Patch",
  "git-commit": "Git Commit",
  "git-rebase": "Git Rebase",
};
const canonical = new Map<string, string>([
  ["patch", "diff"],
  ["git-diff", "diff"],
  ["txt", "text"],
  ["plaintext", "text"],
  ["c++", "cpp"],
]);
for (const lang of bundledLanguagesInfo) {
  langs[lang.id] ??= lang.name;
  for (const alias of lang.aliases || []) canonical.set(alias, lang.id);
}
function language(id: string) {
  const key = (id || "text").trim().toLowerCase();
  return canonical.get(key) ?? key;
}
export const commentColors = { dark: "#9ccfc0", light: "#3f6b5f" };
export function tuneCommentTheme(theme: any, color = commentColors.dark) {
  const isComment = (scope: string) =>
    scope === "comment" ||
    scope.startsWith("comment.") ||
    scope === "string.comment" ||
    scope === "punctuation.definition.comment";
  return {
    ...theme,
    tokenColors: (theme.tokenColors || []).map((rule: any) => {
      const scopes = Array.isArray(rule.scope)
        ? rule.scope
        : typeof rule.scope === "string"
          ? rule.scope.split(/[,\s]+/).filter(Boolean)
          : [];
      if (!scopes.some(isComment)) return rule;
      return { ...rule, settings: { ...rule.settings, foreground: color } };
    }),
  };
}
export async function highlighter() {
  const [{ createBundledHighlighter }, { createJavaScriptRegexEngine }] =
    await Promise.all([
      import("shiki/core"),
      import("shiki/engine/javascript"),
    ]);
  const create = createBundledHighlighter({
    engine: () => createJavaScriptRegexEngine(),
    themes: {
      "github-dark": async () => ({
        default: tuneCommentTheme(
          (await import("shiki/themes/github-dark.mjs")).default,
          commentColors.dark,
        ),
      }),
      "github-light": async () => ({
        default: tuneCommentTheme(
          (await import("shiki/themes/github-light.mjs")).default,
          commentColors.light,
        ),
      }),
    },
    langs: {
      ...bundledLanguages,
      sql: async () => {
        const {
          default: [grammar, ...dependencies],
        } = await bundledLanguages.sql();
        return [
          {
            ...grammar,
            patterns: [
              {
                match: "(?i)^\\s*(show)\\s+(databases|schemas|tables)\\b",
                captures: {
                  1: { name: "keyword.control.sql" },
                  2: { name: "keyword.other.sql" },
                },
              },
              {
                match: "(?i)^\\s*(show)\\b",
                captures: { 1: { name: "keyword.control.sql" } },
              },
              ...grammar.patterns,
            ],
          },
          ...dependencies,
        ];
      },
      git: async () => [
        {
          repository: {},
          name: "git",
          scopeName: "source.git-cli",
          patterns: [
            { match: "^\\s*#.*$", name: "comment.line.number-sign" },
            { match: "\\bgit\\b", name: "keyword.control" },
            {
              match:
                "\\b(add|am|apply|bisect|blame|branch|checkout|cherry-pick|clean|clone|commit|config|diff|fetch|grep|init|log|merge|mv|pull|push|rebase|remote|reset|restore|revert|rm|show|stash|status|submodule|switch|tag|worktree)\\b",
              name: "entity.name.function",
            },
            { match: "--?[a-zA-Z][\\w-]*", name: "variable.parameter" },
            { match: "\"[^\"]*\"|'[^']*'", name: "string.quoted" },
            {
              match: "\\b[0-9a-f]{7,40}\\b|\\bHEAD\\b",
              name: "constant.numeric",
            },
          ],
        },
      ],
    },
  });
  return create({ themes: ["github-dark", "github-light"], langs: [] });
}
const colors = {
  auto: tr("默认文字色"),
  white: tr("白色"),
  blue: tr("蓝色"),
  green: tr("绿色"),
  gold: tr("黄色"),
  pink: tr("粉色"),
};
const enterBound = new WeakSet<object>();
export function codeSpec() {
  const base = defaultBlockSpecs.codeBlock;
  return {
    ...base,
    config: {
      ...base.config,
      propSchema: {
        ...base.config.propSchema,
        inkColor: { default: "auto", values: Object.keys(colors) },
        softWrap: { default: false },
        codeTheme: { default: "midnight", values: Object.keys(themes) },
      },
    },
    implementation: {
      ...base.implementation,
      meta: {
        ...base.implementation.meta,
        highlight: (block: any) => language(block.props.language),
      },
      render(this: any, b: any, e: any) {
        const view: any = base.implementation.render!.call(this, b, e);
        if (this.renderType === "dom") return view;
        const head = document.createElement("div");
        head.contentEditable = "false";
        head.className = "code-head";
        const pre = view.dom.querySelector("pre");
        if (!pre) return view;
        // Code blocks are plain-text editors: Enter and Shift+Enter both insert
        // a literal newline. Handle this before BlockNote's default keymap,
        // which otherwise exits the block on Shift+Enter or a blank last line.
        // ProseMirror receives key events on its editable root, so bind once
        // per editor rather than on each rendered block.
        queueMicrotask(() => {
          if (!pre.isConnected) return;
          const pmView = e._tiptapEditor?.view;
          if (pmView?.dom && !enterBound.has(pmView.dom)) {
            enterBound.add(pmView.dom);
            pmView.dom.addEventListener(
              "keydown",
              (ev: KeyboardEvent) => {
                if (
                  !e.isEditable ||
                  ev.defaultPrevented ||
                  ev.isComposing ||
                  ev.keyCode === 229 ||
                  ev.key !== "Enter" ||
                  ev.ctrlKey ||
                  ev.metaKey ||
                  ev.altKey ||
                  pmView.state.selection.$from.parent.type.name !== "codeBlock"
                )
                  return;
                ev.preventDefault();
                ev.stopPropagation();
                pmView.dispatch(pmView.state.tr.insertText("\n").scrollIntoView());
              },
              true,
            );
          }
        });
        const langPicker = picker(
          langs,
          language(b.props.language),
          true,
          (key) => {
            if (e.isEditable)
              e.updateBlock(b.id, {
                props: { language: key, inkColor: "auto" },
              });
          },
        );
        const theme = picker(themes, b.props.codeTheme, false, (key) => {
          if (e.isEditable) e.updateBlock(b.id, { props: { codeTheme: key } });
        });
        head.append(langPicker.trigger);

        if (language(b.props.language) === "text") {
          const { trigger } = picker(
            colors,
            b.props.inkColor || "auto",
            false,
            (key) => {
              if (e.isEditable)
                e.updateBlock(b.id, { props: { inkColor: key } });
            },
            tr("代码颜色"),
          );
          trigger.className = "plain-tint";
          trigger.replaceChildren(createElement(Palette));
          head.append(trigger);
        }
        const wrap = document.createElement("button");
        wrap.type = "button";
        wrap.className = "wrap-code";
        wrap.title = b.props.softWrap ? tr("关闭自动换行") : tr("开启自动换行");
        wrap.ariaLabel = wrap.title;
        wrap.ariaPressed = String(!!b.props.softWrap);
        wrap.append(createElement(WrapText));
        wrap.onclick = () => {
          if (e.isEditable)
            e.updateBlock(b.id, { props: { softWrap: !b.props.softWrap } });
        };
        head.append(theme.trigger, wrap);
        const copy = document.createElement("button");
        copy.type = "button";
        copy.title = tr("复制代码");
        const caption = document.createElement("span");
        caption.textContent = tr("复制");
        caption.ariaLive = "polite";
        copy.append(createElement(Copy), caption);
        copy.onclick = async () => {
          try {
            await navigator.clipboard.writeText(view.contentDOM.textContent);
            caption.textContent = tr("已复制");
          } catch {
            caption.textContent = tr("复制失败");
          }
          setTimeout(() => (caption.textContent = tr("复制")), 1600);
        };
        if (language(b.props.language) === "sql")
          sqlFormat(head, pre, e, b.id, view.contentDOM);
        head.append(copy);
        pre.before(head);
        const scroll = document.createElement("input");
        scroll.type = "range";
        scroll.className = "ink-code-scroll";
        scroll.min = "0";
        scroll.hidden = true;
        scroll.ariaLabel = tr("横向滚动代码");
        scroll.contentEditable = "false";
        const update = () => {
          const max = pre.scrollWidth - pre.clientWidth;
          scroll.style.setProperty(
            "--thumb",
            Math.max(8, (100 * pre.clientWidth) / pre.scrollWidth) + "%",
          );
          scroll.hidden = max < 2;
          scroll.max = String(Math.max(0, max));
          scroll.value = String(pre.scrollLeft);
        };
        // Keep slider attribute updates outside ProseMirror's mutation observer.
        const holder = document.createElement("span");
        holder.className = "scroll-holder";
        holder.contentEditable = "false";
        pre.after(holder);
        const shadow = holder.attachShadow({ mode: "open" });
        const style = document.createElement("style");
        style.textContent =
          "input{appearance:none;width:100%;margin:0;display:block;height:6px;border-radius:6px;cursor:ew-resize;background:#8997ad33}input[hidden]{display:none}input::-webkit-slider-thumb{appearance:none;width:var(--thumb);height:6px;border-radius:5px;background:#98a7c1}input::-moz-range-thumb{width:var(--thumb);height:6px;border:none;border-radius:5px;background:#98a7c1}";
        shadow.append(style, scroll);
        pre.onscroll = update;
        pre.parentElement.onpointerenter = update;
        pre.parentElement.onfocusin = update;
        scroll.oninput = () => {
          pre.scrollLeft = Number(scroll.value);
        };
        for (const event of ["pointerdown", "mousedown", "click", "keydown"])
          scroll.addEventListener(event, (e) => e.stopPropagation());
        const observer = new ResizeObserver(update);
        observer.observe(pre);
        if (pre.firstElementChild) observer.observe(pre.firstElementChild);
        const destroy = view.destroy;
        view.destroy = () => {
          observer.disconnect();
          destroy?.call(view);
        };

        for (const name of ["pointerdown", "mousedown", "click", "keydown"])
          head.addEventListener(name, (ev) => ev.stopPropagation());
        return view;
      },
    },
  };
}
