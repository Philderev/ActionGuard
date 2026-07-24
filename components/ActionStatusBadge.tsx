export type ActionStatus = "pending" | "executed" | "rejected" | "rolled_back" | "failed";
export type RiskLevel = "low" | "medium" | "high";

const STATUS_STYLES: Record<ActionStatus, string> = {
  pending:
    "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  executed:
    "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  rejected: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
  rolled_back:
    "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  failed: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
};

const STATUS_LABELS: Record<ActionStatus, string> = {
  pending: "Pending",
  executed: "Executed",
  rejected: "Rejected",
  rolled_back: "Rolled back",
  failed: "Failed",
};

const RISK_STYLES: Record<RiskLevel, string> = {
  low: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  medium:
    "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  high: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
};

function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}
    >
      {children}
    </span>
  );
}

export function ActionStatusBadge({ status }: { status: ActionStatus }) {
  return <Pill className={STATUS_STYLES[status]}>{STATUS_LABELS[status]}</Pill>;
}

export function RiskLevelBadge({ riskLevel }: { riskLevel: RiskLevel }) {
  return (
    <Pill className={RISK_STYLES[riskLevel]}>{riskLevel.toUpperCase()} risk</Pill>
  );
}
