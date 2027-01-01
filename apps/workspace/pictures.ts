import { tr } from "../../packages/i18n";
export async function decode(file: Blob) {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
function encode(canvas: HTMLCanvasElement, type: string, q: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(Error(tr("不支持的图片")))),
      type,
      q,
    ),
  );
}
export async function prepare(file: Blob, limit = 3000000) {
  if (
    /^(image\/(png|jpeg|webp|gif|avif))$/.test(file.type) &&
    file.size <= limit
  )
    return file;
  const img = await decode(file);
  const canvas = document.createElement("canvas");
  for (
    let scale = Math.min(1, 4096 / Math.max(img.width, img.height));
    scale * Math.max(img.width, img.height) >= 1;
    scale *= 0.8
  ) {
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await encode(canvas, "image/webp", 0.93);
    if (blob.size <= limit) return blob;
  }
  throw Error(tr("不支持的图片"));
}
export async function crop(
  file: File,
  icon = false,
  coverRatio = 4.4,
): Promise<Blob | undefined> {
  const img = await decode(file);
  const dialog = document.createElement("dialog");
  dialog.className = "crop-preview";
  const canvas = document.createElement("canvas");
  const ratio = icon ? 1 : Math.max(1, coverRatio);
  canvas.width =
    Math.min(icon ? 384 : 2200, img.width, Math.round(img.height * ratio)) || 1;
  canvas.height = Math.max(1, Math.round(canvas.width / ratio));
  let x = 0.5,
    y = 0.5;
  const zoom = document.createElement("input");
  zoom.type = "range";
  zoom.min = "1";
  zoom.max = "5";
  zoom.step = ".01";
  zoom.value = "1";
  zoom.ariaLabel = tr("缩放");
  function draw() {
    const w = Math.min(img.width, img.height * ratio) / Number(zoom.value),
      h = w / ratio;
    x = Math.min(img.width - w / 2, Math.max(w / 2, x * img.width)) / img.width;
    y =
      Math.min(img.height - h / 2, Math.max(h / 2, y * img.height)) /
      img.height;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      img,
      x * img.width - w / 2,
      y * img.height - h / 2,
      w,
      h,
      0,
      0,
      canvas.width,
      canvas.height,
    );
  }
  zoom.oninput = draw;
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const old = Number(zoom.value),
        rect = canvas.getBoundingClientRect();
      zoom.value = String(
        old * Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : 0.0018)),
      );
      const diff =
        Math.min(img.width, img.height * ratio) *
        (1 / old - 1 / Number(zoom.value));
      x += (((e.clientX - rect.left) / rect.width - 0.5) * diff) / img.width;
      y +=
        (((e.clientY - rect.top) / rect.height - 0.5) * diff) /
        ratio /
        img.height;
      draw();
    },
    { passive: false },
  );
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    let a = e.clientX,
      b = e.clientY;
    canvas.onpointermove = (m) => {
      if (!canvas.hasPointerCapture(m.pointerId)) return;
      const scale =
        Math.min(img.width, img.height * ratio) /
        Number(zoom.value) /
        canvas.clientWidth;
      x -= ((m.clientX - a) * scale) / img.width;
      y -= ((m.clientY - b) * scale) / img.height;
      a = m.clientX;
      b = m.clientY;
      draw();
    };
  };
  const note = document.createElement("p"),
    title = document.createElement("strong");
  title.textContent = tr("拖动图片调整裁切位置");
  note.textContent =
    img.width +
    " × " +
    img.height +
    " → " +
    canvas.width +
    " × " +
    canvas.height +
    " · " +
    tr("应用时自动压缩") +
    " ≤ " +
    (icon ? "1 MB" : "2 MB");
  const cancel = document.createElement("button"),
    apply = document.createElement("button");
  cancel.textContent = tr("取消");
  apply.textContent = tr("应用");
  cancel.onclick = () => dialog.close();
  apply.onclick = () => dialog.close("apply");
  dialog.append(title, canvas, zoom, note, cancel, apply);
  document.body.append(dialog);
  draw();
  dialog.showModal();
  await new Promise<void>((ok) => (dialog.onclose = () => ok()));
  dialog.remove();
  if (dialog.returnValue !== "apply") return;
  return prepare(
    await encode(canvas, icon ? "image/png" : "image/webp", 0.95),
    icon ? 950000 : 2000000,
  );
}
