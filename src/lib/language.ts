/**
 * Whether a title or summary is written in English (no AI). Counts common function words of English against those
 * of the languages that reach the feeds most often; text in a non-Latin script is not English. Proper names,
 * acronyms and technical terms are the same in every language, so only function words decide.
 */
const EN = new Set("the of and to in for on with from by is are was were be as at an this that these its their into after over against via about how why what new".split(" "));
const OTHER: Record<string, string[]> = {
  pt: "de da do das dos no na nos nas em para com uma um por que ao aos à às sobre entre segurança cibernética marítimo transporte".split(" "),
  es: "de del la las los el en para con una un por que y al sobre entre seguridad marítima transporte ciberataque".split(" "),
  fr: "de des du la le les et en pour avec une un par sur dans aux au est sécurité maritime".split(" "),
  de: "der die das und mit von für den dem ein eine auf im zur zum bei über sicherheit schifffahrt".split(" "),
  it: "di della delle dei il lo la le e per con una un nel nella sulla sicurezza marittima".split(" "),
  nl: "de het een van en voor met op aan bij over naar scheepvaart beveiliging".split(" "),
  tr: "ve bir ile için bu da de olarak gemi siber güvenlik deniz".split(" "),
  et: "ja ning on see kui ka laeva küber turvalisus mere".split(" "),
  sv: "och för med på av till om över sjöfart säkerhet".split(" "),
};

export type Lang = "en" | keyof typeof OTHER | "other";

export function detectLanguage(text: string): Lang {
  const t = text.normalize("NFC");
  const letters = t.match(/\p{L}/gu) ?? [];
  if (!letters.length) return "en";
  // Mostly Cyrillic, Greek, Arabic, Hebrew, CJK, Hangul, Thai…: not English.
  const latin = letters.filter((c) => /\p{Script=Latin}/u.test(c)).length;
  if (latin / letters.length < 0.6) return "other";
  const words = (t.toLowerCase().match(/\p{L}+/gu) ?? []);
  const en = words.filter((w) => EN.has(w)).length;
  let best: Lang = "en", top = 0;
  for (const [lang, list] of Object.entries(OTHER)) {
    const set = new Set(list); const n = words.filter((w) => set.has(w) && !EN.has(w)).length;
    if (n > top) { top = n; best = lang as Lang; }
  }
  // Needs a clear lead over English function words; a lone "de" in an English title is a name.
  return top >= 2 && top > en * 1.5 ? best : "en";
}
