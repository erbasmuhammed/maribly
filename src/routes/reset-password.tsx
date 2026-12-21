import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MariblyMark } from "@/components/Brand";
import { toast } from "sonner";
import { requestIntro } from "@/components/Intro";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [ { title: "Set password · Maribly" }, { name: "description", content: "Securely set your workspace password after recovery or invitation." }, { property: "og:title", content: "Set password · Maribly" }, { property: "og:description", content: "Set your Maritime CTI workspace password." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" } ] }),
  component: ResetPassword,
});

/** Invitation and recovery links land here. Supports the default link (tokens in the URL hash) and a
 * scanner-safe link (?token_hash=…&type=…) that is only redeemed when the person presses Continue. */
function ResetPassword() {
  const [password, setPassword] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState<{ hash: string; type: EmailOtpType } | null>(null);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const nav = useNavigate();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search), h = new URLSearchParams(window.location.hash.slice(1));
    const err = h.get("error_description") ?? q.get("error_description");
    if (err) setProblem(/expired|invalid|used/i.test(err) ? "This link has already been used or has expired." : err.replace(/\+/g, " "));
    const th = q.get("token_hash"), type = q.get("type") as EmailOtpType | null;
    if (th && type) setPending({ hash: th, type });
    supabase.auth.getSession().then(({ data }) => setReady(!!data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setReady(!!session));
    return () => data.subscription.unsubscribe();
  }, []);

  async function redeem() {
    if (!pending) return;
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ token_hash: pending.hash, type: pending.type });
    setBusy(false);
    if (error) setProblem(/expired|invalid/i.test(error.message) ? "This link has already been used or has expired." : error.message);
    setPending(null); window.history.replaceState(null, "", "/reset-password");
  }
  async function resend(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    if (error && /rate limit/i.test(error.message)) { toast.error("The email limit for this hour is reached. Ask the owner for a direct link (Settings → Users)."); return; }
    setSent(true);
  }

  return (
    <div className="grid min-h-[calc(var(--vh)*100)] place-items-center bg-background px-4">
      <div className="w-full max-w-sm space-y-5">
        <MariblyMark className="h-10 w-10" />
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Set your password</h1>
        {ready ? (
          <form className="space-y-4" onSubmit={async (e) => {
            e.preventDefault(); setBusy(true);
            const { error } = await supabase.auth.updateUser({ password }); setBusy(false);
            if (error) toast.error(error.message); else { toast.success("Password saved"); requestIntro(); nav({ to: "/" }); }
          }}>
            <label className="block text-sm font-medium" htmlFor="new-password">New password</label>
            <Input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
            <p className="text-xs text-muted-foreground">At least 8 characters.</p>
            <Button className="w-full" disabled={busy}>Save password</Button>
          </form>
        ) : pending ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Press continue to confirm your email and choose a password.</p>
            <Button className="w-full" disabled={busy} onClick={redeem}>Continue</Button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {problem ? <><span className="font-medium text-foreground">{problem}</span> Each link works once. </> : "Open the link from your invitation or recovery email in this browser. "}
              You can get a fresh link here; open it in this same browser.
            </p>
            {sent ? <p role="status" className="rounded-md border border-primary/30 bg-primary/10 p-3 text-sm">If this email has access, a new link is on its way. Check spam as well.</p> : (
              <form onSubmit={resend} className="space-y-3">
                <Input type="email" required autoComplete="email" placeholder="Your invited email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
                <Button type="submit" className="w-full" disabled={busy}>Email me a new link</Button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
