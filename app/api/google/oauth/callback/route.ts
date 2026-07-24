import { google } from "googleapis";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { encrypt } from "@/lib/encryption";
import { recordAuditEvent } from "@/lib/audit";

const STATE_COOKIE = "google_oauth_state";
const PROVIDER = "google_sheets";

export async function GET(request: NextRequest) {
  const appUrl = request.nextUrl.origin;
  const params = request.nextUrl.searchParams;

  if (params.get("error")) {
    return NextResponse.redirect(`${appUrl}/connections/google?error=access_denied`);
  }

  const code = params.get("code");
  const state = params.get("state");
  const storedState = request.cookies.get(STATE_COOKIE)?.value;

  if (!code || !state || !storedState || state !== storedState) {
    const response = NextResponse.redirect(`${appUrl}/connections/google?error=invalid_state`);
    response.cookies.delete(STATE_COOKIE);
    return response;
  }

  let userId: string;
  try {
    userId = (await requireUser()).id;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.redirect(`${appUrl}/login`);
    }
    throw err;
  }

  const supabase = await createSupabaseServerClient();

  try {
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      process.env.GOOGLE_REDIRECT_URI,
    );

    const { tokens } = await oauth2Client.getToken(code);
    if (!tokens.access_token) {
      throw new Error("Google did not return an access token");
    }

    // Google only returns a refresh_token on the user's first-ever consent.
    // On reconnect, preserve whatever refresh token we already have on file.
    const { data: existingConnection } = await supabase
      .from("connections")
      .select("encrypted_refresh_token")
      .eq("user_id", userId)
      .eq("provider", PROVIDER)
      .maybeSingle();

    const encryptedRefreshToken = tokens.refresh_token
      ? encrypt(tokens.refresh_token)
      : (existingConnection?.encrypted_refresh_token ?? null);

    const { error: upsertError } = await supabase.from("connections").upsert(
      {
        user_id: userId,
        provider: PROVIDER,
        encrypted_access_token: encrypt(tokens.access_token),
        encrypted_refresh_token: encryptedRefreshToken,
        token_expiry: tokens.expiry_date
          ? new Date(tokens.expiry_date).toISOString()
          : null,
      },
      { onConflict: "user_id,provider" },
    );
    if (upsertError) {
      throw new Error(upsertError.message);
    }

    await recordAuditEvent(supabase, {
      userId,
      eventType: "connection_created",
      eventData: { provider: PROVIDER },
    });

    const response = NextResponse.redirect(`${appUrl}/connections/google?connected=true`);
    response.cookies.delete(STATE_COOKIE);
    return response;
  } catch {
    const response = NextResponse.redirect(`${appUrl}/connections/google?error=connection_failed`);
    response.cookies.delete(STATE_COOKIE);
    return response;
  }
}
