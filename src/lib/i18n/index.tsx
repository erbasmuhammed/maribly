// Interface language: English (source), Turkish and Estonian. Strings are written in English in the code and
// wrapped in t("…"); the Turkish and Estonian dictionaries are keyed by that English text, and anything not
// translated yet falls back to English. Article text, AI summaries, MITRE names and stored data are never
// translated here — only the interface around them.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ET } from "./et";
import { TR } from "./tr";

export type Lang = "en" | "tr" | "et";
export const LANGS: { code: Lang; label: string; short: string }[] = [
  { code: "en", label: "English", short: "EN" },
  { code: "tr", label: "Türkçe", short: "TR" },
  { code: "et", label: "Eesti", short: "ET" },
];
const DICT: Record<Exclude<Lang, "en">, Record<string, string>> = { tr: TR, et: ET };
/** Date/number locale per interface language. */
export const LOCALE: Record<Lang, string> = { en: "en-GB", tr: "tr-TR", et: "et-EE" };

export type Vars = Record<string, string | number>;
export function translate(lang: Lang, key: string, vars?: Vars): string {
  const s = lang === "en" ? key : DICT[lang][key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (key: string, vars?: Vars) => string };
const I18n = createContext<Ctx>({ lang: "en", setLang: () => {}, t: (k, v) => translate("en", k, v) });

function initialLang(): Lang {
  try { const s = localStorage.getItem("lang"); if (s === "en" || s === "tr" || s === "et") return s; } catch { /* storage unavailable */ }
  const nav = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "en";
  return nav.startsWith("et") ? "et" : nav.startsWith("tr") ? "tr" : "en";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  // The server renders English; the stored or browser language is applied right after hydration.
  const [lang, setLangState] = useState<Lang>("en");
  useEffect(() => { setLangState(initialLang()); }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = useCallback((l: Lang) => { setLangState(l); try { localStorage.setItem("lang", l); } catch { /* storage unavailable */ } }, []);
  const t = useCallback((key: string, vars?: Vars) => translate(lang, key, vars), [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

export const useI18n = () => useContext(I18n);
export const useT = () => useContext(I18n).t;
