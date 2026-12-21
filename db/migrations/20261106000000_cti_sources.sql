-- Two more ransomware/threat-intelligence sources (2026-11-06): RansomLook (open, CC BY 4.0) as a second tracker of
-- ransomware groups' leak-site claims, kept only for maritime victims, and AlienVault OTX community pulses found by
-- maritime search terms (needs a free OTX_API_KEY in the server environment; without it the source collects
-- nothing and says so). Adds the source kinds ransomlook and otx. Safe to run more than once.
ALTER TABLE public.feed_sources DROP CONSTRAINT IF EXISTS feed_sources_kind_check;
ALTER TABLE public.feed_sources ADD CONSTRAINT feed_sources_kind_check CHECK (kind = ANY (ARRAY[
  'rss', 'cisa_kev', 'nvd', 'marad', 'kb', 'manual', 'nga_msi', 'nvd_stack', 'ghsa', 'arxiv', 'openalex',
  'semantic_scholar', 'crossref', 'csaf_dir', 'ransomware_live', 'ransomlook', 'otx'
]::text[]));

INSERT INTO public.feed_sources (name, kind, url, content_policy, schedule_hours, category, enabled)
SELECT v.name, v.kind, v.url, 'summary', v.hours, v.category, true
FROM (VALUES
  ('RansomLook — maritime claims', 'ransomlook', 'https://ransomlook.io/api/last/3?match=maritime%7Cmarine%7Cshipping%7Cshipyard%7Cvessel%7Cseaport%7Cport%20of%7Cport%20authority%7Charbo%7Cterminal%7Cferry%7Cferries%7Ccruise%7Cstevedor%7Ctanker%7Coffshore%7Cnaval%7Cseafar%7Cfreight%20forward%7Cchartering', 6, 'H · Ransomware claims (unverified)'),
  ('AlienVault OTX — maritime pulses', 'otx', 'https://otx.alienvault.com/api/v1/search/pulses?q=maritime%7Cshipping%7Cvessel%7Cport%20authority%7Cnaval%7Coffshore', 12, 'I · Threat intelligence sharing')
) AS v(name, kind, url, hours, category)
WHERE NOT EXISTS (SELECT 1 FROM public.feed_sources s WHERE s.url = v.url);
