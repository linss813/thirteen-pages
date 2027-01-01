import { get, set, setMany, createStore } from "idb-keyval";
import { zipSync, strToU8, unzipSync, strFromU8 } from "fflate";
import { list, read, space } from "../../packages/storage";
import { createId } from "../../packages/core/id";
import { exportBundle, importBundle, valid } from "../../packages/io";
import { tr } from "../../packages/i18n";

type Directory = FileSystemDirectoryHandle & {
  queryPermission(o: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission(o: { mode: "readwrite" }): Promise<PermissionState>;
};
const picker = (
  window as Window & {
    showDirectoryPicker?: (o: { mode: "readwrite" }) => Promise<Directory>;
  }
).showDirectoryPicker;
export const pickFolder =
  picker && (() => picker.call(window, { mode: "readwrite" }));
type Location = { dir: Directory; file: string; title: string };
export const locationFor = (id = space) => get<Location>("ink-location:" + id);

async function write(location: Location, id: string, verify = false) {
  const files: Record<string, Uint8Array> = {};
  const index: { file: string; title: string; id: string }[] = [];
  if (id === space)
    for (const d of await list()) {
      const file = "documents/" + index.length + ".zip";
      files[file] = await exportBundle(d, read);
      index.push({ file, title: d.title, id: d.documentId });
    }
  files["workspace.json"] = strToU8(
    JSON.stringify(
      {
        version: 1,
        title: location.title,
        documents: index,
        folders: JSON.parse(
          localStorage.getItem("ink-workspace-folders" + id) || "[]",
        ),
        brand: JSON.parse(
          localStorage.getItem("ink-workspace-brand" + id) || "{}",
        ),
      },
      null,
      2,
    ),
  );
  const bytes = zipSync(files, { level: 0 });
  const target = await location.dir.getFileHandle(location.file, {
    create: true,
  });
  const stream = await target.createWritable();
  try {
    await stream.write(bytes.slice());
    await stream.close();
  } catch (e) {
    await stream.abort().catch(() => {});
    throw e;
  }
  if (verify) {
    const check = new Uint8Array(await (await target.getFile()).arrayBuffer());
    if (bytes.length !== check.length || !bytes.every((v, i) => v === check[i]))
      throw Error(tr("写入校验失败"));
  }
}
let queue = Promise.resolve();
function serial<T>(id: string, fn: () => Promise<T>) {
  const run = () =>
    navigator.locks ? navigator.locks.request("ink-directory:" + id, fn) : fn();
  const result = queue.then(run);
  queue = result.then(
    () => {},
    () => {},
  );
  return result;
}
export function migrate(id: string, title: string, dir: Directory) {
  return serial(id, async () => {
    const next = {
      dir,
      title,
      file:
        title.replace(/[\\/:*?"<>|]/g, "_") +
        "-" +
        crypto.randomUUID().slice(0, 10) +
        ".workspace.zip",
    };
    await write(next, id, true);
    await set("ink-location:" + id, next);
    return next;
  });
}
export async function reconnect(location: Location) {
  if (
    (await location.dir.requestPermission({ mode: "readwrite" })) !== "granted"
  )
    throw Error(tr("需要文件夹写入权限"));
  await serial(space, () => write(location, space, true));
}
export function syncFolder() {
  return serial(space, async () => {
    const location = await locationFor();
    if (!location) return;
    if (
      (await location.dir.queryPermission({ mode: "readwrite" })) !== "granted"
    )
      throw Error(tr("需要文件夹写入权限"));
    await write(location, space);
  });
}

// Restore into fresh stores. Never overwrite existing documents or invitation keys.
export async function restoreWorkspace(file: File) {
  const max = 512 * 1024 * 1024;
  let total = 0,
    expanded = 0;
  if (file.size > max) throw Error(tr("压缩包超限或路径非法"));
  const contents = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(f) {
      if (
        (total += f.originalSize) > max ||
        !/^(workspace\.json|documents\/\d+\.zip)$/.test(f.name)
      )
        throw Error(tr("压缩包超限或路径非法"));
      return true;
    },
  });
  const index = JSON.parse(strFromU8(contents["workspace.json"]));
  if (
    index.version !== 1 ||
    !Array.isArray(index.documents) ||
    index.documents.length > 10000 ||
    !Array.isArray(index.folders) ||
    typeof index.title !== "string"
  )
    throw Error(tr("版本无效"));
  const id = createId() + ":";
  const docs = createStore("ink-documents" + id, "docs"),
    assets = createStore("ink-media" + id, "media");
  const folders = index.folders.map((f: any) => {
    if (typeof f.id !== "string" || typeof f.title !== "string")
      throw Error(tr("版本无效"));
    return { id: f.id, title: f.title };
  });
  for (const [i, entry] of index.documents.entries()) {
    if (entry.file !== "documents/" + i + ".zip") throw Error(tr("版本无效"));
    const { doc, resources } = importBundle(contents[entry.file]);
    for (const blob of resources.values())
      if ((expanded += blob.size) > max)
        throw Error(tr("压缩包超限或路径非法"));
    if (resources.size) await setMany([...resources], assets);
    await set(doc.documentId, doc, docs);
  }
  const brand = index.brand || {};
  const image =
    typeof brand.image === "string" &&
    (valid(brand.image, false) ||
      /^data:image\/(png|webp);base64,/.test(brand.image))
      ? brand.image
      : undefined;
  localStorage.setItem(
    "ink-workspace-brand" + id,
    JSON.stringify({
      title: typeof brand.title === "string" ? brand.title : "",
      image,
      icon: typeof brand.icon === "string" ? brand.icon : undefined,
    }),
  );
  localStorage.setItem("ink-workspace-folders" + id, JSON.stringify(folders));
  const spaces = JSON.parse(localStorage.getItem("ink-spaces") || "{}");
  const base = index.title.trim() || tr("本地工作区");
  let title = base,
    n = 1;
  while ([tr("本地工作区"), ...Object.values(spaces)].includes(title))
    title = base + " (" + ++n + ")";
  localStorage.setItem(
    "ink-spaces",
    JSON.stringify({ ...spaces, [id]: title }),
  );
  return id;
}
