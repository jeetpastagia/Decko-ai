/**
 * Public Supabase settings. These are safe in the browser: the publishable
 * (anon) key only allows what Row Level Security allows. The service-role /
 * secret key must never be used here.
 *
 * When they're missing, the app runs in "this browser only" mode (no accounts).
 */
export type SupabasePublicConfig = { url: string; key: string };

export function supabaseConfig(): SupabasePublicConfig | null {
  // Literal process.env reads so Next can inline them into the browser bundle.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim();
  if (!url || !key) return null;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url)) return null;
  return { url: url.replace(/\/$/, ""), key };
}

export const accountsEnabled = () => supabaseConfig() !== null;
