export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      historical_incidents: {
        Row: {
          archive: string
          source_id: string
          event_year: number
          sector: string
          incident_type: string
          country: string
          narrative: string
          component_ids: string[]
          evidence: string
          review_version: string
          source_sha256: string
          imported_at: string
        }
        Insert: Omit<Database["public"]["Tables"]["historical_incidents"]["Row"], "imported_at">
        Update: never
        Relationships: []
      }
      ai_feeds: {
        Row: {
          alert: Json
          created_at: string
          created_by: string | null
          definition: Json
          icon: string
          id: string
          name: string
        }
        Insert: {
          alert?: Json
          created_at?: string
          created_by?: string | null
          definition?: Json
          icon?: string
          id?: string
          name: string
        }
        Update: {
          alert?: Json
          created_at?: string
          created_by?: string | null
          definition?: Json
          icon?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      app_meta: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      arch_edges: {
        Row: {
          from_id: string
          notes: string
          relation: string
          to_id: string
        }
        Insert: {
          from_id: string
          notes?: string
          relation?: string
          to_id: string
        }
        Update: {
          from_id?: string
          notes?: string
          relation?: string
          to_id?: string
        }
        Relationships: []
      }
      baseline_versions: {
        Row: { content_sha256: string | null; created_at: string; created_by: string | null; file_name: string | null; frozen: boolean; id: string; label: string; records: number; rows: number; source: string | null }
        Insert: { content_sha256?: string | null; created_at?: string; created_by?: string | null; file_name?: string | null; frozen?: boolean; id?: string; label: string; records?: number; rows?: number; source?: string | null }
        Update: { content_sha256?: string | null; created_at?: string; created_by?: string | null; file_name?: string | null; frozen?: boolean; id?: string; label?: string; records?: number; rows?: number; source?: string | null }
        Relationships: []
      }
      kb_sync_history: {
        Row: { content_sha256: string | null; framework: string; id: number; kb_version: string; pinned: boolean; source_url: string; synced_at: string; technique_count: number }
        Insert: { content_sha256?: string | null; framework: string; id?: number; kb_version: string; pinned?: boolean; source_url: string; synced_at?: string; technique_count: number }
        Update: { content_sha256?: string | null; framework?: string; id?: number; kb_version?: string; pinned?: boolean; source_url?: string; synced_at?: string; technique_count?: number }
        Relationships: []
      }
      baseline_threats: {
        Row: {
          added_from_report_id: string | null
          baseline_version_id: string | null
          origin: string
          component_id: string
          consequence: string
          framework: string
          id: number
          max_residual_risk: number | null
          records: number
          threat_id: string
        }
        Insert: {
          added_from_report_id?: string | null
          baseline_version_id?: string | null
          origin?: string
          component_id: string
          consequence?: string
          framework: string
          id?: number
          max_residual_risk?: number | null
          records?: number
          threat_id: string
        }
        Update: {
          added_from_report_id?: string | null
          baseline_version_id?: string | null
          origin?: string
          component_id?: string
          consequence?: string
          framework?: string
          id?: number
          max_residual_risk?: number | null
          records?: number
          threat_id?: string
        }
        Relationships: []
      }
      board_items: {
        Row: {
          added_at: string
          board_id: string
          item_id: string
          note: string
        }
        Insert: {
          added_at?: string
          board_id: string
          item_id: string
          note?: string
        }
        Update: {
          added_at?: string
          board_id?: string
          item_id?: string
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: "board_items_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "board_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "feed_items"
            referencedColumns: ["id"]
          },
        ]
      }
      boards: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      components: {
        Row: {
          baseline_mitigations: string[]
          baseline_risk_ids: string[]
          baseline_risk_record_count: number
          category: string
          component_class: Json
          created_at: string
          description: string
          downstream: string[]
          id: string
          keywords: string[]
          layer: string
          name: string
          risk_summary: Json
          short_name: string
          sort_order: number
          tech_profile: Json
          threatspider_class: Json
          threatspider_risk_ids: string[]
          threatspider_risk_record_count: number
          upstream: string[]
        }
        Insert: {
          baseline_mitigations?: string[]
          baseline_risk_ids?: string[]
          baseline_risk_record_count?: number
          category?: string
          component_class?: Json
          created_at?: string
          description?: string
          downstream?: string[]
          id: string
          keywords?: string[]
          layer?: string
          name: string
          risk_summary?: Json
          short_name?: string
          sort_order?: number
          tech_profile?: Json
          threatspider_class?: Json
          threatspider_risk_ids?: string[]
          threatspider_risk_record_count?: number
          upstream?: string[]
        }
        Update: {
          baseline_mitigations?: string[]
          baseline_risk_ids?: string[]
          baseline_risk_record_count?: number
          category?: string
          component_class?: Json
          created_at?: string
          description?: string
          downstream?: string[]
          id?: string
          keywords?: string[]
          layer?: string
          name?: string
          risk_summary?: Json
          short_name?: string
          sort_order?: number
          tech_profile?: Json
          threatspider_class?: Json
          threatspider_risk_ids?: string[]
          threatspider_risk_record_count?: number
          upstream?: string[]
        }
        Relationships: []
      }
      cron_tokens: {
        Row: {
          name: string
          token: string
        }
        Insert: {
          name: string
          token: string
        }
        Update: {
          name?: string
          token?: string
        }
        Relationships: []
      }
      cve_cache: {
        Row: {
          checked_at: string
          cve_id: string
          cvss: number | null
          cvss_version: string | null
          description: string | null
          facts_checked_at: string | null
          kev: boolean | null
          published: string | null
          status: string
        }
        Insert: {
          checked_at?: string
          cve_id: string
          cvss?: number | null
          cvss_version?: string | null
          description?: string | null
          facts_checked_at?: string | null
          kev?: boolean | null
          published?: string | null
          status: string
        }
        Update: {
          checked_at?: string
          cve_id?: string
          cvss?: number | null
          cvss_version?: string | null
          description?: string | null
          facts_checked_at?: string | null
          kev?: boolean | null
          published?: string | null
          status?: string
        }
        Relationships: []
      }
      eval_labels: {
        Row: {
          components: string[]
          item_id: string
          labeled_at: string
          labeled_by: string | null
          note: string | null
          relevant: boolean
          techniques: string[]
        }
        Insert: {
          components?: string[]
          item_id: string
          labeled_at?: string
          labeled_by?: string | null
          note?: string | null
          relevant: boolean
          techniques?: string[]
        }
        Update: {
          components?: string[]
          item_id?: string
          labeled_at?: string
          labeled_by?: string | null
          note?: string | null
          relevant?: boolean
          techniques?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "eval_labels_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: true
            referencedRelation: "feed_items"
            referencedColumns: ["id"]
          },
        ]
      }
      eval_snapshots: {
        Row: {
          created_at: string
          id: string
          item_count: number
          label: string
          payload: Json
          version: number
        }
        Insert: {
          created_at?: string
          id?: string
          item_count?: number
          label?: string
          payload: Json
          version: number
        }
        Update: {
          created_at?: string
          id?: string
          item_count?: number
          label?: string
          payload?: Json
          version?: number
        }
        Relationships: []
      }
      expert_reviews: {
        Row: {
          carried_from_review_id: string | null
          corrected_component_id: string | null
          created_at: string
          decision: string
          extraction_id: string
          id: string
          mapping_key: string
          mapping_type: string
          notes: string | null
          report_id: string
          reviewer: string | null
          updated_at: string
        }
        Insert: {
          carried_from_review_id?: string | null
          corrected_component_id?: string | null
          created_at?: string
          decision: string
          extraction_id: string
          id?: string
          mapping_key: string
          mapping_type: string
          notes?: string | null
          report_id: string
          reviewer?: string | null
          updated_at?: string
        }
        Update: {
          carried_from_review_id?: string | null
          corrected_component_id?: string | null
          created_at?: string
          decision?: string
          extraction_id?: string
          id?: string
          mapping_key?: string
          mapping_type?: string
          notes?: string | null
          report_id?: string
          reviewer?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expert_reviews_extraction_id_fkey"
            columns: ["extraction_id"]
            isOneToOne: false
            referencedRelation: "extractions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expert_reviews_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
        ]
      }
      extractions: {
        Row: {
          kb_versions: Json | null
          provenance: Json | null
          superseded_at: string | null
          version: number
          app_version: string | null
          created_at: string
          id: string
          model: string
          propagation: Json
          raw: Json
          report_id: string
          updated_at: string
          validated: Json
        }
        Insert: {
          kb_versions?: Json | null
          provenance?: Json | null
          superseded_at?: string | null
          version?: number
          app_version?: string | null
          created_at?: string
          id?: string
          model?: string
          propagation?: Json
          raw: Json
          report_id: string
          updated_at?: string
          validated: Json
        }
        Update: {
          kb_versions?: Json | null
          provenance?: Json | null
          superseded_at?: string | null
          version?: number
          app_version?: string | null
          created_at?: string
          id?: string
          model?: string
          propagation?: Json
          raw?: Json
          report_id?: string
          updated_at?: string
          validated?: Json
        }
        Relationships: [
          {
            foreignKeyName: "extractions_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_ai_usage: {
        Row: {
          day: string
          extractions: number
          triage_calls: number
          triaged_items: number
        }
        Insert: {
          day: string
          extractions?: number
          triage_calls?: number
          triaged_items?: number
        }
        Update: {
          day?: string
          extractions?: number
          triage_calls?: number
          triaged_items?: number
        }
        Relationships: []
      }
      item_scenarios: {
        Row: { app_version: string | null; content: Json; created_at: string; created_by: string | null; item_id: string; kind: string; model: string; prompt_version: string }
        Insert: { app_version?: string | null; content: Json; created_at?: string; created_by?: string | null; item_id: string; kind: string; model: string; prompt_version: string }
        Update: { app_version?: string | null; content?: Json; created_at?: string; created_by?: string | null; item_id?: string; kind?: string; model?: string; prompt_version?: string }
        Relationships: []
      }
      feed_briefs: {
        Row: {
          content: Json
          created_at: string
          feed_key: string
          feed_label: string
          id: string
          item_ids: string[]
          model: string
          range_days: number
        }
        Insert: {
          content: Json
          created_at?: string
          feed_key: string
          feed_label?: string
          id?: string
          item_ids?: string[]
          model?: string
          range_days?: number
        }
        Update: {
          content?: Json
          created_at?: string
          feed_key?: string
          feed_label?: string
          id?: string
          item_ids?: string[]
          model?: string
          range_days?: number
        }
        Relationships: []
      }
      feed_items: {
        Row: {
          triage_prompt_sha256: string | null
          lang: string | null
          summary_en: string | null
          title_en: string | null
          ai_summary: string | null
          image_checked_at: string | null
          image_url: string | null
          also_reported_by: Json
          app_version: string | null
          attempts: number
          content: string
          date_flag: string | null
          duplicate_of: string | null
          error: string | null
          extraction_model: string | null
          feedback_at: string | null
          fetched_at: string
          id: string
          integrated_at: string | null
          integrated_trigger: string | null
          is_read: boolean
          keyword_score: number | null
          matched_terms: string[]
          prefilter_audit: boolean
          processed_at: string | null
          processing_ms: number | null
          processing_started_at: string | null
          prompt_version: string | null
          published_at: string | null
          relevance: number | null
          relevance_reason: string | null
          report_id: string | null
          search_tsv: unknown
          source_id: string
          starred: boolean
          status: string
          summary: string
          title: string
          triage_criterion: string | null
          triage_model: string | null
          triaged_at: string | null
          url: string
          url_hash: string
          user_feedback: string | null
        }
        Insert: {
          triage_prompt_sha256?: string | null
          lang?: string | null
          summary_en?: string | null
          title_en?: string | null
          ai_summary?: string | null
          image_checked_at?: string | null
          image_url?: string | null
          also_reported_by?: Json
          app_version?: string | null
          attempts?: number
          content?: string
          date_flag?: string | null
          duplicate_of?: string | null
          error?: string | null
          extraction_model?: string | null
          feedback_at?: string | null
          fetched_at?: string
          id?: string
          integrated_at?: string | null
          integrated_trigger?: string | null
          is_read?: boolean
          keyword_score?: number | null
          matched_terms?: string[]
          prefilter_audit?: boolean
          processed_at?: string | null
          processing_ms?: number | null
          processing_started_at?: string | null
          prompt_version?: string | null
          published_at?: string | null
          relevance?: number | null
          relevance_reason?: string | null
          report_id?: string | null
          search_tsv?: unknown
          source_id: string
          starred?: boolean
          status?: string
          summary?: string
          title: string
          triage_criterion?: string | null
          triage_model?: string | null
          triaged_at?: string | null
          url: string
          url_hash: string
          user_feedback?: string | null
        }
        Update: {
          triage_prompt_sha256?: string | null
          lang?: string | null
          summary_en?: string | null
          title_en?: string | null
          ai_summary?: string | null
          image_checked_at?: string | null
          image_url?: string | null
          also_reported_by?: Json
          app_version?: string | null
          attempts?: number
          content?: string
          date_flag?: string | null
          duplicate_of?: string | null
          error?: string | null
          extraction_model?: string | null
          feedback_at?: string | null
          fetched_at?: string
          id?: string
          integrated_at?: string | null
          integrated_trigger?: string | null
          is_read?: boolean
          keyword_score?: number | null
          matched_terms?: string[]
          prefilter_audit?: boolean
          processed_at?: string | null
          processing_ms?: number | null
          processing_started_at?: string | null
          prompt_version?: string | null
          published_at?: string | null
          relevance?: number | null
          relevance_reason?: string | null
          report_id?: string | null
          search_tsv?: unknown
          source_id?: string
          starred?: boolean
          status?: string
          summary?: string
          title?: string
          triage_criterion?: string | null
          triage_model?: string | null
          triaged_at?: string | null
          url?: string
          url_hash?: string
          user_feedback?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feed_items_duplicate_of_fkey"
            columns: ["duplicate_of"]
            isOneToOne: false
            referencedRelation: "feed_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_items_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_items_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "feed_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_runs: {
        Row: {
          finished_at: string | null
          id: string
          started_at: string
          summary: Json
          trigger: string
        }
        Insert: {
          finished_at?: string | null
          id?: string
          started_at?: string
          summary?: Json
          trigger: string
        }
        Update: {
          finished_at?: string | null
          id?: string
          started_at?: string
          summary?: Json
          trigger?: string
        }
        Relationships: []
      }
      feed_sources: {
        Row: {
          category: string
          content_policy: string
          created_at: string
          enabled: boolean
          fallback_url: string | null
          id: string
          is_seed: boolean
          item_count: number
          kind: string
          last_error: string | null
          last_fetch_at: string | null
          last_item_count: number
          last_status: string
          monitoring_started_at: string
          name: string
          schedule_hours: number
          url: string
        }
        Insert: {
          category?: string
          content_policy?: string
          created_at?: string
          enabled?: boolean
          fallback_url?: string | null
          id?: string
          is_seed?: boolean
          item_count?: number
          kind: string
          last_error?: string | null
          last_fetch_at?: string | null
          last_item_count?: number
          last_status?: string
          monitoring_started_at?: string
          name: string
          schedule_hours?: number
          url: string
        }
        Update: {
          category?: string
          content_policy?: string
          created_at?: string
          enabled?: boolean
          fallback_url?: string | null
          id?: string
          is_seed?: boolean
          item_count?: number
          kind?: string
          last_error?: string | null
          last_fetch_at?: string | null
          last_item_count?: number
          last_status?: string
          monitoring_started_at?: string
          name?: string
          schedule_hours?: number
          url?: string
        }
        Relationships: []
      }
      kb_crosswalk: {
        Row: {
          framework: string
          new_id: string
          new_name: string
          old_id: string
          old_name: string
          relation: string
          synced_at: string
        }
        Insert: {
          framework: string
          new_id?: string
          new_name?: string
          old_id: string
          old_name?: string
          relation: string
          synced_at?: string
        }
        Update: {
          framework?: string
          new_id?: string
          new_name?: string
          old_id?: string
          old_name?: string
          relation?: string
          synced_at?: string
        }
        Relationships: []
      }
      kb_sync: {
        Row: {
          content_sha256: string | null
          framework: string
          kb_version: string
          source_url: string
          synced_at: string
          technique_count: number
        }
        Insert: {
          content_sha256?: string | null
          framework: string
          kb_version?: string
          source_url?: string
          synced_at?: string
          technique_count?: number
        }
        Update: {
          content_sha256?: string | null
          framework?: string
          kb_version?: string
          source_url?: string
          synced_at?: string
          technique_count?: number
        }
        Relationships: []
      }
      kb_techniques: {
        Row: {
          deprecated: boolean
          description_short: string
          framework: string
          is_subtechnique: boolean
          kb_version: string
          name: string
          replaced_by: string | null
          synced_at: string
          tactics: string[]
          technique_id: string
        }
        Insert: {
          deprecated?: boolean
          description_short?: string
          framework: string
          is_subtechnique?: boolean
          kb_version?: string
          name: string
          replaced_by?: string | null
          synced_at?: string
          tactics?: string[]
          technique_id: string
        }
        Update: {
          deprecated?: boolean
          description_short?: string
          framework?: string
          is_subtechnique?: boolean
          kb_version?: string
          name?: string
          replaced_by?: string | null
          synced_at?: string
          tactics?: string[]
          technique_id?: string
        }
        Relationships: []
      }
      mute_filters: {
        Row: {
          created_at: string
          feed_key: string | null
          id: string
          kind: string
          value: string
        }
        Insert: {
          created_at?: string
          feed_key?: string | null
          id?: string
          kind: string
          value: string
        }
        Update: {
          created_at?: string
          feed_key?: string | null
          id?: string
          kind?: string
          value?: string
        }
        Relationships: []
      }
      report_analyst_notes: {
        Row: {
          analyst_expectation: string
          report_id: string
        }
        Insert: {
          analyst_expectation: string
          report_id: string
        }
        Update: {
          analyst_expectation?: string
          report_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_analyst_notes_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: true
            referencedRelation: "reports"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          content: string
          created_at: string
          date_flag: string | null
          id: string
          is_synthetic: boolean
          published_date: string | null
          source: string
          title: string
          url: string | null
        }
        Insert: {
          content: string
          created_at?: string
          date_flag?: string | null
          id?: string
          is_synthetic?: boolean
          published_date?: string | null
          source?: string
          title: string
          url?: string | null
        }
        Update: {
          content?: string
          created_at?: string
          date_flag?: string | null
          id?: string
          is_synthetic?: boolean
          published_date?: string | null
          source?: string
          title?: string
          url?: string | null
        }
        Relationships: []
      }
      technique_equivalence: {
        Row: {
          created_at: string
          enterprise_id: string
          ics_id: string
          notes: string
          relation: string
          source: string
        }
        Insert: {
          created_at?: string
          enterprise_id: string
          ics_id: string
          notes?: string
          relation?: string
          source?: string
        }
        Update: {
          created_at?: string
          enterprise_id?: string
          ics_id?: string
          notes?: string
          relation?: string
          source?: string
        }
        Relationships: []
      }
      threatspider_known_threats: {
        Row: {
          component_id: string
          consequence: string
          framework: string
          id: number
          max_residual_risk: number | null
          records: number
          threat_id: string
        }
        Insert: {
          component_id: string
          consequence?: string
          framework: string
          id?: never
          max_residual_risk?: number | null
          records?: number
          threat_id: string
        }
        Update: {
          component_id?: string
          consequence?: string
          framework?: string
          id?: never
          max_residual_risk?: number | null
          records?: number
          threat_id?: string
        }
        Relationships: []
      }
      triage_audits: {
        Row: {
          audited_at: string
          audited_by: string | null
          item_id: string
          stage: string
          triage_reason: string | null
          triage_score: number | null
          verdict: string
        }
        Insert: {
          audited_at?: string
          audited_by?: string | null
          item_id: string
          stage?: string
          triage_reason?: string | null
          triage_score?: number | null
          verdict: string
        }
        Update: {
          audited_at?: string
          audited_by?: string | null
          item_id?: string
          stage?: string
          triage_reason?: string | null
          triage_score?: number | null
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "triage_audits_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: true
            referencedRelation: "feed_items"
            referencedColumns: ["id"]
          },
        ]
      }
      user_invites: {
        Row: {
          accepted_user_id: string | null
          email: string
          expires_at: string
          invited_at: string
          revoked_at: string | null
          role: Database["public"]["Enums"]["app_role"]
        }
        Insert: {
          accepted_user_id?: string | null
          email: string
          expires_at?: string
          invited_at?: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          accepted_user_id?: string | null
          email?: string
          expires_at?: string
          invited_at?: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      maribly_view_gate: { Args: { account_id:string; scope_name:string }; Returns:boolean }
      maribly_member_action: {
        Args: { account_id: string; operation: string; page_no?: number; topic?: string; message?: string; entry_id?: number; story_id?: string }
        Returns: Json
      }
      can_edit: { Args: { _user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_member: { Args: { _user_id: string }; Returns: boolean }
      search_feed: {
        Args: { lim?: number; q: string }
        Returns: {
          item_id: string
          rank: number
          snippet: string
        }[]
      }
      search_feed_x: {
        Args: { excludes?: string[]; groups: Json; lim?: number }
        Returns: {
          item_id: string
          matched: string[]
          rank: number
          snippet: string
        }[]
      }
    }
    Enums: {
      app_role: "owner" | "editor" | "viewer"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["owner", "editor", "viewer"],
    },
  },
} as const
