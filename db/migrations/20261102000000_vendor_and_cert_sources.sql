-- More checked sources (2026-11-02): ship-automation and network vendor advisories (CERT@VDE, Cisco, Fortinet),
-- Japanese vulnerability notes (JVN; Japanese marine electronics makers publish there), the Singapore national CERT,
-- DNV technical and regulatory news, and EUSPA (Galileo / EGNOS). Every feed was opened and checked on 2026-11-02
-- (public RSS, no bot challenge, current items). All are copyrighted: summary only.
-- Each source takes the category of a similar existing source, so the national CERT feeds get the strict keyword
-- pre-filter like the other CERT feeds. Safe to run more than once (a URL that is already present is skipped).
INSERT INTO public.feed_sources (name, kind, url, content_policy, schedule_hours, category, enabled)
SELECT v.name, 'rss', v.url, 'summary', v.hours,
       COALESCE((SELECT s.category FROM public.feed_sources s WHERE s.name = v.like_source LIMIT 1), v.fallback), true
FROM (VALUES
  ('CERT@VDE advisories (industrial automation vendors)', 'https://certvde.com/en/advisories/feeds/rss/', 12, 'Siemens ProductCERT advisories', 'D · ICS / OT security'),
  ('Cisco PSIRT advisories', 'https://sec.cloudapps.cisco.com/security/center/psirtrss20/CiscoSecurityAdvisory.xml', 12, 'Siemens ProductCERT advisories', 'D · ICS / OT security'),
  ('Fortinet PSIRT advisories', 'https://www.fortiguard.com/rss/ir.xml', 12, 'Siemens ProductCERT advisories', 'D · ICS / OT security'),
  ('JVN — Japan Vulnerability Notes', 'https://jvn.jp/en/rss/jvn.rdf', 12, 'CERT-FR (ANSSI)', 'A · Government / CERT'),
  ('CSA Singapore alerts and advisories', 'https://www.csa.gov.sg/alerts-and-advisories/rss.xml', 12, 'CERT-FR (ANSSI)', 'A · Government / CERT'),
  ('DNV maritime technical and regulatory news', 'https://www.dnv.com/maritime/technical-regulatory-news/rss/trn/', 24, 'gCaptain', 'B · Maritime'),
  ('EUSPA news (Galileo / EGNOS)', 'https://www.euspa.europa.eu/newsroom-events/news/rss.xml', 24, 'Inside GNSS', 'C · GNSS / PNT / RF')
) AS v(name, url, hours, like_source, fallback)
WHERE NOT EXISTS (SELECT 1 FROM public.feed_sources s WHERE s.url = v.url);
