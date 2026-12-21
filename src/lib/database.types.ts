
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "allowance_overrides": {
                  Row: {
                    "days": number,"leave_type_id": string,"user_id": string,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "days": number,"leave_type_id": string,"user_id": string,"year": number
                  }
                  Update: {
                    "days"?: number,"leave_type_id"?: string,"user_id"?: string,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "allowance_overrides_leave_type_id_fkey"
      columns: ["leave_type_id"]
isOneToOne: false
      referencedRelation: "leave_types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "allowance_overrides_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_name": string,"actor_role": Database["public"]['Enums']["app_role"] | null,"after": Json | null,"before": Json | null,"comment": string | null,"context": Json | null,"created_at": string,"entity": string,"entity_id": string | null,"id": number,"is_backfilled": boolean,"is_demo": boolean,"source_key": string | null,"subject_id": string | null,"subject_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_name": string,"actor_role"?: Database["public"]['Enums']["app_role"] | null,"after"?: Json | null,"before"?: Json | null,"comment"?: string | null,"context"?: Json | null,"created_at"?: string,"entity": string,"entity_id"?: string | null,"id"?: never,"is_backfilled"?: boolean,"is_demo"?: boolean,"source_key"?: string | null,"subject_id"?: string | null,"subject_name"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_name"?: string,"actor_role"?: Database["public"]['Enums']["app_role"] | null,"after"?: Json | null,"before"?: Json | null,"comment"?: string | null,"context"?: Json | null,"created_at"?: string,"entity"?: string,"entity_id"?: string | null,"id"?: never,"is_backfilled"?: boolean,"is_demo"?: boolean,"source_key"?: string | null,"subject_id"?: string | null,"subject_name"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"cancellation_requests": {
                  Row: {
                    "decided_at": string | null,"decided_by": string | null,"decision_comment": string | null,"id": string,"reason": string | null,"request_id": string,"requested_at": string,"requested_by": string,"status": Database["public"]['Enums']["request_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "decided_at"?: string | null,"decided_by"?: string | null,"decision_comment"?: string | null,"id"?: string,"reason"?: string | null,"request_id": string,"requested_at"?: string,"requested_by": string,"status"?: Database["public"]['Enums']["request_status"]
                  }
                  Update: {
                    "decided_at"?: string | null,"decided_by"?: string | null,"decision_comment"?: string | null,"id"?: string,"reason"?: string | null,"request_id"?: string,"requested_at"?: string,"requested_by"?: string,"status"?: Database["public"]['Enums']["request_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "cancellation_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cancellation_requests_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "leave_requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cancellation_requests_requested_by_fkey"
      columns: ["requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"holiday_regions": {
                  Row: {
                    "code": string,"created_at": string,"default_timezone": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"default_timezone": string,"name": string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"default_timezone"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"leave_requests": {
                  Row: {
                    "approver_id": string | null,"created_at": string,"decided_at": string | null,"decided_by": string | null,"decision_comment": string | null,"end_date": string,"id": string,"leave_type_id": string,"note": string | null,"over_balance_days": number | null,"region_code": string,"start_date": string,"status": Database["public"]['Enums']["request_status"],"user_id": string,"working_days": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approver_id"?: string | null,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_comment"?: string | null,"end_date": string,"id"?: string,"leave_type_id": string,"note"?: string | null,"over_balance_days"?: number | null,"region_code": string,"start_date": string,"status"?: Database["public"]['Enums']["request_status"],"user_id": string,"working_days": number
                  }
                  Update: {
                    "approver_id"?: string | null,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_comment"?: string | null,"end_date"?: string,"id"?: string,"leave_type_id"?: string,"note"?: string | null,"over_balance_days"?: number | null,"region_code"?: string,"start_date"?: string,"status"?: Database["public"]['Enums']["request_status"],"user_id"?: string,"working_days"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "leave_requests_approver_id_fkey"
      columns: ["approver_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leave_requests_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leave_requests_leave_type_id_fkey"
      columns: ["leave_type_id"]
isOneToOne: false
      referencedRelation: "leave_types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leave_requests_region_code_fkey"
      columns: ["region_code"]
isOneToOne: false
      referencedRelation: "holiday_regions"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "leave_requests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"leave_types": {
                  Row: {
                    "default_allowance": number | null,"id": string,"is_active": boolean,"is_capped": boolean,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "default_allowance"?: number | null,"id"?: string,"is_active"?: boolean,"is_capped": boolean,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "default_allowance"?: number | null,"id"?: string,"is_active"?: boolean,"is_capped"?: boolean,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "approver_mode": Database["public"]['Enums']["approver_mode"],"created_at": string,"default_approver_id": string | null,"email": string,"full_name": string,"id": string,"is_active": boolean,"is_demo": boolean,"region_code": string,"role": Database["public"]['Enums']["app_role"],"timezone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approver_mode"?: Database["public"]['Enums']["approver_mode"],"created_at"?: string,"default_approver_id"?: string | null,"email": string,"full_name": string,"id": string,"is_active"?: boolean,"is_demo"?: boolean,"region_code": string,"role"?: Database["public"]['Enums']["app_role"],"timezone": string
                  }
                  Update: {
                    "approver_mode"?: Database["public"]['Enums']["approver_mode"],"created_at"?: string,"default_approver_id"?: string | null,"email"?: string,"full_name"?: string,"id"?: string,"is_active"?: boolean,"is_demo"?: boolean,"region_code"?: string,"role"?: Database["public"]['Enums']["app_role"],"timezone"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_default_approver_id_fkey"
      columns: ["default_approver_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "profiles_region_code_fkey"
      columns: ["region_code"]
isOneToOne: false
      referencedRelation: "holiday_regions"
      referencedColumns: ["code"]
    }
                  ]
                },"public_holidays": {
                  Row: {
                    "holiday_date": string,"id": string,"name": string,"region_code": string
                  }
                  ComputedFields: never
                  Insert: {
                    "holiday_date": string,"id"?: string,"name": string,"region_code": string
                  }
                  Update: {
                    "holiday_date"?: string,"id"?: string,"name"?: string,"region_code"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "public_holidays_region_code_fkey"
      columns: ["region_code"]
isOneToOne: false
      referencedRelation: "holiday_regions"
      referencedColumns: ["code"]
    }
                  ]
                },"team_members": {
                  Row: {
                    "created_at": string,"is_manager": boolean,"team_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"is_manager"?: boolean,"team_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"is_manager"?: boolean,"team_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_members_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "created_at": string,"id": string,"is_demo": boolean,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_demo"?: boolean,"name": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_demo"?: boolean,"name"?: string
                  }
                  Relationships: [

                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_approver_gaps":
{ Args: Record<PropertyKey, never>; Returns: {
              "email": string,"full_name": string,"id": string,"reason": string,"role": Database["public"]['Enums']["app_role"]
            }[]
                           },
"admin_create_profile":
{ Args: { "p_email": string,"p_full_name": string,"p_region_code": string,"p_role": Database["public"]['Enums']["app_role"],"p_timezone"?: string,"p_user_id": string }; Returns: {
              "approver_mode": Database["public"]['Enums']["approver_mode"],
"created_at": string,
"default_approver_id": string | null,
"email": string,
"full_name": string,
"id": string,
"is_active": boolean,
"is_demo": boolean,
"region_code": string,
"role": Database["public"]['Enums']["app_role"],
"timezone": string
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_create_team":
{ Args: { "p_name": string }; Returns: {
              "created_at": string,
"id": string,
"is_demo": boolean,
"name": string
            }
                          SetofOptions: {
        from: "*"
        to: "teams"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_delete_team":
{ Args: { "p_team_id": string }; Returns: undefined
                           },
"admin_remove_team_member":
{ Args: { "p_team_id": string,"p_user_id": string }; Returns: undefined
                           },
"admin_rename_team":
{ Args: { "p_name": string,"p_team_id": string }; Returns: {
              "created_at": string,
"id": string,
"is_demo": boolean,
"name": string
            }
                          SetofOptions: {
        from: "*"
        to: "teams"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_set_team_member":
{ Args: { "p_is_manager": boolean,"p_team_id": string,"p_user_id": string }; Returns: {
              "created_at": string,
"is_manager": boolean,
"team_id": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "team_members"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_set_active":
{ Args: { "p_active": boolean,"p_user_id": string }; Returns: {
              "approver_mode": Database["public"]['Enums']["approver_mode"],
"created_at": string,
"default_approver_id": string | null,
"email": string,
"full_name": string,
"id": string,
"is_active": boolean,
"is_demo": boolean,
"region_code": string,
"role": Database["public"]['Enums']["app_role"],
"timezone": string
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_set_allowance":
{ Args: { "p_days": number,"p_leave_type_id": string,"p_reason"?: string,"p_user_id": string,"p_year": number }; Returns: {
              "days": number,
"leave_type_id": string,
"user_id": string,
"year": number
            }
                          SetofOptions: {
        from: "*"
        to: "allowance_overrides"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_set_approver":
{ Args: { "p_approver_id"?: string,"p_mode": Database["public"]['Enums']["approver_mode"],"p_user_id": string }; Returns: {
              "approver_mode": Database["public"]['Enums']["approver_mode"],
"created_at": string,
"default_approver_id": string | null,
"email": string,
"full_name": string,
"id": string,
"is_active": boolean,
"is_demo": boolean,
"region_code": string,
"role": Database["public"]['Enums']["app_role"],
"timezone": string
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_set_demo_active":
{ Args: { "p_active": boolean }; Returns: (string)[]
                           },
"admin_update_user":
{ Args: { "p_full_name": string,"p_region_code": string,"p_role": Database["public"]['Enums']["app_role"],"p_user_id": string }; Returns: {
              "approver_mode": Database["public"]['Enums']["approver_mode"],
"created_at": string,
"default_approver_id": string | null,
"email": string,
"full_name": string,
"id": string,
"is_active": boolean,
"is_demo": boolean,
"region_code": string,
"role": Database["public"]['Enums']["app_role"],
"timezone": string
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"approval_queue":
{ Args: Record<PropertyKey, never>; Returns: {
              "available_now": number,"created_at": string,"end_date": string,"id": string,"is_capped": boolean,"leave_type_id": string,"leave_type_name": string,"note": string,"over_balance_days": number,"requester_email": string,"requester_is_demo": boolean,"requester_name": string,"start_date": string,"user_id": string,"working_days": number
            }[]
                           },
"approver_candidates":
{ Args: Record<PropertyKey, never>; Returns: {
              "email": string,"full_name": string,"id": string,"is_team_manager": boolean,"role": Database["public"]['Enums']["app_role"]
            }[]
                           },
"assert_valid_timezone":
{ Args: { "tz": string }; Returns: undefined
                           },
"audit_export_csv":
{ Args: { "p_action"?: string,"p_demo"?: boolean,"p_entity"?: string,"p_from"?: string,"p_limit"?: number,"p_person"?: string,"p_role"?: Database["public"]['Enums']["app_role"],"p_to"?: string,"p_tz"?: string }; Returns: {
              "csv": string,"row_count": number,"truncated": boolean
            }[]
                           },
"audit_my_history":
{ Args: { "p_before_at"?: string,"p_before_id"?: number,"p_limit"?: number }; Returns: {
              "action": string,
"actor_id": string | null,
"actor_name": string,
"actor_role": Database["public"]['Enums']["app_role"] | null,
"after": Json | null,
"before": Json | null,
"comment": string | null,
"context": Json | null,
"created_at": string,
"entity": string,
"entity_id": string | null,
"id": number,
"is_backfilled": boolean,
"is_demo": boolean,
"source_key": string | null,
"subject_id": string | null,
"subject_name": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "audit_log"
        isOneToOne: false
        isSetofReturn: true
      } },
"audit_search":
{ Args: { "p_action"?: string,"p_before_at"?: string,"p_before_id"?: number,"p_demo"?: boolean,"p_entity"?: string,"p_from"?: string,"p_limit"?: number,"p_person"?: string,"p_role"?: Database["public"]['Enums']["app_role"],"p_to"?: string }; Returns: {
              "action": string,
"actor_id": string | null,
"actor_name": string,
"actor_role": Database["public"]['Enums']["app_role"] | null,
"after": Json | null,
"before": Json | null,
"comment": string | null,
"context": Json | null,
"created_at": string,
"entity": string,
"entity_id": string | null,
"id": number,
"is_backfilled": boolean,
"is_demo": boolean,
"source_key": string | null,
"subject_id": string | null,
"subject_name": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "audit_log"
        isOneToOne: false
        isSetofReturn: true
      } },
"calendar_sync_claim":
{ Args: { "p_limit"?: number }; Returns: {
              "action": string,"attempts": number,"end_date": string,"full_name": string,"id": number,"request_id": string,"start_date": string
            }[]
                           },
"calendar_sync_finish":
{ Args: { "p_attempts"?: number,"p_error"?: string,"p_id": number,"p_outcome": string }; Returns: undefined
                           },
"decide_cancellation":
{ Args: { "p_cancellation_id": string,"p_comment"?: string,"p_outcome": Database["public"]['Enums']["request_status"] }; Returns: {
              "decided_at": string | null,
"decided_by": string | null,
"decision_comment": string | null,
"id": string,
"reason": string | null,
"request_id": string,
"requested_at": string,
"requested_by": string,
"status": Database["public"]['Enums']["request_status"]
            }
                          SetofOptions: {
        from: "*"
        to: "cancellation_requests"
        isOneToOne: true
        isSetofReturn: false
      } },
"decide_leave_request":
{ Args: { "p_comment"?: string,"p_outcome": Database["public"]['Enums']["request_status"],"p_request_id": string }; Returns: {
              "approver_id": string | null,
"created_at": string,
"decided_at": string | null,
"decided_by": string | null,
"decision_comment": string | null,
"end_date": string,
"id": string,
"leave_type_id": string,
"note": string | null,
"over_balance_days": number | null,
"region_code": string,
"start_date": string,
"status": Database["public"]['Enums']["request_status"],
"user_id": string,
"working_days": number
            }
                          SetofOptions: {
        from: "*"
        to: "leave_requests"
        isOneToOne: true
        isSetofReturn: false
      } },
"get_balances":
{ Args: { "p_user_id": string,"p_year": number }; Returns: {
              "allowance": number,"available": number,"is_capped": boolean,"leave_type_id": string,"name": string,"pending": number,"taken": number
            }[]
                           },
"health":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"leave_report":
{ Args: { "p_year": number }; Returns: {
              "allowance": number | null,"available": number | null,"is_capped": boolean,"is_demo": boolean,"leave_type_id": string,"leave_type_name": string,"pending": number,"person_id": string,"person_name": string,"taken": number
            }[]
                           },
"leave_report_csv":
{ Args: { "p_year": number }; Returns: {
              "csv": string,"row_count": number
            }[]
                           },
"preview_leave_request":
{ Args: { "p_end": string,"p_leave_type_id": string,"p_start": string }; Returns: {
              "available_before": number,"errors": (string)[],"over_balance_days": number,"working_days": number
            }[]
                           },
"request_cancellation":
{ Args: { "p_reason"?: string,"p_request_id": string }; Returns: {
              "decided_at": string | null,
"decided_by": string | null,
"decision_comment": string | null,
"id": string,
"reason": string | null,
"request_id": string,
"requested_at": string,
"requested_by": string,
"status": Database["public"]['Enums']["request_status"]
            }
                          SetofOptions: {
        from: "*"
        to: "cancellation_requests"
        isOneToOne: true
        isSetofReturn: false
      } },
"submit_leave_request":
{ Args: { "p_approver_id"?: string,"p_end": string,"p_leave_type_id": string,"p_note"?: string,"p_start": string }; Returns: {
              "approver_id": string | null,
"created_at": string,
"decided_at": string | null,
"decided_by": string | null,
"decision_comment": string | null,
"end_date": string,
"id": string,
"leave_type_id": string,
"note": string | null,
"over_balance_days": number | null,
"region_code": string,
"start_date": string,
"status": Database["public"]['Enums']["request_status"],
"user_id": string,
"working_days": number
            }
                          SetofOptions: {
        from: "*"
        to: "leave_requests"
        isOneToOne: true
        isSetofReturn: false
      } },
"my_routing":
{ Args: Record<PropertyKey, never>; Returns: {
              "default_approver_id": string | null,"default_available": boolean,"default_email": string | null,"default_name": string | null,"mode": Database["public"]['Enums']["approver_mode"],"pick_required": boolean
            }[]
                           },
"my_teams":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"is_manager": boolean,"name": string
            }[]
                           },
"team_calendar":
{ Args: { "p_from": string,"p_team"?: string | null,"p_to": string }; Returns: {
              "end_date": string,"full_name": string,"is_active": boolean,"is_demo": boolean,"leave_type_name": string,"region_code": string,"request_id": string,"start_date": string,"status": Database["public"]['Enums']["request_status"],"user_id": string
            }[]
                           },
"whoami":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"withdraw_leave_request":
{ Args: { "p_request_id": string }; Returns: {
              "approver_id": string | null,
"created_at": string,
"decided_at": string | null,
"decided_by": string | null,
"decision_comment": string | null,
"end_date": string,
"id": string,
"leave_type_id": string,
"note": string | null,
"over_balance_days": number | null,
"region_code": string,
"start_date": string,
"status": Database["public"]['Enums']["request_status"],
"user_id": string,
"working_days": number
            }
                          SetofOptions: {
        from: "*"
        to: "leave_requests"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "app_role": "employee"|"manager"|"admin","approver_mode": "default"|"choose"|"show_all","request_status": "pending"|"approved"|"declined"|"withdrawn"|"cancelled"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "app_role": ["employee", "manager", "admin"],"request_status": ["pending", "approved", "declined", "withdrawn", "cancelled"]
          }
        }
} as const
