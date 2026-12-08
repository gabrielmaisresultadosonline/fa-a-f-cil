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
      app_settings: {
        Row: {
          id: boolean
          infinite_handle: string
          model: string
          prices: NonNullable<Json>
          render_engine: string
          render_url: string
          sales_enabled: boolean
          signup_trial_code: string
          signup_trial_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          infinite_handle?: string
          model?: string
          prices?: NonNullable<Json>
          render_engine?: string
          render_url?: string
          sales_enabled?: boolean
          signup_trial_code?: string
          signup_trial_enabled?: boolean
        }
        Update: {
          id?: boolean
          infinite_handle?: string
          model?: string
          prices?: NonNullable<Json>
          render_engine?: string
          render_url?: string
          sales_enabled?: boolean
          signup_trial_code?: string
          signup_trial_enabled?: boolean
        }
        Relationships: []
      }
      customer_projects: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          id: string
          kind: string
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: NonNullable<Json>
          id: string
          kind: string
          name?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          kind?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_projects_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      desktop_generations: {
        Row: {
          allow_public: boolean
          created_at: string
          duration: number
          height: number
          id: string
          installation_id: string
          items: NonNullable<Json>
          kind: string
          name: string
          project_id: string
          published: boolean
          updated_at: string
          upload_bytes: number | null
          upload_path: string | null
          user_id: string
          video_path: string | null
          width: number
        }
        ComputedFields: never
        Insert: {
          allow_public?: boolean
          created_at?: string
          duration: number
          height: number
          id?: string
          installation_id: string
          items?: NonNullable<Json>
          kind: string
          name: string
          project_id: string
          published?: boolean
          updated_at?: string
          upload_bytes?: number | null
          upload_path?: string | null
          user_id: string
          video_path?: string | null
          width: number
        }
        Update: {
          allow_public?: boolean
          created_at?: string
          duration?: number
          height?: number
          id?: string
          installation_id?: string
          items?: NonNullable<Json>
          kind?: string
          name?: string
          project_id?: string
          published?: boolean
          updated_at?: string
          upload_bytes?: number | null
          upload_path?: string | null
          user_id?: string
          video_path?: string | null
          width?: number
        }
        Relationships: [
          {
            foreignKeyName: "desktop_generations_installation_id_fkey"
            columns: ["installation_id"]
            isOneToOne: false
            referencedRelation: "desktop_installations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "desktop_generations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      desktop_installations: {
        Row: {
          bound_at: string | null
          created_at: string
          first_ip: string | null
          id: string
          last_ip: string | null
          last_login_at: string | null
          last_seen: string
          machine_fingerprint: string | null
          machine_name: string
          os_name: string
          os_version: string
          revoked_at: string | null
          secret_hash: string | null
          studio_seen_at: string | null
          user_agent: string
          user_id: string
          version: string
        }
        ComputedFields: never
        Insert: {
          bound_at?: string | null
          created_at?: string
          first_ip?: string | null
          id: string
          last_ip?: string | null
          last_login_at?: string | null
          last_seen?: string
          machine_fingerprint?: string | null
          machine_name?: string
          os_name?: string
          os_version?: string
          revoked_at?: string | null
          secret_hash?: string | null
          studio_seen_at?: string | null
          user_agent?: string
          user_id: string
          version: string
        }
        Update: {
          bound_at?: string | null
          created_at?: string
          first_ip?: string | null
          id?: string
          last_ip?: string | null
          last_login_at?: string | null
          last_seen?: string
          machine_fingerprint?: string | null
          machine_name?: string
          os_name?: string
          os_version?: string
          revoked_at?: string | null
          secret_hash?: string | null
          studio_seen_at?: string | null
          user_agent?: string
          user_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "desktop_installations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      desktop_licenses: {
        Row: {
          access_status: string
          block_reason: string
          created_at: string
          enabled: boolean
          expires_at: string | null
          max_installations: number
          message: string
          message_at: string | null
          message_id: string | null
          plan_type: string | null
          trial_code_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_status?: string
          block_reason?: string
          created_at?: string
          enabled?: boolean
          expires_at?: string | null
          max_installations?: number
          message?: string
          message_at?: string | null
          message_id?: string | null
          plan_type?: string | null
          trial_code_id?: string | null
          user_id: string
        }
        Update: {
          access_status?: string
          block_reason?: string
          created_at?: string
          enabled?: boolean
          expires_at?: string | null
          max_installations?: number
          message?: string
          message_at?: string | null
          message_id?: string | null
          plan_type?: string | null
          trial_code_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "desktop_licenses_trial_code_id_fkey"
            columns: ["trial_code_id"]
            isOneToOne: false
            referencedRelation: "trial_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "desktop_licenses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      desktop_notice_receipts: {
        Row: {
          clicked_at: string | null
          closed_at: string | null
          delivered_at: string
          delivered_online: boolean
          notice_id: string
          shown_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          clicked_at?: string | null
          closed_at?: string | null
          delivered_at?: string
          delivered_online?: boolean
          notice_id: string
          shown_at?: string | null
          user_id: string
        }
        Update: {
          clicked_at?: string | null
          closed_at?: string | null
          delivered_at?: string
          delivered_online?: boolean
          notice_id?: string
          shown_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "desktop_notice_receipts_notice_id_fkey"
            columns: ["notice_id"]
            isOneToOne: false
            referencedRelation: "desktop_notices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "desktop_notice_receipts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      desktop_notices: {
        Row: {
          audience: string
          body: string
          button_text: string
          button_url: string
          created_at: string
          duration_seconds: number
          expires_at: string | null
          id: string
          image_url: string
          repeat_each_session: boolean
          title: string
          user_ids: string[]
        }
        ComputedFields: never
        Insert: {
          audience?: string
          body?: string
          button_text?: string
          button_url?: string
          created_at?: string
          duration_seconds?: number
          expires_at?: string | null
          id?: string
          image_url?: string
          repeat_each_session?: boolean
          title: string
          user_ids?: string[]
        }
        Update: {
          audience?: string
          body?: string
          button_text?: string
          button_url?: string
          created_at?: string
          duration_seconds?: number
          expires_at?: string | null
          id?: string
          image_url?: string
          repeat_each_session?: boolean
          title?: string
          user_ids?: string[]
        }
        Relationships: []
      }
      desktop_update_policy: {
        Row: {
          forced_at: string | null
          id: boolean
          message: string
          required_version: string
        }
        ComputedFields: never
        Insert: {
          forced_at?: string | null
          id?: boolean
          message?: string
          required_version?: string
        }
        Update: {
          forced_at?: string | null
          id?: boolean
          message?: string
          required_version?: string
        }
        Relationships: []
      }
      generations: {
        Row: {
          calls: number
          created_at: string
          credits: number
          id: string
          project_id: string
          seconds: number
          status: string
          trial: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          created_at?: string
          credits?: number
          id?: string
          project_id: string
          seconds: number
          status?: string
          trial?: boolean
          user_id: string
        }
        Update: {
          calls?: number
          created_at?: string
          credits?: number
          id?: string
          project_id?: string
          seconds?: number
          status?: string
          trial?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "generations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_check_keys: {
        Row: {
          key_hash: string
          order_id: string
        }
        ComputedFields: never
        Insert: {
          key_hash: string
          order_id: string
        }
        Update: {
          key_hash?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_check_keys_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "payment_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_orders: {
        Row: {
          amount: number
          check_until: string
          checkout_url: string | null
          created_at: string
          credits: number
          id: string
          paid_at: string | null
          plan: string
          slug: string | null
          status: string
          transaction_nsu: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          check_until?: string
          checkout_url?: string | null
          created_at?: string
          credits: number
          id?: string
          paid_at?: string | null
          plan: string
          slug?: string | null
          status?: string
          transaction_nsu?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          check_until?: string
          checkout_url?: string | null
          created_at?: string
          credits?: number
          id?: string
          paid_at?: string | null
          plan?: string
          slug?: string | null
          status?: string
          transaction_nsu?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      private_settings: {
        Row: {
          eleven_encrypted: string | null
          id: boolean
          openai_encrypted: string
        }
        ComputedFields: never
        Insert: {
          eleven_encrypted?: string | null
          id?: boolean
          openai_encrypted?: string
        }
        Update: {
          eleven_encrypted?: string | null
          id?: boolean
          openai_encrypted?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          id: string
          name: string
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string
          id: string
          name?: string
          whatsapp?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          name?: string
          whatsapp?: string
        }
        Relationships: []
      }
      saas_accounts: {
        Row: {
          credits: number
          plan: string
          trial_seconds: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          credits?: number
          plan?: string
          trial_seconds?: number
          user_id: string
        }
        Update: {
          credits?: number
          plan?: string
          trial_seconds?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saas_accounts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      showcase_videos: {
        Row: {
          created_at: string
          duration: number
          height: number
          hidden: boolean
          id: string
          kind: string
          project_id: string
          user_id: string
          width: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration?: number
          height: number
          hidden?: boolean
          id: string
          kind: string
          project_id: string
          user_id: string
          width: number
        }
        Update: {
          created_at?: string
          duration?: number
          height?: number
          hidden?: boolean
          id?: string
          kind?: string
          project_id?: string
          user_id?: string
          width?: number
        }
        Relationships: [
          {
            foreignKeyName: "showcase_videos_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trial_claims: {
        Row: {
          code_id: string
          created_at: string
          id: string
          ip_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_id: string
          created_at?: string
          id?: string
          ip_hash: string
          user_id: string
        }
        Update: {
          code_id?: string
          created_at?: string
          id?: string
          ip_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trial_claims_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "trial_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      trial_codes: {
        Row: {
          blocked_message: string
          code: string
          created_at: string
          enabled: boolean
          id: string
          trial_days: number
        }
        ComputedFields: never
        Insert: {
          blocked_message?: string
          code: string
          created_at?: string
          enabled?: boolean
          id?: string
          trial_days?: number
        }
        Update: {
          blocked_message?: string
          code?: string
          created_at?: string
          enabled?: boolean
          id?: string
          trial_days?: number
        }
        Relationships: []
      }
      usage_costs: {
        Row: {
          cached_input_tokens: number
          created_at: string
          generation_id: string | null
          id: string
          input_tokens: number
          kind: string
          model: string
          output_tokens: number
          project_id: string
          stage: string
          units: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cached_input_tokens?: number
          created_at?: string
          generation_id?: string | null
          id?: string
          input_tokens?: number
          kind: string
          model: string
          output_tokens?: number
          project_id: string
          stage: string
          units?: number
          user_id: string
        }
        Update: {
          cached_input_tokens?: number
          created_at?: string
          generation_id?: string | null
          id?: string
          input_tokens?: number
          kind?: string
          model?: string
          output_tokens?: number
          project_id?: string
          stage?: string
          units?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usage_costs_generation_id_fkey"
            columns: ["generation_id"]
            isOneToOne: false
            referencedRelation: "generations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_costs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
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
      admin_cost_totals: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_customer_costs: {
        Args: { p_offset?: number }
        Returns: {
          generations: number
          total_usd: number
          trial_generations: number
          trial_usd: number
          user_id: string
        }[]
      }
      admin_grant_credits: {
        Args: { p_amount: number; p_user: string }
        Returns: number
      }
      admin_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      bind_desktop_installation: {
        Args: {
          p_installation_id: string
          p_ip: string
          p_machine_fingerprint: string
          p_machine_name: string
          p_os_name: string
          p_os_version: string
          p_secret_hash: string
          p_user_agent: string
          p_user_id: string
          p_version: string
        }
        Returns: string
      }
      claim_desktop_trial: {
        Args: { p_code: string; p_ip: string; p_user: string }
        Returns: string
      }
      claim_trial: {
        Args: { p_code: string; p_ip: string; p_user: string }
        Returns: undefined
      }
      confirm_order: {
        Args: { p_id: string; p_slug: string; p_transaction: string }
        Returns: boolean
      }
      finish_generation: {
        Args: { p_failed: boolean; p_project: string; p_user: string }
        Returns: undefined
      }
      generation_call: {
        Args: { p_project: string; p_user: string }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      public_app_settings: { Args: Record<PropertyKey, never>; Returns: Json }
      register_showcase: {
        Args: {
          p_duration: number
          p_height: number
          p_id: string
          p_kind: string
          p_project: string
          p_width: number
        }
        Returns: undefined
      }
      reserve_generation: {
        Args: { p_project: string; p_seconds: number; p_user: string }
        Returns: string
      }
      usage_cost_usd: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["usage_costs"]["Row"],
            Database["public"]["Tables"]["usage_costs"]["ComputedFields"]
          >
          s: Omit<
            Database["public"]["Tables"]["app_settings"]["Row"],
            Database["public"]["Tables"]["app_settings"]["ComputedFields"]
          >
        }
        Returns: number
      }
      verify_desktop_installation: {
        Args: {
          p_installation_id: string
          p_machine_fingerprint: string
          p_secret_hash: string
          p_user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
      app_role: ["admin", "user"],
    },
  },
} as const
