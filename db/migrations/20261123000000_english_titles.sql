-- English display text for items written in another language. The stored title and summary stay as the publisher
-- wrote them; the site shows title_en / summary_en when present and names the original. lang is the detected
-- language ('en' for English, so an item is checked once).
alter table public.feed_items
  add column if not exists lang text,
  add column if not exists title_en text,
  add column if not exists summary_en text;
