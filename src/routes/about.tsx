import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, Newspaper, Radar, Ship, ArrowRight } from "lucide-react";
import { ProjectInfo, Terms } from "@/components/ProjectInfo";
import { useT } from "@/lib/i18n";

export const Route=createFileRoute("/about")({
  head:()=>({meta:[{title:"About · Maribly"}]}),
  component:About,
});

function About(){
  const t=useT();
  return <ProjectInfo>
    <header className="space-y-4">
      <p className="news-eyebrow text-primary">{t("About Maribly")}</p>
      <h1 className="text-balance text-3xl font-semibold leading-tight tracking-tight md:text-[42px]">{t("What does a cyber incident mean for a ship?")}</h1>
      <p className="text-lg leading-relaxed">{t("Maribly connects maritime security reports to 34 components of a reference autonomous ship. It helps researchers see which systems a report mentions and where the threat model may need another look.")}</p>
    </header>
    <ol className="desk-example">
      {([[Newspaper,"Source report","GPS interference"],[Radar,"Ship system","GNSS / GPS Receiver"],[Ship,"Connected systems","Navigation"]] as const).map(([Icon,label,example],i)=>
        <li key={label}><Icon size={22} aria-hidden/><small>{t(label)}</small><strong>{t(example)}</strong>{i!==2&&<ArrowRight size={16} aria-hidden/>}</li>)}
    </ol>
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">{t("From a report to a ship system")}</h2>
      <p className="text-base leading-7">{t("For example, a report about GPS interference may point to a navigation receiver. Maribly traces the systems that use its position data. These connections describe possible effects. The source may only confirm the interference.")}</p>
      <p className="text-base leading-7 text-muted-foreground">{t("Maribly checks technique identifiers and source passages, then compares findings with a reference threat model. Analysts review the results. Always consult the original report before making decisions.")}</p>
    </section>
    <Terms/>
    <section className="flex flex-wrap items-center justify-between gap-5 border-t pt-6">
      <div><p className="news-eyebrow">{t("Independent research project")}</p><p className="text-lg font-semibold">Muhammed Erbas</p></div>
      <Link to="/contact" className="inline-flex items-center gap-2 font-semibold text-primary hover:underline">{t("Contact")}<ArrowUpRight size={17}/></Link>
    </section>
  </ProjectInfo>;
}
