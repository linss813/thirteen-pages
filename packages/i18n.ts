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
export const preference = workspace
  ? localStorage.getItem("ink-language") || "auto"
  : "auto";
export const locale: Locale = Object.hasOwn(languages, preference)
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
