-- Hypothetical scenarios written on request for a news item. Kept apart from findings: never counted in
-- statistics, gaps, evaluation or exports. Written only by the server (service role) after an editor check.
CREATE TABLE IF NOT EXISTS public.item_scenarios (
  item_id uuid PRIMARY KEY REFERENCES public.feed_items(id) ON DELETE CASCADE,
  kind text NOT NULL,
  content jsonb NOT NULL,
  model text NOT NULL,
  prompt_version text NOT NULL,
  app_version text,
  created_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE public.item_scenarios ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "member read" ON public.item_scenarios;
CREATE POLICY "member read" ON public.item_scenarios FOR SELECT TO authenticated USING (public.is_member(auth.uid()));
