import { isMemberView } from "@/lib/accessMode";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { myRole, listUsers, inviteUser, removeUser, revokeInvite, accessLink, resetUserMfa } from "@/lib/users.functions";
import { TwoStepCard } from "./TwoStepCard";
import { ReviewAccess } from "./ReviewAccess";
import { Copy, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";


export function UsersPanel() {
  const qc = useQueryClient();
  const getRole = useServerFn(myRole);
  const getUsers = useServerFn(listUsers);
  const invite = useServerFn(inviteUser);
  const remove = useServerFn(removeUser);
  const revoke = useServerFn(revokeInvite);
  const makeLink = useServerFn(accessLink);
  const resetMfa = useServerFn(resetUserMfa);
  const [link, setLink] = useState<{ email: string; url: string; kind: "invite" | "password" } | null>(null);
  const role = useQuery({ queryKey: ["my-role"], queryFn: () => getRole() });
  const isOwner = !isMemberView() && role.data?.role === "owner";
  const users = useQuery({ queryKey: ["users"], queryFn: () => getUsers(), enabled: isOwner });
  const [email, setEmail] = useState("");
  const newRole = "viewer";
  const [pw, setPw] = useState("");

  async function doInvite(e: React.FormEvent) {
    e.preventDefault();
    try {
      await invite({ data: { email, role: newRole, redirectTo: `${window.location.origin}/reset-password` } });
      toast.success(`Invitation sent to ${email}`); setEmail("");
      qc.invalidateQueries({ queryKey: ["users"] });
    } catch (err) { toast.error(err instanceof Error ? err.message : "Invite failed"); }
  }
  async function createLink(target: string, role?: "editor" | "viewer") {
    if (!target) { toast.error("Enter an email first"); return; }
    try {
      const r = await makeLink({ data: { email: target, ...(role ? { role } : {}), redirectTo: `${window.location.origin}/reset-password` } });
      setLink({ email: target, url: r.link, kind: r.kind });
      if (r.kind === "invite") setEmail("");
      qc.invalidateQueries({ queryKey: ["users"] });
    } catch (err) { toast.error(err instanceof Error ? err.message : "Could not create the link"); }
  }
  async function copyLink() {
    if (!link) return;
    try { await navigator.clipboard.writeText(link.url); toast.success("Link copied"); } catch { toast.error("Copy failed; select the link and copy it by hand"); }
  }
  async function setPassword(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) toast.error(error.message); else { toast.success("Password updated"); setPw(""); }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <section className="rounded-lg border bg-card p-5">
        <h2 className="text-sm font-semibold">Your access</h2>
        <p className="mt-1 text-sm text-muted-foreground">Role: <span className="font-mono text-foreground">{role.data?.role ?? "…"}</span></p>
        <form onSubmit={setPassword} className="mt-4 flex items-end gap-2">
          <div className="flex-1 space-y-1.5"><Label htmlFor="pw">Set a new password</Label>
            <Input id="pw" type="password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} /></div>
          <Button type="submit" variant="outline">Save</Button>
        </form>
      </section>
      <TwoStepCard />
      {isOwner && <ReviewAccess />}

      {isOwner ? (
        <section className="rounded-lg border bg-card p-5">
          <h2 className="text-sm font-semibold">Invite a user</h2>
          <p className="mt-1 text-xs text-muted-foreground">Invitations expire after 7 days. Public sign-up is closed. Members can explore the ship, scenarios and full analyses in read-only mode. Raw data and exports are private. The free mail service sends only about two emails an hour; <span className="font-medium text-foreground">Create link</span> skips email and gives you a one-time link to send yourself.</p>
          <form onSubmit={doInvite} className="mt-4 flex flex-wrap items-end gap-2">
            <div className="min-w-56 flex-1 space-y-1.5"><Label htmlFor="inv">Email</Label>
              <Input id="inv" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <span className="self-center text-sm text-muted-foreground">Reader</span>
            <Button type="submit">Send invite</Button>
            <Button type="button" variant="outline" onClick={() => createLink(email, newRole)}><Link2 className="h-4 w-4" />Create link</Button>
          </form>
          {link && (
            <div className="mt-4 space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
              <div className="text-sm font-medium">{link.kind === "invite" ? "Invitation link" : "Set-password link"} for {link.email}</div>
              <div className="flex gap-2">
                <Input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" aria-label="One-time link" />
                <Button type="button" variant="outline" onClick={copyLink}><Copy className="h-4 w-4" />Copy</Button>
              </div>
              <p className="text-xs text-muted-foreground">Send it privately. It works once and expires after about an hour. The person should open it in the browser where they opened the Maribly share link, then choose a password.</p>
              <Button type="button" size="sm" variant="ghost" onClick={() => setLink(null)}>Done</Button>
            </div>
          )}
          <div className="overflow-x-auto"><table className="mt-6 w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th scope="col" className="py-1">Email</th><th scope="col">Role</th><th scope="col">Last sign-in</th><th /></tr></thead>
            <tbody>
              {users.data?.users.map((u) => (
                <tr key={u.id} className="border-t">
                  <td className="py-2">{u.email}{u.mfa && <span title="Two-step sign-in is on" className="ml-2 rounded-full bg-success/15 px-1.5 py-px text-[10.5px] font-medium text-success">2FA</span>}</td><td className="font-mono text-xs">{u.role}</td>
                  <td className="text-xs text-muted-foreground">{u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString() : "never"}</td>
                  <td className="whitespace-nowrap text-right">{u.role !== "owner" && (<>
                    <Button size="sm" variant="ghost" title="Create a one-time link to set a new password" onClick={() => createLink(u.email)}><Link2 className="h-3.5 w-3.5" />Password link</Button>
                    {u.mfa && <Button size="sm" variant="ghost" title="Remove their authenticator app (lost phone); they can set it up again after signing in" onClick={async () => { if (!window.confirm(`Reset two-step sign-in for ${u.email}?`)) return; try { await resetMfa({ data: { userId: u.id } }); toast.success("Two-step sign-in reset"); qc.invalidateQueries({ queryKey: ["users"] }); } catch (e) { toast.error((e as Error).message); } }}>Reset 2FA</Button>}
                    <Button size="sm" variant="ghost" onClick={async () => { await remove({ data: { userId: u.id } }); qc.invalidateQueries({ queryKey: ["users"] }); }}>Remove</Button>
                  </>)}</td>
                </tr>
              ))}
              {users.data?.invites.filter((i) => !i.revoked_at && !users.data?.users.some((u) => u.email === i.email && u.last_sign_in_at)).map((i) => (
                <tr key={i.email} className="border-t text-muted-foreground"><td className="py-2">{i.email}</td><td className="font-mono text-xs">{i.role}</td><td className="text-xs">{Date.parse(i.expires_at) < Date.now() ? "Expired" : `Expires ${new Date(i.expires_at).toLocaleDateString()}`}</td><td><Button size="sm" variant="ghost" onClick={async () => { try { await revoke({ data: { email: i.email } }); qc.invalidateQueries({ queryKey: ["users"] }); toast.success("Invitation revoked"); } catch { toast.error("Could not revoke invitation"); } }}>Revoke</Button></td></tr>
              ))}
            </tbody>
          </table></div>
        </section>
      ) : role.data && <p className="text-sm text-muted-foreground">Only the owner can invite or remove users.</p>}
    </div>
  );
}
