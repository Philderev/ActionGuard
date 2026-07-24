import type { SupabaseClient } from "@supabase/supabase-js";

export type AuditEventType =
  | "action_created"
  | "action_approved"
  | "action_rejected"
  | "action_executed"
  | "action_execution_failed"
  | "action_review_required"
  | "action_rolled_back"
  | "action_rollback_failed"
  | "connection_created"
  | "connection_disconnected";

interface RecordAuditEventParams {
  actionId?: string | null;
  userId: string | null;
  eventType: AuditEventType;
  /**
   * Metadata only — never raw spreadsheet values. Original/proposed cell
   * values live solely in the `snapshots` table, per doc section 10's
   * "avoid logging full sensitive spreadsheet contents" rule.
   */
  eventData?: Record<string, unknown>;
}

/**
 * Inserts an audit_events row using the caller's own Supabase client, so it
 * shares that request's RLS context and is trivially mockable in tests.
 * Swallows its own errors: an audit-log failure must never roll back or
 * fail the parent operation, since `actions.status` is the real source of
 * truth for what happened.
 */
export async function recordAuditEvent(
  supabase: SupabaseClient,
  { actionId, userId, eventType, eventData }: RecordAuditEventParams,
): Promise<void> {
  const { error } = await supabase.from("audit_events").insert({
    action_id: actionId ?? null,
    user_id: userId,
    event_type: eventType,
    event_data: eventData ?? null,
  });
  if (error) {
    console.error(`Failed to record audit event "${eventType}":`, error.message);
  }
}
