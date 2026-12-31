import { tr } from "../i18n";

export function sqlFormat(
  head: HTMLElement,
  pre: HTMLElement,
  editor: any,
  id: string,
  content: HTMLElement,
) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = tr("格式化");
  button.className = "sql-format";
  const status = document.createElement("span");
  status.role = "status";
  head.append(button, status);
  button.onmousedown = (event) => event.preventDefault();
  button.onclick = async () => {
    const source = content.textContent || "";
    if (!source.trim() || !editor.isEditable) return;
    try {
      const { format } = await import("sql-formatter");
      const result = format(source, { language: "sql" });
      if (
        editor.isEditable &&
        pre.isConnected &&
        content.textContent === source
      )
        editor.updateBlock(id, { content: result });
    } catch {
      status.textContent = tr("格式化失败");
    }
  };
}
