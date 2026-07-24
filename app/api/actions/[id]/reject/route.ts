import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { rejectActionSchema } from "@/lib/validators";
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

  const rawBody = await request.json().catch(() => undefined);
  const parsed = rejectActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const reason = parsed.data?.reason;

  const supabase = await createSupabaseServerClient();

  const { data: action, error: actionError } = await supabase
    .from("actions")
    .select("id, status")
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

  const { error: updateError } = await supabase
    .from("actions")
    .update({ status: "rejected", rejected_at: new Date().toISOString() })
    .eq("id", id);
  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  await recordAuditEvent(supabase, {
    actionId: id,
    userId,
    eventType: "action_rejected",
    eventData: reason ? { reason } : undefined,
  });

  return NextResponse.json({ actionId: id, status: "rejected" });
}
