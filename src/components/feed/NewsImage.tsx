// The publisher's picture on a news item page. Many feeds only offer a small thumbnail, which looks broken when
// stretched across the page, so the size is measured first: only a genuinely large landscape photo becomes the
// wide header image; anything smaller stays a small card-sized thumbnail beside the title, as in the feed; tiny,
// broken or missing images show nothing.
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type ImageFit = "hero" | "thumb" | "none";

/** Wide header only from 1200 px wide and a landscape shape; a thumbnail needs at least 160 px. */
export function imageFit(width: number, height: number): ImageFit {
  if (!width || !height || width < 160 || height < 90) return "none";
  return width >= 1200 && width / height >= 1.3 ? "hero" : "thumb";
}

export function useImageFit(src: string | null | undefined): ImageFit | null {
  const [fit, setFit] = useState<{ src: string; fit: ImageFit } | null>(null);
  useEffect(() => {
    if (!src) return;
    let live = true;
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.onload = () => { if (live) setFit({ src, fit: imageFit(img.naturalWidth, img.naturalHeight) }); };
    img.onerror = () => { if (live) setFit({ src, fit: "none" }); };
    img.src = src;
    return () => { live = false; };
  }, [src]);
  if (!src) return "none";
  return fit?.src === src ? fit.fit : null; // null while measuring
}

export function NewsHeroImage({ src, fit }: { src: string | null | undefined; fit: ImageFit | null }) {
  if (!src || fit !== "hero") return null;
  return <img src={src} alt="" referrerPolicy="no-referrer" className="aspect-[2/1] max-h-[360px] w-full rounded-2xl border border-border/60 object-cover" />;
}

export function NewsThumbImage({ src, fit, className }: { src: string | null | undefined; fit: ImageFit | null; className?: string }) {
  if (!src || fit !== "thumb") return null;
  return <div className={cn("hidden h-[104px] w-[168px] shrink-0 overflow-hidden rounded-xl border border-border/60 bg-muted sm:block", className)}>
    <img src={src} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
  </div>;
}
