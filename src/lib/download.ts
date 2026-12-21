import { canExport } from "@/lib/accessMode";
/** Brands every exported file as maribly-<name>-<YYYY-MM-DD>.<ext>. */
export function brandedName(name: string) {
  const day = new Date().toISOString().slice(0, 10);
  const m = /^(.*?)(\.[a-z0-9]+)?$/i.exec(name)!;
  const base = m[1]!.replace(/^(maribly|keelwatch|maritime-cti)[-_]?/i, "").replace(/_/g, "-") || "export";
  return `maribly-${base}-${day}${m[2] ?? ""}`;
}
export function download(name: string, content: BlobPart, type: string) {
  if(!canExport())return;
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = brandedName(name); a.click(); URL.revokeObjectURL(url);
}
