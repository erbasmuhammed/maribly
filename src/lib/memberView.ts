import type { memberArticle } from "./workspace.functions";
import { memberIndex } from "./accessMode";

// A single read powers overview, full analysis and the ship's scenario panel.
type Detail = Awaited<ReturnType<typeof memberArticle>>;
const cache=new Map<string,Promise<Detail>>();
export function clearArticleCache(){cache.clear();}
export function readArticle(reportId:string) {
  const prior=cache.get(reportId);
  if(prior) return prior;
  if(!memberIndex()?.reports.some(r=>r.id===reportId)) throw new Error("Report unavailable");
  const request=import("./workspace.functions").then(({memberArticle})=>memberArticle({data:reportId}));
  cache.set(reportId,request);
  void request.catch(()=>{if(cache.get(reportId)===request) cache.delete(reportId);});
  return request;
}
