import { useCallback } from "react";
import { headline } from "./headline";
import { useT } from "./i18n";

/** The readable headline of an item title in the reader's language (see headline.ts); the stored title is unchanged. */
export function useHeadline() {
  const t = useT();
  return useCallback((title: string) => {
    const h = headline(title);
    return h.claim ? t("{victim} named on {group}'s leak site", h.claim) : h.text;
  }, [t]);
}
