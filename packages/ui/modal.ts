import { tr } from "../i18n";
// The same panel can live in the workspace or in an embedded shadow root.
export function modal(host: HTMLElement | ShadowRoot, label: string) {
  const layer = document.createElement("div");
  layer.className = "ink-shade";
  layer.hidden = true;
  const panel = document.createElement("div");
  panel.className = "ink-modal";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.ariaLabel = label;
  panel.tabIndex = -1;
  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.className = "ink-dismiss";
  dismiss.ariaLabel = tr("关闭弹窗");
  dismiss.textContent = "×";
  dismiss.onclick = hide;
  layer.append(panel, dismiss);
  host.append(layer);
  let previous: HTMLElement | null = null;
  const blocked: HTMLElement[] = [];
  const focusables = () =>
    Array.from(
      layer.querySelectorAll<HTMLElement>(
        "input,textarea,button,a[href],[tabindex='0']",
      ),
    ).filter((el) => el.getClientRects().length && !el.matches(":disabled"));
  function hide() {
    if (layer.hidden) return;
    layer.hidden = true;
    for (const node of blocked.splice(0)) node.inert = false;
    previous?.focus({ preventScroll: true });
    panel.dispatchEvent(new Event("close"));
  }
  function show() {
    if (layer.hidden) {
      previous = (layer.getRootNode() as Document | ShadowRoot)
        .activeElement as HTMLElement | null;
      for (const node of host.children)
        if (
          node !== layer &&
          node instanceof HTMLElement &&
          !node.inert &&
          node.id !== "toast"
        ) {
          node.inert = true;
          blocked.push(node);
        }
    }
    panel.ariaLabel =
      panel.querySelector("strong")?.textContent ||
      panel.querySelector("input")?.placeholder ||
      label;
    panel.querySelectorAll("form").forEach((form) => (form.noValidate = true));
    layer.hidden = false;
    panel.scrollTop = 0;
    (focusables()[0] || panel).focus({ preventScroll: true });
  }
  layer.onkeydown = (ev) => {
    ev.stopPropagation();
    if (ev.isComposing) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      hide();
    }
    if (ev.key === "Tab") {
      ev.preventDefault();
      const list = focusables(),
        index = list.indexOf(ev.target as HTMLElement);
      (
        list[(index + (ev.shiftKey ? -1 : 1) + list.length) % list.length] ||
        panel
      ).focus();
    }
  };
  layer.onclick = (e) => {
    e.stopPropagation();
    if (e.target === layer) hide();
  };
  return Object.assign(panel, {
    show,
    close: hide,
    isOpen: () => !layer.hidden,
    destroy: () => {
      hide();
      layer.remove();
    },
  });
}
