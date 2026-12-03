import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { getServerKey, matchesServerKey } from "../_shared/server-key.ts";
import { deliverShiftNotifications } from "../_shared/shift-notifications.ts";
import { deliverShiftEmails } from "../_shared/shift-email.ts";
import { deliverMonthlyClaimScoreboard } from "../_shared/monthly-claim-scoreboard.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "apikey, x-shiftspace-job",
  "cache-control": "no-store",
};

Deno.serve((request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers });
  }
  const job = new Request(request.url, {
    headers: { apikey: request.headers.get("x-shiftspace-job") ?? "" },
  });
  if (!matchesServerKey(job, Deno.env.get("SHIFTSPACE_NOTIFICATION_JOB_KEY"))) {
    return new Response(null, { status: 401, headers });
  }
  const url = Deno.env.get("SUPABASE_URL");
  const key = getServerKey();
  const enabled = Deno.env.get("GROUPME_WEBHOOK_ENABLED") === "true";
  if (!url || !key || !enabled) {
    return new Response(null, { status: 503, headers });
  }

  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  EdgeRuntime.waitUntil(
    Promise.allSettled([
      (async () => {
        const { error } = await db.rpc("queue_shift_email_reminders")
          .abortSignal(
            AbortSignal.timeout(3_000),
          );
        if (error) console.error("Could not queue shift email reminders");
        await deliverShiftEmails(db);
      })(),
      (async () => {
        if (!Deno.env.get("GROUPME_GROUP_ID")) return;
        const { error } = await db.rpc("queue_shift_reminders").abortSignal(
          AbortSignal.timeout(3_000),
        );
        if (error) console.error("Could not queue GroupMe shift reminders");
        await deliverShiftNotifications(db);
      })(),
      deliverMonthlyClaimScoreboard(
        db,
        Deno.env.get("Test_ShiftBot_ID")?.trim(),
        Deno.env.get("GROUPME_GROUP_ID")?.trim(),
      ),
    ]).then((results) => {
      if (results.some((result) => result.status === "rejected")) {
        console.error("A shift notification job failed");
      }
    }),
  );
  return new Response(null, { status: 202, headers });
});
