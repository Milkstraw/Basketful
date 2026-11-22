export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      account_approvals: {
        Row: {
          approved_at: string | null;
          created_at: string;
          email: string | null;
          user_id: string;
        };
        Insert: {
          approved_at?: string | null;
          created_at?: string;
          email?: string | null;
          user_id: string;
        };
        Update: {
          approved_at?: string | null;
          created_at?: string;
          email?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      admin_audit_log: {
        Row: {
          action: string;
          actor_user_id: string;
          created_at: string;
          detail: Json;
          id: string;
          target_household_id: string | null;
          target_user_id: string | null;
        };
        Insert: {
          action: string;
          actor_user_id: string;
          created_at?: string;
          detail?: Json;
          id?: string;
          target_household_id?: string | null;
          target_user_id?: string | null;
        };
        Update: {
          action?: string;
          actor_user_id?: string;
          created_at?: string;
          detail?: Json;
          id?: string;
          target_household_id?: string | null;
          target_user_id?: string | null;
        };
        Relationships: [];
      };
      household_imports: {
        Row: {
          count: number;
          household_id: string;
          month: string;
        };
        Insert: {
          count?: number;
          household_id: string;
          month: string;
        };
        Update: {
          count?: number;
          household_id?: string;
          month?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'household_imports_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      household_members: {
        Row: {
          created_at: string;
          household_id: string;
          id: string;
          role: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          household_id: string;
          id?: string;
          role: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          household_id?: string;
          id?: string;
          role?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'household_members_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      households: {
        Row: {
          created_at: string;
          default_servings: number;
          id: string;
          name: string;
          plan: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          default_servings?: number;
          id?: string;
          name: string;
          plan?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          default_servings?: number;
          id?: string;
          name?: string;
          plan?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      ingredient_catalog: {
        Row: {
          aliases: string[];
          canonical_name: string;
          category: string;
          created_at: string;
          household_id: string;
          id: string;
          is_liquid: boolean;
          is_staple: boolean;
          purchase_size: number | null;
          purchase_unit: string | null;
          store_id: string | null;
          updated_at: string;
        };
        Insert: {
          aliases?: string[];
          canonical_name: string;
          category?: string;
          created_at?: string;
          household_id: string;
          id?: string;
          is_liquid?: boolean;
          is_staple?: boolean;
          purchase_size?: number | null;
          purchase_unit?: string | null;
          store_id?: string | null;
          updated_at?: string;
        };
        Update: {
          aliases?: string[];
          canonical_name?: string;
          category?: string;
          created_at?: string;
          household_id?: string;
          id?: string;
          is_liquid?: boolean;
          is_staple?: boolean;
          purchase_size?: number | null;
          purchase_unit?: string | null;
          store_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ingredient_catalog_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ingredient_catalog_store_id_fkey';
            columns: ['store_id'];
            isOneToOne: false;
            referencedRelation: 'stores';
            referencedColumns: ['id'];
          },
        ];
      };
      list_events: {
        Row: {
          actor: string | null;
          created_at: string;
          id: string;
          kind: string;
          notified_at: string | null;
          plan_id: string;
        };
        Insert: {
          actor?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          notified_at?: string | null;
          plan_id: string;
        };
        Update: {
          actor?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          notified_at?: string | null;
          plan_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'list_events_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'plans';
            referencedColumns: ['id'];
          },
        ];
      };
      plan_days: {
        Row: {
          created_at: string;
          day: number;
          has_meal: boolean;
          note: string | null;
          plan_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          day: number;
          has_meal?: boolean;
          note?: string | null;
          plan_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          day?: number;
          has_meal?: boolean;
          note?: string | null;
          plan_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'plan_days_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'plans';
            referencedColumns: ['id'];
          },
        ];
      };
      plan_items: {
        Row: {
          added_by: string | null;
          category: string;
          created_at: string;
          id: string;
          is_checked: boolean;
          is_liquid: boolean;
          is_manual: boolean;
          is_optional: boolean;
          is_skipped: boolean;
          is_staple: boolean;
          name: string;
          notified_at: string | null;
          plan_id: string;
          position: number;
          purchase_display: string | null;
          quantity: number | null;
          quantity_display: string | null;
          sources: Json;
          store_id: string | null;
          unit: string | null;
          updated_at: string;
        };
        Insert: {
          added_by?: string | null;
          category?: string;
          created_at?: string;
          id?: string;
          is_checked?: boolean;
          is_liquid?: boolean;
          is_manual?: boolean;
          is_optional?: boolean;
          is_skipped?: boolean;
          is_staple?: boolean;
          name: string;
          notified_at?: string | null;
          plan_id: string;
          position?: number;
          purchase_display?: string | null;
          quantity?: number | null;
          quantity_display?: string | null;
          sources?: Json;
          store_id?: string | null;
          unit?: string | null;
          updated_at?: string;
        };
        Update: {
          added_by?: string | null;
          category?: string;
          created_at?: string;
          id?: string;
          is_checked?: boolean;
          is_liquid?: boolean;
          is_manual?: boolean;
          is_optional?: boolean;
          is_skipped?: boolean;
          is_staple?: boolean;
          name?: string;
          notified_at?: string | null;
          plan_id?: string;
          position?: number;
          purchase_display?: string | null;
          quantity?: number | null;
          quantity_display?: string | null;
          sources?: Json;
          store_id?: string | null;
          unit?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'plan_items_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'plans';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'plan_items_store_id_fkey';
            columns: ['store_id'];
            isOneToOne: false;
            referencedRelation: 'stores';
            referencedColumns: ['id'];
          },
        ];
      };
      plan_recipes: {
        Row: {
          created_at: string;
          day: number | null;
          id: string;
          ingredients_bought: boolean;
          plan_id: string;
          position: number;
          recipe_id: string;
          servings_multiplier: number;
          updated_at: string;
          version_id: string | null;
        };
        Insert: {
          created_at?: string;
          day?: number | null;
          id?: string;
          ingredients_bought?: boolean;
          plan_id: string;
          position?: number;
          recipe_id: string;
          servings_multiplier?: number;
          updated_at?: string;
          version_id?: string | null;
        };
        Update: {
          created_at?: string;
          day?: number | null;
          id?: string;
          ingredients_bought?: boolean;
          plan_id?: string;
          position?: number;
          recipe_id?: string;
          servings_multiplier?: number;
          updated_at?: string;
          version_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'plan_recipes_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'plans';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'plan_recipes_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'plan_recipes_version_id_fkey';
            columns: ['version_id'];
            isOneToOne: false;
            referencedRelation: 'recipe_versions';
            referencedColumns: ['id'];
          },
        ];
      };
      plans: {
        Row: {
          cooked_at: string | null;
          created_at: string;
          generated_at: string | null;
          household_id: string;
          id: string;
          notes: string | null;
          status: string;
          updated_at: string;
          week_start: string;
        };
        Insert: {
          cooked_at?: string | null;
          created_at?: string;
          generated_at?: string | null;
          household_id: string;
          id?: string;
          notes?: string | null;
          status?: string;
          updated_at?: string;
          week_start: string;
        };
        Update: {
          cooked_at?: string | null;
          created_at?: string;
          generated_at?: string | null;
          household_id?: string;
          id?: string;
          notes?: string | null;
          status?: string;
          updated_at?: string;
          week_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'plans_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      platform_admins: {
        Row: {
          created_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          display_name: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          display_name?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          endpoint: string;
          id: string;
          last_seen_at: string;
          p256dh: string;
          user_id: string;
        };
        Insert: {
          auth: string;
          created_at?: string;
          endpoint: string;
          id?: string;
          last_seen_at?: string;
          p256dh: string;
          user_id: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          endpoint?: string;
          id?: string;
          last_seen_at?: string;
          p256dh?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      recipe_ingredients: {
        Row: {
          created_at: string;
          id: string;
          is_optional: boolean;
          name: string;
          position: number;
          prep_note: string | null;
          quantity: number | null;
          quantity_max: number | null;
          raw_text: string;
          section: string | null;
          unit: string | null;
          updated_at: string;
          version_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_optional?: boolean;
          name: string;
          position: number;
          prep_note?: string | null;
          quantity?: number | null;
          quantity_max?: number | null;
          raw_text: string;
          section?: string | null;
          unit?: string | null;
          updated_at?: string;
          version_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_optional?: boolean;
          name?: string;
          position?: number;
          prep_note?: string | null;
          quantity?: number | null;
          quantity_max?: number | null;
          raw_text?: string;
          section?: string | null;
          unit?: string | null;
          updated_at?: string;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'recipe_ingredients_version_id_fkey';
            columns: ['version_id'];
            isOneToOne: false;
            referencedRelation: 'recipe_versions';
            referencedColumns: ['id'];
          },
        ];
      };
      recipe_tags: {
        Row: {
          created_at: string;
          is_suppressed: boolean;
          recipe_id: string;
          source: string;
          tag_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          is_suppressed?: boolean;
          recipe_id: string;
          source: string;
          tag_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          is_suppressed?: boolean;
          recipe_id?: string;
          source?: string;
          tag_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'recipe_tags_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'recipe_tags_tag_id_fkey';
            columns: ['tag_id'];
            isOneToOne: false;
            referencedRelation: 'tags';
            referencedColumns: ['id'];
          },
        ];
      };
      recipe_versions: {
        Row: {
          based_on_version_id: string | null;
          cook_minutes: number | null;
          created_at: string;
          created_by: string | null;
          id: string;
          instructions: Json;
          is_locked: boolean;
          kind: string;
          notes: string | null;
          prep_minutes: number | null;
          recipe_id: string;
          scope: string;
          scope_user_id: string | null;
          servings: number | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          based_on_version_id?: string | null;
          cook_minutes?: number | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          instructions?: Json;
          is_locked?: boolean;
          kind: string;
          notes?: string | null;
          prep_minutes?: number | null;
          recipe_id: string;
          scope?: string;
          scope_user_id?: string | null;
          servings?: number | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          based_on_version_id?: string | null;
          cook_minutes?: number | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          instructions?: Json;
          is_locked?: boolean;
          kind?: string;
          notes?: string | null;
          prep_minutes?: number | null;
          recipe_id?: string;
          scope?: string;
          scope_user_id?: string | null;
          servings?: number | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'recipe_versions_based_on_version_id_fkey';
            columns: ['based_on_version_id'];
            isOneToOne: false;
            referencedRelation: 'recipe_versions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'recipe_versions_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id'];
          },
        ];
      };
      recipe_view_prefs: {
        Row: {
          created_at: string;
          recipe_id: string;
          updated_at: string;
          user_id: string;
          version_id: string;
        };
        Insert: {
          created_at?: string;
          recipe_id: string;
          updated_at?: string;
          user_id: string;
          version_id: string;
        };
        Update: {
          created_at?: string;
          recipe_id?: string;
          updated_at?: string;
          user_id?: string;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'recipe_view_prefs_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'recipe_view_prefs_version_id_fkey';
            columns: ['version_id'];
            isOneToOne: false;
            referencedRelation: 'recipe_versions';
            referencedColumns: ['id'];
          },
        ];
      };
      recipes: {
        Row: {
          cooked_count: number;
          created_at: string;
          created_by: string | null;
          household_id: string | null;
          id: string;
          image_path: string | null;
          image_source_url: string | null;
          import_snapshot: Json | null;
          imported_at: string | null;
          is_archived: boolean;
          is_curated: boolean;
          is_favorite: boolean;
          last_cooked_at: string | null;
          promoted_from_recipe_id: string | null;
          rating: string | null;
          search_text: unknown;
          source_domain: string | null;
          source_url: string | null;
          source_url_normalized: string | null;
          tint: number;
          updated_at: string;
        };
        Insert: {
          cooked_count?: number;
          created_at?: string;
          created_by?: string | null;
          household_id?: string | null;
          id?: string;
          image_path?: string | null;
          image_source_url?: string | null;
          import_snapshot?: Json | null;
          imported_at?: string | null;
          is_archived?: boolean;
          is_curated?: boolean;
          is_favorite?: boolean;
          last_cooked_at?: string | null;
          promoted_from_recipe_id?: string | null;
          rating?: string | null;
          search_text?: unknown;
          source_domain?: string | null;
          source_url?: string | null;
          source_url_normalized?: string | null;
          tint?: number;
          updated_at?: string;
        };
        Update: {
          cooked_count?: number;
          created_at?: string;
          created_by?: string | null;
          household_id?: string | null;
          id?: string;
          image_path?: string | null;
          image_source_url?: string | null;
          import_snapshot?: Json | null;
          imported_at?: string | null;
          is_archived?: boolean;
          is_curated?: boolean;
          is_favorite?: boolean;
          last_cooked_at?: string | null;
          promoted_from_recipe_id?: string | null;
          rating?: string | null;
          search_text?: unknown;
          source_domain?: string | null;
          source_url?: string | null;
          source_url_normalized?: string | null;
          tint?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'recipes_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'recipes_promoted_from_recipe_id_fkey';
            columns: ['promoted_from_recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id'];
          },
        ];
      };
      schema_info: {
        Row: {
          id: boolean;
          schema_version: number;
          updated_at: string;
        };
        Insert: {
          id?: boolean;
          schema_version: number;
          updated_at?: string;
        };
        Update: {
          id?: boolean;
          schema_version?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      stores: {
        Row: {
          aisle_order: string[];
          created_at: string;
          household_id: string;
          id: string;
          is_default: boolean;
          name: string;
          position: number;
          updated_at: string;
        };
        Insert: {
          aisle_order?: string[];
          created_at?: string;
          household_id: string;
          id?: string;
          is_default?: boolean;
          name: string;
          position?: number;
          updated_at?: string;
        };
        Update: {
          aisle_order?: string[];
          created_at?: string;
          household_id?: string;
          id?: string;
          is_default?: boolean;
          name?: string;
          position?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'stores_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      system_heartbeat: {
        Row: {
          detail: Json;
          last_run_at: string;
          name: string;
        };
        Insert: {
          detail?: Json;
          last_run_at: string;
          name: string;
        };
        Update: {
          detail?: Json;
          last_run_at?: string;
          name?: string;
        };
        Relationships: [];
      };
      tags: {
        Row: {
          created_at: string;
          family: string;
          household_id: string | null;
          id: string;
          label: string;
          slug: string;
          synonyms: string[];
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          family: string;
          household_id?: string | null;
          id?: string;
          label: string;
          slug: string;
          synonyms?: string[];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          family?: string;
          household_id?: string | null;
          id?: string;
          label?: string;
          slug?: string;
          synonyms?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tags_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      user_settings: {
        Row: {
          created_at: string;
          edit_scope: string;
          last_seen_version: string | null;
          unit_system: string;
          updated_at: string;
          user_id: string;
          week_start_dow: number;
        };
        Insert: {
          created_at?: string;
          edit_scope?: string;
          last_seen_version?: string | null;
          unit_system?: string;
          updated_at?: string;
          user_id: string;
          week_start_dow?: number;
        };
        Update: {
          created_at?: string;
          edit_scope?: string;
          last_seen_version?: string | null;
          unit_system?: string;
          updated_at?: string;
          user_id?: string;
          week_start_dow?: number;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      add_curated_recipe: {
        Args: { p_household_id: string; p_recipe_id: string };
        Returns: string;
      };
      add_recipe_to_week: {
        Args: {
          p_day?: number;
          p_recipe_id: string;
          p_servings_multiplier: number;
          p_version_id: string;
          p_week_start: string;
        };
        Returns: string;
      };
      admin_add_member: {
        Args: { p_household_id: string; p_role: string; p_user_id: string };
        Returns: undefined;
      };
      admin_approve_account: { Args: { p_user_id: string }; Returns: undefined };
      admin_copy_recipe: {
        Args: { p_recipe_id: string; p_target_household_id: string };
        Returns: string;
      };
      admin_copy_version_into: {
        Args: { p_target_household_id: string; p_version_id: string };
        Returns: string;
      };
      admin_create_household_for: {
        Args: { p_name: string; p_user_id: string };
        Returns: string;
      };
      admin_demote_recipe: { Args: { p_recipe_id: string }; Returns: undefined };
      admin_list_members: {
        Args: never;
        Returns: {
          email: string;
          household_id: string;
          household_name: string;
          role: string;
          user_id: string;
        }[];
      };
      admin_list_pending: {
        Args: never;
        Returns: {
          created_at: string;
          email: string;
          user_id: string;
        }[];
      };
      admin_log: {
        Args: {
          p_action: string;
          p_detail: Json;
          p_household: string;
          p_user: string;
        };
        Returns: undefined;
      };
      admin_promote_recipe: { Args: { p_recipe_id: string }; Returns: string };
      admin_reject_account: { Args: { p_user_id: string }; Returns: undefined };
      admin_remove_member: {
        Args: { p_household_id: string; p_user_id: string };
        Returns: undefined;
      };
      admin_revoke_account: { Args: { p_user_id: string }; Returns: undefined };
      admin_set_plan: {
        Args: { p_household_id: string; p_plan: string };
        Returns: undefined;
      };
      admin_set_role: {
        Args: { p_household_id: string; p_role: string; p_user_id: string };
        Returns: undefined;
      };
      admin_system_state: { Args: never; Returns: Json };
      catalog_plain_name: { Args: { p_name: string }; Returns: string };
      copy_last_week: {
        Args: { p_household_id: string; p_week_start: string };
        Returns: string;
      };
      count_household_import: {
        Args: { p_household_id: string };
        Returns: undefined;
      };
      create_household: { Args: { p_name: string }; Returns: string };
      delete_store: { Args: { p_store_id: string }; Returns: undefined };
      ensure_plan: {
        Args: { p_household_id: string; p_week_start: string };
        Returns: string;
      };
      finish_cooking: {
        Args: { p_moves: Json; p_plan_id: string };
        Returns: string;
      };
      finish_plan: {
        Args: { p_plan_id: string; p_roll_over: boolean };
        Returns: string;
      };
      generate_plan_items: {
        Args: { p_items: Json; p_plan_id: string };
        Returns: undefined;
      };
      household_plan: { Args: { p_household_id: string }; Returns: Json };
      import_household: {
        Args: { p_data: Json; p_household_id: string };
        Returns: Json;
      };
      is_common_liquid: { Args: { p_name: string }; Returns: boolean };
      is_household_member: { Args: { household_id: string }; Returns: boolean };
      is_platform_admin: { Args: never; Returns: boolean };
      list_pending_list_additions: { Args: never; Returns: Json };
      lock_household_plan: { Args: { p_household_id: string }; Returns: string };
      mark_common_liquids: { Args: never; Returns: number };
      merge_size_variant_catalog_entries: { Args: never; Returns: number };
      move_plan_recipe: {
        Args: {
          p_day: number;
          p_index: number;
          p_plan_recipe_id: string;
          p_turn_day_on?: boolean;
        };
        Returns: undefined;
      };
      move_store: {
        Args: { p_direction: string; p_store_id: string };
        Returns: undefined;
      };
      plan_limits: { Args: never; Returns: Json };
      plan_visible: { Args: { plan_id: string }; Returns: boolean };
      quick_add_item: {
        Args: {
          p_category?: string;
          p_household_id: string;
          p_merge_item_id?: string;
          p_name: string;
          p_store_id: string;
          p_week_start: string;
        };
        Returns: string;
      };
      recipe_is_global: { Args: { recipe_id: string }; Returns: boolean };
      recipe_search_text: { Args: { p_recipe_id: string }; Returns: unknown };
      recipe_visible: { Args: { recipe_id: string }; Returns: boolean };
      record_schema_version: { Args: { p_version: number }; Returns: undefined };
      save_recipe_version: {
        Args: {
          p_expected_updated_at?: string;
          p_household_id?: string;
          p_ingredients: Json;
          p_kind: string;
          p_recipe?: Json;
          p_recipe_id?: string;
          p_tags?: Json;
          p_version: Json;
        };
        Returns: {
          recipe_id: string;
          version_id: string;
          version_updated_at: string;
        }[];
      };
      seed_household: { Args: { p_household_id: string }; Returns: undefined };
      set_default_store: { Args: { p_store_id: string }; Returns: undefined };
      set_item_placement: {
        Args: {
          p_catalog_name?: string;
          p_category: string;
          p_item_id: string;
          p_store_id: string;
        };
        Returns: undefined;
      };
      set_plan_day: {
        Args: {
          p_day: number;
          p_has_meal: boolean;
          p_household_id: string;
          p_note: string;
          p_week_start: string;
        };
        Returns: string;
      };
      set_week_start_dow: { Args: { p_dow: number }; Returns: number };
      shares_household_with: { Args: { p_user_id: string }; Returns: boolean };
      storage_path_household: { Args: { name: string }; Returns: string };
      swap_plan_recipes: {
        Args: { p_a: string; p_b: string };
        Returns: undefined;
      };
      version_being_created: { Args: { version_id: string }; Returns: boolean };
      version_editable: { Args: { version_id: string }; Returns: boolean };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
