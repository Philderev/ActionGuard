import { NextResponse, type NextRequest } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { createActionSchema } from "@/lib/validators";
import { classifyRisk } from "@/lib/riskRules";
import { getAuthorizedSheetsClient, readSheetRange } from "@/lib/googleSheets";
import { recordAuditEvent } from "@/lib/audit";

export async function POST(request: NextRequest) {
  let user;
  try {
    user = await requireUser();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    throw err;
  }

  const body = await request.json().catch(() => null);
  const parsed = createActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const input = parsed.data;

  const supabase = await createSupabaseServerClient();

  const { data: connection, error: connectionError } = await supabase
    .from("connections")
    .select("id")
    .eq("id", input.connectionId)
    .maybeSingle();
  if (connectionError) {
    return NextResponse.json({ error: connectionError.message }, { status: 500 });
  }
  if (!connection) {
    return NextResponse.json({ error: "Connection not found" }, { status: 404 });
  }

  let originalValues;
  try {
    const sheetsClient = await getAuthorizedSheetsClient(
      supabase,
      input.connectionId,
      user.id,
    );
    originalValues = await readSheetRange(sheetsClient, input.spreadsheetId, input.range);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read spreadsheet";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const riskLevel = classifyRisk({ range: input.range, values: input.values });

  const { data: action, error: actionError } = await supabase
    .from("actions")
    .insert({
      user_id: user.id,
      connection_id: input.connectionId,
      operation: input.operation,
      spreadsheet_id: input.spreadsheetId,
      sheet_range: input.range,
      reason: input.reason ?? null,
      status: "pending",
      risk_level: riskLevel,
    })
    .select("id")
    .single();
  if (actionError || !action) {
    return NextResponse.json(
      { error: actionError?.message ?? "Failed to create action" },
      { status: 500 },
    );
  }

  const { error: snapshotError } = await supabase.from("snapshots").insert({
    action_id: action.id,
    original_values: originalValues,
    proposed_values: input.values,
  });
  if (snapshotError) {
    return NextResponse.json({ error: snapshotError.message }, { status: 500 });
  }

  await recordAuditEvent(supabase, {
    actionId: action.id,
    userId: user.id,
    eventType: "action_created",
    eventData: {
      spreadsheetId: input.spreadsheetId,
      range: input.range,
      changedCellCount: input.values.flat().length,
      riskLevel,
    },
  });

  return NextResponse.json({
    actionId: action.id,
    status: "pending",
    riskLevel,
    approvalUrl: `${request.nextUrl.origin}/actions/${action.id}`,
  });
}
