import { tr, locale } from "../../packages/i18n";
import {
  autoUpdate,
  computePosition,
  flip,
  shift,
  offset,
} from "@floating-ui/dom";
import { createElement, MessageSquare, X, Check, Send } from "lucide";
import type { Map as SharedMap } from "yjs";
import { createId } from "../../packages/core/id";

type Message = { name: string; time: number; body: string };
type Comment = Message & { block: string; quote?: string; done: boolean };
export function inlineComments(
  editor: HTMLElement,
  comments: SharedMap<Comment>,
  replies: SharedMap<Message & { thread: string }>,
  user: { name: string },
  readonly: () => boolean,
  notify: (s: string) => void,
  signal: AbortSignal,
  post?: (
    item: Message & { thread?: string; block?: string; quote?: string },
  ) => Promise<boolean>,
) {
  const host = editor.closest<HTMLElement>("#edit")!;
  const pins = document.createElement("div");
  pins.className = "note-pins";
  host.append(pins);
  const box = document.createElement("section");
  box.className = "note-pop";
  box.role = "dialog";
  box.ariaLabel = tr("正文评论");
  box.hidden = true;
  box.innerHTML = `<header><strong>${tr("评论")}</strong><button title="${tr("关闭评论")}" aria-label="${tr("关闭评论")}"></button></header><div class="note-list"></div><form><div></div><input maxlength="400" placeholder="${tr("写下评论…")}" aria-label="${tr("正文评论内容")}" autocomplete="off"><button type="submit" title="${tr("发送评论")}" aria-label="${tr("发送评论")}"></button></form>`;
  document.querySelector("main")!.append(box);
  const closeButton = box.querySelector("header button")!,
    list = box.querySelector<HTMLElement>(".note-list")!,
    form = box.querySelector("form")!,
    hint = form.querySelector("div")!,
    input = form.querySelector("input")!,
    submit = form.querySelector("button")!;
  const handle = box.querySelector("header")!;
  let dragged = false;
  handle.title = tr("拖动评论窗口");
  handle.onpointerdown = (event) => {
    if (event.button !== 0 || (event.target as Element).closest("button"))
      return;
    event.preventDefault();
    dragged = true;
    const rect = box.getBoundingClientRect();
    const dx = event.clientX - rect.left,
      dy = event.clientY - rect.top;
    handle.setPointerCapture(event.pointerId);
    handle.onpointermove = (move) => {
      box.style.left =
        Math.max(
          8,
          Math.min(innerWidth - box.offsetWidth - 8, move.clientX - dx),
        ) + "px";
      box.style.top =
        Math.max(
          8,
          Math.min(innerHeight - box.offsetHeight - 8, move.clientY - dy),
        ) + "px";
    };
  };
  handle.onlostpointercapture = () => {
    handle.onpointermove = null;
  };
  closeButton.append(createElement(X));
  submit.append(createElement(Send));
  let active = "",
    quote = "",
    parent = "",
    stop: (() => void) | undefined;
  const node = (block: string) =>
    editor.querySelector<HTMLElement>(
      '.bn-block[data-id="' + CSS.escape(block) + '"] .bn-block-content',
    );
  function close() {
    stop?.();
    stop = undefined;
    active = parent = quote = input.value = "";
    box.hidden = true;
    CSS.highlights?.delete("ink-comment");
  }
  closeButton.addEventListener("click", close);
  document.addEventListener(
    "pointerdown",
    (ev) => {
      if (
        !box.hidden &&
        !box.contains(ev.target as Node) &&
        !input.value.trim()
      )
        close();
    },
    { signal },
  );
  box.onkeydown = (ev) => {
    if (ev.key === "Escape" && !ev.isComposing) {
      close();
      editor.focus({ preventScroll: true });
    }
  };
  const collapsed = new Set<string>();
  function render() {
    if (!active) return;
    const rows = [...comments]
      .filter(([, v]) => v && !v.done && v.block === active)
      .sort((a, b) => a[1].time - b[1].time);
    if (parent && !rows.some(([key]) => key === parent)) {
      if (input.value.trim()) notify(tr("原讨论已解决，草稿已保留为新评论"));
      parent = "";
    }
    if (!rows.length && !quote && !input.value) {
      close();
      return;
    }
    list.replaceChildren();
    function line(msg: Message, reply = false) {
      const row = document.createElement("div");
      if (reply) row.className = "note-reply";
      const name = document.createElement("b"),
        time = document.createElement("small"),
        body = document.createElement("p");
      name.textContent = msg.name;
      time.textContent = new Date(msg.time).toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
      });
      body.textContent = msg.body;
      row.append(name, time, body);
      return row;
    }
    for (const [key, item] of rows) {
      const card = document.createElement("section");
      const top = document.createElement("div");
      top.className = "note-thread-head";
      if (item.quote) {
        const q = document.createElement("blockquote");
        q.textContent = item.quote;
        top.append(q);
      }
      top.append(line(item));
      card.append(top);
      const messages = [...replies.values()]
        .filter((r) => r?.thread === key)
        .sort((a, b) => a.time - b.time);
      const expanded = messages.length > 0 && !collapsed.has(key);
      card.classList.toggle("note-expanded", expanded);
      const actions = document.createElement("div");
      actions.className = "note-thread-actions";
      top.querySelector("b")?.before(actions);
      if (messages.length) {
        const toggle = document.createElement("button");
        toggle.ariaExpanded = String(expanded);
        toggle.textContent = (expanded ? "▾ " : "▸ ") + messages.length;
        toggle.title = tr(expanded ? "收起回复" : "展开回复");
        toggle.ariaLabel = toggle.title;
        toggle.onclick = () => {
          if (expanded) collapsed.add(key);
          else collapsed.delete(key);
          render();
        };
        actions.append(toggle);
      }
      if (expanded) for (const r of messages) card.append(line(r, true));
      if (!readonly()) {
        const reply = document.createElement("button"),
          done = document.createElement("button");
        reply.textContent = parent === key ? tr("取消回复") : tr("回复");
        reply.onclick = () => {
          if (input.value.trim()) return notify(tr("请先发送当前草稿"));
          parent = parent === key ? "" : key;
          render();
          input.focus();
        };
        done.append(createElement(Check), tr("解决"));
        done.onclick = () => {
          if (readonly()) return;
          if (parent === key && input.value.trim())
            return notify(tr("请先发送当前回复"));
          comments.set(key, { ...item, done: true });
        };
        actions.append(reply);
        if (!post) actions.append(done);
      }
      list.append(card);
    }
    hint.textContent = parent
      ? tr("回复 ") + comments.get(parent)?.name
      : quote;
    input.placeholder = parent ? tr("写下回复…") : tr("写下评论…");
    form.hidden = readonly();
    submit.disabled = !input.value.trim();
  }
  input.oninput = () => (submit.disabled = !input.value.trim());
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (!active || readonly() || !input.value.trim()) return;
    if (!node(active)) return notify(tr("原段落已删除"));
    const msg = { body: input.value.trim(), name: user.name, time: Date.now() };
    const target = parent;
    if (post) {
      submit.disabled = true;
      input.disabled = true;
      const ok = await post(
        target ? { ...msg, thread: target } : { ...msg, block: active, quote },
      );
      input.disabled = false;
      submit.disabled = false;
      if (!ok) return;
    } else if (target) replies.set(createId(), { ...msg, thread: target });
    else
      comments.set(createId(), { ...msg, block: active, quote, done: false });
    input.value = parent = "";
    if (target) collapsed.delete(target);
    render();
    input.focus({ preventScroll: true });
  };
  function open(block: string, text = "", range?: Range) {
    const el = node(block);
    if (!el) return notify(tr("找不到原段落"));
    if (!box.hidden && input.value.trim()) {
      input.focus();
      return notify(tr("请先发送当前草稿或关闭评论窗口"));
    }
    close();
    dragged = false;
    active = block;
    quote = text;
    box.hidden = false;
    render();
    if (box.hidden) return;
    if (range && typeof Highlight !== "undefined")
      CSS.highlights.set("ink-comment", new Highlight(range));
    const reference = {
      contextElement: el,
      getBoundingClientRect: () => {
        const rect = range?.getBoundingClientRect();
        return rect?.width ? rect : (node(block) || el).getBoundingClientRect();
      },
    };
    stop = autoUpdate(reference, box, () => {
      computePosition(reference, box, {
        strategy: "fixed",
        placement: range ? "bottom-start" : "bottom-end",
        middleware: [offset(8), flip(), shift({ padding: 10 })],
      }).then(({ x, y }) => {
        if (active === block && !dragged)
          Object.assign(box.style, { left: x + "px", top: y + "px" });
      });
    });
    if (!readonly()) input.focus({ preventScroll: true });
  }
  let frame = 0;
  function layout() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const origin = host.getBoundingClientRect();
      const counts = new Map<string, number>();
      for (const item of comments.values())
        if (item && !item.done)
          counts.set(item.block, (counts.get(item.block) || 0) + 1);
      const nodes = [];
      for (const [block, count] of counts) {
        const el = node(block);
        if (!el?.getClientRects().length) continue;
        const pin = document.createElement("button");
        pin.title = tr("查看段落评论");
        pin.ariaLabel = tr("查看段落评论");
        pin.append(createElement(MessageSquare), String(count));
        pin.style.top = el.getBoundingClientRect().top - origin.top + 2 + "px";
        pin.onclick = () => open(block);
        nodes.push(pin);
      }
      pins.replaceChildren(...nodes);
      if (active && !node(active) && !input.value) close();
    });
  }
  const resize = new ResizeObserver(layout);
  resize.observe(editor);
  const updates = new MutationObserver(layout);
  updates.observe(editor, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  const mode = new MutationObserver(() => {
    if (readonly()) close();
  });
  mode.observe(document.querySelector("main")!, {
    attributes: true,
    attributeFilter: ["class"],
  });
  comments.observe(() => {
    layout();
    render();
  });
  replies.observe(render);
  layout();
  signal.addEventListener(
    "abort",
    () => {
      close();
      cancelAnimationFrame(frame);
      updates.disconnect();
      mode.disconnect();
      resize.disconnect();
      box.remove();
      pins.remove();
    },
    { once: true },
  );
  return open;
}
