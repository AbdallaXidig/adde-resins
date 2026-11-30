import { after } from "next/server";
import { autoSnapshotIfDue } from "@/lib/backup";

// Tiny endpoint for the keep-awake ping (Supabase pg_cron calls it every 10 minutes),
// so Render's free plan doesn't put the site to sleep and visitors don't wait for a cold start.
// The same ping makes the daily automatic backup, after the response is sent.
export const dynamic = "force-dynamic";
export function GET() {
  after(() => autoSnapshotIfDue().catch((e) => console.error("auto backup failed", e)));
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
