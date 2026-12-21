import { useI18n } from "@/lib/i18n";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Suspense, useEffect, useRef, useState } from "react";
import { lazyChunk } from "@/lib/lazyChunk";
const DashShip = lazyChunk(() => import("@/components/ship/DashShip"));
import { MariblyMark, MariblyWordmark, SeaWaves } from "@/components/Brand";
import { toast } from "sonner";
import { cancelIntro, requestIntro } from "@/components/Intro";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cleanCode, needsSecondStep, verifiedTotp } from "@/lib/mfa";
import { ShieldCheck } from "lucide-react";

/** The ship behind the sign-in panel: decorative (no data before sign-in), only on wide screens with WebGL. */
function useBackdropShip() {
  const [on, setOn] = useState<{ reduced: boolean } | null>(null);
  useEffect(() => {
    const wide = matchMedia("(min-width: 1024px)"), reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const check = () => {
      let gl = false; try { const c = document.createElement("canvas"); gl = !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { gl = false; }
      setOn(wide.matches && gl ? { reduced: reduced.matches } : null);
    };
    check(); wide.addEventListener("change", check); return () => wide.removeEventListener("change", check);
  }, []);
  return on;
}
const BACKDROP_FRAME = { w: 0.82, h: 0.42, shift: 0, lift: 0.1 };

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in · Maribly" },
      { name: "description", content: "Sign in to the Maribly research workspace." },
      { property: "og:title", content: "Sign in · Maribly" },
      { property: "og:description", content: "Sign in to the Maribly research workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { step?: "code" } => (s["step"] === "code" ? { step: "code" } : {}),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const ship = useBackdropShip();
  const [mode, setMode] = useState<"password" | "magic" | "forgot">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const google = useGoogleEnabled();
  // Second step for accounts with an authenticator app: the password (or Google) sign-in has happened,
  // the six-digit code has not.
  const [step, setStep] = useState<"sign-in" | "code">(Route.useSearch().step === "code" ? "code" : "sign-in");
  const [code, setCode] = useState("");

  // Coming back from Google: an account without an invitation is refused by the database trigger.
  useEffect(() => {
    const p = new URLSearchParams(`${window.location.search.slice(1)}&${window.location.hash.slice(1)}`);
    const d = p.get("error_description");
    if (!d) return;
    cancelIntro();
    toast.error(/database error|invitation/i.test(d) ? t("This Google account has no invitation. Use the address your invitation was sent to, or ask the owner.") : d.replace(/\+/g, " "));
    window.history.replaceState(null, "", "/auth");
  }, []);

  async function withGoogle() {
    setBusy(true); requestIntro();
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/auth`, queryParams: { prompt: "select_account" } } });
    if (error) { cancelIntro(); toast.error(error.message); setBusy(false); }
  }

  const left = useRef(false);
  useEffect(() => {
    const go = async () => {
      if (left.current) return;
      if (await needsSecondStep()) { cancelIntro(); setStep("code"); return; }
      left.current = true; navigate({ to: "/", replace: true });
    };
    supabase.auth.getSession().then(({ data }) => { if (data.session) void go(); });
    const { data } = supabase.auth.onAuthStateChange((e, s) => { if (s && e !== "MFA_CHALLENGE_VERIFIED") { if (e === "SIGNED_IN") requestIntro(); void go(); } });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const factor = await verifiedTotp();
      if (!factor) throw new Error(t("No authenticator app is set up for this account."));
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: cleanCode(code) });
      if (error) throw error;
      requestIntro();
      left.current = true;
      navigate({ to: "/", replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(/invalid|expired/i.test(msg) ? t("That code is not valid. Check the time on your phone and use the newest code.") : msg);
      setCode("");
    } finally { setBusy(false); }
  }
  async function signOut() { await supabase.auth.signOut(); setStep("sign-in"); setCode(""); window.history.replaceState(null, "", "/auth"); }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "password") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        requestIntro();
      } else {
        if (mode === "magic") {
          const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: window.location.origin } });
          if (error && /rate limit/i.test(error.message)) throw error;
          setSent(t("If this email has access, a link has been sent"));
        } else {
          const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
          if (error && /rate limit/i.test(error.message)) throw error;
          setSent(t("If this email has access, a password reset link has been sent"));
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(/database error/i.test(msg) ? t("Sign-up is closed. Ask the owner for an invitation.") : /rate limit/i.test(msg) ? t("The email limit for this hour is reached. Ask the owner for a direct link.") : msg);
    } finally { setBusy(false); }
  }

  return (
    <div className="grid min-h-[calc(var(--vh)*100)] bg-background lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <aside className="contour-bg relative hidden flex-col justify-between overflow-hidden bg-sidebar p-12 text-sidebar-accent-foreground lg:flex">
        {ship ? <div aria-hidden className="absolute inset-0"><Suspense fallback={null}><DashShip nodes={[]} dark reducedMotion={ship.reduced} palette="night" frame={BACKDROP_FRAME} interactive={false} onOpen={() => {}} /></Suspense>
          <div className="absolute inset-x-0 bottom-0 h-[42%] bg-gradient-to-t from-[#0d2a3d] via-[#0d2a3d]/80 to-transparent" /></div>
          : <SeaWaves className="!h-[42%]" />}
        <div className="relative flex items-center gap-3"><MariblyMark className="h-10 w-10" /><MariblyWordmark /></div>
        <div className="relative mb-10 mt-auto max-w-md">
          <p className="text-[34px] font-semibold leading-[1.1] tracking-[-0.03em]" style={{ fontStretch: "90%" }}>{t("Live threat intelligence, read against your ship.")}</p>
          <p className="mt-4 text-sm leading-relaxed text-sidebar-foreground/70">{t("Public advisories and research are mapped to 34 components of an autonomous vessel and compared with a reference threat model, so new attack paths surface on their own.")}</p>
        </div>
        <p className="relative text-xs text-sidebar-foreground/60">{t("Invitation-only research workspace")}</p>
      </aside>
      <div className="relative flex items-center justify-center px-4 py-12">
      <LanguageSwitch className="absolute right-4 top-4" />
      {step === "code" ? <form onSubmit={verifyCode} className="w-full max-w-sm space-y-5">
        <div className="space-y-4">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/20"><ShieldCheck className="h-5 w-5" /></span>
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{t("Two-step sign-in")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("Enter the six-digit code from your authenticator app.")}</p>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="otp">{t("Code")}</Label>
          <Input id="otp" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 -]{6,9}" maxLength={9} placeholder="123 456"
            className="h-11 text-center font-mono text-lg tracking-[0.3em]" value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
        <Button type="submit" className="w-full" disabled={busy || cleanCode(code).length !== 6}>{t("Verify and continue")}</Button>
        <p className="text-center text-xs text-muted-foreground">{t("Lost your phone? Ask the workspace owner to reset two-step sign-in for your account.")}</p>
        <div className="text-center"><Button type="button" variant="link" size="sm" onClick={signOut}>{t("Use another account")}</Button></div>
      </form> :
      <form onSubmit={submit} className="w-full max-w-sm space-y-5">
        <div className="space-y-4">
          <MariblyMark className="h-10 w-10 lg:hidden" />
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{t("Sign in to Maribly")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("Use the email address your invitation was sent to.")}</p>
          </div>
        </div>
        {google && <>
          <Button type="button" variant="outline" className="h-10 w-full gap-2.5" disabled={busy} onClick={withGoogle}><GoogleG />{t("Continue with Google")}</Button>
          <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.08em] text-muted-foreground"><span className="h-px flex-1 bg-border" />{t("or")}<span className="h-px flex-1 bg-border" /></div>
        </>}
        {sent && <p role="status" className="rounded-md border border-primary/30 bg-primary/10 p-3 text-sm">{sent}</p>}
        <div className="space-y-1.5">
          <Label htmlFor="email">{t("Email")}</Label>
          <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {mode === "password" && (
          <div className="space-y-1.5">
            <Label htmlFor="password">{t("Password")}</Label>
            <Input id="password" type="password" required minLength={8} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
        )}
        <Button type="submit" className="w-full" disabled={busy}>
          {mode === "password" ? t("Sign in") : mode === "magic" ? t("Email me a sign-in link") : t("Send password reset link")}
        </Button>
        <div className="flex flex-col gap-1 text-center text-xs">
          {mode !== "password" && <button type="button" className="text-primary hover:underline" onClick={() => { setSent(null); setMode("password"); }}>{t("Sign in with password")}</button>}
          {mode !== "magic" && <button type="button" className="text-primary hover:underline" onClick={() => { setSent(null); setMode("magic"); }}>{t("Sign in with a magic link")}</button>}
          <Button type="button" variant="link" size="sm" onClick={() => { setSent(null); setMode("forgot"); }}>{t("Forgot password")}</Button>
        </div>
        <div className="flex items-center justify-center gap-6 border-t pt-4 text-sm">
          <Link className="text-primary hover:underline" to="/about">{t("About")}</Link>
          <Link className="text-primary hover:underline" to="/contact">{t("Contact")}</Link>
        </div>
      </form>}
      </div>
    </div>
  );
}

/** Shows the Google button only once the provider is switched on in Supabase (public auth settings endpoint). */
function useGoogleEnabled() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const url = import.meta.env["VITE_SUPABASE_URL"] as string | undefined, key = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;
    if (!url || !key) return;
    fetch(`${url.replace(/\/+$/, "")}/auth/v1/settings`, { headers: { apikey: key } })
      .then((r) => (r.ok ? r.json() : null)).then((s: { external?: { google?: boolean } } | null) => setOn(!!s?.external?.google)).catch(() => {});
  }, []);
  return on;
}

function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="h-[18px] w-[18px]" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
