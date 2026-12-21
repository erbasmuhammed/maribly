import { createContext, useContext } from "react";
import { RotateCcw, type LucideIcon } from "lucide-react";
import { useT } from "@/lib/i18n";
import "./workspaceDesign.css";

export const PageSymbol=createContext<LucideIcon|null>(null);

export function HeadingSymbol() {
  const Icon=useContext(PageSymbol);
  return Icon ? <span className="desk-symbol" aria-hidden><Icon strokeWidth={1.7}/></span> : null;
}

type Metric = {label:string; value:number; icon:LucideIcon; tone?:"amber"|"blue"|"green"};
export function SummaryStrip({items}:{items:Metric[]}) {
  return <dl className="desk-metrics">
    {items.map(({label,value,icon:Icon,tone})=><div key={label} data-tone={tone}>
      <dt><Icon aria-hidden size={17} strokeWidth={1.8}/>{label}</dt>
      <dd>{value.toLocaleString()}</dd>
    </div>)}
  </dl>;
}

export function ResetFilters({onReset}:{onReset:()=>void}) {
  const t=useT();
  return <button type="button" className="desk-reset" onClick={onReset}>
    <RotateCcw aria-hidden size={14}/>{t("Reset filters")}
  </button>;
}
