import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import {
  getAuthorizedSheetsClient,
  readSheetRange,
  writeSheetRange,
  valuesEqual,
  type CellValue,
} from "@/lib/googleSheets";
import { recordAuditEvent } from "@/lib/audit";
import type { sheets_v4 } from "googleapis";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(_request: Request, { params }: RouteParams) {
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
  if (action.status !== "pending") {
    return NextResponse.json(
      { error: `Action is not pending (status: ${action.status})` },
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

  let sheetsClient: sheets_v4.Sheets;
  let currentValues: CellValue[][];
  try {
    sheetsClient = await getAuthorizedSheetsClient(supabase, action.connection_id, userId);
    currentValues = await readSheetRange(sheetsClient, action.spreadsheet_id, action.sheet_range);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read spreadsheet";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  if (!valuesEqual(currentValues, originalValues)) {
    await recordAuditEvent(supabase, {
      actionId: id,
      userId,
      eventType: "action_review_required",
      eventData: { spreadsheetId: action.spreadsheet_id, range: action.sheet_range },
    });
    return NextResponse.json(
      {
        status: "review_required",
        message:
          "The spreadsheet has changed since this action was proposed. Review the new values before approving.",
        actionId: id,
        originalValues,
        currentValues,
        proposedValues,
      },
      { status: 409 },
    );
  }

  try {
    await writeSheetRange(sheetsClient, action.spreadsheet_id, action.sheet_range, proposedValues);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to write spreadsheet";
    await supabase.from("actions").update({ error_message: message }).eq("id", id);
    await recordAuditEvent(supabase, {
      actionId: id,
      userId,
      eventType: "action_execution_failed",
      eventData: { message },
    });
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const now = new Date().toISOString();
  const { error: updateError } = await supabase
    .from("actions")
    .update({ status: "executed", approved_at: now, executed_at: now })
    .eq("id", id);
  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  await recordAuditEvent(supabase, {
    actionId: id,
    userId,
    eventType: "action_executed",
    eventData: { spreadsheetId: action.spreadsheet_id, range: action.sheet_range },
  });

  return NextResponse.json({ actionId: id, status: "executed" });
}
