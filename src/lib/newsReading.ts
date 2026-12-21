import { evidenceRange, type PropagationPath } from "./analysis";

export type Branch = { id: string; children: Branch[] };

// Only merge a common prefix. Distinct paths to the same component stay distinct.
export function dependencyTree(paths: readonly PropagationPath[]) {
  const roots: Branch[] = [];
  for (const p of paths) {
    let level = roots;
    for (const id of p.path) {
      let node = level.find(n => n.id === id);
      if (!node) {
        node = { id, children: [] };
        level.push(node);
      }
      level = node.children;
    }
  }
  return roots;
}

// Use original character offsets for quotes, including nested or overlapping matches.
// Layout breaks never alter the source string or the verification rules.
export function sourceSpans(content: string, evidence: string[]) {
  const hits = evidence.flatMap((quote,idx)=>{
    const range = evidenceRange(content, quote);
    return range ? [{...range,idx}] : [];
  });
  const cuts = new Set([0,content.length]);
  const headings = new Map<number,number>();
  for (const {start,end} of hits) { cuts.add(start); cuts.add(end); }
  for(const match of content.matchAll(/(?:^|(?<=\s))(What[’']s new|Why it[’']s important|Why it matters|What else to know|What happened|What comes next|The big picture|What to watch):(?=\s)/gi)) {
    const start = match.index!, end = start+match[0].length;
    headings.set(start,end); cuts.add(start); cuts.add(end);
  }
  const points = [...cuts].sort((a,b)=>a-b);
  return points.slice(1).map((end,i)=>{
    const start=points[i]!;
    return {start, value:content.slice(start,end), heading:headings.has(start),
      strong:[...headings].some(([a,b])=>start>=a && start<b),
      quotes:hits.filter(h=>h.start<=start && h.end>start).map(h=>h.idx),
      anchors:hits.filter(h=>h.start===start).map(h=>h.idx)};
  });
}
