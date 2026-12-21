# Manual source recovery

In Settings → Sources, expand an enabled source and choose **Check this source (no AI)**. This fetches only that source, stores new items and a manual run record, and refreshes its status. It does not triage or analyse the queue or enable a schedule. Knowledge-base sync remains a separate action.

The old Dragos, Nozomi, Claroty, HiddenLayer and SANS RSS endpoints are unavailable. Supported official indexes import title/link only, with a maximum of 50 visible titles per check. SANS retains only cards labelled Industrial Control Systems Security. This is a snapshot of the visible index, not an exhaustive historical feed; older items and items absent from that page may be missed. Article bodies and publication dates are not retrieved. The source panel displays this limitation; unknown dates remain excluded from latency. These inputs provide limited evidence: use a legitimate short source summary when more detail is required, rather than treating a title as a complete report.

GitHub anonymous API requests may fail with 403/429 on a shared serverless IP. The fallback queries OSV's documented public `/v1/query` service for the same 14 PyPI package names, retaining only reviewed, non-withdrawn GHSA entries in the publication window. Canonical GitHub URLs and a visible OSV provenance note are retained. No private credential or installed package version is sent. Pagination is followed; hitting the bounded page limit is reported as an error. After a failed check, the 60-day bootstrap window is retried rather than advancing from a failed attempt.

Publisher access restrictions are not bypassed. GPS World, MARAD, the Australian Cyber Security Centre and Sophos may refuse or ignore requests from the deployed server; such sources show as *blocked by publisher* (HTTP 403, or no answer on two consecutive runs) rather than failing. If a check remains blocked, use the original publisher in a normal browser and Add report with the public URL, title and a short summary. Do not copy full copyrighted articles. Leave failing statuses visible: disabling a source is not evidence of successful collection.

The repository and deployment remain private.

## Maritime publishers, December 2026

The 12 additional RSS and Atom subscriptions in data/sources.json use publisher summaries and retain links to the original material. Existing installations can apply 20261218223000_maritime_publisher_feeds.sql once. A matching name or URL preserves the existing row, including any decision to disable a publisher. The regular topic checks, deduplication and analysis limits still apply. The collection interval is a minimum and depends on scheduler capacity.

The Incidents page links directly to the ADMIRAL and MCAD archives. Their historical records stay with the publishers and are excluded from Maribly's incident totals.
