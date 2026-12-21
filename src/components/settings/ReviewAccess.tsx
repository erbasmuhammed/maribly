import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import { manageReview } from "@/lib/reviewer.functions";

export function ReviewAccess() {
  const t = useT();
  const manage = useServerFn(manageReview);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function change(action: "issue" | "revoke") {
    if (!confirm(t("This invalidates any previous reviewer link. Continue?"))) return;
    setBusy(true);
    try {
      const result = await manage({ data: action });
      setUrl(result ? location.origin + "/review#" + result.token : "");
      setMessage(
        result
          ? t("Expires on {date}. Copy the link now.", {
              date: new Date(result.expires).toLocaleString(),
            })
          : t("Review access revoked."),
      );
    } catch {
      setMessage(t("Could not update review access."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h3 className="font-semibold">{t("Reviewer access")}</h3>
      <p className="text-sm text-muted-foreground">
        {t(
          "Anyone with the link can browse live news and analyses as a read-only guest for 90 days.",
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy} onClick={() => change("issue")}>
          {t("Create reviewer link")}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => change("revoke")}>
          {t("Revoke reviewer link")}
        </Button>
      </div>
      <p role="status" className="text-sm">
        {message}
      </p>
      {url && (
        <div className="flex gap-2">
          <Input
            readOnly
            aria-label={t("Reviewer access")}
            value={url}
            onFocus={(e) => e.target.select()}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              navigator.clipboard.writeText(url).then(
                () => setMessage(t("Link copied.")),
                () => setMessage(t("Select and copy the link manually.")),
              )
            }
          >
            {t("Copy link")}
          </Button>
        </div>
      )}
    </section>
  );
}
