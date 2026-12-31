import { createId } from "../../packages/core/id";
import { createEditor, type Plugin } from "../../packages/core";
import { Editor as ReactEditor } from "../../packages/react";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { createApp, h } from "vue";
import { Editor as VueEditor } from "../../packages/vue";
import { InkEditor } from "../../packages/element";
import { localRoom } from "../../packages/collab";
function section(
  name: string,
  el: HTMLElement = document.createElement("div"),
) {
  const title = document.createElement("h2");
  title.textContent = name;
  document.body.append(title, el);
  return el;
}
const task: Plugin = {
  type: "taskCard",
  version: 1,
  label: "任务卡片",
  defaults: { title: "待处理任务" },
  render(b) {
    const dom = document.createElement("div");
    dom.className = "ink-card";
    dom.textContent = "📌 " + b.props.title;
    return { dom };
  },
};
const options = { plugins: [task], toolbar: true };
const room = location.search.slice(1);
if (room) {
  const sync = await localRoom(room, {
    name: createId().slice(0, 4),
    color: "#3377dd",
  });
  const api = createEditor(section("双标签页实验 · " + room), {
    collaboration: sync.extension,
    onChange: (_, origin) => (document.body.dataset.origin = origin),
  });
  window.addEventListener("pagehide", () => {
    api.destroy();
    sync.destroy();
  });
} else {
  createRoot(section("React · 输入 / 插入任务卡片")).render(
    createElement(ReactEditor, options),
  );
  createApp({ render: () => h(VueEditor, { options }) }).mount(
    section("Vue 3"),
  );
  const el = new InkEditor();
  el.options = options;
  section("Web Component · Shadow DOM", el);
}
