import { tr } from "../../packages/i18n";
export function findBar(editor: any, readonly: boolean) {
  const old = document.querySelector<HTMLInputElement>(".article-find input");
  if (old) {
    old.select();
    return;
  }
  const bar = document.createElement("div");
  bar.className = "article-find document-tools";
  const input = (name: string) => {
    const field = document.createElement("input");
    field.placeholder = field.ariaLabel = tr(name);
    bar.append(field);
    return field;
  };
  const query = input("查找"),
    count = document.createElement("small");
  bar.append(count);
  const action = (label: string, fn: () => void) => {
    const btn = document.createElement("button");
    btn.textContent = btn.title = tr(label);
    btn.onclick = fn;
    bar.append(btn);
  };
  const pm = editor._tiptapEditor;
  const highlights = (CSS as any).highlights;
  let index = 0;
  function matches() {
    const result: { from: number; to: number }[] = [];
    const needle = query.value.toLowerCase();
    if (!needle) return result;
    pm.state.doc.descendants((node: any, pos: number) => {
      if (!node.isTextblock) return;
      let text = "";
      node.forEach(
        (child: any) =>
          (text += child.isText ? child.text : "\0".repeat(child.nodeSize)),
      );
      const lower = text.toLowerCase();
      for (
        let at = lower.indexOf(needle);
        at !== -1;
        at = lower.indexOf(needle, at + needle.length)
      ) {
        if (text.slice(at, at + needle.length).toLowerCase() === needle)
          result.push({ from: pos + 1 + at, to: pos + 1 + at + needle.length });
      }
      return false;
    });
    return result;
  }
  function show(step = 0) {
    const hits = matches();
    index = hits.length ? (index + step + hits.length) % hits.length : 0;
    count.textContent = hits.length ? index + 1 + " / " + hits.length : "0 / 0";
    highlights?.delete("ink-match");
    const hit = hits[index];
    if (!hit) return;
    const start = pm.view.domAtPos(hit.from),
      end = pm.view.domAtPos(hit.to);
    const range = new Range();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    highlights?.set("ink-match", new (window as any).Highlight(range));
    const el =
      start.node.nodeType === 1 ? start.node : start.node.parentElement;
    el?.scrollIntoView({ block: "center", inline: "nearest" });
  }
  query.oninput = () => {
    index = 0;
    show();
  };
  action("↑", () => show(-1));
  action("↓", () => show(1));
  if (!readonly) {
    const value = input("替换为");
    function replace(all: boolean) {
      if (!editor.isEditable) return;
      const hits = matches();
      if (!hits.length) return;
      const tx = pm.state.tr;
      for (const h of all ? hits.reverse() : [hits[index % hits.length]])
        tx.insertText(value.value, h.from, h.to);
      pm.view.dispatch(tx);
      show();
    }
    action("替换", () => replace(false));
    action("全部替换", () => replace(true));
  }
  function close() {
    highlights?.delete("ink-match");
    bar.remove();
    const top = document.querySelector("#top");
    top?.classList.toggle("tools-active", !!top.querySelector(".document-tools"));
  }
  action("×", close);
  bar.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") close();
    if (e.key === "Enter") {
      e.preventDefault();
      show(e.shiftKey ? -1 : 1);
    }
  };
  const top = document.querySelector("#top")!;
  top.append(bar);
  top.classList.add("tools-active");
  query.focus();
}
