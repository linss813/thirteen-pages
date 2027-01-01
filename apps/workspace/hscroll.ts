export function horizontalDelta(
  deltaX: number,
  deltaY: number,
  mode: number,
  pageWidth: number,
) {
  const delta = Math.abs(deltaY) >= Math.abs(deltaX) ? deltaY : deltaX;
  return delta * (mode === 1 ? 32 : mode === 2 ? pageWidth : 1);
}

export function installHorizontalScroll() {
  document.addEventListener(
    "wheel",
    (event) => {
      if (!event.altKey) return;
      const target = event.target as Element | null;
      const area = target?.closest?.("pre, .tableWrapper") as HTMLElement | null;
      if (!area) return;
      const max = area.scrollWidth - area.clientWidth;
      if (max < 1) return;
      const delta = horizontalDelta(
        event.deltaX,
        event.deltaY,
        event.deltaMode,
        area.clientWidth,
      );
      if (!delta) return;
      event.preventDefault();
      event.stopPropagation();
      area.scrollLeft = Math.max(0, Math.min(max, area.scrollLeft + delta));
    },
    { capture: true, passive: false },
  );
}
