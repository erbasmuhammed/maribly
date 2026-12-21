-- One stored AI narration per news item AND scenario family, so narrating a second family for the same item
-- no longer replaces the first. Safe to run more than once.
ALTER TABLE public.item_scenarios DROP CONSTRAINT IF EXISTS item_scenarios_pkey;
ALTER TABLE public.item_scenarios ADD CONSTRAINT item_scenarios_pkey PRIMARY KEY (item_id, kind);
