-- Maribly consolidated schema (structure, RLS policies and grants; no data).
-- Generated from the reference deployment; apply with `supabase db reset` or `supabase db push`.
create extension if not exists pg_trgm with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
--
-- PostgreSQL database dump
--

-- e98Nw6WPQ9v2JeQgA4AcJFmGTDQ6TA6TRB6y0ZTBFrDcuk03FrDStVaEiAa2N9d

-- Dumped from database version 17.11
-- Dumped by pg_dump version 17.9

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--



--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--



--
-- Name: app_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.app_role AS ENUM (
    'owner',
    'editor',
    'viewer'
);


--
-- Name: can_edit(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.can_edit(_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role in ('owner','editor'))
$$;


--
-- Name: check_invitation_confirmation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_invitation_confirmation() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null and exists(select 1 from public.user_invites where accepted_user_id=new.id) then
    if not exists(select 1 from public.user_invites where accepted_user_id=new.id and revoked_at is null and expires_at>now()) then
      raise exception 'Invitation is no longer active.';
    end if;
  end if;
  return new;
end $$;


--
-- Name: guard_future_item_date(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_future_item_date() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if new.published_at is not null and new.published_at > now() + interval '1 day' then
    new.date_flag := 'Future publication date ' || new.published_at::text || ' rejected';
    new.published_at := null;
  end if;
  return new;
end $$;


--
-- Name: guard_future_report_date(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_future_report_date() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if new.published_date is not null and new.published_date > (now() at time zone 'utc')::date + 1 then
    new.date_flag := 'Future publication date ' || new.published_date::text || ' rejected (likely an expiry date)';
    new.published_date := null;
  end if;
  return new;
end $$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare inv public.app_role;
begin
  select role into inv from public.user_invites where lower(email)=lower(new.email) and revoked_at is null and expires_at > now() and accepted_user_id is null for update;
  if inv is null or inv = 'owner' then
    raise exception 'Registration requires an active owner invitation.';
  end if;
  insert into public.user_roles(user_id,role) values(new.id,inv);
  update public.user_invites set accepted_user_id=new.id where lower(email)=lower(new.email);
  return new;
end $$;


--
-- Name: has_role(uuid, public.app_role); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;


--
-- Name: is_member(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_member(_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$ select exists (select 1 from public.user_roles where user_id = _user_id) $$;


--
-- Name: search_feed(text, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.search_feed(q text, lim integer DEFAULT 200) RETURNS TABLE(item_id uuid, rank real, snippet text)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'extensions'
    AS $_$
  with query as (select websearch_to_tsquery('english', q) as tsq),
  ev as (
    select distinct on (x.report_id) x.report_id,
      coalesce((select string_agg(v #>> '{}', ' ') from jsonb_path_query(x.validated, 'strict $.**.evidence_text') v), '') as evidence
    from public.extractions x order by x.report_id, x.created_at desc
  ),
  scored as (
    select fi.id, fi.title, fi.ai_summary, fi.summary, coalesce(ev.evidence, '') as evidence,
      ts_rank_cd(fi.search_tsv || to_tsvector('english', coalesce(ev.evidence, '')), query.tsq) as fts,
      greatest(similarity(fi.title, q), word_similarity(q, fi.title)) as trg
    from public.feed_items fi cross join query
    left join ev on ev.report_id = fi.report_id
    where fi.status <> 'duplicate'
      and ((fi.search_tsv || to_tsvector('english', coalesce(ev.evidence, ''))) @@ query.tsq
           or word_similarity(q, fi.title) > 0.45)
  )
  select s.id, (s.fts + s.trg * 0.5)::real,
    ts_headline('english', concat_ws(' … ', s.title, coalesce(s.ai_summary, s.summary), left(s.evidence, 2000)),
      (select tsq from query), 'StartSel=«, StopSel=», MaxWords=28, MinWords=10, MaxFragments=2')
  from scored s order by 2 desc limit lim
$_$;


--
-- Name: search_feed_x(jsonb, text[], integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.search_feed_x(groups jsonb, excludes text[] DEFAULT '{}'::text[], lim integer DEFAULT 300) RETURNS TABLE(item_id uuid, rank real, snippet text, matched text[])
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'extensions'
    AS $_$
  with g as (
    select t.ord::int as ord, lower(trim(a.alt)) as alt
    from jsonb_array_elements(groups) with ordinality as t(val, ord), jsonb_array_elements_text(t.val) as a(alt)
    where trim(a.alt) <> ''
  ),
  gq as (select ord, alt, phraseto_tsquery('english', alt) as tsq, '\m' || regexp_replace(alt, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') as rx from g),
  allq as (select coalesce(string_agg('(' || tsq::text || ')', ' | ') filter (where tsq::text <> ''), '') as s from gq),
  ev as (
    select distinct on (x.report_id) x.report_id,
      coalesce((select string_agg(v #>> '{}', ' ') from jsonb_path_query(x.validated, 'strict $.**.evidence_text') v), '') as evidence
    from public.extractions x order by x.report_id, x.created_at desc
  ),
  docs as (
    select fi.id, fi.title, fi.ai_summary, fi.summary, coalesce(ev.evidence, '') as evidence,
      lower(concat_ws(' ', fi.title, fi.summary, fi.ai_summary, fi.content, ev.evidence)) as body,
      fi.search_tsv || to_tsvector('english', coalesce(ev.evidence, '')) as tsv
    from public.feed_items fi left join ev on ev.report_id = fi.report_id
    where fi.status <> 'duplicate'
  ),
  hits as (
    select d.id, gq.ord, gq.alt from docs d join gq on ((gq.tsq::text <> '' and d.tsv @@ gq.tsq) or d.body ~ gq.rx)
  ),
  ok as (
    select h.id, array_agg(distinct h.ord || ':' || h.alt) as matched from hits h group by h.id
    having count(distinct h.ord) = (select count(distinct ord) from g)
  )
  select d.id,
    (case when (select s from allq) = '' then 0 else ts_rank_cd(d.tsv, (select s from allq)::tsquery) end)::real,
    case when (select s from allq) = '' then left(coalesce(d.ai_summary, d.summary), 200)
      else ts_headline('english', concat_ws(' … ', d.title, coalesce(d.ai_summary, d.summary), left(d.evidence, 2000)), (select s from allq)::tsquery, 'StartSel=«, StopSel=», MaxWords=28, MinWords=10, MaxFragments=2') end,
    ok.matched
  from ok join docs d on d.id = ok.id
  where not exists (select 1 from unnest(excludes) e where trim(e) <> '' and d.body ~ ('\m' || regexp_replace(lower(trim(e)), '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g')))
  order by 2 desc limit lim
$_$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ai_feeds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_feeds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    icon text DEFAULT 'sparkles'::text NOT NULL,
    definition jsonb DEFAULT '{}'::jsonb NOT NULL,
    alert jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: app_meta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_meta (
    key text NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: arch_edges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.arch_edges (
    from_id text NOT NULL,
    to_id text NOT NULL,
    relation text DEFAULT ''::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL
);


--
-- Name: baseline_threats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.baseline_threats (
    id bigint NOT NULL,
    component_id text NOT NULL,
    threat_id text NOT NULL,
    framework text NOT NULL,
    consequence text DEFAULT ''::text NOT NULL,
    max_residual_risk double precision,
    records integer DEFAULT 0 NOT NULL
);


--
-- Name: baseline_threats_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.baseline_threats ALTER COLUMN id ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public.baseline_threats_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: board_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.board_items (
    board_id uuid NOT NULL,
    item_id uuid NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    added_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: boards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.boards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: components; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.components (
    id text NOT NULL,
    name text NOT NULL,
    layer text DEFAULT ''::text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    keywords text[] DEFAULT '{}'::text[] NOT NULL,
    upstream text[] DEFAULT '{}'::text[] NOT NULL,
    downstream text[] DEFAULT '{}'::text[] NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    category text DEFAULT ''::text NOT NULL,
    risk_summary jsonb DEFAULT '{}'::jsonb NOT NULL,
    baseline_mitigations text[] DEFAULT '{}'::text[] NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    component_class jsonb DEFAULT '{}'::jsonb NOT NULL,
    baseline_risk_record_count integer DEFAULT 0 NOT NULL,
    baseline_risk_ids text[] DEFAULT '{}'::text[] NOT NULL,
    short_name text DEFAULT ''::text NOT NULL,
    tech_profile jsonb DEFAULT '{"themes": [], "products": [], "technologies": []}'::jsonb NOT NULL
);


--
-- Name: cron_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cron_tokens (
    name text NOT NULL,
    token text NOT NULL
);


--
-- Name: cve_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cve_cache (
    cve_id text NOT NULL,
    status text NOT NULL,
    description text,
    published text,
    checked_at timestamp with time zone DEFAULT now() NOT NULL,
    cvss numeric,
    cvss_version text,
    kev boolean,
    facts_checked_at timestamp with time zone
);


--
-- Name: eval_labels; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eval_labels (
    item_id uuid NOT NULL,
    relevant boolean NOT NULL,
    components text[] DEFAULT '{}'::text[] NOT NULL,
    techniques text[] DEFAULT '{}'::text[] NOT NULL,
    note text,
    labeled_by uuid,
    labeled_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: eval_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eval_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    version integer NOT NULL,
    label text DEFAULT ''::text NOT NULL,
    item_count integer DEFAULT 0 NOT NULL,
    payload jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: expert_reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.expert_reviews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    extraction_id uuid NOT NULL,
    report_id uuid NOT NULL,
    mapping_type text NOT NULL,
    mapping_key text NOT NULL,
    decision text NOT NULL,
    corrected_component_id text,
    notes text,
    reviewer text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: extractions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.extractions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    report_id uuid NOT NULL,
    model text DEFAULT ''::text NOT NULL,
    raw jsonb NOT NULL,
    validated jsonb NOT NULL,
    propagation jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    app_version text
);


--
-- Name: feed_ai_usage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.feed_ai_usage (
    day date NOT NULL,
    triage_calls integer DEFAULT 0 NOT NULL,
    triaged_items integer DEFAULT 0 NOT NULL,
    extractions integer DEFAULT 0 NOT NULL
);


--
-- Name: feed_briefs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.feed_briefs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    feed_key text NOT NULL,
    feed_label text DEFAULT ''::text NOT NULL,
    range_days integer DEFAULT 7 NOT NULL,
    model text DEFAULT ''::text NOT NULL,
    content jsonb NOT NULL,
    item_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: feed_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.feed_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    source_id uuid NOT NULL,
    url text NOT NULL,
    url_hash text NOT NULL,
    title text NOT NULL,
    summary text DEFAULT ''::text NOT NULL,
    content text DEFAULT ''::text NOT NULL,
    published_at timestamp with time zone,
    fetched_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    keyword_score numeric,
    relevance numeric,
    relevance_reason text,
    ai_summary text,
    triage_model text,
    image_url text,
    image_checked_at timestamp with time zone,
    triaged_at timestamp with time zone,
    duplicate_of uuid,
    also_reported_by jsonb DEFAULT '[]'::jsonb NOT NULL,
    report_id uuid,
    extraction_model text,
    prompt_version text,
    processing_started_at timestamp with time zone,
    processed_at timestamp with time zone,
    processing_ms integer,
    attempts integer DEFAULT 0 NOT NULL,
    error text,
    is_read boolean DEFAULT false NOT NULL,
    starred boolean DEFAULT false NOT NULL,
    user_feedback text,
    feedback_at timestamp with time zone,
    search_tsv tsvector GENERATED ALWAYS AS ((((setweight(to_tsvector('english'::regconfig, COALESCE(title, ''::text)), 'A'::"char") || setweight(to_tsvector('english'::regconfig, COALESCE(ai_summary, ''::text)), 'B'::"char")) || setweight(to_tsvector('english'::regconfig, COALESCE(summary, ''::text)), 'C'::"char")) || setweight(to_tsvector('english'::regconfig, "left"(COALESCE(content, ''::text), 200000)), 'D'::"char"))) STORED,
    integrated_at timestamp with time zone,
    triage_criterion text,
    matched_terms text[] DEFAULT '{}'::text[] NOT NULL,
    prefilter_audit boolean DEFAULT false NOT NULL,
    integrated_trigger text,
    date_flag text,
    app_version text,
    CONSTRAINT feed_items_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'triaging'::text, 'not_relevant'::text, 'relevant'::text, 'extracting'::text, 'done'::text, 'failed'::text, 'duplicate'::text, 'info'::text, 'prefilter_rejected'::text]))),
    CONSTRAINT feed_items_user_feedback_check CHECK ((user_feedback = ANY (ARRAY['not_relevant'::text, 'relevant'::text])))
);


--
-- Name: feed_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.feed_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    trigger text NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    summary jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: feed_sources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.feed_sources (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    kind text NOT NULL,
    url text NOT NULL,
    fallback_url text,
    content_policy text DEFAULT 'summary'::text NOT NULL,
    schedule_hours integer DEFAULT 6 NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    is_seed boolean DEFAULT false NOT NULL,
    last_fetch_at timestamp with time zone,
    last_status text DEFAULT 'never'::text NOT NULL,
    last_error text,
    last_item_count integer DEFAULT 0 NOT NULL,
    item_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    monitoring_started_at timestamp with time zone DEFAULT now() NOT NULL,
    category text DEFAULT ''::text NOT NULL,
    CONSTRAINT feed_sources_content_policy_check CHECK ((content_policy = ANY (ARRAY['full'::text, 'summary'::text]))),
    CONSTRAINT feed_sources_kind_check CHECK ((kind = ANY (ARRAY['rss'::text, 'cisa_kev'::text, 'nvd'::text, 'marad'::text, 'kb'::text, 'manual'::text, 'nga_msi'::text, 'nvd_stack'::text, 'ghsa'::text, 'arxiv'::text, 'openalex'::text, 'semantic_scholar'::text, 'crossref'::text, 'csaf_dir'::text, 'ransomware_live'::text])))
);


--
-- Name: kb_crosswalk; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kb_crosswalk (
    framework text NOT NULL,
    old_id text NOT NULL,
    new_id text DEFAULT ''::text NOT NULL,
    relation text NOT NULL,
    old_name text DEFAULT ''::text NOT NULL,
    new_name text DEFAULT ''::text NOT NULL,
    synced_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: kb_sync; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kb_sync (
    framework text NOT NULL,
    kb_version text DEFAULT ''::text NOT NULL,
    technique_count integer DEFAULT 0 NOT NULL,
    source_url text DEFAULT ''::text NOT NULL,
    synced_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: kb_techniques; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kb_techniques (
    framework text NOT NULL,
    technique_id text NOT NULL,
    name text NOT NULL,
    tactics text[] DEFAULT '{}'::text[] NOT NULL,
    description_short text DEFAULT ''::text NOT NULL,
    is_subtechnique boolean DEFAULT false NOT NULL,
    deprecated boolean DEFAULT false NOT NULL,
    kb_version text DEFAULT ''::text NOT NULL,
    synced_at timestamp with time zone DEFAULT now() NOT NULL,
    replaced_by text
);


--
-- Name: mute_filters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mute_filters (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    feed_key text,
    kind text NOT NULL,
    value text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT mute_filters_kind_check CHECK ((kind = ANY (ARRAY['keyword'::text, 'source'::text])))
);


--
-- Name: report_analyst_notes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report_analyst_notes (
    report_id uuid NOT NULL,
    analyst_expectation text NOT NULL
);


--
-- Name: TABLE report_analyst_notes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.report_analyst_notes IS 'Analyst evaluation hypotheses, excluded from AI inputs and dataset exports. Single-user research prototype; authentication required before public sharing.';


--
-- Name: reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    source text DEFAULT ''::text NOT NULL,
    title text NOT NULL,
    url text,
    published_date date,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_synthetic boolean DEFAULT false NOT NULL,
    date_flag text
);


--
-- Name: COLUMN reports.is_synthetic; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.reports.is_synthetic IS 'DEPRECATED: synthetic demo data removed; the app no longer reads this column.';


--
-- Name: technique_equivalence; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.technique_equivalence (
    enterprise_id text NOT NULL,
    ics_id text NOT NULL,
    relation text DEFAULT 'related'::text NOT NULL,
    source text DEFAULT 'curated'::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT technique_equivalence_relation_check CHECK ((relation = ANY (ARRAY['same name'::text, 'related'::text]))),
    CONSTRAINT technique_equivalence_source_check CHECK ((source = ANY (ARRAY['auto'::text, 'curated'::text])))
);


--
-- Name: triage_audits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.triage_audits (
    item_id uuid NOT NULL,
    verdict text NOT NULL,
    triage_score numeric,
    triage_reason text,
    audited_by uuid,
    audited_at timestamp with time zone DEFAULT now() NOT NULL,
    stage text DEFAULT 'ai'::text NOT NULL,
    CONSTRAINT triage_audits_verdict_check CHECK ((verdict = ANY (ARRAY['correct_reject'::text, 'false_negative'::text])))
);


--
-- Name: user_invites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_invites (
    email text NOT NULL,
    role public.app_role DEFAULT 'editor'::public.app_role NOT NULL,
    invited_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL,
    revoked_at timestamp with time zone,
    accepted_user_id uuid
);


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role public.app_role NOT NULL
);


--
-- Name: ai_feeds ai_feeds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_feeds
    ADD CONSTRAINT ai_feeds_pkey PRIMARY KEY (id);


--
-- Name: app_meta app_meta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_meta
    ADD CONSTRAINT app_meta_pkey PRIMARY KEY (key);


--
-- Name: arch_edges arch_edges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.arch_edges
    ADD CONSTRAINT arch_edges_pkey PRIMARY KEY (from_id, to_id);


--
-- Name: baseline_threats baseline_threats_component_id_threat_id_framework_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.baseline_threats
    ADD CONSTRAINT baseline_threats_component_id_threat_id_framework_key UNIQUE (component_id, threat_id, framework);


--
-- Name: baseline_threats baseline_threats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.baseline_threats
    ADD CONSTRAINT baseline_threats_pkey PRIMARY KEY (id);


--
-- Name: board_items board_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_items
    ADD CONSTRAINT board_items_pkey PRIMARY KEY (board_id, item_id);


--
-- Name: boards boards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.boards
    ADD CONSTRAINT boards_pkey PRIMARY KEY (id);


--
-- Name: components components_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.components
    ADD CONSTRAINT components_pkey PRIMARY KEY (id);


--
-- Name: cron_tokens cron_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cron_tokens
    ADD CONSTRAINT cron_tokens_pkey PRIMARY KEY (name);


--
-- Name: cve_cache cve_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cve_cache
    ADD CONSTRAINT cve_cache_pkey PRIMARY KEY (cve_id);


--
-- Name: eval_labels eval_labels_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eval_labels
    ADD CONSTRAINT eval_labels_pkey PRIMARY KEY (item_id);


--
-- Name: eval_snapshots eval_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eval_snapshots
    ADD CONSTRAINT eval_snapshots_pkey PRIMARY KEY (id);


--
-- Name: eval_snapshots eval_snapshots_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eval_snapshots
    ADD CONSTRAINT eval_snapshots_version_key UNIQUE (version);


--
-- Name: expert_reviews expert_reviews_extraction_id_mapping_type_mapping_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expert_reviews
    ADD CONSTRAINT expert_reviews_extraction_id_mapping_type_mapping_key_key UNIQUE (extraction_id, mapping_type, mapping_key);


--
-- Name: expert_reviews expert_reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expert_reviews
    ADD CONSTRAINT expert_reviews_pkey PRIMARY KEY (id);


--
-- Name: extractions extractions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extractions
    ADD CONSTRAINT extractions_pkey PRIMARY KEY (id);


--
-- Name: feed_ai_usage feed_ai_usage_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feed_ai_usage
    ADD CONSTRAINT feed_ai_usage_pkey PRIMARY KEY (day);


--
-- Name: feed_briefs feed_briefs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feed_briefs
    ADD CONSTRAINT feed_briefs_pkey PRIMARY KEY (id);


--
-- Name: feed_items feed_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feed_items
    ADD CONSTRAINT feed_items_pkey PRIMARY KEY (id);


--
-- Name: feed_items feed_items_url_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feed_items
    ADD CONSTRAINT feed_items_url_hash_key UNIQUE (url_hash);


--
-- Name: feed_runs feed_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feed_runs
    ADD CONSTRAINT feed_runs_pkey PRIMARY KEY (id);


--
-- Name: feed_sources feed_sources_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feed_sources
    ADD CONSTRAINT feed_sources_pkey PRIMARY KEY (id);


--
-- Name: kb_crosswalk kb_crosswalk_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kb_crosswalk
    ADD CONSTRAINT kb_crosswalk_pkey PRIMARY KEY (framework, old_id, new_id);


--
-- Name: kb_sync kb_sync_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kb_sync
    ADD CONSTRAINT kb_sync_pkey PRIMARY KEY (framework);


--
-- Name: kb_techniques kb_techniques_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kb_techniques
    ADD CONSTRAINT kb_techniques_pkey PRIMARY KEY (framework, technique_id);


--
-- Name: mute_filters mute_filters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mute_filters
    ADD CONSTRAINT mute_filters_pkey PRIMARY KEY (id);


--
-- Name: report_analyst_notes report_analyst_notes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_analyst_notes
    ADD CONSTRAINT report_analyst_notes_pkey PRIMARY KEY (report_id);


--
-- Name: reports reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT reports_pkey PRIMARY KEY (id);


--
-- Name: technique_equivalence technique_equivalence_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.technique_equivalence
    ADD CONSTRAINT technique_equivalence_pkey PRIMARY KEY (enterprise_id, ics_id);


--
-- Name: triage_audits triage_audits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.triage_audits
    ADD CONSTRAINT triage_audits_pkey PRIMARY KEY (item_id);


--
-- Name: user_invites user_invites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_invites
    ADD CONSTRAINT user_invites_pkey PRIMARY KEY (email);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_user_id_role_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);


--
-- Name: baseline_threats_component_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX baseline_threats_component_idx ON public.baseline_threats USING btree (component_id);


--
-- Name: feed_items_published_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX feed_items_published_idx ON public.feed_items USING btree (published_at DESC);


--
-- Name: feed_items_queue_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX feed_items_queue_idx ON public.feed_items USING btree (status, published_at DESC, keyword_score DESC);


--
-- Name: feed_items_search_tsv_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX feed_items_search_tsv_idx ON public.feed_items USING gin (search_tsv);


--
-- Name: feed_items_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX feed_items_status_idx ON public.feed_items USING btree (status);


--
-- Name: feed_items_title_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX feed_items_title_trgm_idx ON public.feed_items USING gin (title extensions.gin_trgm_ops);


--
-- Name: kb_techniques_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kb_techniques_id_idx ON public.kb_techniques USING btree (technique_id);


--
-- Name: feed_items trg_guard_future_item_date; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_guard_future_item_date BEFORE INSERT OR UPDATE OF published_at ON public.feed_items FOR EACH ROW EXECUTE FUNCTION public.guard_future_item_date();


--
-- Name: reports trg_guard_future_report_date; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_guard_future_report_date BEFORE INSERT OR UPDATE OF published_date ON public.reports FOR EACH ROW EXECUTE FUNCTION public.guard_future_report_date();


--
-- Name: board_items board_items_board_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_items
    ADD CONSTRAINT board_items_board_id_fkey FOREIGN KEY (board_id) REFERENCES public.boards(id) ON DELETE CASCADE;


--
-- Name: board_items board_items_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.board_items
    ADD CONSTRAINT board_items_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.feed_items(id) ON DELETE CASCADE;


--
-- Name: eval_labels eval_labels_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eval_labels
    ADD CONSTRAINT eval_labels_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.feed_items(id) ON DELETE CASCADE;


--
-- Name: expert_reviews expert_reviews_extraction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expert_reviews
    ADD CONSTRAINT expert_reviews_extraction_id_fkey FOREIGN KEY (extraction_id) REFERENCES public.extractions(id) ON DELETE CASCADE;


--
-- Name: expert_reviews expert_reviews_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.expert_reviews
    ADD CONSTRAINT expert_reviews_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.reports(id) ON DELETE CASCADE;


--
-- Name: extractions extractions_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.extractions
    ADD CONSTRAINT extractions_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.reports(id) ON DELETE CASCADE;


--
-- Name: feed_items feed_items_duplicate_of_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feed_items
    ADD CONSTRAINT feed_items_duplicate_of_fkey FOREIGN KEY (duplicate_of) REFERENCES public.feed_items(id) ON DELETE SET NULL;


--
-- Name: feed_items feed_items_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feed_items
    ADD CONSTRAINT feed_items_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.reports(id) ON DELETE SET NULL;


--
-- Name: feed_items feed_items_source_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feed_items
    ADD CONSTRAINT feed_items_source_id_fkey FOREIGN KEY (source_id) REFERENCES public.feed_sources(id) ON DELETE CASCADE;


--
-- Name: report_analyst_notes report_analyst_notes_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report_analyst_notes
    ADD CONSTRAINT report_analyst_notes_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.reports(id) ON DELETE CASCADE;


--
-- Name: triage_audits triage_audits_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.triage_audits
    ADD CONSTRAINT triage_audits_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.feed_items(id) ON DELETE CASCADE;


--
-- Name: user_roles user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: ai_feeds; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_feeds ENABLE ROW LEVEL SECURITY;

--
-- Name: app_meta; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_meta ENABLE ROW LEVEL SECURITY;

--
-- Name: arch_edges; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.arch_edges ENABLE ROW LEVEL SECURITY;

--
-- Name: baseline_threats; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.baseline_threats ENABLE ROW LEVEL SECURITY;

--
-- Name: board_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.board_items ENABLE ROW LEVEL SECURITY;

--
-- Name: boards; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.boards ENABLE ROW LEVEL SECURITY;

--
-- Name: components; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.components ENABLE ROW LEVEL SECURITY;

--
-- Name: cron_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cron_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: cve_cache; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cve_cache ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_feeds editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.ai_feeds FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: app_meta editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.app_meta FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: arch_edges editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.arch_edges FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: baseline_threats editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.baseline_threats FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: board_items editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.board_items FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: boards editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.boards FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: components editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.components FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: cve_cache editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.cve_cache FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: eval_snapshots editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.eval_snapshots FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: expert_reviews editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.expert_reviews FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: extractions editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.extractions FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: feed_ai_usage editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.feed_ai_usage FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: feed_briefs editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.feed_briefs FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: feed_items editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.feed_items FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: feed_runs editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.feed_runs FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: feed_sources editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.feed_sources FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: kb_crosswalk editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.kb_crosswalk FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: kb_sync editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.kb_sync FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: kb_techniques editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.kb_techniques FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: mute_filters editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.mute_filters FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: report_analyst_notes editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.report_analyst_notes FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: reports editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.reports FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: technique_equivalence editors delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete" ON public.technique_equivalence FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: triage_audits editors delete audits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete audits" ON public.triage_audits FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: eval_labels editors delete eval labels; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors delete eval labels" ON public.eval_labels FOR DELETE TO authenticated USING (public.can_edit(auth.uid()));


--
-- Name: ai_feeds editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.ai_feeds FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: app_meta editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.app_meta FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: arch_edges editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.arch_edges FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: baseline_threats editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.baseline_threats FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: board_items editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.board_items FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: boards editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.boards FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: components editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.components FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: cve_cache editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.cve_cache FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: eval_snapshots editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.eval_snapshots FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: expert_reviews editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.expert_reviews FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: extractions editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.extractions FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: feed_ai_usage editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.feed_ai_usage FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: feed_briefs editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.feed_briefs FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: feed_items editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.feed_items FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: feed_runs editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.feed_runs FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: feed_sources editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.feed_sources FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: kb_crosswalk editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.kb_crosswalk FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: kb_sync editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.kb_sync FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: kb_techniques editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.kb_techniques FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: mute_filters editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.mute_filters FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: report_analyst_notes editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.report_analyst_notes FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: reports editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.reports FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: technique_equivalence editors insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert" ON public.technique_equivalence FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: triage_audits editors insert audits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert audits" ON public.triage_audits FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: eval_labels editors insert eval labels; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors insert eval labels" ON public.eval_labels FOR INSERT TO authenticated WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: ai_feeds editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.ai_feeds FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: app_meta editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.app_meta FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: arch_edges editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.arch_edges FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: baseline_threats editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.baseline_threats FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: board_items editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.board_items FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: boards editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.boards FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: components editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.components FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: cve_cache editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.cve_cache FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: eval_snapshots editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.eval_snapshots FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: expert_reviews editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.expert_reviews FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: extractions editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.extractions FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: feed_ai_usage editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.feed_ai_usage FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: feed_briefs editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.feed_briefs FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: feed_items editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.feed_items FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: feed_runs editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.feed_runs FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: feed_sources editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.feed_sources FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: kb_crosswalk editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.kb_crosswalk FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: kb_sync editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.kb_sync FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: kb_techniques editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.kb_techniques FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: mute_filters editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.mute_filters FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: report_analyst_notes editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.report_analyst_notes FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: reports editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.reports FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: technique_equivalence editors update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update" ON public.technique_equivalence FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: triage_audits editors update audits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update audits" ON public.triage_audits FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: eval_labels editors update eval labels; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "editors update eval labels" ON public.eval_labels FOR UPDATE TO authenticated USING (public.can_edit(auth.uid())) WITH CHECK (public.can_edit(auth.uid()));


--
-- Name: eval_labels; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.eval_labels ENABLE ROW LEVEL SECURITY;

--
-- Name: eval_snapshots; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.eval_snapshots ENABLE ROW LEVEL SECURITY;

--
-- Name: expert_reviews; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.expert_reviews ENABLE ROW LEVEL SECURITY;

--
-- Name: extractions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.extractions ENABLE ROW LEVEL SECURITY;

--
-- Name: feed_ai_usage; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.feed_ai_usage ENABLE ROW LEVEL SECURITY;

--
-- Name: feed_briefs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.feed_briefs ENABLE ROW LEVEL SECURITY;

--
-- Name: feed_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.feed_items ENABLE ROW LEVEL SECURITY;

--
-- Name: feed_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.feed_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: feed_sources; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.feed_sources ENABLE ROW LEVEL SECURITY;

--
-- Name: kb_crosswalk; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kb_crosswalk ENABLE ROW LEVEL SECURITY;

--
-- Name: kb_sync; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kb_sync ENABLE ROW LEVEL SECURITY;

--
-- Name: kb_techniques; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.kb_techniques ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_feeds member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.ai_feeds FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: app_meta member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.app_meta FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: arch_edges member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.arch_edges FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: baseline_threats member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.baseline_threats FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: board_items member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.board_items FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: boards member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.boards FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: components member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.components FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: cve_cache member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.cve_cache FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: eval_snapshots member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.eval_snapshots FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: expert_reviews member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.expert_reviews FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: extractions member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.extractions FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: feed_ai_usage member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.feed_ai_usage FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: feed_briefs member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.feed_briefs FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: feed_items member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.feed_items FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: feed_runs member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.feed_runs FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: feed_sources member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.feed_sources FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: kb_crosswalk member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.kb_crosswalk FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: kb_sync member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.kb_sync FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: kb_techniques member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.kb_techniques FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: mute_filters member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.mute_filters FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: report_analyst_notes member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.report_analyst_notes FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: reports member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.reports FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: technique_equivalence member read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "member read" ON public.technique_equivalence FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: triage_audits members read audits; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "members read audits" ON public.triage_audits FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: eval_labels members read eval labels; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "members read eval labels" ON public.eval_labels FOR SELECT TO authenticated USING (public.is_member(auth.uid()));


--
-- Name: mute_filters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mute_filters ENABLE ROW LEVEL SECURITY;

--
-- Name: user_roles own roles readable; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "own roles readable" ON public.user_roles FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR public.has_role(auth.uid(), 'owner'::public.app_role)));


--
-- Name: report_analyst_notes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.report_analyst_notes ENABLE ROW LEVEL SECURITY;

--
-- Name: reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

--
-- Name: technique_equivalence; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.technique_equivalence ENABLE ROW LEVEL SECURITY;

--
-- Name: triage_audits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.triage_audits ENABLE ROW LEVEL SECURITY;

--
-- Name: user_invites; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_invites ENABLE ROW LEVEL SECURITY;

--
-- Name: user_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION can_edit(_user_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.can_edit(_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_edit(_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_edit(_user_id uuid) TO service_role;


--
-- Name: FUNCTION check_invitation_confirmation(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.check_invitation_confirmation() TO anon;
GRANT ALL ON FUNCTION public.check_invitation_confirmation() TO authenticated;
GRANT ALL ON FUNCTION public.check_invitation_confirmation() TO service_role;


--
-- Name: FUNCTION guard_future_item_date(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.guard_future_item_date() TO anon;
GRANT ALL ON FUNCTION public.guard_future_item_date() TO authenticated;
GRANT ALL ON FUNCTION public.guard_future_item_date() TO service_role;


--
-- Name: FUNCTION guard_future_report_date(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.guard_future_report_date() TO anon;
GRANT ALL ON FUNCTION public.guard_future_report_date() TO authenticated;
GRANT ALL ON FUNCTION public.guard_future_report_date() TO service_role;


--
-- Name: FUNCTION handle_new_user(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
GRANT ALL ON FUNCTION public.handle_new_user() TO service_role;


--
-- Name: FUNCTION has_role(_user_id uuid, _role public.app_role); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) TO authenticated;
GRANT ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) TO service_role;


--
-- Name: FUNCTION is_member(_user_id uuid); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.is_member(_user_id uuid) TO anon;
GRANT ALL ON FUNCTION public.is_member(_user_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.is_member(_user_id uuid) TO service_role;


--
-- Name: FUNCTION search_feed(q text, lim integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.search_feed(q text, lim integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.search_feed(q text, lim integer) TO authenticated;
GRANT ALL ON FUNCTION public.search_feed(q text, lim integer) TO service_role;


--
-- Name: FUNCTION search_feed_x(groups jsonb, excludes text[], lim integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.search_feed_x(groups jsonb, excludes text[], lim integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.search_feed_x(groups jsonb, excludes text[], lim integer) TO authenticated;
GRANT ALL ON FUNCTION public.search_feed_x(groups jsonb, excludes text[], lim integer) TO service_role;


--
-- Name: TABLE ai_feeds; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.ai_feeds TO anon;
GRANT ALL ON TABLE public.ai_feeds TO authenticated;
GRANT ALL ON TABLE public.ai_feeds TO service_role;


--
-- Name: TABLE app_meta; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.app_meta TO authenticated;
GRANT ALL ON TABLE public.app_meta TO service_role;


--
-- Name: TABLE arch_edges; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.arch_edges TO authenticated;
GRANT ALL ON TABLE public.arch_edges TO service_role;


--
-- Name: TABLE baseline_threats; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.baseline_threats TO authenticated;
GRANT ALL ON TABLE public.baseline_threats TO service_role;


--
-- Name: SEQUENCE baseline_threats_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.baseline_threats_id_seq TO anon;
GRANT ALL ON SEQUENCE public.baseline_threats_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.baseline_threats_id_seq TO service_role;


--
-- Name: TABLE board_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.board_items TO anon;
GRANT ALL ON TABLE public.board_items TO authenticated;
GRANT ALL ON TABLE public.board_items TO service_role;


--
-- Name: TABLE boards; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.boards TO anon;
GRANT ALL ON TABLE public.boards TO authenticated;
GRANT ALL ON TABLE public.boards TO service_role;


--
-- Name: TABLE components; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.components TO authenticated;
GRANT ALL ON TABLE public.components TO service_role;


--
-- Name: TABLE cron_tokens; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cron_tokens TO service_role;


--
-- Name: TABLE cve_cache; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cve_cache TO authenticated;
GRANT ALL ON TABLE public.cve_cache TO service_role;


--
-- Name: TABLE eval_labels; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.eval_labels TO anon;
GRANT ALL ON TABLE public.eval_labels TO authenticated;
GRANT ALL ON TABLE public.eval_labels TO service_role;


--
-- Name: TABLE eval_snapshots; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.eval_snapshots TO authenticated;
GRANT ALL ON TABLE public.eval_snapshots TO service_role;


--
-- Name: TABLE expert_reviews; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.expert_reviews TO authenticated;
GRANT ALL ON TABLE public.expert_reviews TO service_role;


--
-- Name: TABLE extractions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.extractions TO authenticated;
GRANT ALL ON TABLE public.extractions TO service_role;


--
-- Name: TABLE feed_ai_usage; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.feed_ai_usage TO authenticated;
GRANT ALL ON TABLE public.feed_ai_usage TO service_role;


--
-- Name: TABLE feed_briefs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.feed_briefs TO anon;
GRANT ALL ON TABLE public.feed_briefs TO authenticated;
GRANT ALL ON TABLE public.feed_briefs TO service_role;


--
-- Name: TABLE feed_items; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.feed_items TO authenticated;
GRANT ALL ON TABLE public.feed_items TO service_role;


--
-- Name: TABLE feed_runs; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.feed_runs TO authenticated;
GRANT ALL ON TABLE public.feed_runs TO service_role;


--
-- Name: TABLE feed_sources; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.feed_sources TO authenticated;
GRANT ALL ON TABLE public.feed_sources TO service_role;


--
-- Name: TABLE kb_crosswalk; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.kb_crosswalk TO authenticated;
GRANT ALL ON TABLE public.kb_crosswalk TO service_role;


--
-- Name: TABLE kb_sync; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.kb_sync TO authenticated;
GRANT ALL ON TABLE public.kb_sync TO service_role;


--
-- Name: TABLE kb_techniques; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.kb_techniques TO authenticated;
GRANT ALL ON TABLE public.kb_techniques TO service_role;


--
-- Name: TABLE mute_filters; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.mute_filters TO anon;
GRANT ALL ON TABLE public.mute_filters TO authenticated;
GRANT ALL ON TABLE public.mute_filters TO service_role;


--
-- Name: TABLE report_analyst_notes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.report_analyst_notes TO authenticated;
GRANT ALL ON TABLE public.report_analyst_notes TO service_role;


--
-- Name: TABLE reports; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.reports TO authenticated;
GRANT ALL ON TABLE public.reports TO service_role;


--
-- Name: TABLE technique_equivalence; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.technique_equivalence TO authenticated;
GRANT ALL ON TABLE public.technique_equivalence TO service_role;


--
-- Name: TABLE triage_audits; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.triage_audits TO anon;
GRANT ALL ON TABLE public.triage_audits TO authenticated;
GRANT ALL ON TABLE public.triage_audits TO service_role;


--
-- Name: TABLE user_invites; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_invites TO service_role;


--
-- Name: TABLE user_roles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.user_roles TO authenticated;
GRANT ALL ON TABLE public.user_roles TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--



--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--



--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--



--
-- PostgreSQL database dump complete
--

-- e98Nw6WPQ9v2JeQgA4AcJFmGTDQ6TA6TRB6y0ZTBFrDcuk03FrDStVaEiAa2N9d

