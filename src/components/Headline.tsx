import { useHeadline } from "@/lib/useHeadline";

/** An item title as a readable headline (headline.ts); the stored title is unchanged. */
export function Headline({ title }: { title: string }) {
  return <>{useHeadline()(title)}</>;
}
