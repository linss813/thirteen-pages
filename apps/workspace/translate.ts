import { locale, tr } from "../../packages/i18n";
import type { Doc } from "../../packages/io";
export function translateArticle(
  doc: Doc,
  display: (copy: Doc) => () => void,
  save?: (copy: Doc) => Promise<void>,
) {
  const dlg = document.createElement("div");
  dlg.className = "article-translation document-tools";
  dlg.setAttribute("role", "region");
  dlg.setAttribute("aria-label", tr("翻译文章"));
  const source = [
    doc.title,
    ...Array.from(
      document.querySelectorAll<HTMLElement>("#edit .bn-inline-content"),
      (el) => el.innerText,
    ),
  ];
  let restore: (() => void) | undefined;
  let copy: Doc | undefined;
  const keep = document.createElement("button");
  keep.type = "button";
  keep.textContent = tr("保存译文副本");
  keep.hidden = true;
  keep.onclick = async () => {
    if (copy && save) {
      keep.disabled = true;
      try {
        await save(copy);
        close.click();
      } catch (err: any) {
        out.textContent = err.message;
      } finally {
        keep.disabled = false;
      }
    }
  };
  const lang = /[\u3400-\u9fff]/.test(source.join(""))
    ? locale === "zh-TW"
      ? "zh-Hant"
      : "zh-Hans"
    : "en";
  function select(value: string, label: string) {
    const el = document.createElement("select");
    el.ariaLabel = tr(label);
    for (const [id, name] of Object.entries({
      "zh-Hans": "简体中文",
      "zh-Hant": "繁體中文",
      en: "English",
      ja: "日本語",
      ko: "한국어",
      fr: "Français",
      de: "Deutsch",
      es: "Español",
    }))
      el.add(new Option(name, id));
    el.value = value;
    return el;
  }
  const from = select(lang, "原文语言"),
    to = select(lang === "en" ? "zh-Hans" : "en", "目标语言");
  const go = document.createElement("button"),
    close = document.createElement("button"),
    out = document.createElement("section");
  go.type = close.type = "button";
  go.textContent = tr("翻译");
  close.textContent = "×";
  close.className = "tool-close";
  close.title = close.ariaLabel = tr("关闭");
  close.onclick = () => {
    restore?.();
    restore = undefined;
    engine?.destroy();
    engine = undefined;
    dlg.remove();
  };
  let engine: any;

  go.onclick = async () => {
    if (restore) {
      restore();
      restore = undefined;
      keep.hidden = true;
      go.textContent = tr("翻译");
      from.disabled = to.disabled = false;
      return;
    }
    const a = from.value,
      b = to.value;
    go.disabled = from.disabled = to.disabled = true;
    out.textContent = tr("正在准备本地翻译，首次使用可能需要下载语言包…");
    try {
      let convert = (text: string): string | Promise<string> => text;
      if (a !== b) {
        if (a.startsWith("zh") && b.startsWith("zh")) {
          const { Converter } = await import("opencc-js");
          convert = Converter(
            a === "zh-Hans"
              ? { from: "cn", to: "tw" }
              : { from: "tw", to: "cn" },
          );
        } else {
          engine = await (window as any).Translator.create({
            sourceLanguage: a,
            targetLanguage: b,
          });
          if (!dlg.isConnected) {
            engine.destroy();
            return;
          }
          convert = (text) => engine.translate(text);
        }
      }
      const result = structuredClone(doc);
      async function walk(value: any) {
        if (!value || typeof value !== "object" || !dlg.isConnected) return;
        if (Array.isArray(value)) {
          for (const item of value) await walk(item);
          return;
        }
        if (value.type === "codeBlock") return;
        if (
          value.type === "text" &&
          !value.styles?.code &&
          value.text.trim() &&
          !/^https?:/.test(value.text)
        ) {
          const key = value.text.trim();
          const translated = await convert(key);
          value.text = value.text.replace(key, () => translated);
        }
        for (const key of ["content", "rows", "cells", "children"])
          if (value[key]) await walk(value[key]);
      }
      if (result.title) result.title = await convert(result.title);
      await walk(result.blocks);
      if (!dlg.isConnected) return;
      copy = result;
      restore = display(result);
      out.textContent = "";
      go.textContent = tr("查看原文");
      keep.hidden = !save;
    } catch {
      out.textContent = tr(
        "翻译不可用，请检查浏览器是否支持该语言对及语言包下载。",
      );
    } finally {
      if (dlg.isConnected) engine?.destroy();
      engine = undefined;
      go.disabled = false;
      from.disabled = to.disabled = !!restore;
    }
  };
  const head = document.createElement("div");
  head.className = "tool-head";
  const title = document.createElement("strong");
  title.textContent = tr("翻译文章");
  head.append(title);
  function field(label: string, control: HTMLSelectElement) {
    const wrap = document.createElement("label");
    wrap.className = "tool-field";
    const caption = document.createElement("span");
    caption.textContent = tr(label);
    wrap.append(caption, control);
    return wrap;
  }
  dlg.append(
    head,
    field("原文语言", from),
    field("目标语言", to),
    go,
    keep,
    out,
    close,
  );
  const host = document.querySelector("#reading") || document.querySelector("#top")!;
  host.append(dlg);
}
