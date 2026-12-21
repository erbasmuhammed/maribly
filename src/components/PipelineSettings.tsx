import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { getPipelineSettings, testAiModels } from "@/lib/feed.functions";
import { Button } from "@/components/ui/button";
import { Mono, Section } from "@/components/Flag";

const ROUTE: Record<string, string> = { anthropic: "Anthropic (own key)", "openai-compatible": "OpenAI-compatible (own key)" };

/** Read-only reproducibility panel: app version + commit, pinned models, prompt version + hash and active AI route. */
export function PipelineSettings() {
  const fn = useServerFn(getPipelineSettings);
  const q = useQuery({ queryKey: ["pipeline_settings"], queryFn: () => fn() });
  const test = useServerFn(testAiModels);
  const [results, setResults] = useState<Awaited<ReturnType<typeof testAiModels>> | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [only, setOnly] = useState("");
  const rows = q.data ? [
    { step: "Triage", ...q.data.triage },
    { step: "Extraction", ...q.data.extraction },
  ] : [];
  return (
    <Section title="Pipeline settings (read-only)">
      {q.data && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-b p-2 text-xs">
          <span>App version <Mono>v{q.data.version}</Mono></span>
          <span>Commit <Mono>{q.data.commit}</Mono></span>
          <span>Reasoning effort <Mono>{q.data.reasoning}</Mono></span>
          <span title="SEMANTIC_SCHOLAR_API_KEY in the hosting environment (value never shown)">Semantic Scholar key <Mono>{q.data.semanticScholarKey ? "set" : "not set"}</Mono></span>
          {q.data.demoMode && <span>Demo mode: open-licence sources only</span>}
        </div>
      )}
      <table className="w-full text-xs">
        <thead><tr className="text-left text-muted-foreground"><th className="p-2">Step</th><th className="p-2">Pinned model</th><th className="p-2">Prompt version # hash</th><th className="p-2">Route</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.step} className="border-t"><td className="p-2">{r.step}</td><td className="p-2"><Mono>{r.model}</Mono></td><td className="p-2"><Mono>{r.prompt}</Mono></td><td className="p-2">{ROUTE[r.provider] ?? r.provider}</td></tr>)}</tbody>
      </table>
      {q.data && (
        <div className="space-y-1.5 border-t p-2 text-xs">
          <div className="font-medium">Model fallback chains</div>
          <p className="text-[11px] text-muted-foreground">Tried in order. A quota, overload, timeout, unknown model, rejected key or unsupported request moves on to the next one; the model actually used is stored on every item.</p>
          <div>Triage: {q.data.triageChain.map((m, i) => <span key={m}>{i > 0 && " → "}<Mono>{m}</Mono></span>)}</div>
          <div>Extraction: {q.data.extractionChain.map((m, i) => <span key={m}>{i > 0 && " → "}<Mono>{m}</Mono></span>)}</div>
          <div className="flex items-center gap-2 pt-1">
            <Button size="sm" variant="outline" disabled={testing} onClick={async () => { setTesting(true); setTestError(null); try { const models = only.split(",").map((m) => m.trim()).filter(Boolean); setResults(await test({ data: models.length ? { models } : undefined })); } catch (e) { setTestError(e instanceof Error ? e.message : String(e)); } finally { setTesting(false); } }}>
              {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Test models
            </Button>
            <input value={only} onChange={(e) => setOnly(e.target.value)} placeholder="All models, or e.g. mistral:mistral-small-2603" aria-label="Models to test" className="h-8 min-w-64 flex-1 rounded-md border bg-background px-2 font-mono text-[11px]" />
            <span className="text-[11px] text-muted-foreground">Owner only. One tiny request per model.</span>
          </div>
          {testError && <p className="text-destructive">{testError}</p>}
          {results && <ul className="space-y-0.5">{results.map((r) => <li key={r.model} className="flex gap-2"><span className={r.ok ? "text-success" : "text-destructive"}>{r.ok ? "OK" : "Failed"}</span><Mono>{r.model}</Mono><span className="text-muted-foreground">{r.ms} ms{r.error ? ` · ${r.error}` : ""}</span></li>)}</ul>}
        </div>
      )}
      {q.data && <div className="border-t p-2 text-xs"><div className="mb-1 font-medium">Stored analyses by build</div><p className="mb-1 text-[11px] text-muted-foreground">The commit above is the running build (single source: the server's build tag {q.data.build}). Each stored analysis keeps the build tag that produced it, so older analyses can show an earlier commit.</p><ul>{q.data.builds.map((b) => <li key={b.tag}><Mono>{b.tag}</Mono> · {b.n} analyses</li>)}{!q.data.builds.length && <li className="text-muted-foreground">No analyses yet.</li>}</ul></div>}
      <p className="border-t p-2 text-[11px] text-muted-foreground">Every analysed item stores the model, prompt tag and app version + commit used. The AI route and models are set by the backend settings LLM_PROVIDER, LLM_API_KEY, TRIAGE_MODEL and EXTRACTION_MODEL.</p>
    </Section>
  );
}
