import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabaseConfig } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

const statsSchema = z.object({ users: z.number().int().min(0), active_week: z.number().int().min(0) });

// The CDN keeps one copy for 5 minutes, so the database is asked at most a few times an hour.
const CACHE = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";

/** GET /api/stats — public site numbers for the home page: { users, activeWeek }. 204 when unavailable. */
export async function GET() {
  const config = supabaseConfig();
  if (!config) return new NextResponse(null, { status: 204 });
  const supabase = createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.rpc("site_stats");
  const parsed = statsSchema.safeParse(data);
  if (error || !parsed.success) {
    // Usually: migration 0003 hasn't been run yet. Hide the counter rather than erroring.
    console.error("[api/stats] site_stats unavailable", error?.code ?? "bad-shape");
    return new NextResponse(null, { status: 204, headers: { "cache-control": "public, s-maxage=60" } });
  }
  return NextResponse.json({ users: parsed.data.users, activeWeek: parsed.data.active_week }, { headers: { "cache-control": CACHE } });
}
