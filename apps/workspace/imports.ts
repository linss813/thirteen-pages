import { unzipSync } from "fflate";
import { fresh } from "./seed";
import { valid, type Doc } from "../../packages/io";
import { uploadImage } from "../../packages/storage";
import { tr } from "../../packages/i18n";
import { prepare } from "./pictures";
export type Entry = { path: string; file: File };
export type ImportedFolder = { path: string; title: string; parent?: string };
export function decodeZipName(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Windows archives often store Simplified Chinese names in the legacy
    // system code page without setting the UTF-8 flag in the ZIP header.
    for (const encoding of ["gb18030", "big5"]) {
      try {
        return new TextDecoder(encoding, { fatal: true }).decode(bytes);
      } catch {}
    }
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
export function importDirectory(path: string) {
  const parts = normalized(path).split("/");
  parts.pop();
  return parts.join("/");
}
export function importFolders(paths: string[]): ImportedFolder[] {
  const folders = new Map<string, ImportedFolder>();
  for (const raw of paths) {
    const parts = normalized(raw).split("/");
    parts.pop();
    let parent: string | undefined;
    for (const title of parts) {
      const path = parent ? parent + "/" + title : title;
      if (!folders.has(path))
        folders.set(path, { path, title, parent });
      parent = path;
    }
  }
  return [...folders.values()];
}
const md = /\.(md|markdown|mdown)$/i;
const picture = /\.(png|jpe?g|bmp|gif|webp|avif|ico|svg|heic|jfif|tiff?)$/i;
function normalized(s: string) {
  const result: string[] = [];
  for (const part of s.normalize("NFC").replaceAll("\\", "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!result.pop()) return "";
      continue;
    }
    result.push(part);
  }
  return result.join("/");
}
export async function dropped(data: DataTransfer) {
  const files: Entry[] = [];
  async function visit(entry: FileSystemEntry): Promise<void> {
    if (entry.isFile) {
      const file = await new Promise<File>((ok, fail) =>
        (entry as FileSystemFileEntry).file(ok, fail),
      );
      files.push({ file, path: entry.fullPath });
    } else {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      while (true) {
        const batch = await new Promise<FileSystemEntry[]>((ok, fail) =>
          reader.readEntries(ok, fail),
        );
        if (!batch.length) break;
        for (const child of batch) await visit(child);
      }
    }
  }
  const entries = Array.from(data.items, (i) => i.webkitGetAsEntry?.());
  if (!entries.length || entries.some((x) => !x))
    return Array.from(data.files, (file) => ({ file, path: file.name }));
  for (const entry of entries) await visit(entry!);
  return files;
}
export async function markdown(
  entries: Entry[],
  editor: any,
  upload: (file: Blob) => Promise<string> = uploadImage,
): Promise<
  { docs: Doc[]; items: { doc: Doc; path: string }[]; missing: Set<string> } | undefined
> {
  const files = new Map<string, File>();
  let total = 0,
    count = 0;
  function limit(n: number) {
    if (++count > 3000 || (total += n) > 128 * 1024 * 1024)
      throw Error(tr("压缩包超限或路径非法"));
  }
  for (const { file, path } of entries) {
    if (/\.zip$/i.test(path) && entries.length === 1) {
      if (file.size > 128 * 1024 * 1024)
        throw Error(tr("压缩包超限或路径非法"));
      const zipped = unzipSync(new Uint8Array(await file.arrayBuffer()), {
        filenameDecoder: decodeZipName,
        filter(f) {
          limit(f.originalSize);
          if (/(^|[\\/])\.\.([\\/]|$)/.test(f.name))
            throw Error(tr("压缩包超限或路径非法"));
          return (
            md.test(f.name) ||
            picture.test(f.name) ||
            f.name === "manifest.json" ||
            f.name === "document.json"
          );
        },
      });
      if (zipped["manifest.json"] && zipped["document.json"]) return;
      for (const [name, data] of Object.entries(zipped)) {
        if (name.startsWith("__MACOSX/")) continue;
        const ext = name.split(".").pop()!.toLowerCase();
        const type = /^(jpeg|jpg|png|webp|gif|avif|svg)$/.test(ext)
          ? "image/" +
            (ext === "jpg" ? "jpeg" : ext === "svg" ? "svg+xml" : ext)
          : "";
        files.set(normalized(name), new File([data.slice()], name, { type }));
      }
    } else if (md.test(path) || picture.test(path)) {
      limit(file.size);
      files.set(normalized(path), file);
    }
  }
  const assets = new Map<string, string>(),
    missing = new Set<string>();
  const docs: Doc[] = [],
    items: { doc: Doc; path: string }[] = [];
  for (const [path, file] of files) {
    if (!md.test(path)) continue;
    const blocks = editor.tryParseMarkdownToBlocks(await file.text());
    async function walk(list: any[]) {
      for (const b of list) {
        if (b.type === "image" && !valid(b.props.url, false)) {
          const src = b.props.url || "";
          let raw = src.split(/[?#]/)[0];
          try {
            raw = decodeURIComponent(raw);
          } catch {}
          const key = normalized(
            (raw.startsWith("/")
              ? ""
              : path.slice(0, path.lastIndexOf("/") + 1)) + raw,
          );
          const img = files.get(key);
          if (img && picture.test(key) && !assets.has(key)) {
            const image = await prepare(img).catch(() => undefined);
            if (image) assets.set(key, await upload(image));
          }
          if (assets.has(key)) b.props.url = assets.get(key);
          else {
            missing.add(src);
            b.type = "paragraph";
            b.content = "🖼 " + src;
            delete b.props;
          }
        }
        if (b.children) await walk(b.children);
      }
    }
    await walk(blocks);
    const doc = fresh(path.split("/").pop()!.replace(md, ""), "📄", blocks);
    docs.push(doc);
    items.push({ doc, path });
  }
  if (!docs.length) throw Error(tr("未找到 Markdown 文档"));
  return { docs, items, missing };
}
