// Contratos manuais das migrações versionadas; algumas ainda aguardam aplicação remota.
type Table<Row, Insert = Partial<Row>, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};
export type ProfileRow = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
};
export type MembershipRow = {
  id: string;
  business_id: string;
  user_id: string;
  role: "owner" | "admin" | "viewer";
  created_at: string;
};
export type BusinessRow = {
  deleted_at?: string | null;
  id: string;
  type: "autonomo" | "empresa";
  name: string;
  slug: string;
  description: string | null;
  city_id: string;
  category_id: string | null;
  whatsapp: string | null;
  instagram: string | null;
  avatar_path: string | null;
  profile_avatar_path?: string | null;
  status: "draft" | "published" | "unpublished";
  created_at: string;
  updated_at: string;
};
export type ServiceRow = {
  id: string;
  business_id: string;
  category_id: string;
  name: string;
  description: string | null;
  pricing_type: "fixed" | "starting-at" | "quote";
  price_amount_cents: number | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};
export type PortfolioRow = {
  id: string;
  business_id: string;
  service_id: string | null;
  storage_path: string;
  caption: string | null;
  sort_order: number;
  created_at: string;
  media_state: "pending" | "ready" | "deleting";
};
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];
export type BusinessSubscriptionRow = {
  business_id: string;
  plan_code: "professional";
  status: "trial" | "active" | "pending_payment" | "cancelled";
  trial_started_at: string;
  trial_original_ends_at: string;
  trial_ends_at: string;
  contracted_at: string | null;
  price_version_id: string | null;
  contracted_price_cents: number | null;
  billing_cycle: "monthly" | null;
  billing_period_start: string | null;
  billing_period_end: string | null;
  created_at: string;
  updated_at: string;
};
export type WorkPostRow = {
  id: string;
  business_id: string;
  title: string;
  description: string;
  status: "draft" | "published" | "unpublished";
  created_at: string;
  updated_at: string;
  published_at: string | null;
};
export interface Database {
  public: {
    Tables: {
      professional_registration_backups: {
        Row: { user_id: string; data: Json; updated_at: string };
        Insert: { user_id: string; data: Json; updated_at?: string };
        Update: { data?: Json; updated_at?: string };
        Relationships: [];
      };
      business_working_hours: Table<{business_id:string;enabled:boolean;timezone:string;schedule:Json;accepts_outside_hours:boolean;updated_at:string}>;
      business_presentations: Table<
        import("../presentation/model").Presentation & { business_id: string }
      >;
      business_subscriptions: Table<BusinessSubscriptionRow, never, never>;
      work_posts: Table<WorkPostRow, never, never>;
      work_post_images: Table<
        {
          post_id: string;
          business_id: string;
          portfolio_item_id: string;
          sort_order: number;
        },
        never,
        never
      >;
      profiles: Table<
        ProfileRow,
        never,
        Partial<Pick<ProfileRow, "display_name" | "avatar_url">>
      >;
      cities: Table<
        {
          id: string;
          name: string;
          state_code: string;
          slug: string;
          active: boolean;
        },
        never,
        never
      >;
      categories: Table<
        { id: string; name: string; active: boolean },
        never,
        never
      >;
      businesses: Table<
        BusinessRow,
        never,
        Partial<
          Pick<
            BusinessRow,
            | "name"
            | "slug"
            | "type"
            | "category_id"
            | "description"
            | "city_id"
            | "whatsapp"
            | "instagram"
          >
        >
      >;
      business_categories: Table<
        { business_id: string; category_id: string },
        never,
        never
      >;
      business_members: Table<MembershipRow, never, never>;
      business_details: Table<{
        business_id: string;
        legal_name: string | null;
        tax_id: string | null;
        updated_at: string;
      }>;
      services: Table<
        ServiceRow,
        Pick<
          ServiceRow,
          | "id"
          | "business_id"
          | "category_id"
          | "name"
          | "description"
          | "pricing_type"
          | "price_amount_cents"
          | "active"
        >,
        Partial<
          Pick<
            ServiceRow,
            | "category_id"
            | "name"
            | "description"
            | "pricing_type"
            | "price_amount_cents"
            | "active"
          >
        >
      >;
      portfolio_items: Table<
        PortfolioRow,
        never,
        Partial<Pick<PortfolioRow, "caption" | "service_id">>
      >;
      business_offers: Table<{
        id: string; business_id: string; kind: 'service' | 'product'; name: string; description: string;
        area_id: string; activity_ids: string[]; pricing_type: ServiceRow['pricing_type']; price_amount_cents: number | null;
        active: boolean; featured: boolean; image_id: string | null; deleted_at: string | null;
        created_at: string; updated_at: string;
      }, never, never>;
      business_service_areas: Table<{ business_id: string; city_id: string }>;
    };
    Views: Record<string, never>;
    Functions: {
      message_push_device_ready:{Args:Record<string,never>;Returns:boolean};
      message_push_device_control:{Args:{expected_user:string;push_endpoint:string;operation:string;push_binding:string;push_p256dh?:string;push_auth?:string};Returns:boolean};
      message_push_subscription_control: {Args:{expected_user:string;push_endpoint:string;operation:string;push_p256dh?:string;push_auth?:string};Returns:boolean};
      save_business_working_hours:{Args:{target_business:string;p_enabled:boolean;p_timezone:string;p_schedule:Json;p_accepts_outside_hours:boolean;p_expected_updated_at?:string|null};Returns:undefined};
      admin_monetization_status: { Args: Record<string, never>; Returns: Json };
      admin_set_new_contracts: { Args: { enabled: boolean; expected_revision: number; confirmation: string; reason: string }; Returns: Json };
      set_post_offer:{Args:{post_kind:string;target_post:string;target_offer?:string;offer_source?:string};Returns:undefined};
      get_post_offer:{Args:{post_kind:string;target_post:string};Returns:Json};
      offers_catalog: {Args: Record<string,never>;Returns:Json};
      offers_query: {Args:{target_business?:string;target_offer?:string;include_private?:boolean};Returns:Json};
      offer_command: {Args:{target_business:string;target_offer:string;command:string;data?:Json};Returns:Json};
      search_discovery: {Args:{p_query:string;p_city:string;p_region:string;p_area:string;p_kind:string;p_page:number;p_provider_type:string};Returns:Json};
      search_unified: {Args:{p_query?:string;p_city?:string;p_area?:string;p_kind?:string;p_page?:number;p_provider_type?:string};Returns:Json};
      open_account_conversation: {
        Args: {
          message_body: string;
          request_id: string;
          target_author?: string | null;
          target_work?: string | null;
        };
        Returns: string;
      };
      account_conversations_query: {
        Args: Record<never, never>;
        Returns: Json;
      };
      account_conversation_messages: {
        Args: { target_conversation: string; before_message?: string | null };
        Returns: Json;
      };
      send_account_conversation_message: {
        Args: {
          target_conversation: string;
          message_body: string;
          request_id: string;
        };
        Returns: string;
      };
      personal_post_command: {
        Args: { command: string; target_post: string; data?: Json };
        Returns: Json;
      };
      personal_posts_query: {
        Args: { scope: string; target?: string | null; page_number?: number };
        Returns: Json;
      };
      publication_feed: {
        Args: {
          before_time?: string | null;
          before_id?: string | null;
          before_kind?: string | null;
          author_filter?: string | null;
        };
        Returns: Json;
      };
      moderate_personal_post: {
        Args: { target: string; command: string; reason: string };
        Returns: undefined;
      };
      public_work_posts: {
        Args: {
          target_post?: string | null;
          business_filter?: string | null;
          before_time?: string | null;
          before_id?: string | null;
        };
        Returns: Json;
      };
      report_content: {
        Args: { kind: string; target: string; reason: string };
        Returns: undefined;
      };
      resolve_content_report: {
        Args: { target: string; reason: string };
        Returns: undefined;
      };
      owner_business_command: {
        Args: {
          target_business: string;
          command: string;
          expected_state: string;
        };
        Returns: Json;
      };
      admin_review_catalog: {
        Args: { target_business: string };
        Returns: Json;
      };
      save_business_presentation_identity: {
        Args: {
          target_business: string;
          p_profession: string;
          p_linkedin_url: string;
          p_headline: string;
          p_experience: string;
          p_education: string;
          p_certifications: string;
          p_registration: string;
        };
        Returns: undefined;
      };
      save_business_presentation: {
        Args: {
          target_business: string;
          p_headline: string;
          p_experience: string;
          p_education: string;
          p_certifications: string;
          p_registration: string;
        };
        Returns: undefined;
      };
      admin_profile_photo: {
        Args: { target_business: string };
        Returns: string | null;
      };
      profile_photo_command: {
        Args: {
          command: string;
          target_business: string;
          target_photo?: string;
          expected_avatar_path?: string | null;
        };
        Returns: Json;
      };

      prepare_work_post_photo: {
        Args: {
          target_business: string;
          target_post: string;
          target_photo: string;
          image_bytes: number;
          draft_title: string;
          draft_description: string;
        };
        Returns: Json;
      };
      finalize_work_post_photo: {
        Args: { target_business: string; target_photo: string };
        Returns: undefined;
      };
      publish_work_post_composition: {
        Args: { target_business: string; target_post: string; post_title: string; post_description: string; image_refs: Json };
        Returns: undefined;
      };
      save_personal_post_and_publish: {
        Args: { target_post: string; composition: Json };
        Returns: undefined;
      };
      save_work_post_composition: {
        Args: {
          target_business: string;
          target_post: string;
          post_title: string;
          post_description: string;
          image_refs: Json;
        };
        Returns: undefined;
      };
      open_conversation: {
        Args: { target_business: string; message_body: string };
        Returns: string;
      };
      send_conversation_message: {
        Args: { target_conversation: string; message_body: string };
        Returns: string;
      };
      my_conversations: { Args: Record<string, never>; Returns: Json };
      my_conversation_messages: {
        Args: { target_conversation: string; before_message?: string | null };
        Returns: Json;
      };
      set_business_specialties: {
        Args: {
          target_business_id: string;
          primary_category_id: string;
          additional_category_ids: string[];
          expected_primary_category_id: string | null;
          expected_additional_category_ids: string[];
        };
        Returns: undefined;
      };
      search_public_businesses: {
        Args: {
          p_query?: string;
          p_category?: string;
          p_city?: string;
          p_type?: string;
          p_page?: number;
        };
        Returns: Json[];
      };
      search_public_businesses_profile: {
        Args: {
          p_query?: string;
          p_category?: string;
          p_city?: string;
          p_type?: string;
          p_page?: number;
        };
        Returns: Json[];
      };
      sandbox_billing_server: {
        Args: {
          command: string;
          raw_payload: string;
          issued_at: number;
          nonce: string;
          signature: string;
        };
        Returns: Json;
      };
      platform_access_status: { Args: Record<string, never>; Returns: Json };
      my_subscriptions: {
        Args: { target_business?: string; page_number?: number };
        Returns: Json;
      };
      admin_subscription_overview: { Args: { filters?: Json }; Returns: Json };
      admin_extend_trial: {
        Args: {
          target_business: string;
          operation_id: string;
          days: number;
          reason: string;
          expected_end: string;
        };
        Returns: Json;
      };
      admin_access: { Args: Record<string, never>; Returns: boolean };
      admin_query: { Args: { section: string; filters?: Json }; Returns: Json };
      admin_action: {
        Args: {
          kind: string;
          target: string;
          command: string;
          reason: string;
          expected_state: string;
        };
        Returns: Json;
      };
      work_post_command: {
        Args: {
          command: string;
          target_business: string;
          target_post: string;
          post_title?: string;
          post_description?: string;
          photo_ids?: string[];
        };
        Returns: Json;
      };
      publish_portfolio_to_feed: {
        Args: { target_business: string; target_photo: string; post_title: string };
        Returns: undefined;
      };
      publish_work_service: {
        Args: {
          target_business: string;
          target_work: string;
          target_service: string;
          service_name: string;
          service_pricing: string;
          service_price: number | null;
          work_type: string;
          photo_caption: string;
        };
        Returns: undefined;
      };
      portfolio_command: {
        Args: {
          command: string;
          target_business: string;
          target_item?: string;
          target_service?: string | null;
          item_caption?: string | null;
          ordered_items?: string[];
        };
        Returns: Json;
      };
      delete_business_service: {
        Args: { target_business: string; target_service: string };
        Returns: undefined;
      };
      create_business: {
        Args: {
          business_name: string;
          business_slug: string;
          business_type: "autonomo" | "empresa";
          initial_city_id: string;
        };
        Returns: string;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
