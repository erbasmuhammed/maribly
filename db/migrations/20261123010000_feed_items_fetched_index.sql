-- Every page lists feed items by status, newest first (order by fetched_at desc, id) in pages of 1000. Without an
-- index on that order the database sorts all matching rows for every page.
create index if not exists feed_items_status_fetched_idx on public.feed_items (status, fetched_at desc, id);
