import { messages } from "./messages";
export const languages = {
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
  en: "English",
};
export type Locale = keyof typeof languages;
export function detect(
  country: string,
  zone: string,
  language: string,
): Locale {
  if (["HK", "TW", "MO"].includes(country)) return "zh-TW";
  if (["CN", "SG"].includes(country)) return "zh-CN";
  if (country) return "en";
  if (["Asia/Taipei", "Asia/Hong_Kong", "Asia/Macau"].includes(zone))
    return "zh-TW";
  if (["Asia/Shanghai", "Asia/Urumqi"].includes(zone)) return "zh-CN";
  return /^zh-(Hant|HK|TW|MO)/i.test(language)
    ? "zh-TW"
    : /^zh/i.test(language)
      ? "zh-CN"
      : "en";
}
const root =
  typeof document === "undefined" ? undefined : document.documentElement;
const workspace = root?.hasAttribute("data-inkleaf");
export let preference = workspace
  ? localStorage.getItem("ink-language") || "auto"
  : "auto";
export let locale: Locale = Object.hasOwn(languages, preference)
  ? (preference as Locale)
  : workspace
    ? detect(
        root?.dataset.country || "",
        Intl.DateTimeFormat().resolvedOptions().timeZone,
        navigator.language,
      )
    : "zh-CN";
export function tr(key: string) {
  return locale === "zh-CN"
    ? key
    : (messages[key]?.[locale === "en" ? 1 : 0] ?? key);
}
if (workspace && root) {
  root.lang = locale;
  document.title = tr("十三页") + " · " + tr("本地工作区");
}
export function changeLanguage(value: string) {
  const previous = new Map(Object.keys(messages).map((key) => [tr(key), key]));
  preference = value;
  localStorage.setItem("ink-language", value);
  locale = Object.hasOwn(languages, value)
    ? (value as Locale)
    : detect(
        root?.dataset.country || "",
        Intl.DateTimeFormat().resolvedOptions().timeZone,
        navigator.language,
      );
  document.documentElement.lang = locale;
  for (const el of document.querySelectorAll<HTMLElement>(
    "#nav button,#nav span,#collapse button,#outline,.title textarea,footer button,footer button span,#dock *,#team>header *,#team input,#team h3,#top button,.ink-side button,#room-loading strong",
  )) {
    for (const attr of ["title", "aria-label", "placeholder"]) {
      const key = previous.get(el.getAttribute(attr) || "");
      if (key) el.setAttribute(attr, tr(key));
    }
    if (el.matches("textarea,input,#outline")) continue;
    for (const node of el.childNodes)
      if (node.nodeType === 3) {
        const key = previous.get(node.textContent?.trim() || "");
        if (key) node.textContent = tr(key);
      }
  }
  window.dispatchEvent(new Event("ink-language"));
  const label = document.querySelector("#language small");
  if (label) label.textContent = languages[locale];
}
// Labels captured when a menu was constructed may belong to the previous locale.
const labelKeys = new Map(
  Object.entries(messages).flatMap(([key, pair]) =>
    [key, ...pair].map((label) => [label, key] as const),
  ),
);
export function menuLabel(label: string) {
  return tr(labelKeys.get(label) ?? label);
}
