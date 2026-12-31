import * as T from "prosemirror-tables";
import Papa from "papaparse";
import {
  createElement,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Minus,
  Rows3,
  Columns3,
  Combine,
  Split,
  Palette,
  Eraser,
  Download,
} from "lucide";
import { tr } from "../i18n";

export function grid(raw: string, delimiter = "") {
  const parsed = Papa.parse<string[]>(raw, {
    delimiter,
    skipEmptyLines: true,
    preview: 501,
  });
  const rows = parsed.data;
  const width = rows.reduce((n, row) => Math.max(n, row.length), 0);
  if (
    !width ||
    width > 50 ||
    rows.length > 500 ||
    parsed.errors.some((x) => x.type === "Quotes")
  )
    throw Error(tr("请检查数据，最多 500 行、50 列"));
  return rows.map((row) =>
    Array.from({ length: width }, (_, i) => row[i] ?? ""),
  );
}
export function asTable(rows: string[][], headerRows = 1) {
  return {
    type: "table",
    content: {
      type: "tableContent",
      headerRows,
      rows: rows.map((cells) => ({ cells })),
    },
  };
}
export function pasteGrid(e: any, raw: string) {
  const b = e.getTextCursorPosition().block;
  if (
    !raw.includes("\t") ||
    !["table", "paragraph"].includes(b.type) ||
    (b.type === "paragraph" && b.content.length)
  )
    return false;
  let data: string[][];
  try {
    data = grid(raw, "\t");
  } catch {
    return false;
  }
  if (b.type === "paragraph") {
    if (data.length < 2) return false;
    e.updateBlock(b, asTable(data));
    return true;
  }
  const state = e._tiptapEditor.state;
  if (!T.isInTable(state)) return false;
  const { top, left } = T.selectedRect(state);
  const { rows, columnWidths = [] } = b.content;
  if (
    rows.some((r: any) =>
      r.cells.some((c: any) => c.props?.colspan > 1 || c.props?.rowspan > 1),
    )
  )
    return false;
  const width = Math.max(rows[0].cells.length, left + data[0].length);
  const next = Array.from(
    { length: Math.max(rows.length, top + data.length) },
    (_, y) => ({
      cells: Array.from(
        { length: width },
        (_, x) => data[y - top]?.[x - left] ?? rows[y]?.cells[x] ?? "",
      ),
    }),
  );
  e.updateBlock(b, {
    content: {
      ...b.content,
      rows: next,
      columnWidths: Array.from({ length: width }, (_, i) => columnWidths[i]),
    },
  });
  return true;
}
export function downloadTable(table: HTMLTableElement) {
  const values: string[][] = Array.from(table.rows, () => []);
  Array.from(table.rows).forEach((row, y) => {
    let x = 0;
    for (const c of row.cells) {
      while (values[y][x] !== undefined) x++;
      for (let i = 0; i < c.rowSpan && values[y + i]; i++)
        for (let j = 0; j < c.colSpan; j++) values[y + i][x + j] = "";
      values[y][x] = c.innerText.trim();
      x += c.colSpan;
    }
  });
  const csv = Papa.unparse(values, { escapeFormulae: true });
  const a = document.createElement("a");
  a.download = "table.csv";
  a.href = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function tableTools(root: HTMLElement, e: any, signal: AbortSignal) {
  const bar = document.createElement("div");
  bar.className = "ink-grid-tools";
  bar.hidden = true;
  const extras = document.createElement("div");
  extras.className = "ink-grid-extras";
  extras.addEventListener("mousedown", (event) => event.preventDefault());
  extras.addEventListener("click", () => hide(), { capture: true });
  bar.append(extras);
  root.append(bar);
  const actions: [any, string, any][] = [
    [ArrowUp, tr("上方插行"), T.addRowBefore],
    [ArrowDown, tr("下方插行"), T.addRowAfter],
    [ArrowLeft, tr("左侧插列"), T.addColumnBefore],
    [ArrowRight, tr("右侧插列"), T.addColumnAfter],
    [Minus, tr("删除行"), T.deleteRow],
    [Minus, tr("删除列"), T.deleteColumn],
    [Rows3, tr("表头行"), T.toggleHeaderRow],
    [Columns3, tr("表头列"), T.toggleHeaderColumn],
    [Combine, tr("合并单元格"), T.mergeCells],
    [Split, tr("拆分单元格"), T.splitCell],
    [Palette, tr("底色"), T.setCellAttr("backgroundColor", "yellow")],
    [Eraser, tr("清除底色"), T.setCellAttr("backgroundColor", "default")],
    [Download, tr("导出 CSV"), null],
  ];
  let cell: HTMLElement;
  const buttons = actions.map(([caption, title, cmd]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = btn.ariaLabel = title;
    btn.append(createElement(caption), title);
    btn.onmousedown = (ev) => ev.preventDefault();
    btn.onclick = () => {
      hide();
      if (!cmd) return downloadTable(cell.closest("table")!);
      const view = e._tiptapEditor.view;
      if (e.isEditable && T.isInTable(view.state)) {
        cmd(view.state, view.dispatch);
        e.focus();
      }
    };
    bar.append(btn);
    return btn;
  });
  function hide() {
    bar.hidden = true;
  }
  root.addEventListener(
    "contextmenu",
    (event) => {
      const view = e._tiptapEditor.view;
      const target = (event.target as Element).closest<HTMLElement>(
        ".bn-table-cell, td, th",
      );
      const tableCell = target?.closest<HTMLElement>("td, th");
      if (
        !e.isEditable ||
        !tableCell?.closest(".bn-block-content[data-content-type=table]")
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      extras.replaceChildren();
      root.dispatchEvent(
        new CustomEvent("ink-table-context", {
          bubbles: true,
          composed: true,
          detail: { mouse: event, actions: extras },
        }),
      );
      const pos = view.posAtDOM(tableCell, 0);
      const selection = view.state.selection;
      let keep =
        tableCell.contains(
          root.ownerDocument.getSelection()?.anchorNode ?? null,
        ) && !selection.empty;
      if (selection instanceof T.CellSelection)
        selection.forEachCell((_node, start) => {
          if (start === pos - 1) keep = true;
        });
      if (!keep) {
        view.dispatch(
          view.state.tr.setSelection(
            selection.constructor.findFrom(
              view.state.doc.resolve(pos),
              1,
              true,
            ),
          ),
        );
      }
      if (!T.isInTable(view.state)) return;
      const rect = T.selectedRect(view.state);
      actions.forEach(
        ([, , cmd], i) =>
          (buttons[i].disabled =
            !!cmd &&
            (!cmd(view.state) ||
              (cmd === T.deleteRow &&
                rect.bottom - rect.top === rect.map.height) ||
              (cmd === T.deleteColumn &&
                rect.right - rect.left === rect.map.width))),
      );
      cell = tableCell;
      bar.hidden = false;
      const bounds = cell.getBoundingClientRect();
      const x = event.clientX || bounds.left;
      const y = event.clientY || bounds.bottom;
      bar.style.left =
        Math.max(6, Math.min(x, window.innerWidth - bar.offsetWidth - 6)) +
        "px";
      bar.style.top =
        Math.max(6, Math.min(y, window.innerHeight - bar.offsetHeight - 6)) +
        "px";
      buttons
        .find((button) => !button.disabled)
        ?.focus({ preventScroll: true });
    },
    { signal, capture: true },
  );
  const doc = root.ownerDocument;
  doc.addEventListener(
    "pointerdown",
    (event) => {
      if (!event.composedPath().includes(bar)) hide();
    },
    { signal, capture: true },
  );
  doc.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && !bar.hidden) {
        hide();
        e.focus();
      }
    },
    { signal },
  );
  doc.addEventListener(
    "scroll",
    (event) => {
      if (!event.composedPath().includes(bar)) hide();
    },
    { signal, capture: true },
  );
  signal.addEventListener("abort", () => bar.remove());
}
