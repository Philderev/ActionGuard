import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { rollbackActionSchema } from "@/lib/validators";
import {
  getAuthorizedSheetsClient,
  readSheetRange,
  writeSheetRange,
  valuesEqual,
  type CellValue,
} from "@/lib/googleSheets";
import { recordAuditEvent } from "@/lib/audit";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, { params }: RouteParams) {
  const { id } = await params;

  let userId: string;
  try {
    userId = (await requireUser()).id;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    throw err;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = rollbackActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const { confirm } = parsed.data;

  const supabase = await createSupabaseServerClient();

  const { data: action, error: actionError } = await supabase
    .from("actions")
    .select("id, connection_id, spreadsheet_id, sheet_range, status")
    .eq("id", id)
    .maybeSingle();
  if (actionError) {
    return NextResponse.json({ error: actionError.message }, { status: 500 });
  }
  if (!action) {
    return NextResponse.json({ error: "Action not found" }, { status: 404 });
  }
  if (action.status !== "executed") {
    return NextResponse.json(
      { error: `Only executed actions can be rolled back (status: ${action.status})` },
      { status: 409 },
    );
  }

  const { data: snapshot, error: snapshotError } = await supabase
    .from("snapshots")
    .select("original_values, proposed_values")
    .eq("action_id", id)
    .single();
  if (snapshotError || !snapshot) {
    return NextResponse.json({ error: "Snapshot not found for action" }, { status: 500 });
  }
  const originalValues = snapshot.original_values as CellValue[][];
  const proposedValues = snapshot.proposed_values as CellValue[][];

  let currentValues: CellValue[][];
  try {
    const sheetsClient = await getAuthorizedSheetsClient(supabase, action.connection_id, userId);
    currentValues = await readSheetRange(sheetsClient, action.spreadsheet_id, action.sheet_range);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read spreadsheet";
    return NextResponse.json({ error: message }, { status: 502 });
  }
  const driftDetected = !valuesEqual(currentValues, proposedValues);

  // Explicit confirmation is always required, per doc section 10 ("make
  // rollback warnings explicit") — not just when drift is detected.
  if (!confirm) {
    return NextResponse.json(
      {
        status: "confirmation_required",
        driftDetected,
        actionId: id,
        originalValues,
        currentValues,
        proposedValues,
      },
      { status: 409 },
    );
  }

  // Never trust the preview read above — re-read immediately before writing.
  let freshValues: CellValue[][];
  let sheetsClientForWrite;
  try {
    sheetsClientForWrite = await getAuthorizedSheetsClient(supabase, action.connection_id, userId);
    freshValues = await readSheetRange(
      sheetsClientForWrite,
      action.spreadsheet_id,
      action.sheet_range,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read spreadsheet";
    return NextResponse.json({ error: message }, { status: 502 });
  }
  const driftDetectedAtRollback = !valuesEqual(freshValues, proposedValues);

  try {
    await writeSheetRange(
      sheetsClientForWrite,
      action.spreadsheet_id,
      action.sheet_range,
      originalValues,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to write spreadsheet";
    await supabase.from("actions").update({ error_message: message }).eq("id", id);
    await recordAuditEvent(supabase, {
      actionId: id,
      userId,
      eventType: "action_rollback_failed",
      eventData: { message },
    });
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const { error: updateError } = await supabase
    .from("actions")
    .update({ status: "rolled_back", rolled_back_at: new Date().toISOString() })
    .eq("id", id);
  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  await recordAuditEvent(supabase, {
    actionId: id,
    userId,
    eventType: "action_rolled_back",
    eventData: { driftDetectedAtRollback },
  });

  return NextResponse.json({ actionId: id, status: "rolled_back" });
}
