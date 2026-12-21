// Finds EMB3D threat names in text without containing any name: every word sequence of the text is normalised like
// the knowledge base normalises names (normName), hashed, and looked up among the name hashes of the pinned EMB3D
// release (repro/inputs/kb/emb3d-*-ids.json). Used by scripts/release/check-emb3d-names.ts and src/test/emb3d-names.test.ts.
import { createHash } from "node:crypto";
import { normName } from "./analysis";

export type NameHashes = Map<string, string>; // name_sha256 -> technique id
export type NameHit = { technique: string; line: number };

const MAX_WORDS = 10; // EMB3D 2.0.1 names have at most 8 words
/** EMB3D 2.0.1 names have at least two words and 13 characters; shorter sequences are skipped for speed (with margin). */
const MIN_CHARS = 10;

export function scanForNames(text: string, hashes: NameHashes): NameHit[] {
  const hits: NameHit[] = [];
  const lines = text.split("\n");
  for (let n = 0; n < lines.length; n++) {
    const words = normName(lines[n]!).split(" ").filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      let seq = "";
      for (let k = i; k < Math.min(words.length, i + MAX_WORDS); k++) {
        seq = k === i ? words[k]! : `${seq} ${words[k]}`;
        if (seq.length < MIN_CHARS) continue;
        const id = hashes.get(createHash("sha256").update(seq).digest("hex"));
        if (id) hits.push({ technique: id, line: n + 1 });
      }
    }
  }
  return hits;
}

export function emb3dNameHashes(kbJson: string): NameHashes {
  const kb = JSON.parse(kbJson) as { techniques: { id: string; name_sha256?: string }[] };
  return new Map(kb.techniques.filter((t) => t.name_sha256).map((t) => [t.name_sha256!, t.id]));
}
