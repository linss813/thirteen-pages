import { tr } from "../i18n";
import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import purify from "dompurify";
export type Doc = {
  schemaVersion: 1;
  documentId: string;
  title: string;
  blocks: any[];
  revision?: number;
  cover?: boolean | { url: string };
  emoji?: string;
  favorite?: boolean;
  folderId?: string;
};
export function valid(url: string, mail = true) {
  try {
    return (
      mail ? ["https:", "http:", "mailto:"] : ["http:", "https:"]
    ).includes(new URL(url).protocol);
  } catch {
    return false;
  }
}
export function clean(html: string) {
  const root = purify.sanitize(html, {
    RETURN_DOM: true,
    ALLOWED_TAGS: [
      "a",
      "p",
      "strong",
      "b",
      "i",
      "em",
      "del",
      "s",
      "u",
      "br",
      "pre",
      "code",
      "ol",
      "ul",
      "li",
      "blockquote",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "table",
      "tbody",
      "tr",
      "td",
      "th",
      "img",
      "hr",
      "div",
    ],
    ALLOWED_ATTR: ["href", "src", "alt"],
    ALLOW_DATA_ATTR: false,
  })!;
  root.querySelectorAll("a,img").forEach((x) => {
    let attr = x.tagName === "A" ? "href" : "src";
    if (!valid(x.getAttribute(attr) || "", attr === "href"))
      x.removeAttribute(attr);
  });
  return root.innerHTML;
}
export const audioType =
  /^(audio\/(mpeg|mp3|mp4|x-m4a|aac|ogg|opus|wav|x-wav|wave|webm|flac|x-flac)|application\/ogg)$/i;
export const asset = (v: string) => /^asset:[\w-]+$/.test(v);
export function check(doc: Doc) {
  if (
    doc.schemaVersion !== 1 ||
    typeof doc.documentId !== "string" ||
    typeof doc.title !== "string" ||
    !Array.isArray(doc.blocks)
  )
    throw Error(tr("不支持的文档格式"));
  if (doc.emoji !== undefined && typeof doc.emoji !== "string")
    throw Error(tr("图标无效"));
  const ids = new Set(),
    assets = new Set<string>();
  function visit(o: any, d = 0) {
    if (!o || typeof o !== "object") return;
    if (d > 140) throw Error(tr("文档嵌套过深"));
    for (const [k, v] of Object.entries(o)) {
      if (["__proto__", "constructor", "prototype"].includes(k))
        throw Error(tr("非法属性"));
      if (k === "href" && !valid(String(v))) throw Error(tr("链接无效"));
      if (k === "url" && v) {
        if (typeof v !== "string") throw Error(tr("地址无效"));
        if (asset(String(v))) assets.add(String(v));
        else if (!valid(String(v), false)) throw Error(tr("地址无效"));
      }
      visit(v, d + 1);
    }
  }
  function walk(blocks: any[]) {
    for (const b of blocks) {
      if (
        !b ||
        typeof b.type !== "string" ||
        b.type === "missing" ||
        !/^[A-Za-z][\w-]*$/.test(b.type) ||
        (b.children && !Array.isArray(b.children)) ||
        (b.id && (!/^[\w-]+$/.test(b.id) || ids.has(b.id)))
      )
        throw Error(tr("块类型或 ID 无效"));
      if (b.type === "audioEmbed" && asset(b.props?.source || ""))
        assets.add(b.props.source);
      if (b.id) ids.add(b.id);
      if (b.children) walk(b.children);
    }
  }
  if (
    doc.cover &&
    typeof doc.cover !== "boolean" &&
    (typeof doc.cover.url !== "string" || !doc.cover.url)
  )
    throw Error(tr("封面地址无效"));
  visit(doc);
  walk(doc.blocks);
  return assets;
}
export async function exportBundle(
  doc: Doc,
  read: (id: string) => Promise<Blob | undefined>,
) {
  const files: Record<string, Uint8Array> = {
    "document.json": strToU8(JSON.stringify(doc)),
  };
  const types: Record<string, string> = {};
  for (const id of check(doc)) {
    const blob = await read(id);
    if (!blob) throw Error(tr("本地图片缺失"));
    types[id] = blob.type;
    files["assets/" + id.slice(6)] = new Uint8Array(await blob.arrayBuffer());
  }
  files["manifest.json"] = strToU8(JSON.stringify({ version: 1, types }));
  return zipSync(files);
}
export function importBundle(data: Uint8Array) {
  let total = 0,
    count = 0;
  const files = unzipSync(data, {
    filter(f) {
      total += f.originalSize;
      if (
        ++count > 500 ||
        total > 64 * 1024 * 1024 ||
        !/^((manifest|document)\.json|assets\/[\w-]+)$/.test(f.name)
      )
        throw Error(tr("压缩包超限或路径非法"));
      return true;
    },
  });
  const doc: Doc = JSON.parse(strFromU8(files["document.json"])),
    m = JSON.parse(strFromU8(files["manifest.json"]));
  if (m.version !== 1) throw Error(tr("版本无效"));
  const resources = new Map<string, Blob>();
  for (const id of check(doc)) {
    const bytes = files["assets/" + id.slice(6)],
      type = m.types[id];
    if (
      !bytes ||
      (!/^image\/(png|jpeg|gif|webp|avif)$/.test(type) && !audioType.test(type))
    )
      throw Error(tr("图片资源异常"));
    if (audioType.test(type) && bytes.length > 10 * 1024 * 1024)
      throw Error(tr("请选择 10 MB 以内的音频文件"));
    resources.set(id, new Blob([new Uint8Array(bytes)], { type }));
  }
  return { doc, resources };
}
