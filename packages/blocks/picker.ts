import { tr } from "../i18n";
import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
} from "@floating-ui/dom";
import { createElement, ChevronDown, SwatchBook, Check } from "lucide";
export const themes: Record<string, string> = {
  midnight: tr("午夜蓝"),
  graphite: tr("石墨黑"),
  forest: tr("松林绿"),
  plum: tr("暮光紫"),
  paper: tr("云雾白"),
  sand: tr("暖砂黄"),
  mint: tr("薄荷绿"),
  ice: tr("冰川蓝"),
};
import { bundledLanguagesInfo } from "shiki/langs";
const aliases: Record<string, string> = {
  ...Object.fromEntries(
    bundledLanguagesInfo.map((l) => [l.id, (l.aliases || []).join(" ")]),
  ),
  diff: "patch git-diff",
  git: "git cli",
  javascript: "js",
  typescript: "ts",
  python: "py",
  bash: "sh zsh shell",
  docker: "dockerfile",
  cpp: "c++",
  markdown: "md",
  rust: "rs",
  ruby: "rb",
  yaml: "yml",
  text: "txt plain plaintext cwb",
};
export function picker(
  items: Record<string, string>,
  value: string,
  language: boolean,
  choose: (key: string) => void,
  label?: string,
) {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = language ? "lang-button" : "theme-button";
  trigger.title = label || (language ? tr("代码语言") : tr("代码主题"));
  trigger.ariaLabel = trigger.title;
  trigger.ariaExpanded = "false";
  trigger.ariaHasPopup = "listbox";
  if (language)
    trigger.append(items[value] || value, createElement(ChevronDown));
  else trigger.append(createElement(SwatchBook));
  let cleanup: (() => void) | undefined;
  trigger.onclick = () => {
    if (trigger.closest(".reading")) return;
    const host = trigger.closest<HTMLElement>(".ink")!;
    const block = trigger.closest<HTMLElement>("[data-id]")!;
    const selector =
      '.bn-block[data-id="' +
      CSS.escape(block.dataset.id!) +
      '"] .' +
      trigger.className;
    const anchor = {
      contextElement: host,
      getBoundingClientRect: () =>
        (host.querySelector(selector) || trigger).getBoundingClientRect(),
    };
    const panel = document.createElement("div");
    panel.className = "ink-picker";
    panel.popover = "auto";
    const input = document.createElement("input");
    input.placeholder = tr("筛选语言…");
    input.ariaLabel = tr("筛选语言");
    input.spellcheck = false;
    const list = document.createElement("div");
    list.role = "listbox";
    list.ariaLabel = trigger.title;
    if (language) panel.append(input);
    panel.append(list);
    host.append(panel);
    let index = 0,
      buttons: HTMLButtonElement[] = [];
    function activate(i: number) {
      buttons[index]?.classList.remove("active");
      index = i;
      buttons[i]?.classList.add("active");
      buttons[i]?.scrollIntoView({ block: "nearest" });
    }
    function draw() {
      list.replaceChildren();
      buttons = [];
      const q = input.value.trim().toLowerCase();
      const scores = Object.entries(items)
        .map(([k, v]) => {
          const keys = [k, v.toLowerCase(), ...(aliases[k] || "").split(" ")];
          return {
            k,
            v,
            rank: !q
              ? 1
              : keys.includes(q)
                ? 4
                : keys.some((s) => s.startsWith(q))
                  ? 3
                  : keys.some((s) => s.includes(q))
                    ? 2
                    : 0,
          };
        })
        .filter((x) => x.rank)
        .sort((a, b) => b.rank - a.rank);
      for (const { k, v } of scores) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.role = "option";
        btn.ariaSelected = String(k === value);
        btn.tabIndex = -1;
        if (!language) {
          const chip = document.createElement("i");
          if (label === tr("代码颜色")) chip.dataset.inkColor = k;
          else chip.dataset.codeTheme = k;
          chip.textContent = "Aa";
          btn.append(chip);
        }
        btn.append(v);
        if (k === value) btn.append(createElement(Check));
        const i = buttons.length;
        btn.onmousemove = () => {
          if (index !== i) activate(i);
        };
        btn.onclick = () => {
          panel.hidePopover();
          choose(k);
        };
        list.append(btn);
        buttons.push(btn);
      }
      if (!buttons.length) list.textContent = tr("没有匹配的语言");
      activate(
        q
          ? 0
          : Math.max(
              0,
              scores.findIndex((s) => s.k === value),
            ),
      );
    }
    input.oninput = draw;
    panel.tabIndex = -1;
    panel.onkeydown = (ev) => {
      if (ev.isComposing) return;
      if (ev.key === "Escape" || ev.key === "Tab") {
        panel.hidePopover();
        trigger.focus();
        return;
      }
      if (!buttons.length) return;
      if (ev.key === "Enter") buttons[index].click();
      else if (["ArrowDown", "ArrowUp"].includes(ev.key))
        activate(
          (index + (ev.key === "ArrowDown" ? 1 : -1) + buttons.length) %
            buttons.length,
        );
      else return;
      ev.preventDefault();
    };
    draw();
    panel.showPopover();
    trigger.ariaExpanded = "true";
    const stop = autoUpdate(anchor, panel, () => {
      computePosition(anchor, panel, {
        strategy: "fixed",
        placement: "bottom-start",
        middleware: [offset(5), flip(), shift({ padding: 8 })],
      }).then(({ x, y }) => {
        panel.style.left = x + "px";
        panel.style.top = y + "px";
      });
    });
    const observer = new MutationObserver(() => {
      if (!host.querySelector(selector)) cleanup?.();
    });
    observer.observe(host, { childList: true, subtree: true });
    const dispose = () => cleanup?.();
    host.addEventListener("ink-dispose", dispose);
    cleanup = () => {
      observer.disconnect();
      host.removeEventListener("ink-dispose", dispose);
      stop();
      panel.remove();
      trigger.ariaExpanded = "false";
      cleanup = undefined;
    };
    panel.ontoggle = () => {
      if (!panel.matches(":popover-open")) cleanup?.();
    };
    (language ? input : panel).focus({ preventScroll: true });
    list.scrollTop = Math.max(0, (buttons[index]?.offsetTop || 0) - 130);
  };
  return { trigger };
}
