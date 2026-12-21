import { MessageSquareText } from "lucide-react";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ProjectInfo } from "@/components/ProjectInfo";
import { LOCALE, useI18n, useT } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { needsSecondStep } from "@/lib/mfa";
import { inbox, markSeen, sendMessage } from "@/lib/reader.functions";
import { Button } from "@/components/ui/button";

export const Route=createFileRoute("/contact")({
  ssr:false,
  head:()=>({meta:[{title:"Contact · Maribly"}]}),
  beforeLoad:async()=>{
    const {data}=await supabase.auth.getSession();
    const id=data.session?.user.id;
    if(!id || await needsSecondStep()) return {account:null,owner:false};
    const role=await supabase.from("user_roles").select("role").eq("user_id",id);
    return {account:role.data?.length?id:null, owner:!!role.data?.some(r=>r.role==="owner")};
  },
  component:Contact,
});

function Contact(){
  const {account,owner}=Route.useRouteContext();
  const t=useT();
  return <ProjectInfo signedIn={!!account}>
    <header className="space-y-3">
      <p className="news-eyebrow flex items-center gap-2"><MessageSquareText size={17} aria-hidden/>Maribly</p>
      <h1 className="text-4xl font-semibold tracking-tight">{t("Contact")}</h1>
      <p className="text-base leading-7 text-muted-foreground">{t("Report a correction, ask about the research or request permission to share a result. Include the article link if relevant.")}</p>
    </header>
    {account ? <ContactForm key={account}/> : <div className="space-y-3">
      <p>{t("The contact form is available to invited members. Sign in, then open Contact.")}</p>
      <Link to="/auth" className="inline-block text-primary hover:underline">{t("Sign in")} →</Link>
    </div>}
    {account && owner && <Inbox account={account}/>}
  </ProjectInfo>;
}

function ContactForm(){
  const t=useT(), send=useServerFn(sendMessage), qc=useQueryClient();
  const topics=["Report a correction","Research question","Sharing permission"].map(k=>t(k));
  const [subject,setSubject]=useState(""), [body,setBody]=useState("");
  const [status,setStatus]=useState<"idle"|"sending"|"sent"|"limited"|"error">("idle");
  const field="mt-2 block w-full rounded-lg border bg-background p-3 text-base font-normal";
  const busy=status==="sending";
  if(status==="sent") return <section role="status" className="space-y-4 border-t pt-6">
    <p>{t("Your message is in the project owner’s inbox.")}</p>
    <button className="text-sm text-primary" onClick={()=>setStatus("idle")}>{t("Write another message")}</button>
  </section>;
  return <form className="space-y-5 border-t pt-6" onSubmit={async e=>{
    e.preventDefault();
    if(busy)return;
    setStatus("sending");
    try {
      const result=await send({data:{subject,body}});
      if(result!==true){setStatus("limited");return;}
      setSubject("");setBody("");setStatus("sent");
      void qc.invalidateQueries({queryKey:["private-inbox"]});
    } catch {setStatus("error");}
  }}>
    <div className="desk-topics">
      {topics.map(label=>
        <button type="button" key={label} disabled={busy||!!subject.trim()&&!topics.includes(subject)} aria-pressed={subject===label}
          onClick={()=>setSubject(subject===label?"":label)}>{label}</button>)}
    </div>
    <label className="block text-sm font-medium">{t("Subject")}
      <input className={field} required minLength={2} maxLength={100} disabled={busy} value={subject} onChange={e=>setSubject(e.target.value)}/>
    </label>
    <label className="block text-sm font-medium">{t("Message")}
      <textarea className={field} rows={6} required minLength={10} maxLength={2000} disabled={busy} value={body} onChange={e=>setBody(e.target.value)} />
      <span className="mt-1 flex justify-between text-xs font-normal text-muted-foreground"><span>{t("At least 10 characters")}</span><span>{body.length} / 2000</span></span>
    </label>
    <p className="text-sm leading-6 text-muted-foreground">{t("Only the project owner can read your message and see your account email for replies. Please leave out passwords and confidential data.")}</p>
    {status==="limited" && <p role="alert">{t("Message limit reached. Try again in 15 minutes.")}</p>}
    {status==="error" && <p role="alert">{t("Your message was not sent. Please try again.")}</p>}
    <Button type="submit" disabled={busy || subject.trim().length<2 || body.trim().length<10}>{busy?t("Sending…"):t("Send message")}</Button>
  </form>;
}

function Inbox({account}:{account:string}){
  const {t,lang}=useI18n();
  const [page,setPage]=useState(0), [failed,setFailed]=useState(false);
  const read=useServerFn(inbox), seen=useServerFn(markSeen);
  const messages=useQuery({queryKey:["private-inbox",account,page],queryFn:()=>read({data:page}),retry:false,staleTime:0,gcTime:0});
  return <section className="space-y-4 border-t pt-7">
    <h2 className="text-2xl font-semibold">{t("Inbox")}</h2>
    {messages.isLoading && <p>{t("Loading…")}</p>}
    {(messages.isError || failed) && <p role="alert">{t("Inbox unavailable. Try again.")}</p>}
    {messages.data?.length===0 && <p className="text-muted-foreground">{t("No messages yet.")}</p>}
    {messages.data?.map(m=><article key={m.id} className="space-y-2 border-b py-4">
      <p className="text-sm text-muted-foreground">{m.email} · {new Date(m.created_at).toLocaleString(LOCALE[lang])}</p>
      <h3 className="text-lg font-medium">{!m.seen&&<span className="mr-2 text-sm text-primary">{t("New")}</span>}{m.subject}</h3>
      <p className="whitespace-pre-wrap leading-7">{m.body}</p>
      {!m.seen && <button className="text-sm text-primary" onClick={async()=>{
        setFailed(false);
        try{await seen({data:m.id});await messages.refetch();}catch{setFailed(true);}
      }}>{t("Mark read")}</button>}
    </article>)}
    <div className="flex justify-between gap-5 text-primary">
      {page>0 && <button onClick={()=>setPage(page-1)}>← {t("Previous")}</button>}
      {messages.data?.length===20 && <button onClick={()=>setPage(page+1)}>{t("Next")} →</button>}
    </div>
  </section>;
}
