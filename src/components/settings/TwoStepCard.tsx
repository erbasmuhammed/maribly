import { useEffect, useState } from "react";
import { Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { cleanCode } from "@/lib/mfa";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Enrol = { id: string; qr: string; secret: string };

/** Set up or turn off two-step sign-in with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password …). */
export function TwoStepCard() {
  const t = useT();
  const [state, setState] = useState<"loading" | "off" | "on">("loading");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enrol, setEnrol] = useState<Enrol | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    const v = data?.totp.find((f) => f.status === "verified");
    setFactorId(v?.id ?? null);
    setState(v ? "on" : "off");
  };
  useEffect(() => { void load(); }, []);

  async function start() {
    setBusy(true);
    try {
      // Unfinished set-ups from earlier attempts would block a new one with the same name.
      const { data: list } = await supabase.auth.mfa.listFactors();
      for (const f of list?.all ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Maribly ${new Date().toISOString().slice(0, 10)}` });
      if (error) throw error;
      setEnrol({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
      setCode("");
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }
  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!enrol) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrol.id, code: cleanCode(code) });
      if (error) throw error;
      setEnrol(null); setCode("");
      toast.success(t("Two-step sign-in is on. You will be asked for a code each time you sign in."));
      await load();
    } catch (err) {
      const msg = (err as Error).message;
      toast.error(/invalid|expired/i.test(msg) ? t("That code is not valid. Check the time on your phone and use the newest code.") : msg);
    } finally { setBusy(false); }
  }
  async function cancel() {
    if (enrol) await supabase.auth.mfa.unenroll({ factorId: enrol.id });
    setEnrol(null); setCode("");
  }
  async function turnOff() {
    if (!factorId || !window.confirm(t("Turn off two-step sign-in? Your password alone will then be enough to sign in."))) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw error;
      await supabase.auth.refreshSession();
      toast.success(t("Two-step sign-in is off."));
      await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <section className="rounded-lg border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold">{state === "on" ? <ShieldCheck className="h-4 w-4 text-success" /> : <ShieldOff className="h-4 w-4 text-muted-foreground" />}{t("Two-step sign-in")}</h2>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">{state === "on" ? t("On. After your password, Maribly asks for a six-digit code from your authenticator app.") : t("Protect your account with a six-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and similar) in addition to your password.")}</p>
        </div>
        {state === "loading" ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          : state === "on" ? <Button variant="outline" size="sm" disabled={busy} onClick={turnOff}>{t("Turn off")}</Button>
          : !enrol && <Button size="sm" disabled={busy} onClick={start}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}{t("Set up")}</Button>}
      </div>
      {enrol && (
        <form onSubmit={confirm} className="mt-5 grid gap-5 rounded-lg border bg-background/50 p-4 sm:grid-cols-[180px_minmax(0,1fr)]">
          <div className="rounded-lg bg-white p-2"><img src={enrol.qr} alt={t("QR code for your authenticator app")} className="h-auto w-full" /></div>
          <div className="space-y-3 text-sm">
            <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
              <li>{t("Open your authenticator app and add an account by scanning this QR code.")}</li>
              <li>{t("Enter the six-digit code the app shows to finish.")}</li>
            </ol>
            <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">{t("Can't scan? Enter this key by hand")}</summary><code className="mt-1 block break-all rounded bg-muted px-2 py-1 font-mono text-[12px] text-foreground">{enrol.secret}</code></details>
            <div className="space-y-1.5"><Label htmlFor="totp">{t("Code")}</Label>
              <Input id="totp" required autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={9} placeholder="123 456" className="max-w-[180px] font-mono tracking-[0.25em]" value={code} onChange={(e) => setCode(e.target.value)} /></div>
            <div className="flex gap-2"><Button type="submit" disabled={busy || cleanCode(code).length !== 6}>{t("Turn on")}</Button><Button type="button" variant="ghost" onClick={cancel}>{t("Cancel")}</Button></div>
          </div>
        </form>
      )}
    </section>
  );
}
