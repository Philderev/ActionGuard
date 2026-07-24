import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { DashboardShell } from "@/components/DashboardShell";
import {
  ActionStatusBadge,
  RiskLevelBadge,
  type ActionStatus,
  type RiskLevel,
} from "@/components/ActionStatusBadge";

interface ActionRow {
  id: string;
  spreadsheet_id: string;
  sheet_range: string;
  status: ActionStatus;
  risk_level: RiskLevel;
  requested_at: string;
}

const STATUS_GROUPS: { key: ActionStatus; title: string }[] = [
  { key: "pending", title: "Pending" },
  { key: "executed", title: "Executed" },
  { key: "rejected", title: "Rejected" },
  { key: "rolled_back", title: "Rolled back" },
];

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const supabase = await createSupabaseServerClient();

  const [{ data: actionsData }, { data: connection }] = await Promise.all([
    supabase
      .from("actions")
      .select("id, spreadsheet_id, sheet_range, status, risk_level, requested_at")
      .order("requested_at", { ascending: false }),
    supabase.from("connections").select("id").eq("provider", "google_sheets").maybeSingle(),
  ]);
  const actions = (actionsData ?? []) as ActionRow[];

  const grouped = STATUS_GROUPS.map((group) => ({
    ...group,
    actions: actions.filter((a) => a.status === group.key),
  }));

  return (
    <DashboardShell
      userEmail={user.email ?? ""}
      googleConnectionStatus={connection ? "connected" : "not_connected"}
    >
      <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Dashboard</h1>

      {!connection && (
        <p className="mt-3 rounded-md bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Connect a Google account to start protecting Sheets automations.{" "}
          <Link href="/connections/google" className="underline">
            Connect now
          </Link>
          .
        </p>
      )}

      <div className="mt-6 space-y-8">
        {grouped.map((group) => (
          <section key={group.key}>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              {group.title} ({group.actions.length})
            </h2>
            {group.actions.length === 0 ? (
              <p className="mt-2 text-sm text-gray-400 dark:text-gray-500">No actions.</p>
            ) : (
              <ul className="mt-2 divide-y divide-gray-200 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                {group.actions.map((action) => (
                  <li key={action.id}>
                    <Link
                      href={`/actions/${action.id}`}
                      className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-900"
                    >
                      <div>
                        <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                          {action.sheet_range}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          {action.spreadsheet_id} &middot;{" "}
                          {new Date(action.requested_at).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <RiskLevelBadge riskLevel={action.risk_level} />
                        <ActionStatusBadge status={action.status} />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </DashboardShell>
  );
}
