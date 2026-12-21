import "./workspaceDesign.css";
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { MariblyMark, MariblyWordmark, SeaWaves } from "@/components/Brand";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { useT } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";

export function ProjectInfo({children,signedIn=false}:{children:ReactNode;signedIn?:boolean}) {
  const t=useT();
  return <div className="desk-project relative min-h-screen">
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-52 overflow-hidden opacity-20">
      <SeaWaves className="absolute inset-0 h-full w-full"/>
    </div>
    <div className="relative mx-auto max-w-[1050px] px-5 md:px-10">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-4 border-b py-6">
        <Link to="/" className="mr-auto flex items-center gap-3" aria-label={t("Maribly home")}><MariblyMark/><MariblyWordmark sub={false}/></Link>
        <nav className="flex items-center gap-5 text-sm font-medium">
          <Link to="/about" activeProps={{className:"text-primary"}}>{t("About")}</Link>
          <Link to="/contact" activeProps={{className:"text-primary"}}>{t("Contact")}</Link>
        </nav>
        <LanguageSwitch/>
      </header>
      <main className="mx-auto max-w-[820px] space-y-8 py-9 [overflow-wrap:anywhere] md:py-12">{children}</main>
      <footer className="flex flex-wrap items-center justify-between gap-5 border-t py-6 text-sm text-muted-foreground">
        <Link to="/" className="hover:text-primary">← {t("Maribly home")}</Link>
        {signedIn && <button onClick={async()=>{await supabase.auth.signOut({scope:"local"});window.location.assign("/auth");}}>{t("Sign out")}</button>}
      </footer>
    </div>
  </div>;
}

export function Terms(){
  const t=useT();
  return <section className="space-y-2 border-t pt-6">
    <h2 className="text-lg font-semibold">{t("How you may use Maribly")}</h2>
    <p className="text-[15px] leading-7 text-muted-foreground">{t("Your invitation is for personal reading. Only the workspace owner may access raw records, collect results through an API or export data. Ask for written permission before sharing Maribly summaries or analyses.")}</p>
    <p className="text-[15px] leading-7 text-muted-foreground">{t("You can share links to the original publishers. Their content remains subject to their own terms.")}</p>
  </section>;
}
