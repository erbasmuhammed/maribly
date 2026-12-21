-- Additional maritime publishers for existing installations. Preserve every local override.
begin;
insert into public.feed_sources (name,kind,url,content_policy,schedule_hours,category,enabled,is_seed)
select f.name,'rss',f.url,'summary',f.hours,f.category,true,true
from (values
  ('NORMA Cyber','https://www.normacyber.no/news?format=rss',24,'B · Maritime'),
  ('Maritime InfoSec','https://maritimeinfosec.org/feed/',12,'B · Maritime'),
  ('CYTUR','https://cytur.net/en/feed/',12,'B · Maritime'),
  ('Dryad Global · Channel 16 cyber security','https://channel16.dryadglobal.com/tag/cyber-security/rss.xml',12,'B · Maritime'),
  ('Ship Management International','https://www.shipmanagementinternational.com/news?format=rss',6,'B · Maritime'),
  ('Maritime Professional','https://www.maritimeprofessional.com/news/rss',6,'B · Maritime'),
  ('Insurance Marine News','https://insurancemarinenews.com/feed/',6,'B · Maritime'),
  ('Shipping Telegraph','https://shippingtelegraph.com/feed/',6,'B · Maritime'),
  ('Container News','https://container-news.com/feed/',6,'B · Maritime'),
  ('The Loadstar','https://theloadstar.com/feed/',6,'B · Maritime'),
  ('Traficom · Maritime transport','https://www.traficom.fi/feed/rss/en/254',24,'B · Maritime'),
  ('UK Maritime and Coastguard Agency · GNSS','https://www.gov.uk/search/guidance-and-regulation.atom?organisations%5B%5D=maritime-and-coastguard-agency&keywords=GNSS',24,'C · GNSS / PNT / RF')
) as f(name,url,hours,category)
where not exists (
  select 1 from public.feed_sources s
  where lower(trim(s.name))=lower(f.name) or rtrim(s.url,'/')=rtrim(f.url,'/')
)
on conflict do nothing;
commit;
