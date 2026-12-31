import { tr } from "../../packages/i18n";
import { createElement, ListTree, X } from "lucide";

// The outline only reads the rendered document. Navigation does not dispatch
// editor transactions or move the text selection.
export function attachOutline(scroll: HTMLElement, nav: HTMLElement) {
  const article = scroll.querySelector("article")!;
  const narrow = matchMedia("(max-width: 1099px)");
  let pinned = localStorage.getItem("ink-outline") !== "closed",
    overlay = false;
  let rows: { node: HTMLElement; button: HTMLButtonElement }[] = [];
  let frame = 0,
    rebuild = false,
    active = -1,
    clicked: HTMLElement | undefined;
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "outline-toggle";
  trigger.title = tr("章节目录");
  trigger.ariaLabel = tr("章节目录");
  trigger.setAttribute("aria-controls", nav.id);
  trigger.append(createElement(ListTree));
  const head = document.createElement("div"),
    close = document.createElement("button"),
    list = document.createElement("div");
  head.className = "outline-head";
  head.textContent = tr("章节目录");
  close.type = "button";
  close.title = tr("收起目录");
  close.ariaLabel = close.title;
  close.append(createElement(X));
  list.className = "outline-list";
  head.append(close);
  nav.append(head, list);
  function layout() {
    const shown = rows.length > 0 && (narrow.matches ? overlay : pinned);
    nav.hidden = !shown;
    trigger.hidden = !rows.length;
    trigger.ariaExpanded = String(
      shown && !document.querySelector("#team:not([hidden])"),
    );

    schedule();
  }
  function toggle() {
    if (narrow.matches) overlay = !overlay;
    else {
      pinned = !pinned;
      localStorage.setItem("ink-outline", pinned ? "open" : "closed");
    }
    layout();
  }
  trigger.onclick = toggle;
  close.onclick = () => {
    toggle();
    trigger.focus({ preventScroll: true });
  };
  narrow.onchange = () => {
    overlay = false;
    layout();
  };
  document.addEventListener(
    "pointerdown",
    (ev) => {
      if (
        overlay &&
        !ev.composedPath().includes(nav) &&
        !ev.composedPath().includes(trigger)
      ) {
        overlay = false;
        layout();
      }
    },
    true,
  );
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && overlay) close.click();
  });
  function jump(node: HTMLElement) {
    if (overlay) {
      overlay = false;
      layout();
    }
    clicked = node;
    const y =
      node.getBoundingClientRect().top -
      scroll.getBoundingClientRect().top +
      scroll.scrollTop -
      24;
    scroll.scrollTo({ top: y, behavior: "instant" });
    schedule();
  }
  function refresh() {
    const headings = Array.from(
      article.querySelectorAll<HTMLElement>(
        '.bn-block-content[data-content-type="heading"] > .bn-inline-content',
      ),
    ).filter((n) => n.getClientRects().length && n.textContent?.trim());
    const min = Math.min(...headings.map((h) => Number(h.tagName.slice(1))));
    const prior = new Map(rows.map((r) => [r.node, r.button]));
    const next = headings.map((node, i) => {
      let button = prior.get(node);
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.onmousedown = (ev) => ev.preventDefault();
        button.onclick = () => jump(node);
      }
      const label = node.textContent!.trim();
      if (button.title !== label) {
        button.title = label;
        button.textContent = label;
      }
      button.style.paddingInlineStart =
        12 + Math.max(0, Number(node.tagName.slice(1)) - min) * 12 + "px";
      if (list.children[i] !== button)
        list.insertBefore(button, list.children[i] ?? null);
      return { node, button };
    });
    while (list.children.length > next.length) list.lastElementChild!.remove();
    if (!next.some((r) => r.node === clicked)) clicked = undefined;
    rows = next;
    active = -1;
    layout();
  }
  function update() {
    if (!rows.length) return;
    // Near the end, the last headings can never reach the top of the viewport.
    // Advance the reading line toward the last heading only over this final stretch.
    const bounds = scroll.getBoundingClientRect();
    const lead = Math.min(110, scroll.clientHeight * 0.2);
    const maxScroll = scroll.scrollHeight - scroll.clientHeight;
    const lastTop =
      rows[rows.length - 1].node.getBoundingClientRect().top - bounds.top;
    const endOffset = lastTop - (maxScroll - scroll.scrollTop);
    const span = Math.min(maxScroll, scroll.clientHeight * 0.7);
    const progress =
      span > 0 ? Math.max(0, 1 - (maxScroll - scroll.scrollTop) / span) : 0;
    const threshold =
      bounds.top + lead + progress * Math.max(0, endOffset - lead);
    let i = clicked ? rows.findIndex((r) => r.node === clicked) : -1;
    if (i < 0) {
      if (
        scroll.scrollTop > 1 &&
        scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 2
      )
        i = rows.length - 1;
      else {
        let lo = 0,
          hi = rows.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (rows[mid].node.getBoundingClientRect().top <= threshold)
            lo = mid + 1;
          else hi = mid;
        }
        i = Math.max(0, lo - 1);
      }
    }
    if (i === active) return;
    active = i;
    list.querySelector("[aria-current]")?.removeAttribute("aria-current");
    const b = rows[i].button;
    b.setAttribute("aria-current", "location");
    if (!nav.hidden) {
      const y = b.offsetTop - list.scrollTop;
      if (y < 0 || y + b.offsetHeight > list.clientHeight)
        list.scrollTop = b.offsetTop - list.clientHeight / 2;
    }
  }
  function schedule(scan = false) {
    rebuild ||= scan;
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (rebuild) {
          rebuild = false;
          refresh();
        }
        update();
      });
  }
  function resume() {
    clicked = undefined;
  }
  for (const event of [
    "wheel",
    "pointerdown",
    "touchstart",
    "keydown",
    "input",
  ])
    scroll.addEventListener(event, resume, { passive: true });
  document.addEventListener("keydown", (ev) => {
    if (
      [
        "ArrowDown",
        "ArrowUp",
        "PageUp",
        "PageDown",
        "Home",
        "End",
        " ",
      ].includes(ev.key)
    )
      resume();
  });
  scroll.addEventListener(
    "scroll",
    () => {
      if (clicked) {
        const dest = Math.max(
          0,
          Math.min(
            scroll.scrollHeight - scroll.clientHeight,
            scroll.scrollTop +
              clicked.getBoundingClientRect().top -
              scroll.getBoundingClientRect().top -
              24,
          ),
        );
        if (Math.abs(dest - scroll.scrollTop) > 2) clicked = undefined;
      }
      schedule();
    },
    { passive: true },
  );
  new MutationObserver((records) => {
    if (
      records.some(
        (r) =>
          r.type === "attributes" ||
          (r.target as Node).parentElement?.closest(
            "[data-content-type=heading]",
          ) ||
          (r.target instanceof Element &&
            r.target.closest("[data-content-type=heading]")) ||
          [...r.addedNodes, ...r.removedNodes].some(
            (n) =>
              n instanceof Element &&
              (n.matches("[data-content-type=heading],.ink") ||
                n.querySelector("[data-content-type=heading]")),
          ),
      )
    )
      schedule(true);
  }).observe(article.querySelector("#edit")!, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["aria-expanded", "data-level", "data-content-type"],
  });
  const resize = new ResizeObserver(() => schedule());
  resize.observe(scroll);
  resize.observe(article);
  schedule(true);
  return trigger;
}
