import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { openReview } from "@/lib/reviewer.functions";
import { enterReview } from "@/lib/reviewSession";

export const Route = createFileRoute("/review")({ ssr: false, component: Reviewer });

function Reviewer() {
  const t = useT();
  const [checking, setChecking] = useState(false);
  const [grant, setGrant] = useState<{ token: string }>();
  useEffect(() => {
    // A fragment never goes in the page request, referrer or query string.
    // Pasting a link into an already open /review tab only changes the fragment.
    function receiveLink() {
      if (!location.hash) return;
      const token = location.hash.slice(1);
      history.replaceState(history.state, "", location.pathname + location.search);
      setChecking(true);
      setGrant({ token });
    }
    receiveLink();
    window.addEventListener("hashchange", receiveLink);
    return () => window.removeEventListener("hashchange", receiveLink);
  }, []);
  useEffect(() => {
    const token = grant?.token ?? "";
    if (!/^[0-9a-f]{64}$/.test(token)) {
      setChecking(false);
      return;
    }
    let active = true;
    async function check() {
      try {
        const data = await openReview({ data: token });
        if (!active) return;
        if (data) enterReview(token);
        else setChecking(false);
      } catch {
        if (active) setChecking(false);
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, [grant]);
  return (
    <main className="mx-auto max-w-xl p-12">
      <h1 className="text-xl font-semibold">Maribly</h1>
      <p className="mt-4">
        {checking
          ? t("Checking review access…")
          : t(
              "Open the original reviewer link. If it has expired, request a new link through the editor.",
            )}
      </p>
    </main>
  );
}
