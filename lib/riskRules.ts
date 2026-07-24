import type { CellValue } from "@/lib/googleSheets";

export type RiskLevel = "low" | "medium" | "high";

export interface ProposedSheetAction {
  range: string;
  values: CellValue[][];
}

// Deterministic rules only, per docs/ActionGuard_Vibe_Coding_Plan.md section 8.
// Do not rely on AI risk scoring for v1. Order and thresholds are load-bearing.
export function classifyRisk(input: ProposedSheetAction): RiskLevel {
  const changedRows = input.values.length;
  const changedCells = input.values.flat().length;

  if (changedCells > 100) return "high";
  if (changedRows > 25) return "medium";
  if (input.range.toLowerCase().includes("price")) return "high";
  if (input.range.toLowerCase().includes("status")) return "medium";
  return "low";
}
