import { LANGS, useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** EN / TR / ET segmented switch (sign-in page; the account menu has its own). */
export function LanguageSwitch({ className }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div role="radiogroup" aria-label={t("Language")} className={cn("inline-flex rounded-lg border bg-card p-0.5 text-[12px]", className)}>
      {LANGS.map((l) => (
        <button key={l.code} type="button" role="radio" aria-checked={lang === l.code} title={l.label} onClick={() => setLang(l.code)}
          className={cn("rounded-md px-2 py-0.5 font-medium ease-ui", lang === l.code ? "bg-primary/12 text-primary" : "text-muted-foreground hover:text-foreground")}>{l.short}</button>
      ))}
    </div>
  );
}
