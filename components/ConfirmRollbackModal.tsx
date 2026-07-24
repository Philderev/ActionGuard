"use client";

import type { CellValue } from "@/lib/googleSheets";

interface ConfirmRollbackModalProps {
  isOpen: boolean;
  driftDetected: boolean;
  currentValues?: CellValue[][];
  proposedValues?: CellValue[][];
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  isSubmitting?: boolean;
}

function cellAt(values: CellValue[][] | undefined, r: number, c: number): string {
  const value = values?.[r]?.[c];
  return value === undefined || value === null ? "" : String(value);
}

export function ConfirmRollbackModal({
  isOpen,
  driftDetected,
  currentValues,
  proposedValues,
  onConfirm,
  onCancel,
  isSubmitting = false,
}: ConfirmRollbackModalProps) {
  if (!isOpen) return null;

  const rowCount = Math.max(currentValues?.length ?? 0, proposedValues?.length ?? 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl dark:bg-gray-900">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
          Confirm rollback
        </h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          This will overwrite the current spreadsheet values with the values
          originally captured before this action was approved. This cannot be
          undone automatically.
        </p>

        {driftDetected && (
          <div className="mt-4 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
            <p className="font-semibold">
              Warning: the spreadsheet has changed since this action was
              executed.
            </p>
            <p className="mt-1">
              Rolling back will discard the current values shown below and
              replace them with the originally captured values.
            </p>
          </div>
        )}

        {driftDetected && rowCount > 0 && (
          <div className="mt-4 max-h-48 overflow-auto rounded border border-gray-200 dark:border-gray-700">
            <table className="min-w-full text-xs">
              <thead>
                <tr>
                  <th className="px-2 py-1 text-left text-gray-500 dark:text-gray-400">
                    Row
                  </th>
                  <th className="px-2 py-1 text-left text-gray-500 dark:text-gray-400">
                    Current (will be discarded)
                  </th>
                  <th className="px-2 py-1 text-left text-gray-500 dark:text-gray-400">
                    Executed value
                  </th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: rowCount }, (_, r) => r).map((r) => (
                  <tr key={r}>
                    <td className="px-2 py-1 text-gray-400">{r + 1}</td>
                    <td className="px-2 py-1">
                      {(currentValues?.[r] ?? []).map((_, c) => cellAt(currentValues, r, c)).join(", ")}
                    </td>
                    <td className="px-2 py-1">
                      {(proposedValues?.[r] ?? []).map((_, c) => cellAt(proposedValues, r, c)).join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {isSubmitting ? "Rolling back..." : "Roll back"}
          </button>
        </div>
      </div>
    </div>
  );
}
