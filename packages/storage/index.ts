import { tr } from "../i18n";
import { createId } from "../core/id";
import {
  get,
  set,
  setMany,
  update,
  del,
  values,
  createStore,
} from "idb-keyval";
import { audioType, type Doc } from "../io";
export const space = localStorage.getItem("ink-active-space") || "";
const store = createStore("ink-documents" + space, "docs");
const media = space ? createStore("ink-media" + space, "media") : undefined;
export const putImported = (docs: Doc[]) =>
  setMany(
    docs.map((d) => [d.documentId, d]),
    store,
  );
export const list = () => values<Doc>(store);
export const remove = (id: string) => del(id, store);
export const put = (d: Doc, previous?: number) =>
  update<Doc>(
    d.documentId,
    (old) => {
      if (previous !== undefined && (!old || old.revision !== previous))
        throw Error(tr("其他标签页已修改文档，请先导出备份再刷新"));
      return d;
    },
    store,
  );
export async function uploadImage(file: Blob) {
  if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type))
    throw Error(tr("不支持的图片"));
  return storeMedia(file);
}
export async function uploadAudio(file: Blob) {
  if (!audioType.test(file.type) || file.size > 10 * 1024 * 1024)
    throw Error(tr("请选择 10 MB 以内的音频文件"));
  return storeMedia(file);
}
async function storeMedia(file: Blob) {
  const id = "asset:" + createId();
  await set(id, file, media);
  return id;
}
export const read = (id: string) => get<Blob>(id, media);

// Read and update in one transaction so a concurrent edit cannot be overwritten.
export async function migrateSamples(
  match: (d: Doc) => "sample" | "guide" | undefined,
  guide: () => Doc,
) {
  await store(
    "readwrite",
    (objects) =>
      new Promise<void>((resolve, reject) => {
        const tx = objects.transaction;
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        const request = objects.openCursor();
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) return;
          const doc = cursor.value as Doc,
            kind = match(doc);
          if (kind === "sample") cursor.delete();
          if (kind === "guide")
            cursor.update({
              ...guide(),
              documentId: doc.documentId,
              revision: 1,
            });
          cursor.continue();
        };
      }),
  );
}
