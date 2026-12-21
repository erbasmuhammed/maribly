import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";

// The tour follows the story the site tells: current news → what it means for a ship → the scenario that shows it.
// The tour box is portalled to <body> because the header is its own positioning context for fixed elements.
// The storage key carries a version so people who saw the older tour see this one once.
const TOUR_KEY = "cti-tour-seen-v2";
export const TOUR_STEPS: [string, string][] = [
  ["News first", "The feed collects current maritime cyber news from monitored sources. Each item is marked Look now, Keep an eye on or Background, with the reason."],
  ["What it means for a ship", "Open an item to see which ship systems it involves, what could happen on an autonomous ship and what to check."],
  ["Play the scenario", "Each analysed item comes with a fixed training scenario you can play on the 3D ship, right inside the news item."],
  ["This week at sea", "The week's most important items for a ship on one page, with a link you can share or print."],
  ["Incident map", "Where the news reports cyber incidents at sea and on shore, and GNSS interference, by named sea area or port."],
];
const SHORTCUTS: [string, string][] = [["j / k", "Next / previous item"], ["a / r / u", "Accept / reject / unsure in review"], ["e", "Expand evidence"], ["o", "Open source"], ["m", "Mark read / unread"], ["s", "Save to board"], ["Ctrl / ⌘ K", "Search"], ["?", "Show shortcuts"]];

export function WorkspaceHelp() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false); const [tour, setTour] = useState(false); const [step, setStep] = useState(0);
  const last = TOUR_STEPS.length - 1;
  useEffect(() => { try { if (!localStorage.getItem(TOUR_KEY)) { setTour(true); setOpen(true); localStorage.setItem(TOUR_KEY, "yes"); } } catch {} }, []);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "?" && !(e.target as HTMLElement).closest("input,textarea")) { setTour(false); setOpen(true); } }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  const close = () => { setOpen(false); try { localStorage.setItem(TOUR_KEY, "yes"); } catch {} };
  const title = t(TOUR_STEPS[step]?.[0] ?? ""); const body = t(TOUR_STEPS[step]?.[1] ?? "");
  const nav = <><span className="text-xs text-muted-foreground">{t("{a} of {b}", { a: step + 1, b: TOUR_STEPS.length })}</span>
    <Button size="sm" variant="ghost" className="ml-auto" onClick={close}>{t("Skip")}</Button>
    {step > 0 && <Button size="sm" variant="outline" onClick={() => setStep(step - 1)}>{t("Back")}</Button>}
    <Button size="sm" onClick={() => step < last ? setStep(step + 1) : close()}>{step < last ? t("Next") : t("Done")}</Button></>;
  if (open && tour) return <><Button size="icon" variant="ghost" aria-label={t("Workspace help")} title={t("Help and shortcuts")} onClick={() => { setTour(false); }}><CircleHelp /></Button>
    {createPortal(<div role="dialog" aria-label={t("Welcome tour")} className="fixed bottom-4 right-4 z-50 w-[22rem] rounded-lg border bg-popover p-4 text-popover-foreground shadow-lg">
      <div className="flex gap-1" aria-hidden>{TOUR_STEPS.map((_, i) => <span key={i} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-primary" : "bg-muted"}`} />)}</div>
      <div className="mt-3 text-sm font-medium">{title}</div><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
      <div className="mt-3 flex items-center gap-2">{nav}</div>
    </div>, document.body)}</>;
  return <><Button size="icon" variant="ghost" aria-label={t("Workspace help")} title={t("Help and shortcuts")} onClick={() => { setTour(false); setOpen(true); }}><CircleHelp /></Button><Dialog open={open} onOpenChange={(o) => o ? setOpen(true) : close()}><DialogContent><DialogHeader><DialogTitle>{tour ? title : t("Workspace help")}</DialogTitle></DialogHeader>{tour ? <><p className="text-sm text-muted-foreground">{body}</p><div className="flex items-center gap-2">{nav}</div></> : <><dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">{SHORTCUTS.map(([key, label]) => <div key={key} className="contents"><dt className="font-mono">{key}</dt><dd>{t(label)}</dd></div>)}</dl><Button variant="outline" onClick={() => { setTour(true); setStep(0); }}>{t("Replay tour")}</Button></>}</DialogContent></Dialog></>;
}
