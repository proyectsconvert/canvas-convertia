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
      _applied_migrations: {
        Row: {
          applied_at: string
          filename: string
        }
        Insert: {
          applied_at?: string
          filename: string
        }
        Update: {
          applied_at?: string
          filename?: string
        }
        Relationships: []
      }
      ai_access_blocks: {
        Row: {
          created_at: string
          reason: string
          tenant_id: string
        }
        Insert: {
          created_at?: string
          reason: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          reason?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_access_blocks_tenant_id_fkey"
            columns: ["tenant_id"]
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      app_errors: {
        Row: {
          context: Json
          created_at: string
          id: number
          message: string
          resolved: boolean
          route: string | null
          source: string
          stack: string | null
          tenant_id: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          context?: Json
          created_at?: string
          id?: never
          message: string
          resolved?: boolean
          route?: string | null
          source?: string
          stack?: string | null
          tenant_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          context?: Json
          created_at?: string
          id?: never
          message?: string
          resolved?: boolean
          route?: string | null
          source?: string
          stack?: string | null
          tenant_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      campaign_members: {
        Row: {
          campaign_id: string
          created_at: string
          user_id: string
        }
        Insert: {
          campaign_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_members_campaign_id_fkey"
            columns: ["campaign_id"]
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_modules: {
        Row: {
          description: string
          id: number
          position: number
          title: string
        }
        Insert: {
          description: string
          id?: number
          position: number
          title: string
        }
        Update: {
          description?: string
          id?: number
          position?: number
          title?: string
        }
        Relationships: []
      }
      campaign_routes: {
        Row: {
          campaign_id: string
          has_draft: boolean
          published_at: string | null
          published_snapshot: Json | null
          status: string
          tenant_id: string | null
          updated_at: string
          updated_by: string | null
          version: number
        }
        Insert: {
          campaign_id: string
          has_draft?: boolean
          published_at?: string | null
          published_snapshot?: Json | null
          status?: string
          tenant_id?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          campaign_id?: string
          has_draft?: boolean
          published_at?: string | null
          published_snapshot?: Json | null
          status?: string
          tenant_id?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "campaign_routes_campaign_id_fkey"
            columns: ["campaign_id"]
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_routes_tenant_id_fkey"
            columns: ["tenant_id"]
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_stage_courses: {
        Row: {
          course_id: string
          position: number
          stage_id: string
        }
        Insert: {
          course_id: string
          position?: number
          stage_id: string
        }
        Update: {
          course_id?: string
          position?: number
          stage_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_stage_courses_course_id_fkey"
            columns: ["course_id"]
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_stage_courses_stage_id_fkey"
            columns: ["stage_id"]
            referencedRelation: "campaign_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_stage_texts: {
        Row: {
          campaign_id: string
          description: string
          position: number
          title: string
          updated_at: string
        }
        Insert: {
          campaign_id: string
          description?: string
          position: number
          title: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          description?: string
          position?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_stage_texts_campaign_id_fkey"
            columns: ["campaign_id"]
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_stages: {
        Row: {
          archived: boolean
          campaign_id: string
          created_at: string
          declaration_text: string
          declaration_version: number
          description: string
          id: string
          kind: string
          position: number
          required: boolean
          tenant_id: string | null
          title: string
        }
        Insert: {
          archived?: boolean
          campaign_id: string
          created_at?: string
          declaration_text?: string
          declaration_version?: number
          description?: string
          id?: string
          kind?: string
          position?: number
          required?: boolean
          tenant_id?: string | null
          title: string
        }
        Update: {
          archived?: boolean
          campaign_id?: string
          created_at?: string
          declaration_text?: string
          declaration_version?: number
          description?: string
          id?: string
          kind?: string
          position?: number
          required?: boolean
          tenant_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_stages_campaign_id_fkey"
            columns: ["campaign_id"]
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_stages_tenant_id_fkey"
            columns: ["tenant_id"]
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          active: boolean
          country_code: string
          created_at: string
          id: string
          mark: string
          mark_bg: string
          mark_fg: string
          name: string
          slug: string
          tenant_id: string | null
        }
        Insert: {
          active?: boolean
          country_code: string
          created_at?: string
          id?: string
          mark: string
          mark_bg?: string
          mark_fg?: string
          name: string
          slug: string
          tenant_id?: string | null
        }
        Update: {
          active?: boolean
          country_code?: string
          created_at?: string
          id?: string
          mark?: string
          mark_bg?: string
          mark_fg?: string
          name?: string
          slug?: string
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_country_code_fkey"
            columns: ["country_code"]
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "campaigns_tenant_id_fkey"
            columns: ["tenant_id"]
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      certificate_signatures: {
        Row: {
          certificate_id: string
          id: string
          image: string
          kind: string
          signed_at: string
          signer_id: string
          signer_name: string
          signer_role: string
        }
        Insert: {
          certificate_id: string
          id?: string
          image: string
          kind: string
          signed_at?: string
          signer_id: string
          signer_name?: string
          signer_role?: string
        }
        Update: {
          certificate_id?: string
          id?: string
          image?: string
          kind?: string
          signed_at?: string
          signer_id?: string
          signer_name?: string
          signer_role?: string
        }
        Relationships: [
          {
            foreignKeyName: "certificate_signatures_certificate_id_fkey"
            columns: ["certificate_id"]
            referencedRelation: "certificates"
            referencedColumns: ["id"]
          },
        ]
      }
      certificate_templates: {
        Row: {
          created_at: string
          created_by: string | null
          design: Json
          id: string
          is_default: boolean
          name: string
          tenant_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          design?: Json
          id?: string
          is_default?: boolean
          name: string
          tenant_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          design?: Json
          id?: string
          is_default?: boolean
          name?: string
          tenant_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "certificate_templates_tenant_id_fkey"
            columns: ["tenant_id"]
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      certificates: {
        Row: {
          code: string
          course_id: string
          design_snapshot: Json | null
          expires_at: string | null
          id: string
          issued_at: string
          revoked_at: string | null
          revoked_by: string | null
          revoked_reason: string | null
          status: string
          user_id: string
        }
        Insert: {
          code?: string
          course_id: string
          design_snapshot?: Json | null
          expires_at?: string | null
          id?: string
          issued_at?: string
          revoked_at?: string | null
          revoked_by?: string | null
          revoked_reason?: string | null
          status?: string
          user_id: string
        }
        Update: {
          code?: string
          course_id?: string
          design_snapshot?: Json | null
          expires_at?: string | null
          id?: string
          issued_at?: string
          revoked_at?: string | null
          revoked_by?: string | null
          revoked_reason?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "certificates_course_id_fkey"
            columns: ["course_id"]
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      countries: {
        Row: {
          active: boolean
          code: string
          name: string
          sort: number
        }
        Insert: {
          active?: boolean
          code: string
          name: string
          sort?: number
        }
        Update: {
          active?: boolean
          code?: string
          name?: string
          sort?: number
        }
        Relationships: []
      }
      course_assignments: {
        Row: {
          campaign_id: string | null
          course_id: string
          created_at: string
          due_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"] | null
          user_id: string | null
        }
        Insert: {
          campaign_id?: string | null
          course_id: string
          created_at?: string
          due_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"] | null
          user_id?: string | null
        }
        Update: {
          campaign_id?: string | null
          course_id?: string
          created_at?: string
          due_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"] | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "course_assignments_campaign_id_fkey"
            columns: ["campaign_id"]
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_assignments_course_id_fkey"
            columns: ["course_id"]
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_modules: {
        Row: {
          course_id: string
          id: string
          position: number
          title: string
        }
        Insert: {
          course_id: string
          id?: string
          position?: number
          title: string
        }
        Update: {
          course_id?: string
          id?: string
          position?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_modules_course_id_fkey"
            columns: ["course_id"]
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          ai_context: Json
          campaign_id: string | null
          certificate_hours: number
          certificate_template_id: string | null
          created_by: string | null
          description: string
          id: string
          is_institutional: boolean
          is_template: boolean
          kind: string
          max_attempts: number
          pass_score: number
          quiz_minutes: number
          reveal_policy: string
          slug: string
          sort: number
          status: string
          summary: string
          tenant_id: string | null
          title: string
          tone: string
          updated_at: string
          xp: number
        }
        Insert: {
          ai_context?: Json
          campaign_id?: string | null
          certificate_hours?: number
          certificate_template_id?: string | null
          created_by?: string | null
          description?: string
          id?: string
          is_institutional?: boolean
          is_template?: boolean
          kind?: string
          max_attempts?: number
          pass_score?: number
          quiz_minutes?: number
          reveal_policy?: string
          slug?: string
          sort?: number
          status?: string
          summary?: string
          tenant_id?: string | null
          title: string
          tone?: string
          updated_at?: string
          xp?: number
        }
        Update: {
          ai_context?: Json
          campaign_id?: string | null
          certificate_hours?: number
          certificate_template_id?: string | null
          created_by?: string | null
          description?: string
          id?: string
          is_institutional?: boolean
          is_template?: boolean
          kind?: string
          max_attempts?: number
          pass_score?: number
          quiz_minutes?: number
          reveal_policy?: string
          slug?: string
          sort?: number
          status?: string
          summary?: string
          tenant_id?: string | null
          title?: string
          tone?: string
          updated_at?: string
          xp?: number
        }
        Relationships: [
          {
            foreignKeyName: "courses_campaign_id_fkey"
            columns: ["campaign_id"]
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_certificate_template_id_fkey"
            columns: ["certificate_template_id"]
            referencedRelation: "certificate_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_tenant_id_fkey"
            columns: ["tenant_id"]
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      document_versions: {
        Row: {
          author_id: string | null
          document_id: string
          external_url: string | null
          extracted_text: string
          file_path: string
          id: string
          mime: string | null
          note: string
          saved_at: string
          saved_by: string | null
          size_bytes: number | null
          title: string
          version: number
        }
        Insert: {
          author_id?: string | null
          document_id: string
          external_url?: string | null
          extracted_text?: string
          file_path: string
          id?: string
          mime?: string | null
          note?: string
          saved_at?: string
          saved_by?: string | null
          size_bytes?: number | null
          title: string
          version: number
        }
        Update: {
          author_id?: string | null
          document_id?: string
          external_url?: string | null
          extracted_text?: string
          file_path?: string
          id?: string
          mime?: string | null
          note?: string
          saved_at?: string
          saved_by?: string | null
          size_bytes?: number | null
          title?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_versions_document_id_fkey"
            columns: ["document_id"]
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          campaign_id: string | null
          created_at: string
          created_by: string
          external_url: string | null
          extracted_text: string
          file_path: string
          id: string
          mime: string | null
          size_bytes: number | null
          tenant_id: string | null
          title: string
          topic: string
          version: number
          version_author: string | null
          version_note: string
        }
        Insert: {
          campaign_id?: string | null
          created_at?: string
          created_by: string
          external_url?: string | null
          extracted_text?: string
          file_path: string
          id?: string
          mime?: string | null
          size_bytes?: number | null
          tenant_id?: string | null
          title: string
          topic?: string
          version?: number
          version_author?: string | null
          version_note?: string
        }
        Update: {
          campaign_id?: string | null
          created_at?: string
          created_by?: string
          external_url?: string | null
          extracted_text?: string
          file_path?: string
          id?: string
          mime?: string | null
          size_bytes?: number | null
          tenant_id?: string | null
          title?: string
          topic?: string
          version?: number
          version_author?: string | null
          version_note?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_campaign_id_fkey"
            columns: ["campaign_id"]
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_tenant_id_fkey"
            columns: ["tenant_id"]
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_misses: {
        Row: {
          course_id: string
          id: string
          missed_at: string
          question_id: string
          user_id: string
        }
        Insert: {
          course_id: string
          id?: string
          missed_at?: string
          question_id: string
          user_id: string
        }
        Update: {
          course_id?: string
          id?: string
          missed_at?: string
          question_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_misses_course_id_fkey"
            columns: ["course_id"]
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_misses_question_id_fkey"
            columns: ["question_id"]
            referencedRelation: "quiz_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_events: {
        Row: {
          activity_key: string
          created_at: string
          id: string
          points: number
          user_id: string
        }
        Insert: {
          activity_key: string
          created_at?: string
          id?: string
          points?: number
          user_id: string
        }
        Update: {
          activity_key?: string
          created_at?: string
          id?: string
          points?: number
          user_id?: string
        }
        Relationships: []
      }
      lesson_progress: {
        Row: {
          completed_at: string
          lesson_id: string
          user_id: string
        }
        Insert: {
          completed_at?: string
          lesson_id: string
          user_id: string
        }
        Update: {
          completed_at?: string
          lesson_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_progress_lesson_id_fkey"
            columns: ["lesson_id"]
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_documents: {
        Row: {
          document_id: string
          id: string
          lesson_id: string
          position: number
        }
        Insert: {
          document_id: string
          id?: string
          lesson_id: string
          position?: number
        }
        Update: {
          document_id?: string
          id?: string
          lesson_id?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "lesson_documents_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_documents_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_quiz_attempts: {
        Row: {
          created_at: string
          id: string
          lesson_id: string
          passed: boolean
          score: number
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          lesson_id: string
          passed: boolean
          score: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lesson_id?: string
          passed?: boolean
          score?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_quiz_attempts_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_quiz_keys: {
        Row: {
          correct: number[]
          explanation: string
          question_id: string
        }
        Insert: {
          correct?: number[]
          explanation?: string
          question_id: string
        }
        Update: {
          correct?: number[]
          explanation?: string
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_quiz_keys_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: true
            referencedRelation: "lesson_quiz_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      lesson_quiz_questions: {
        Row: {
          id: string
          lesson_id: string
          options: Json
          position: number
          prompt: string
          qtype: string
        }
        Insert: {
          id?: string
          lesson_id: string
          options?: Json
          position?: number
          prompt: string
          qtype?: string
        }
        Update: {
          id?: string
          lesson_id?: string
          options?: Json
          position?: number
          prompt?: string
          qtype?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_quiz_questions_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      lessons: {
        Row: {
          content: string
          document_id: string | null
          id: string
          module_id: string
          position: number
          quiz_pass_score: number
          title: string
          video_url: string | null
        }
        Insert: {
          content?: string
          document_id?: string | null
          id?: string
          module_id: string
          position?: number
          quiz_pass_score?: number
          title: string
          video_url?: string | null
        }
        Update: {
          content?: string
          document_id?: string | null
          id?: string
          module_id?: string
          position?: number
          quiz_pass_score?: number
          title?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lessons_document_id_fkey"
            columns: ["document_id"]
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lessons_module_id_fkey"
            columns: ["module_id"]
            referencedRelation: "course_modules"
            referencedColumns: ["id"]
          },
        ]
      }
      password_reset_requests: {
        Row: {
          created_at: string
          email: string
          email_error: string | null
          email_status: string
          id: string
          resolved_at: string | null
          resolved_by: string | null
          source: string
          status: string
          tenant_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          email: string
          email_error?: string | null
          email_status?: string
          id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          source?: string
          status?: string
          tenant_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          email_error?: string | null
          email_status?: string
          id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          source?: string
          status?: string
          tenant_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "password_reset_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: []
      }
      profiles: {
        Row: {
          country_code: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          must_change_password: boolean
          tenant_id: string | null
        }
        Insert: {
          country_code?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id: string
          must_change_password?: boolean
          tenant_id?: string | null
        }
        Update: {
          country_code?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          must_change_password?: boolean
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_tenant_id_fkey"
            columns: ["tenant_id"]
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_answer_keys: {
        Row: {
          correct: number[]
          explanation: string
          question_id: string
        }
        Insert: {
          correct?: number[]
          explanation?: string
          question_id: string
        }
        Update: {
          correct?: number[]
          explanation?: string
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_answer_keys_question_id_fkey"
            columns: ["question_id"]
            referencedRelation: "quiz_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_attempts: {
        Row: {
          client_token: string | null
          course_id: string
          created_at: string
          id: string
          passed: boolean
          result: Json | null
          score: number
          user_id: string
        }
        Insert: {
          client_token?: string | null
          course_id: string
          created_at?: string
          id?: string
          passed: boolean
          result?: Json | null
          score: number
          user_id: string
        }
        Update: {
          client_token?: string | null
          course_id?: string
          created_at?: string
          id?: string
          passed?: boolean
          result?: Json | null
          score?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_course_id_fkey"
            columns: ["course_id"]
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_questions: {
        Row: {
          course_id: string
          id: string
          options: Json
          position: number
          prompt: string
          qtype: string
        }
        Insert: {
          course_id: string
          id?: string
          options?: Json
          position?: number
          prompt: string
          qtype?: string
        }
        Update: {
          course_id?: string
          id?: string
          options?: Json
          position?: number
          prompt?: string
          qtype?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_questions_course_id_fkey"
            columns: ["course_id"]
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_sessions: {
        Row: {
          course_id: string
          started_at: string
          user_id: string
        }
        Insert: {
          course_id: string
          started_at?: string
          user_id: string
        }
        Update: {
          course_id?: string
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_sessions_course_id_fkey"
            columns: ["course_id"]
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      resource_assignments: {
        Row: {
          created_at: string
          resource_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          resource_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          resource_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "resource_assignments_resource_id_fkey"
            columns: ["resource_id"]
            referencedRelation: "resources"
            referencedColumns: ["id"]
          },
        ]
      }
      resources: {
        Row: {
          body: string
          campaign_id: string
          created_at: string
          created_by: string
          file_path: string | null
          id: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          body?: string
          campaign_id: string
          created_at?: string
          created_by: string
          file_path?: string | null
          id?: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          campaign_id?: string
          created_at?: string
          created_by?: string
          file_path?: string | null
          id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "resources_campaign_id_fkey"
            columns: ["campaign_id"]
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      review_cards: {
        Row: {
          due_at: string
          ease: number
          interval_days: number
          lapses: number
          last_grade: string | null
          last_reviewed_at: string | null
          question_id: string
          reps: number
          user_id: string
        }
        Insert: {
          due_at?: string
          ease?: number
          interval_days?: number
          lapses?: number
          last_grade?: string | null
          last_reviewed_at?: string | null
          question_id: string
          reps?: number
          user_id: string
        }
        Update: {
          due_at?: string
          ease?: number
          interval_days?: number
          lapses?: number
          last_grade?: string | null
          last_reviewed_at?: string | null
          question_id?: string
          reps?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_cards_question_id_fkey"
            columns: ["question_id"]
            referencedRelation: "quiz_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      review_log: {
        Row: {
          grade: string
          id: string
          question_id: string
          reviewed_at: string
          user_id: string
        }
        Insert: {
          grade: string
          id?: string
          question_id: string
          reviewed_at?: string
          user_id: string
        }
        Update: {
          grade?: string
          id?: string
          question_id?: string
          reviewed_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_log_question_id_fkey"
            columns: ["question_id"]
            referencedRelation: "quiz_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      review_reminder_prefs: {
        Row: {
          frequency: string
          hour: number
          timezone: string
          updated_at: string
          user_id: string
          weekday: number
        }
        Insert: {
          frequency?: string
          hour?: number
          timezone?: string
          updated_at?: string
          user_id: string
          weekday?: number
        }
        Update: {
          frequency?: string
          hour?: number
          timezone?: string
          updated_at?: string
          user_id?: string
          weekday?: number
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          action: string
          allowed: boolean
          role: Database["public"]["Enums"]["app_role"]
        }
        Insert: {
          action: string
          allowed?: boolean
          role: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          action?: string
          allowed?: boolean
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      roles: {
        Row: {
          created_at: string
          is_system: boolean
          key: string
          label: string
          sort: number
        }
        Insert: {
          created_at?: string
          is_system?: boolean
          key: string
          label: string
          sort?: number
        }
        Update: {
          created_at?: string
          is_system?: boolean
          key?: string
          label?: string
          sort?: number
        }
        Relationships: []
      }
      stage_acceptances: {
        Row: {
          accepted_at: string
          stage_id: string
          user_id: string
          version: number
        }
        Insert: {
          accepted_at?: string
          stage_id: string
          user_id: string
          version: number
        }
        Update: {
          accepted_at?: string
          stage_id?: string
          user_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "stage_acceptances_stage_id_fkey"
            columns: ["stage_id"]
            referencedRelation: "campaign_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_role_permissions: {
        Row: {
          action: string
          allowed: boolean
          role: Database["public"]["Enums"]["app_role"]
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          action: string
          allowed: boolean
          role: Database["public"]["Enums"]["app_role"]
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          action?: string
          allowed?: boolean
          role?: Database["public"]["Enums"]["app_role"]
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_role_permissions_tenant_id_fkey"
            columns: ["tenant_id"]
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          active: boolean
          created_at: string
          id: string
          identity: Json
          name: string
          system_name: string
          tagline: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          identity?: Json
          name: string
          system_name?: string
          tagline?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          identity?: Json
          name?: string
          system_name?: string
          tagline?: string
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
      accept_stage: { Args: { _stage: string }; Returns: undefined }
      apply_institution_identity: {
        Args: { _tenant: string }
        Returns: undefined
      }
      can_access_campaign: {
        Args: { _campaign_id: string; _user_id: string }
        Returns: boolean
      }
      can_access_tenant: {
        Args: { _tenant: string; _user: string }
        Returns: boolean
      }
      can_delete_document: {
        Args: { _doc: string; _user: string }
        Returns: boolean
      }
      can_delete_document_object: {
        Args: { _name: string; _owner: string }
        Returns: boolean
      }
      can_edit_course: { Args: { _user_id: string }; Returns: boolean }
      can_manage_document: {
        Args: { _doc: string; _user: string }
        Returns: boolean
      }
      can_modify_course: {
        Args: { _course: string; _user: string }
        Returns: boolean
      }
      can_read_document_object: { Args: { _name: string }; Returns: boolean }
      can_see_course: {
        Args: { _course_id: string; _user_id: string }
        Returns: boolean
      }
      can_view_route: {
        Args: { _campaign: string; _user: string }
        Returns: boolean
      }
      can_view_user: {
        Args: { _target: string; _viewer: string }
        Returns: boolean
      }
      clone_course: {
        Args: { _as_template: boolean; _campaign: string; _source: string }
        Returns: string
      }
      complete_password_change: { Args: never; Returns: undefined }
      course_complete: {
        Args: { _course: string; _user: string }
        Returns: boolean
      }
      course_has_activity: { Args: { _course: string }; Returns: boolean }
      course_route_open: {
        Args: { _course: string; _user: string }
        Returns: boolean
      }
      course_scope: {
        Args: { _course: string; _user: string }
        Returns: boolean
      }
      create_role: { Args: { _label: string }; Returns: string }
      default_temp_password: { Args: never; Returns: string }
      delete_role: { Args: { _key: string }; Returns: undefined }
      formal_quiz_finished: {
        Args: { _course: string; _user: string }
        Returns: boolean
      }
      has_permission: {
        Args: { _action: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_assigned: {
        Args: { _course_id: string; _user_id: string }
        Returns: boolean
      }
      is_org_admin: { Args: { _user_id: string }; Returns: boolean }
      is_owner: { Args: { _user: string }; Returns: boolean }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      lessons_left: {
        Args: { _course: string; _user: string }
        Returns: number
      }
      log_client_error: {
        Args: {
          _context?: Json
          _message: string
          _route?: string
          _stack?: string
          _user_agent?: string
        }
        Returns: undefined
      }
      my_permissions: { Args: never; Returns: string[] }
      owner_auth_events: {
        Args: { _limit?: number; _search?: string }
        Returns: {
          action: string
          created_at: string
          email: string
          ip: string
          log_type: string
        }[]
      }
      owner_get_settings: { Args: never; Returns: Json }
      owner_set_setting: {
        Args: { _key: string; _value: Json }
        Returns: undefined
      }
      owner_stats: { Args: never; Returns: Json }
      owner_users: {
        Args: never
        Returns: {
          banned_until: string
          created_at: string
          email: string
          full_name: string
          id: string
          last_sign_in_at: string
          must_change_password: boolean
          roles: string
          tenant: string
        }[]
      }
      practice_quiz: {
        Args: { _answers: Json; _course: string }
        Returns: Json
      }
      replace_document: {
        Args: {
          _doc: string
          _file_path: string
          _mime: string
          _note?: string
          _size: number
          _text: string
          _title: string
          _url: string
        }
        Returns: number
      }
      resolve_password_requests: {
        Args: { _ids: string[]; _status: string }
        Returns: number
      }
      resource_scope: {
        Args: { _resource: string; _user: string }
        Returns: boolean
      }
      restore_document_version: {
        Args: { _note?: string; _version: string }
        Returns: number
      }
      review_card: {
        Args: { _grade: string; _question: string }
        Returns: string
      }
      review_courses: {
        Args: never
        Returns: {
          course_id: string
          pending: number
          title: string
        }[]
      }
      review_deck: {
        Args: { _limit?: number }
        Returns: {
          correct: number[]
          course_id: string
          course_title: string
          due_at: string
          explanation: string
          is_new: boolean
          lapses: number
          last_grade: string
          options: Json
          prompt: string
          qtype: string
          question_id: string
          reps: number
        }[]
      }
      review_deck_filtered: {
        Args: { _course?: string; _limit?: number; _status?: string }
        Returns: {
          correct: number[]
          course_id: string
          course_title: string
          due_at: string
          explanation: string
          is_new: boolean
          lapses: number
          last_grade: string
          options: Json
          prompt: string
          qtype: string
          question_id: string
          reps: number
        }[]
      }
      review_mistakes: {
        Args: { _limit?: number }
        Returns: {
          can_retake: boolean
          course_id: string
          course_title: string
          exam_misses: number
          last_miss: string
          misses: number
          prompt: string
          question_id: string
        }[]
      }
      review_retake: { Args: { _question: string }; Returns: undefined }
      review_summary: { Args: never; Returns: Json }
      revoke_certificate: {
        Args: { _certificate: string; _reason: string; _restore?: boolean }
        Returns: undefined
      }
      role_within: {
        Args: { _actor: string; _role: Database["public"]["Enums"]["app_role"] }
        Returns: boolean
      }
      route_snapshot: { Args: { _campaign: string }; Returns: Json }
      save_campaign_route: {
        Args: {
          _campaign: string
          _expected_version: number
          _publish: boolean
          _stages: Json
        }
        Returns: number
      }
      save_course_full: {
        Args: {
          _course: string
          _expected: string
          _meta: Json
          _modules: Json
          _questions: Json
        }
        Returns: string
      }
      remove_campaign: { Args: { _campaign: string }; Returns: string }
      remove_country: { Args: { _code: string }; Returns: Json }
      restore_campaign: { Args: { _campaign: string }; Returns: undefined }
      submit_lesson_quiz: { Args: { _answers: Json; _lesson: string }; Returns: Json }
      save_course_structure: {
        Args: { _course: string; _modules: Json; _questions: Json }
        Returns: undefined
      }
      set_tenant_permission: {
        Args: {
          _action: string
          _allowed: boolean
          _role: Database["public"]["Enums"]["app_role"]
          _tenant: string
        }
        Returns: undefined
      }
      set_user_access: {
        Args: {
          _campaigns: string[]
          _role: Database["public"]["Enums"]["app_role"]
          _target: string
        }
        Returns: undefined
      }
      stage_done: { Args: { _st: Json; _user: string }; Returns: boolean }
      start_quiz: { Args: { _course: string }; Returns: string }
      submit_quiz: {
        Args: { _answers: Json; _course_id: string }
        Returns: Json
      }
      submit_quiz_once: {
        Args: { _answers: Json; _course_id: string; _token: string }
        Returns: Json
      }
      unpublish_campaign_route: {
        Args: { _campaign: string }
        Returns: undefined
      }
      update_campaign_general: {
        Args: {
          _active: boolean
          _campaign: string
          _country: string
          _name: string
        }
        Returns: undefined
      }
      update_document_details: {
        Args: { _doc: string; _title: string; _topic: string }
        Returns: undefined
      }
      user_tenant: { Args: { _user: string }; Returns: string }
      verify_certificate: { Args: { _code: string }; Returns: Json }
    }
    Enums: {
      app_role:
        | "super_admin"
        | "admin"
        | "gerente"
        | "formador"
        | "supervisor"
        | "analista"
        | "docente"
        | "bo"
        | "asesor"
        | "owner"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      app_role: [
        "super_admin",
        "admin",
        "gerente",
        "formador",
        "supervisor",
        "analista",
        "docente",
        "bo",
        "asesor",
        "owner",
      ],
    },
  },
} as const
