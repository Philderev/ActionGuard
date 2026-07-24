"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmRollbackModal } from "@/components/ConfirmRollbackModal";
import type { CellValue } from "@/lib/googleSheets";
import type { ActionStatus } from "@/components/ActionStatusBadge";

interface ActionReviewControlsProps {
  actionId: string;
  status: ActionStatus;
}

interface ReviewRequiredPayload {
  status: "review_required";
  message: string;
}

interface RollbackPreviewPayload {
  status: "confirmation_required";
  driftDetected: boolean;
  currentValues: CellValue[][];
  proposedValues: CellValue[][];
}

async function postJson(path: string, body?: unknown) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, httpStatus: response.status, data };
}

export function ActionReviewControls({ actionId, status }: ActionReviewControlsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewRequired, setReviewRequired] = useState<ReviewRequiredPayload | null>(null);
  const [rollbackPreview, setRollbackPreview] = useState<RollbackPreviewPayload | null>(null);
  const [isRollbackModalOpen, setIsRollbackModalOpen] = useState(false);

  async function handleApprove() {
    setBusy(true);
    setError(null);
    setReviewRequired(null);
    const { ok, httpStatus, data } = await postJson(`/api/actions/${actionId}/approve`);
    setBusy(false);
    if (ok) {
      router.refresh();
      return;
    }
    if (httpStatus === 409 && data.status === "review_required") {
      setReviewRequired(data as ReviewRequiredPayload);
      return;
    }
    setError(data.error ?? "Failed to approve action");
  }

  async function handleReject() {
    setBusy(true);
    setError(null);
    const { ok, data } = await postJson(`/api/actions/${actionId}/reject`, {});
    setBusy(false);
    if (ok) {
      router.refresh();
      return;
    }
    setError(data.error ?? "Failed to reject action");
  }

  async function openRollbackPreview() {
    setBusy(true);
    setError(null);
    const { data } = await postJson(`/api/actions/${actionId}/rollback`, { confirm: false });
    setBusy(false);
    setRollbackPreview(data as RollbackPreviewPayload);
    setIsRollbackModalOpen(true);
  }

  async function confirmRollback() {
    setBusy(true);
    setError(null);
    const { ok, data } = await postJson(`/api/actions/${actionId}/rollback`, { confirm: true });
    setBusy(false);
    setIsRollbackModalOpen(false);
    if (ok) {
      router.refresh();
      return;
    }
    setError(data.error ?? "Failed to roll back action");
  }

  return (
    <div className="mt-6">
      {error && (
        <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      {reviewRequired && (
        <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-semibold">Review required</p>
          <p className="mt-1">{reviewRequired.message}</p>
        </div>
      )}

      {status === "pending" && (
        <div className="flex gap-3">
          <button
            type="button"
            onClick={handleApprove}
            disabled={busy}
            className="rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
          >
            Approve
          </button>
          <button
            type="button"
            onClick={handleReject}
            disabled={busy}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            Reject
          </button>
        </div>
      )}

      {status === "executed" && (
        <button
          type="button"
          onClick={openRollbackPreview}
          disabled={busy}
          className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/40"
        >
          Roll back
        </button>
      )}

      <ConfirmRollbackModal
        isOpen={isRollbackModalOpen}
        driftDetected={rollbackPreview?.driftDetected ?? false}
        currentValues={rollbackPreview?.currentValues}
        proposedValues={rollbackPreview?.proposedValues}
        onConfirm={confirmRollback}
        onCancel={() => setIsRollbackModalOpen(false)}
        isSubmitting={busy}
      />
    </div>
  );
}
