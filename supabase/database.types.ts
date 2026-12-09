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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      bug_report_attachments: {
        Row: {
          content_type: string
          created_at: string
          id: string
          original_name: string
          report_id: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          content_type: string
          created_at?: string
          id?: string
          original_name: string
          report_id: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
        }
        Update: {
          content_type?: string
          created_at?: string
          id?: string
          original_name?: string
          report_id?: string
          size_bytes?: number
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "bug_report_attachments_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "bug_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bug_report_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bug_report_events: {
        Row: {
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          email_message_id: string | null
          event_type: string
          id: string
          new_status: string | null
          note: string | null
          previous_status: string | null
          report_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          email_message_id?: string | null
          event_type: string
          id?: string
          new_status?: string | null
          note?: string | null
          previous_status?: string | null
          report_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          email_message_id?: string | null
          event_type?: string
          id?: string
          new_status?: string | null
          note?: string | null
          previous_status?: string | null
          report_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bug_report_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bug_report_events_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "bug_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      bug_reports: {
        Row: {
          app_version: string | null
          archived_at: string | null
          archived_by: string | null
          browser_name: string | null
          browser_version: string | null
          category: string
          closed_at: string | null
          component: string | null
          created_at: string
          description: string
          device_type: string | null
          diagnostic_context: NonNullable<Json>
          duplicate_of: string | null
          extra_context: string | null
          fingerprint: string
          first_seen_at: string
          id: string
          last_seen_at: string
          occurred_at: string
          occurrence_count: number
          organisation_id: string | null
          os_name: string | null
          page_title: string | null
          receipt_email_message_id: string | null
          receipt_email_sent_at: string | null
          report_number: number
          reporter_email: string
          reporter_id: string
          reporter_name: string
          reporter_role: string | null
          resolved_at: string | null
          route: string
          severity: string
          source: string
          status: string
          status_changed_at: string
          status_changed_by: string | null
          status_code: string | null
          status_email_message_id: string | null
          status_email_sent_at: string | null
          summary: string
          support_email_message_id: string | null
          support_note: string | null
          target: NonNullable<Json>
          updated_at: string
          url: string
          user_agent: string | null
          viewport: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          archived_at?: string | null
          archived_by?: string | null
          browser_name?: string | null
          browser_version?: string | null
          category?: string
          closed_at?: string | null
          component?: string | null
          created_at?: string
          description: string
          device_type?: string | null
          diagnostic_context?: NonNullable<Json>
          duplicate_of?: string | null
          extra_context?: string | null
          fingerprint: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          occurred_at?: string
          occurrence_count?: number
          organisation_id?: string | null
          os_name?: string | null
          page_title?: string | null
          receipt_email_message_id?: string | null
          receipt_email_sent_at?: string | null
          report_number?: never
          reporter_email: string
          reporter_id: string
          reporter_name: string
          reporter_role?: string | null
          resolved_at?: string | null
          route: string
          severity?: string
          source?: string
          status?: string
          status_changed_at?: string
          status_changed_by?: string | null
          status_code?: string | null
          status_email_message_id?: string | null
          status_email_sent_at?: string | null
          summary: string
          support_email_message_id?: string | null
          support_note?: string | null
          target?: NonNullable<Json>
          updated_at?: string
          url: string
          user_agent?: string | null
          viewport?: NonNullable<Json>
        }
        Update: {
          app_version?: string | null
          archived_at?: string | null
          archived_by?: string | null
          browser_name?: string | null
          browser_version?: string | null
          category?: string
          closed_at?: string | null
          component?: string | null
          created_at?: string
          description?: string
          device_type?: string | null
          diagnostic_context?: NonNullable<Json>
          duplicate_of?: string | null
          extra_context?: string | null
          fingerprint?: string
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          occurred_at?: string
          occurrence_count?: number
          organisation_id?: string | null
          os_name?: string | null
          page_title?: string | null
          receipt_email_message_id?: string | null
          receipt_email_sent_at?: string | null
          report_number?: never
          reporter_email?: string
          reporter_id?: string
          reporter_name?: string
          reporter_role?: string | null
          resolved_at?: string | null
          route?: string
          severity?: string
          source?: string
          status?: string
          status_changed_at?: string
          status_changed_by?: string | null
          status_code?: string | null
          status_email_message_id?: string | null
          status_email_sent_at?: string | null
          summary?: string
          support_email_message_id?: string | null
          support_note?: string | null
          target?: NonNullable<Json>
          updated_at?: string
          url?: string
          user_agent?: string | null
          viewport?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "bug_reports_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bug_reports_duplicate_of_fkey"
            columns: ["duplicate_of"]
            isOneToOne: false
            referencedRelation: "bug_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bug_reports_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bug_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bug_reports_status_changed_by_fkey"
            columns: ["status_changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      client_email_mfa_sessions: {
        Row: {
          auth_session_id: string
          challenge_expires_at: string | null
          code_hash: string | null
          created_at: string
          failed_attempts: number
          id: string
          last_sent_at: string | null
          updated_at: string
          user_id: string
          verification_expires_at: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          auth_session_id: string
          challenge_expires_at?: string | null
          code_hash?: string | null
          created_at?: string
          failed_attempts?: number
          id?: string
          last_sent_at?: string | null
          updated_at?: string
          user_id: string
          verification_expires_at?: string | null
          verified_at?: string | null
        }
        Update: {
          auth_session_id?: string
          challenge_expires_at?: string | null
          code_hash?: string | null
          created_at?: string
          failed_attempts?: number
          id?: string
          last_sent_at?: string | null
          updated_at?: string
          user_id?: string
          verification_expires_at?: string | null
          verified_at?: string | null
        }
        Relationships: []
      }
      control_values: {
        Row: {
          active: boolean
          created_at: string
          id: string
          kind: string
          normalised_value: string | null
          updated_at: string
          updated_by: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          kind: string
          normalised_value?: never
          updated_at?: string
          updated_by?: string | null
          value: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          kind?: string
          normalised_value?: never
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Relationships: []
      }
      feature_request_attachments: {
        Row: {
          content_type: string
          created_at: string
          id: string
          original_name: string
          request_id: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          content_type: string
          created_at?: string
          id?: string
          original_name: string
          request_id: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
        }
        Update: {
          content_type?: string
          created_at?: string
          id?: string
          original_name?: string
          request_id?: string
          size_bytes?: number
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "feature_request_attachments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "feature_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feature_request_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_request_events: {
        Row: {
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          email_message_id: string | null
          event_type: string
          id: string
          new_status: string | null
          note: string | null
          previous_status: string | null
          request_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          email_message_id?: string | null
          event_type: string
          id?: string
          new_status?: string | null
          note?: string | null
          previous_status?: string | null
          request_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          email_message_id?: string | null
          event_type?: string
          id?: string
          new_status?: string | null
          note?: string | null
          previous_status?: string | null
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feature_request_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feature_request_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "feature_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_requests: {
        Row: {
          app_version: string | null
          archived_at: string | null
          archived_by: string | null
          benefit: string | null
          browser_name: string | null
          browser_version: string | null
          category: string
          closed_at: string | null
          created_at: string
          delivered_at: string | null
          desired_outcome: string
          device_type: string | null
          duplicate_of: string | null
          extra_context: string | null
          id: string
          organisation_id: string | null
          os_name: string | null
          page_title: string | null
          priority: string
          problem: string
          receipt_email_message_id: string | null
          receipt_email_sent_at: string | null
          request_number: number
          requester_email: string
          requester_id: string
          requester_name: string
          requester_role: string | null
          route: string
          status: string
          status_changed_at: string
          status_changed_by: string | null
          status_email_message_id: string | null
          status_email_sent_at: string | null
          support_email_message_id: string | null
          support_note: string | null
          title: string
          updated_at: string
          url: string
          viewport: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          archived_at?: string | null
          archived_by?: string | null
          benefit?: string | null
          browser_name?: string | null
          browser_version?: string | null
          category?: string
          closed_at?: string | null
          created_at?: string
          delivered_at?: string | null
          desired_outcome: string
          device_type?: string | null
          duplicate_of?: string | null
          extra_context?: string | null
          id?: string
          organisation_id?: string | null
          os_name?: string | null
          page_title?: string | null
          priority?: string
          problem: string
          receipt_email_message_id?: string | null
          receipt_email_sent_at?: string | null
          request_number?: never
          requester_email: string
          requester_id: string
          requester_name: string
          requester_role?: string | null
          route: string
          status?: string
          status_changed_at?: string
          status_changed_by?: string | null
          status_email_message_id?: string | null
          status_email_sent_at?: string | null
          support_email_message_id?: string | null
          support_note?: string | null
          title: string
          updated_at?: string
          url: string
          viewport?: NonNullable<Json>
        }
        Update: {
          app_version?: string | null
          archived_at?: string | null
          archived_by?: string | null
          benefit?: string | null
          browser_name?: string | null
          browser_version?: string | null
          category?: string
          closed_at?: string | null
          created_at?: string
          delivered_at?: string | null
          desired_outcome?: string
          device_type?: string | null
          duplicate_of?: string | null
          extra_context?: string | null
          id?: string
          organisation_id?: string | null
          os_name?: string | null
          page_title?: string | null
          priority?: string
          problem?: string
          receipt_email_message_id?: string | null
          receipt_email_sent_at?: string | null
          request_number?: never
          requester_email?: string
          requester_id?: string
          requester_name?: string
          requester_role?: string | null
          route?: string
          status?: string
          status_changed_at?: string
          status_changed_by?: string | null
          status_email_message_id?: string | null
          status_email_sent_at?: string | null
          support_email_message_id?: string | null
          support_note?: string | null
          title?: string
          updated_at?: string
          url?: string
          viewport?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "feature_requests_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feature_requests_duplicate_of_fkey"
            columns: ["duplicate_of"]
            isOneToOne: false
            referencedRelation: "feature_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feature_requests_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feature_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feature_requests_status_changed_by_fkey"
            columns: ["status_changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      home_notification_reads: {
        Row: {
          notification_key: string
          profile_id: string
          read_at: string
        }
        ComputedFields: never
        Insert: {
          notification_key: string
          profile_id: string
          read_at?: string
        }
        Update: {
          notification_key?: string
          profile_id?: string
          read_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_notification_reads_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      impersonation_sessions: {
        Row: {
          end_reason: string | null
          ended_at: string | null
          expires_at: string
          id: string
          impersonator_id: string
          ip_address: unknown
          started_at: string
          target_user_id: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          end_reason?: string | null
          ended_at?: string | null
          expires_at: string
          id?: string
          impersonator_id: string
          ip_address?: unknown
          started_at?: string
          target_user_id: string
          user_agent?: string | null
        }
        Update: {
          end_reason?: string | null
          ended_at?: string | null
          expires_at?: string
          id?: string
          impersonator_id?: string
          ip_address?: unknown
          started_at?: string
          target_user_id?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      news_update_organisations: {
        Row: {
          created_at: string
          news_update_id: string
          organisation_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          news_update_id: string
          organisation_id: string
        }
        Update: {
          created_at?: string
          news_update_id?: string
          organisation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_update_organisations_news_update_id_fkey"
            columns: ["news_update_id"]
            isOneToOne: false
            referencedRelation: "news_updates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_update_organisations_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      news_update_views: {
        Row: {
          news_update_id: string
          user_id: string
          viewed_at: string
        }
        ComputedFields: never
        Insert: {
          news_update_id: string
          user_id: string
          viewed_at?: string
        }
        Update: {
          news_update_id?: string
          user_id?: string
          viewed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_update_views_news_update_id_fkey"
            columns: ["news_update_id"]
            isOneToOne: false
            referencedRelation: "news_updates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_update_views_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      news_updates: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          published: boolean
          published_at: string | null
          summary: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          published?: boolean
          published_at?: string | null
          summary: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          published?: boolean
          published_at?: string | null
          summary?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_updates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_email_queue: {
        Row: {
          attempts: number
          claimed_at: string | null
          created_at: string
          id: string
          last_error_code: string | null
          last_error_message: string | null
          next_attempt_at: string
          postmark_message_id: string | null
          sent_at: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          id?: string
          last_error_code?: string | null
          last_error_message?: string | null
          next_attempt_at?: string
          postmark_message_id?: string | null
          sent_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          id?: string
          last_error_code?: string | null
          last_error_message?: string | null
          next_attempt_at?: string
          postmark_message_id?: string | null
          sent_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      organisations: {
        Row: {
          address_line_1: string | null
          address_line_2: string | null
          banner_path: string | null
          city: string | null
          contact_department: string | null
          contact_email: string | null
          contact_first_name: string | null
          contact_job_title: string | null
          contact_name: string | null
          contact_phone: string | null
          contact_surname: string | null
          country: string | null
          country_of_registration: string | null
          created_at: string | null
          created_by: string | null
          email_domain: string | null
          employee_count: number | null
          external_reference: string | null
          general_email: string | null
          id: string
          industry: string | null
          legal_name: string | null
          logo_path: string | null
          main_phone: string | null
          name: string
          organisation_type: string | null
          owner_profile_id: string | null
          phone: string | null
          postal_code: string | null
          preferred_locale: string
          province: string | null
          registered_address: string | null
          registration_number: string | null
          size: number | null
          status: string
          timezone: string
          trading_name: string | null
          updated_at: string
          website: string | null
          year_established: number | null
        }
        ComputedFields: never
        Insert: {
          address_line_1?: string | null
          address_line_2?: string | null
          banner_path?: string | null
          city?: string | null
          contact_department?: string | null
          contact_email?: string | null
          contact_first_name?: string | null
          contact_job_title?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_surname?: string | null
          country?: string | null
          country_of_registration?: string | null
          created_at?: string | null
          created_by?: string | null
          email_domain?: string | null
          employee_count?: number | null
          external_reference?: string | null
          general_email?: string | null
          id?: string
          industry?: string | null
          legal_name?: string | null
          logo_path?: string | null
          main_phone?: string | null
          name: string
          organisation_type?: string | null
          owner_profile_id?: string | null
          phone?: string | null
          postal_code?: string | null
          preferred_locale?: string
          province?: string | null
          registered_address?: string | null
          registration_number?: string | null
          size?: number | null
          status?: string
          timezone?: string
          trading_name?: string | null
          updated_at?: string
          website?: string | null
          year_established?: number | null
        }
        Update: {
          address_line_1?: string | null
          address_line_2?: string | null
          banner_path?: string | null
          city?: string | null
          contact_department?: string | null
          contact_email?: string | null
          contact_first_name?: string | null
          contact_job_title?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_surname?: string | null
          country?: string | null
          country_of_registration?: string | null
          created_at?: string | null
          created_by?: string | null
          email_domain?: string | null
          employee_count?: number | null
          external_reference?: string | null
          general_email?: string | null
          id?: string
          industry?: string | null
          legal_name?: string | null
          logo_path?: string | null
          main_phone?: string | null
          name?: string
          organisation_type?: string | null
          owner_profile_id?: string | null
          phone?: string | null
          postal_code?: string | null
          preferred_locale?: string
          province?: string | null
          registered_address?: string | null
          registration_number?: string | null
          size?: number | null
          status?: string
          timezone?: string
          trading_name?: string | null
          updated_at?: string
          website?: string | null
          year_established?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "organisations_owner_profile_id_fkey"
            columns: ["owner_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active: boolean | null
          branch: string | null
          created_at: string | null
          department: string | null
          email: string | null
          full_name: string | null
          hire_date: string | null
          id: string
          job_title: string | null
          location_site: string | null
          manager_id: string | null
          must_change_password: boolean
          onboarding_completed_at: string | null
          onboarding_email_message_id: string | null
          onboarding_email_sent_at: string | null
          onboarding_password_change_claimed_at: string | null
          org_id: string | null
          phone: string | null
          position: string | null
          role: string | null
          temporary_password_issued_at: string | null
          username: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          branch?: string | null
          created_at?: string | null
          department?: string | null
          email?: string | null
          full_name?: string | null
          hire_date?: string | null
          id: string
          job_title?: string | null
          location_site?: string | null
          manager_id?: string | null
          must_change_password?: boolean
          onboarding_completed_at?: string | null
          onboarding_email_message_id?: string | null
          onboarding_email_sent_at?: string | null
          onboarding_password_change_claimed_at?: string | null
          org_id?: string | null
          phone?: string | null
          position?: string | null
          role?: string | null
          temporary_password_issued_at?: string | null
          username?: string | null
        }
        Update: {
          active?: boolean | null
          branch?: string | null
          created_at?: string | null
          department?: string | null
          email?: string | null
          full_name?: string | null
          hire_date?: string | null
          id?: string
          job_title?: string | null
          location_site?: string | null
          manager_id?: string | null
          must_change_password?: boolean
          onboarding_completed_at?: string | null
          onboarding_email_message_id?: string | null
          onboarding_email_sent_at?: string | null
          onboarding_password_change_claimed_at?: string | null
          org_id?: string | null
          phone?: string | null
          position?: string | null
          role?: string | null
          temporary_password_issued_at?: string | null
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      survey: {
        Row: {
          analytics_excluded: boolean
          archived_at: string | null
          archived_by: string | null
          assessment_type: string
          created_at: string | null
          description: string | null
          email_invitations_enabled: boolean
          email_receipts_enabled: boolean
          email_reminders_enabled: boolean
          id: string
          is_full_culture_assessment: boolean
          live_end: string | null
          live_start: string | null
          open_link_enabled: boolean
          open_link_token: string
          org_id: string
          reminder_first_send_at: string | null
          reminder_frequency_days: number
          reminder_max_sends: number
          reminder_send_time: string
          reminder_timezone: string
          reminders_enabled: boolean
          sms_invitations_enabled: boolean
          sms_receipts_enabled: boolean
          sms_reminders_enabled: boolean
          status: string
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          analytics_excluded?: boolean
          archived_at?: string | null
          archived_by?: string | null
          assessment_type?: string
          created_at?: string | null
          description?: string | null
          email_invitations_enabled?: boolean
          email_receipts_enabled?: boolean
          email_reminders_enabled?: boolean
          id?: string
          is_full_culture_assessment?: boolean
          live_end?: string | null
          live_start?: string | null
          open_link_enabled?: boolean
          open_link_token?: string
          org_id: string
          reminder_first_send_at?: string | null
          reminder_frequency_days?: number
          reminder_max_sends?: number
          reminder_send_time?: string
          reminder_timezone?: string
          reminders_enabled?: boolean
          sms_invitations_enabled?: boolean
          sms_receipts_enabled?: boolean
          sms_reminders_enabled?: boolean
          status?: string
          title?: string
          updated_at?: string | null
        }
        Update: {
          analytics_excluded?: boolean
          archived_at?: string | null
          archived_by?: string | null
          assessment_type?: string
          created_at?: string | null
          description?: string | null
          email_invitations_enabled?: boolean
          email_receipts_enabled?: boolean
          email_reminders_enabled?: boolean
          id?: string
          is_full_culture_assessment?: boolean
          live_end?: string | null
          live_start?: string | null
          open_link_enabled?: boolean
          open_link_token?: string
          org_id?: string
          reminder_first_send_at?: string | null
          reminder_frequency_days?: number
          reminder_max_sends?: number
          reminder_send_time?: string
          reminder_timezone?: string
          reminders_enabled?: boolean
          sms_invitations_enabled?: boolean
          sms_receipts_enabled?: boolean
          sms_reminders_enabled?: boolean
          status?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "survey_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_access_events: {
        Row: {
          access_id: string
          access_type: string
          accessed_at: string
          id: string
          respondent_id: string
          survey_id: string
        }
        ComputedFields: never
        Insert: {
          access_id: string
          access_type: string
          accessed_at?: string
          id?: string
          respondent_id: string
          survey_id: string
        }
        Update: {
          access_id?: string
          access_type?: string
          accessed_at?: string
          id?: string
          respondent_id?: string
          survey_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_access_events_respondent_id_fkey"
            columns: ["respondent_id"]
            isOneToOne: false
            referencedRelation: "survey_respondents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_access_events_respondent_survey_fkey"
            columns: ["respondent_id", "survey_id"]
            isOneToOne: false
            referencedRelation: "survey_respondents"
            referencedColumns: ["id", "survey_id"]
          },
          {
            foreignKeyName: "survey_access_events_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "survey"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_email_events: {
        Row: {
          details: NonNullable<Json>
          event_key: string
          event_type: string
          id: string
          occurred_at: string
          postmark_message_id: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          details?: NonNullable<Json>
          event_key: string
          event_type: string
          id?: string
          occurred_at: string
          postmark_message_id: string
          received_at?: string
        }
        Update: {
          details?: NonNullable<Json>
          event_key?: string
          event_type?: string
          id?: string
          occurred_at?: string
          postmark_message_id?: string
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_email_events_postmark_message_id_fkey"
            columns: ["postmark_message_id"]
            isOneToOne: false
            referencedRelation: "survey_email_messages"
            referencedColumns: ["postmark_message_id"]
          },
        ]
      }
      survey_email_messages: {
        Row: {
          accepted_at: string
          bounced_at: string | null
          created_at: string
          delivered_at: string | null
          email_type: string
          first_clicked_at: string | null
          first_opened_at: string | null
          last_event_at: string | null
          message_stream: string | null
          organisation_id: string
          postmark_message_id: string
          respondent_id: string
          spam_complaint_at: string | null
          survey_id: string
          tag: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          bounced_at?: string | null
          created_at?: string
          delivered_at?: string | null
          email_type: string
          first_clicked_at?: string | null
          first_opened_at?: string | null
          last_event_at?: string | null
          message_stream?: string | null
          organisation_id: string
          postmark_message_id: string
          respondent_id: string
          spam_complaint_at?: string | null
          survey_id: string
          tag?: string | null
        }
        Update: {
          accepted_at?: string
          bounced_at?: string | null
          created_at?: string
          delivered_at?: string | null
          email_type?: string
          first_clicked_at?: string | null
          first_opened_at?: string | null
          last_event_at?: string | null
          message_stream?: string | null
          organisation_id?: string
          postmark_message_id?: string
          respondent_id?: string
          spam_complaint_at?: string | null
          survey_id?: string
          tag?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "survey_email_messages_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_email_messages_respondent_survey_fkey"
            columns: ["respondent_id", "survey_id"]
            isOneToOne: false
            referencedRelation: "survey_respondents"
            referencedColumns: ["id", "survey_id"]
          },
          {
            foreignKeyName: "survey_email_messages_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "survey"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_questions: {
        Row: {
          created_at: string | null
          dimension: string | null
          hint: string | null
          id: string
          options: Json | null
          order_num: number
          question_type: string
          survey_id: string
          text: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          dimension?: string | null
          hint?: string | null
          id?: string
          options?: Json | null
          order_num?: number
          question_type?: string
          survey_id: string
          text: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          dimension?: string | null
          hint?: string | null
          id?: string
          options?: Json | null
          order_num?: number
          question_type?: string
          survey_id?: string
          text?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "survey_questions_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "survey"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_respondents: {
        Row: {
          access_count: number
          completion_duration_seconds: number | null
          department: string | null
          draft_answers: Json | null
          draft_saved_at: string | null
          email: string
          first_accessed_at: string | null
          id: string
          invited_at: string | null
          job_grade: string | null
          job_title: string | null
          last_accessed_at: string | null
          last_reminder_attempted_at: string | null
          last_reminder_error: string | null
          name: string | null
          reminded_at: string | null
          reminder_count: number
          response_timing: string | null
          source: string
          started_at: string | null
          submitted_at: string | null
          survey_id: string
          tenure: string | null
          token: string
          used: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          access_count?: number
          completion_duration_seconds?: number | null
          department?: string | null
          draft_answers?: Json | null
          draft_saved_at?: string | null
          email: string
          first_accessed_at?: string | null
          id?: string
          invited_at?: string | null
          job_grade?: string | null
          job_title?: string | null
          last_accessed_at?: string | null
          last_reminder_attempted_at?: string | null
          last_reminder_error?: string | null
          name?: string | null
          reminded_at?: string | null
          reminder_count?: number
          response_timing?: string | null
          source?: string
          started_at?: string | null
          submitted_at?: string | null
          survey_id: string
          tenure?: string | null
          token?: string
          used?: boolean
          user_id?: string | null
        }
        Update: {
          access_count?: number
          completion_duration_seconds?: number | null
          department?: string | null
          draft_answers?: Json | null
          draft_saved_at?: string | null
          email?: string
          first_accessed_at?: string | null
          id?: string
          invited_at?: string | null
          job_grade?: string | null
          job_title?: string | null
          last_accessed_at?: string | null
          last_reminder_attempted_at?: string | null
          last_reminder_error?: string | null
          name?: string | null
          reminded_at?: string | null
          reminder_count?: number
          response_timing?: string | null
          source?: string
          started_at?: string | null
          submitted_at?: string | null
          survey_id?: string
          tenure?: string | null
          token?: string
          used?: boolean
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "survey_respondents_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "survey"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_responses: {
        Row: {
          answers: NonNullable<Json>
          id: string
          receipt_email_attempted_at: string | null
          receipt_email_message_id: string | null
          receipt_email_sent_at: string | null
          respondent_id: string
          submitted_at: string | null
          survey_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          id?: string
          receipt_email_attempted_at?: string | null
          receipt_email_message_id?: string | null
          receipt_email_sent_at?: string | null
          respondent_id: string
          submitted_at?: string | null
          survey_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          id?: string
          receipt_email_attempted_at?: string | null
          receipt_email_message_id?: string | null
          receipt_email_sent_at?: string | null
          respondent_id?: string
          submitted_at?: string | null
          survey_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_responses_respondent_id_fkey"
            columns: ["respondent_id"]
            isOneToOne: true
            referencedRelation: "survey_respondents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_responses_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "survey"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_result_themes: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          published: boolean
          sort_order: number
          summary: string
          survey_id: string
          theme: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          published?: boolean
          sort_order?: number
          summary: string
          survey_id: string
          theme: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          published?: boolean
          sort_order?: number
          summary?: string
          survey_id?: string
          theme?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_result_themes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_result_themes_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "survey"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_review_comments: {
        Row: {
          author_profile_id: string
          body: string
          created_at: string
          id: string
          parent_comment_id: string | null
          question_id: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          survey_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_profile_id: string
          body: string
          created_at?: string
          id?: string
          parent_comment_id?: string | null
          question_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          survey_id: string
          updated_at?: string
        }
        Update: {
          author_profile_id?: string
          body?: string
          created_at?: string
          id?: string
          parent_comment_id?: string | null
          question_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          survey_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_review_comments_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_review_comments_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "survey_review_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_review_comments_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "survey_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_review_comments_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_review_comments_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "survey"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_template_questions: {
        Row: {
          created_at: string
          dimension: string | null
          hint: string | null
          id: string
          options: Json | null
          order_num: number
          question_type: string
          template_id: string
          text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dimension?: string | null
          hint?: string | null
          id?: string
          options?: Json | null
          order_num?: number
          question_type?: string
          template_id: string
          text: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          dimension?: string | null
          hint?: string | null
          id?: string
          options?: Json | null
          order_num?: number
          question_type?: string
          template_id?: string
          text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_template_questions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "survey_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_templates: {
        Row: {
          active: boolean
          archived_at: string | null
          archived_by: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          org_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          archived_at?: string | null
          archived_by?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          org_id?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          archived_at?: string | null
          archived_by?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          org_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_templates_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_survey_review_comment: {
        Args: { p_body: string; p_question_id: string; p_survey_id: string }
        Returns: string
      }
      can_manage_result_themes: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_read_news_update: {
        Args: { p_news_update_id: string }
        Returns: boolean
      }
      can_read_survey_engagement: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      claim_onboarding_email_jobs: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          id: string
          user_id: string
        }[]
      }
      client_email_mfa_verified: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      enforce_client_email_mfa: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      get_email_by_username: { Args: { p_username: string }; Returns: string }
      get_my_org: { Args: Record<PropertyKey, never>; Returns: string }
      get_my_organisation_owner_dashboard: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_people: number
          closed_assessments: number
          completed_assignments: number
          completion_rate: number
          live_assessments: number
          organisation_id: string
          organisation_name: string
          scheduled_assessments: number
          started_assignments: number
          total_assessments: number
          total_assignments: number
          total_people: number
        }[]
      }
      get_my_role: { Args: Record<PropertyKey, never>; Returns: string }
      get_open_survey_bundle: { Args: { p_open_token: string }; Returns: Json }
      get_survey_assignment_bundle: { Args: { p_token: string }; Returns: Json }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_superadmin: { Args: Record<PropertyKey, never>; Returns: boolean }
      list_client_dimension_score_history: {
        Args: { p_organisation_id?: string }
        Returns: {
          assessment_date: string
          assessment_type: string
          dimension: string
          response_count: number
          score: number
          survey_id: string
          survey_title: string
        }[]
      }
      list_client_open_theme_history: {
        Args: { p_organisation_id?: string }
        Returns: {
          assessment_date: string
          assessment_type: string
          prompt_count: number
          response_count: number
          survey_id: string
          survey_title: string
          theme: string
        }[]
      }
      list_client_theme_summaries: {
        Args: { p_organisation_id?: string }
        Returns: {
          assessment_date: string
          assessment_type: string
          sort_order: number
          summary: string
          survey_id: string
          survey_title: string
          theme: string
        }[]
      }
      list_impersonation_audit: {
        Args: { p_limit?: number }
        Returns: {
          end_reason: string
          ended_at: string
          expires_at: string
          id: string
          impersonator_email: string
          impersonator_id: string
          impersonator_name: string
          ip_address: string
          started_at: string
          target_email: string
          target_name: string
          target_user_id: string
          user_agent: string
        }[]
      }
      list_my_auth_sessions: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          id: string
          ip_address: string
          is_current: boolean
          updated_at: string
          user_agent: string
        }[]
      }
      list_my_culture_score_history: {
        Args: Record<PropertyKey, never>
        Returns: {
          assessment_date: string
          response_count: number
          score: number
          survey_id: string
          survey_title: string
        }[]
      }
      list_my_home_feed: {
        Args: Record<PropertyKey, never>
        Returns: {
          destination_id: string
          destination_type: string
          due_at: string
          is_read: boolean
          kind: string
          message: string
          notification_key: string
          occurred_at: string
          organisation_id: string
          priority: string
          question_id: string
          survey_id: string
          title: string
        }[]
      }
      list_my_organisation_assessment_questions: {
        Args: { p_survey_id: string }
        Returns: {
          dimension: string
          hint: string
          id: string
          options: Json
          question_order: number
          question_text: string
          question_type: string
        }[]
      }
      list_my_organisation_assessments: {
        Args: Record<PropertyKey, never>
        Returns: {
          assessment_type: string
          assigned_count: number
          completed_count: number
          completion_rate: number
          id: string
          live_end: string
          live_start: string
          started_count: number
          status: string
          title: string
        }[]
      }
      list_my_organisation_dimension_scores: {
        Args: Record<PropertyKey, never>
        Returns: {
          assessment_date: string
          assessment_type: string
          dimension: string
          response_count: number
          score: number
          survey_id: string
          survey_title: string
        }[]
      }
      list_my_organisation_people: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          branch: string
          created_at: string
          department: string
          email: string
          full_name: string
          id: string
          job_title: string
          location_site: string
          manager_name: string
          position: string
        }[]
      }
      list_my_profile_managers: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          label: string
        }[]
      }
      list_organisation_culture_score_history: {
        Args: { p_organisation_id: string }
        Returns: {
          assessment_date: string
          response_count: number
          score: number
          survey_id: string
          survey_title: string
        }[]
      }
      list_survey_engagement_funnel: {
        Args: { p_organisation_id?: string; p_survey_id?: string }
        Returns: {
          abandoned_count: number
          accessed_count: number
          assigned_count: number
          bounced_count: number
          clicked_count: number
          completed_count: number
          delivered_count: number
          email_sent_count: number
          opened_count: number
          repeat_access_count: number
          spam_complaint_count: number
          started_count: number
        }[]
      }
      list_survey_review_comments: {
        Args: { p_survey_id: string }
        Returns: {
          author_name: string
          author_role: string
          body: string
          created_at: string
          id: string
          parent_comment_id: string
          question_id: string
          resolved_at: string
          status: string
          survey_id: string
          updated_at: string
        }[]
      }
      mark_all_home_notifications_read: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      mark_home_notification_read: {
        Args: { p_notification_key: string }
        Returns: undefined
      }
      record_survey_access: {
        Args: { p_access_id: string; p_token: string }
        Returns: {
          access_count: number
          access_type: string
          first_accessed_at: string
          last_accessed_at: string
          respondent_id: string
        }[]
      }
      record_survey_email_event: {
        Args: {
          p_details?: Json
          p_event_key: string
          p_event_type: string
          p_occurred_at: string
          p_postmark_message_id: string
        }
        Returns: boolean
      }
      record_survey_email_message: {
        Args: {
          p_accepted_at?: string
          p_email_type: string
          p_message_stream?: string
          p_organisation_id: string
          p_postmark_message_id: string
          p_respondent_id: string
          p_survey_id: string
          p_tag?: string
        }
        Returns: string
      }
      register_open_respondent: {
        Args: {
          p_department: string
          p_job_grade: string
          p_job_title: string
          p_name?: string
          p_open_token: string
          p_tenure: string
        }
        Returns: {
          respondent_token: string
        }[]
      }
      reply_survey_review_comment: {
        Args: { p_body: string; p_parent_comment_id: string }
        Returns: string
      }
      require_my_organisation_owner_scope: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      revoke_my_auth_session: {
        Args: { p_session_id: string }
        Returns: boolean
      }
      save_news_update: {
        Args: {
          p_body: string
          p_id: string
          p_organisation_ids: string[]
          p_published: boolean
          p_summary: string
          p_title: string
        }
        Returns: string
      }
      save_survey_draft: {
        Args: { p_answers: Json; p_token: string }
        Returns: {
          draft_saved_at: string
          respondent_id: string
          started_at: string
        }[]
      }
      save_survey_result_theme: {
        Args: {
          p_id: string
          p_published: boolean
          p_sort_order?: number
          p_summary: string
          p_survey_id: string
          p_theme: string
        }
        Returns: string
      }
      set_survey_review_comment_resolved: {
        Args: { p_comment_id: string; p_resolved: boolean }
        Returns: undefined
      }
      start_survey_response: {
        Args: { p_token: string }
        Returns: {
          respondent_id: string
          started_at: string
        }[]
      }
      submit_survey_response: {
        Args: { p_answers: Json; p_token: string }
        Returns: Json
      }
      survey_accepting_responses: {
        Args: { p_respondent_id: string; p_survey_id: string }
        Returns: boolean
      }
      temporary_access_state: {
        Args: { p_action: string; p_session_id: string; p_user_id: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
