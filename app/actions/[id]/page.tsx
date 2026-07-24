import { redirect, notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { ActionDiffTable } from "@/components/ActionDiffTable";
import {
  ActionStatusBadge,
  RiskLevelBadge,
  type ActionStatus,
  type RiskLevel,
} from "@/components/ActionStatusBadge";
import { ActionReviewControls } from "@/components/ActionReviewControls";
import type { CellValue } from "@/lib/googleSheets";

interface ActionDetailPageProps {
  params: Promise<{ id: string }>;
}

interface ActionRow {
  id: string;
  spreadsheet_id: string;
  sheet_range: string;
  reason: string | null;
  status: ActionStatus;
  risk_level: RiskLevel;
  requested_at: string;
  error_message: string | null;
}

interface AuditEventRow {
  id: string;
  event_type: string;
  created_at: string;
}

export default async function ActionDetailPage({ params }: ActionDetailPageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const { data: action } = await supabase
    .from("actions")
    .select(
      "id, spreadsheet_id, sheet_range, reason, status, risk_level, requested_at, error_message",
    )
    .eq("id", id)
    .maybeSingle();
  if (!action) notFound();
  const typedAction = action as ActionRow;

  const [{ data: snapshot }, { data: auditEventsData }] = await Promise.all([
    supabase
      .from("snapshots")
      .select("original_values, proposed_values")
      .eq("action_id", id)
      .maybeSingle(),
    supabase
      .from("audit_events")
      .select("id, event_type, created_at")
      .eq("action_id", id)
      .order("created_at", { ascending: true }),
  ]);
  const auditEvents = (auditEventsData ?? []) as AuditEventRow[];
  const originalValues = (snapshot?.original_values ?? []) as CellValue[][];
  const proposedValues = (snapshot?.proposed_values ?? []) as CellValue[][];

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
          Action review
        </h1>
        <div className="flex items-center gap-2">
          <RiskLevelBadge riskLevel={typedAction.risk_level} />
          <ActionStatusBadge status={typedAction.status} />
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-gray-500 dark:text-gray-400">Spreadsheet ID</dt>
          <dd className="font-mono text-gray-900 dark:text-gray-100">
            {typedAction.spreadsheet_id}
          </dd>
        </div>
        <div>
          <dt className="text-gray-500 dark:text-gray-400">Range</dt>
          <dd className="font-mono text-gray-900 dark:text-gray-100">{typedAction.sheet_range}</dd>
        </div>
        {typedAction.reason && (
          <div className="sm:col-span-2">
            <dt className="text-gray-500 dark:text-gray-400">Reason</dt>
            <dd className="text-gray-900 dark:text-gray-100">{typedAction.reason}</dd>
          </div>
        )}
        {typedAction.error_message && (
          <div className="sm:col-span-2">
            <dt className="text-gray-500 dark:text-gray-400">Last error</dt>
            <dd className="text-red-600 dark:text-red-400">{typedAction.error_message}</dd>
          </div>
        )}
      </dl>

      <div className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Values
        </h2>
        <div className="mt-3">
          <ActionDiffTable
            range={typedAction.sheet_range}
            originalValues={originalValues}
            proposedValues={proposedValues}
          />
        </div>
      </div>

      <ActionReviewControls actionId={typedAction.id} status={typedAction.status} />

      <div className="mt-10">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          History
        </h2>
        <ol className="mt-3 space-y-3 border-l border-gray-200 pl-4 dark:border-gray-800">
          {auditEvents.length === 0 && (
            <p className="text-sm text-gray-400 dark:text-gray-500">No events yet.</p>
          )}
          {auditEvents.map((event) => (
            <li key={event.id} className="text-sm">
              <p className="font-medium text-gray-900 dark:text-gray-100">
                {formatEventType(event.event_type)}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {new Date(event.created_at).toLocaleString()}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function formatEventType(eventType: string): string {
  return eventType.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}
