import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useRole } from "@/lib/useRole";

/** Owner tools (Evaluation, Knowledge base) render only for the workspace owner, also when opened by URL. */
export function OwnerOnly({ children }: { children: ReactNode }) {
  const { isOwner, loading } = useRole();
  if (loading) return <div className="mx-auto mt-16 h-24 max-w-md animate-pulse rounded-xl bg-muted" />;
  if (!isOwner) return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border bg-card p-6 text-center">
      <Lock className="mx-auto mb-3 h-6 w-6 text-muted-foreground" />
      <p className="font-medium">Only the workspace owner can open this page.</p>
      <p className="mt-1 text-sm text-muted-foreground">It holds research tools for measuring accuracy and managing the reference catalogs.</p>
      <Link to="/" className="mt-4 inline-block text-sm text-primary hover:underline">Back to the start page</Link>
    </div>
  );
  return <>{children}</>;
}
