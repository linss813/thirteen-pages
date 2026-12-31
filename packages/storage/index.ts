import { tr } from "../i18n";
import { createId } from "../core/id";
import { get, set, update, del, values, createStore } from "idb-keyval";
import { audioType, type Doc } from "../io";
const store = createStore("ink-documents", "docs");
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
  if (!audioType.test(file.type) || file.size > 3000000)
    throw Error(tr("请选择 3 MB 以内的音频文件"));
  return storeMedia(file);
}
async function storeMedia(file: Blob) {
  const id = "asset:" + createId();
  await set(id, file);
  return id;
}
export const read = (id: string) => get<Blob>(id);
