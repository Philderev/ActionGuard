import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

/**
 * Server-side, cookie-bound Supabase client. This is the client every API
 * route and Server Component should use — queries run as the signed-in
 * user, so Row Level Security enforces ownership on every read/write.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component that can't set cookies; safe to
            // ignore because middleware.ts refreshes the session on requests.
          }
        },
      },
    },
  );
}

/**
 * Service-role client that bypasses Row Level Security entirely. Not used
 * by any MVP route — scaffolded only as a documented escape hatch for
 * future background jobs. Never use this to serve a user request directly.
 */
export function createSupabaseServiceRoleClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
