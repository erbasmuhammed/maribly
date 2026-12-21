-- More checked sources (2026-10-13): maritime regulators and press, ship-automation vendor advisories, national
-- CERTs, threat research, and ransomware leak-site claims against maritime and logistics companies (unverified,
-- via ransomware.live). Adds the source kinds csaf_dir and ransomware_live (and keeps semantic_scholar/crossref).
-- Safe to run more than once.
ALTER TABLE public.feed_sources DROP CONSTRAINT IF EXISTS feed_sources_kind_check;
ALTER TABLE public.feed_sources ADD CONSTRAINT feed_sources_kind_check CHECK (kind = ANY (ARRAY[
  'rss', 'cisa_kev', 'nvd', 'marad', 'kb', 'manual', 'nga_msi', 'nvd_stack', 'ghsa', 'arxiv', 'openalex',
  'semantic_scholar', 'crossref', 'csaf_dir', 'ransomware_live'
]::text[]));

INSERT INTO public.feed_sources (name, kind, url, content_policy, schedule_hours, category, enabled)
SELECT v.name, v.kind, v.url, 'summary', v.hours, v.category, true
FROM (VALUES
  ('EMSA news', 'rss', 'https://www.emsa.europa.eu/newsroom/latest-news.feed?type=rss', 12, 'B · Maritime'),
  ('DNV maritime technical and regulatory news', 'rss', 'https://www.dnv.com/maritime/technical-regulatory-news/rss/trn/', 24, 'B · Maritime'),
  ('Riviera — cyber security', 'rss', 'https://www.rivieramm.com/Syndication/DF.cfm?f=26&ft=10', 12, 'B · Maritime'),
  ('Riviera — navigation', 'rss', 'https://www.rivieramm.com/Syndication/DF.cfm?f=17&ft=10', 12, 'B · Maritime'),
  ('Marine Insight', 'rss', 'https://www.marineinsight.com/feed/', 6, 'B · Maritime'),
  ('Siemens ProductCERT advisories', 'rss', 'https://cert-portal.siemens.com/productcert/rss/advisories.atom', 12, 'D · ICS / OT security'),
  ('Schneider Electric security notifications (CSAF)', 'csaf_dir', 'https://www.se.com/.well-known/csaf/', 12, 'D · ICS / OT security'),
  ('RIA / CERT-EE (Estonia) news', 'rss', 'https://www.ria.ee/en/rss-feeds/rss.xml', 12, 'A · Government / CERT'),
  ('NCSC-NL security advisories', 'rss', 'https://advisories.ncsc.nl/rss/advisories', 12, 'A · Government / CERT'),
  ('Recorded Future blog', 'rss', 'https://www.recordedfuture.com/feed', 12, 'E · General threat research'),
  ('CrowdStrike blog', 'rss', 'https://www.crowdstrike.com/en-us/blog/feed', 12, 'E · General threat research'),
  ('Proofpoint Threat Insight', 'rss', 'https://www.proofpoint.com/us/threat-insight-blog.xml', 12, 'E · General threat research'),
  ('ransomware.live — maritime and logistics claims', 'ransomware_live', 'https://api.ransomware.live/v2/recentvictims?activity=Transportation%7CLogistics%7CMaritime&match=maritime%7Cmarine%7Cshipping%7Cship%7Cvessel%7Cport%7Charbo%7Cterminal%7Cfreight%7Coffshore%7Ctanker%7Ccontainer%7Cseafar%7Cnaval%7Cferry%7Cferries%7Ccruise%7Cstevedor%7Clogistic', 6, 'H · Ransomware claims (unverified)')
) AS v(name, kind, url, hours, category)
WHERE NOT EXISTS (SELECT 1 FROM public.feed_sources s WHERE s.url = v.url);
