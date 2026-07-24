import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

const SCOPE_EXPLANATION =
  "ActionGuard requests read/write access to Google Sheets only (the spreadsheets scope). It cannot read your email, Drive files outside Sheets, or any other Google data.";

interface ConnectGooglePageProps {
  searchParams: Promise<{ connected?: string; error?: string }>;
}

export default async function ConnectGooglePage({ searchParams }: ConnectGooglePageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: connection } = await supabase
    .from("connections")
    .select("id, created_at")
    .eq("provider", "google_sheets")
    .maybeSingle();

  async function disconnectGoogle() {
    "use server";
    const supabase = await createSupabaseServerClient();
    await supabase.from("connections").delete().eq("provider", "google_sheets");
    redirect("/connections/google");
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Connect Google</h1>
      <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{SCOPE_EXPLANATION}</p>

      {params.connected === "true" && (
        <p className="mt-4 rounded-md bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950/40 dark:text-green-300">
          Google account connected.
        </p>
      )}
      {params.error && (
        <p className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
          Connection failed ({params.error}). Please try again.
        </p>
      )}

      <div className="mt-6 rounded-lg border border-gray-200 p-4 dark:border-gray-800">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
              Status: {connection ? "Connected" : "Not connected"}
            </p>
            {connection && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Connected since {new Date(connection.created_at).toLocaleDateString()}
              </p>
            )}
          </div>
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              connection ? "bg-green-500" : "bg-gray-300 dark:bg-gray-600"
            }`}
          />
        </div>

        <div className="mt-4">
          {connection ? (
            <>
              <form action={disconnectGoogle}>
                <button
                  type="submit"
                  className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  Disconnect
                </button>
              </form>
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                Disconnecting permanently deletes this connection and all of
                its historical actions, snapshots, and audit events.
              </p>
            </>
          ) : (
            <Link
              href="/api/google/oauth/start"
              className="inline-block rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-white"
            >
              Connect Google account
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
