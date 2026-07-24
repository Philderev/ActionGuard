import { google, sheets_v4 } from "googleapis";
import type { SupabaseClient } from "@supabase/supabase-js";
import { encrypt, decrypt } from "@/lib/encryption";

export type CellValue = string | number | boolean | null;

const TOKEN_REFRESH_MARGIN_MS = 60_000;

interface ConnectionRow {
  id: string;
  user_id: string;
  encrypted_access_token: string;
  encrypted_refresh_token: string | null;
  token_expiry: string | null;
}

/**
 * Loads the user's Google connection, decrypts its tokens, refreshes the
 * access token if it's expired (or about to expire), persists any refreshed
 * token back to the connections table, and returns a configured Sheets client.
 */
export async function getAuthorizedSheetsClient(
  supabase: SupabaseClient,
  connectionId: string,
  userId: string,
): Promise<sheets_v4.Sheets> {
  const { data: connection, error } = await supabase
    .from("connections")
    .select("id, user_id, encrypted_access_token, encrypted_refresh_token, token_expiry")
    .eq("id", connectionId)
    .maybeSingle<ConnectionRow>();

  if (error) {
    throw new Error(`Failed to load connection: ${error.message}`);
  }
  if (!connection || connection.user_id !== userId) {
    throw new Error("Connection not found");
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI,
  );

  const accessToken = decrypt(connection.encrypted_access_token);
  const refreshToken = connection.encrypted_refresh_token
    ? decrypt(connection.encrypted_refresh_token)
    : undefined;
  const expiryDate = connection.token_expiry
    ? new Date(connection.token_expiry).getTime()
    : 0;

  oauth2Client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
    expiry_date: expiryDate,
  });

  const isExpiringSoon = expiryDate - Date.now() < TOKEN_REFRESH_MARGIN_MS;
  if (isExpiringSoon && refreshToken) {
    const { credentials } = await oauth2Client.refreshAccessToken();
    oauth2Client.setCredentials(credentials);

    if (credentials.access_token) {
      const { error: updateError } = await supabase
        .from("connections")
        .update({
          encrypted_access_token: encrypt(credentials.access_token),
          token_expiry: credentials.expiry_date
            ? new Date(credentials.expiry_date).toISOString()
            : null,
        })
        .eq("id", connectionId);
      if (updateError) {
        throw new Error(
          `Failed to persist refreshed token: ${updateError.message}`,
        );
      }
    }
  }

  return google.sheets({ version: "v4", auth: oauth2Client });
}

export async function readSheetRange(
  sheetsClient: sheets_v4.Sheets,
  spreadsheetId: string,
  range: string,
): Promise<CellValue[][]> {
  try {
    const response = await sheetsClient.spreadsheets.values.get({
      spreadsheetId,
      range,
    });
    return (response.data.values ?? []) as CellValue[][];
  } catch (err) {
    throw new Error(
      `Failed to read range "${range}" from spreadsheet "${spreadsheetId}": ${describeGoogleError(err)}`,
    );
  }
}

export async function writeSheetRange(
  sheetsClient: sheets_v4.Sheets,
  spreadsheetId: string,
  range: string,
  values: CellValue[][],
): Promise<void> {
  try {
    await sheetsClient.spreadsheets.values.update({
      spreadsheetId,
      range,
      valueInputOption: "RAW",
      requestBody: { values },
    });
  } catch (err) {
    throw new Error(
      `Failed to write range "${range}" on spreadsheet "${spreadsheetId}": ${describeGoogleError(err)}`,
    );
  }
}

function describeGoogleError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/**
 * Google's values.get omits trailing empty cells/rows, so a raw read and a
 * proposed/original snapshot of the same logical shape can differ only in
 * trailing blanks. Pads both to the same rows x cols before any comparison.
 */
export function normalizeValues(
  values: CellValue[][],
  expectedRows: number,
  expectedCols: number,
): CellValue[][] {
  const normalized: CellValue[][] = [];
  for (let r = 0; r < expectedRows; r++) {
    const row = values[r] ?? [];
    const normalizedRow: CellValue[] = [];
    for (let c = 0; c < expectedCols; c++) {
      const cell = row[c];
      normalizedRow.push(cell === undefined ? "" : cell);
    }
    normalized.push(normalizedRow);
  }
  return normalized;
}

export function valuesEqual(a: CellValue[][], b: CellValue[][]): boolean {
  const rows = Math.max(a.length, b.length);
  const cols = Math.max(
    a.reduce((max, row) => Math.max(max, row.length), 0),
    b.reduce((max, row) => Math.max(max, row.length), 0),
  );
  const normalizedA = normalizeValues(a, rows, cols);
  const normalizedB = normalizeValues(b, rows, cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cellA = normalizedA[r][c];
      const cellB = normalizedB[r][c];
      // Google returns cell values as strings; treat "" and null as equal blanks.
      const normA = cellA === null ? "" : String(cellA);
      const normB = cellB === null ? "" : String(cellB);
      if (normA !== normB) return false;
    }
  }
  return true;
}
