import { randomBytes } from "crypto";
import { google } from "googleapis";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth";

const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const STATE_COOKIE = "google_oauth_state";

export async function GET(request: NextRequest) {
  const appUrl = request.nextUrl.origin;

  try {
    await requireUser();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.redirect(`${appUrl}/login`);
    }
    throw err;
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI,
  );

  const state = randomBytes(16).toString("hex");
  // access_type + prompt=consent is required to reliably receive a
  // refresh_token back — Google otherwise only issues one on first consent.
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [SHEETS_SCOPE],
    state,
  });

  const response = NextResponse.redirect(authUrl);
  response.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  });
  return response;
}
