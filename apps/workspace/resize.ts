export function attachPanelResize(
  panel: HTMLElement,
  label: string,
  edge: "left" | "right",
  min: number,
  max: number,
) {
  const handle = document.createElement("div");
  const key = "ink-width-" + (panel.id === "team" ? "team" : edge);
  handle.className = "panel-resize panel-resize-" + edge;
  handle.tabIndex = 0;
  handle.setAttribute("role", "separator");
  handle.setAttribute("aria-orientation", "vertical");
  handle.setAttribute("aria-valuemin", String(min));
  handle.setAttribute("aria-valuemax", String(max));
  handle.ariaLabel = label;
  handle.title = label;
  panel.append(handle);

  function resize(value: number, persist = false) {
    const width = Math.round(Math.min(max, Math.max(min, value)));
    panel.style.setProperty("--panel-width", width + "px");
    handle.setAttribute("aria-valuenow", String(width));
    if (persist) localStorage.setItem(key, String(width));
  }
  const saved = Number(localStorage.getItem(key));
  if (saved > 0) resize(saved);

  const direction = edge === "right" ? 1 : -1;
  let drag: { id: number; x: number; width: number } | undefined;
  handle.onpointerdown = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.focus({ preventScroll: true });
    handle.setPointerCapture(event.pointerId);
    drag = {
      id: event.pointerId,
      x: event.clientX,
      width: panel.getBoundingClientRect().width,
    };
    handle.classList.add("dragging");
  };
  handle.onpointermove = (event) => {
    if (drag?.id === event.pointerId)
      resize(drag.width + direction * (event.clientX - drag.x));
  };
  handle.onlostpointercapture = (event) => {
    if (drag?.id !== event.pointerId) return;
    resize(panel.getBoundingClientRect().width, true);
    drag = undefined;
    handle.classList.remove("dragging");
  };
  handle.onkeydown = (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    resize(
      panel.getBoundingClientRect().width +
        direction * (event.key === "ArrowRight" ? 12 : -12),
      true,
    );
  };
}
