import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { getServerKey } from "../_shared/server-key.ts";
import { sendGroupMeReply } from "../_shared/groupme.ts";
import { readClaimScoreboard } from "../_shared/monthly-claim-scoreboard.ts";
import { pacificDate } from "../_shared/shift-datetime.ts";
import { sendShiftEmail } from "../_shared/shift-email.ts";

const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "apikey, content-type, x-shiftspace-session",
  "cache-control": "no-store",
};
const allowedRoles = new Set(["employee", "manager", "supervisor"]);

function reply(status: string, code: number) {
  return Response.json({ status }, { status: code, headers });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== "GET" && request.method !== "POST") {
    return reply("method_not_allowed", 405);
  }

  const token = request.headers.get("x-shiftspace-session");
  if (!token) return reply("sign_in_required", 401);

  const url = Deno.env.get("SUPABASE_URL");
  const key = getServerKey();
  const presenter = Deno.env.get("SHIFTSPACE_DEMO_PRESENTER_EMAIL")?.trim()
    .toLowerCase();
  const recipient = Deno.env.get("SHIFTSPACE_DEMO_RECIPIENT_EMAIL")?.trim();
  const testGroup = Deno.env.get("SHIFTSPACE_DEMO_GROUP_ID")?.trim();
  if (!url || !key || !presenter || !recipient || !testGroup) {
    return reply("demo_unavailable", 503);
  }
  if (Deno.env.get("GROUPME_WEBHOOK_ENABLED") !== "true") {
    return reply("demo_unavailable", 503);
  }

  const authDeadline = AbortSignal.timeout(3_000);
  const auth = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal: authDeadline }),
    },
  }).auth;
  const { data: { user }, error: authError } = await auth.getUser(token);
  if (authError) {
    return (authError.status ?? 500) >= 500
      ? reply("demo_unavailable", 503)
      : reply("sign_in_required", 401);
  }
  if (
    !user?.email_confirmed_at ||
    (user.email?.toLowerCase() !== presenter && user.app_metadata.shiftspace_demo_presenter !== true) ||
    !allowedRoles.has(user.app_metadata.shiftspace_role)
  ) return reply("access_required", 403);
  const canSendTestReminder = user.email?.toLowerCase() === presenter;
  if (request.method === "GET") {
    return Response.json({ status: "ready", canSendTestReminder }, { headers });
  }

  let action: unknown;
  try {
    const input = await request.json();
    if (!input || Object.keys(input).length !== 1) {
      return reply("invalid_input", 400);
    }
    action = input.action;
  } catch {
    return reply("invalid_input", 400);
  }
  if (action !== "scoreboard" && action !== "reminder") {
    return reply("invalid_input", 400);
  }
  if (action === "reminder" && !canSendTestReminder) return reply("access_required", 403);
  const scoreboard = action === "scoreboard";
  const bot = Deno.env.get("Test_ShiftBot_ID")?.trim();
  const groupToken = Deno.env.get("GroupMe_Token")?.trim();
  const resendKey = Deno.env.get("RESEND_API_KEY")?.trim();
  const sender = Deno.env.get("SHIFTSPACE_NOTIFICATION_EMAIL_FROM")?.trim();
  if (scoreboard) {
    if (
      !bot || !groupToken ||
      Deno.env.get("GROUPME_GROUP_ID")?.trim() !== testGroup
    ) return reply("wrong_test_group", 503);
  } else if (!resendKey || !sender) {
    return reply("demo_unavailable", 503);
  }

  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data: reserved, error } = await db.rpc("reserve_shift_skill_demo", {
      p_skill: action,
    }).abortSignal(AbortSignal.timeout(3_000));
    if (error) throw error;
    if (reserved !== true) return reply("demo_rate_limited", 429);

    if (scoreboard) {
      // The Bot ID controls the actual destination. Verify its GroupMe group
      // independently of the configured Group ID before allowing a demo post.
      const record = await fetch("https://api.groupme.com/v3/bots", {
        headers: { "X-Access-Token": groupToken! },
        redirect: "error",
        signal: AbortSignal.timeout(4_000),
      });
      const { response: bots } = record.ok ? await record.json() : {};
      if (
        !Array.isArray(bots) ||
        !bots.some((entry) =>
          entry.bot_id === bot && String(entry.group_id) === testGroup
        )
      ) return reply("wrong_test_group", 503);

      const month = pacificDate(new Date()).slice(0, 7) + "-01";
      const message = "[DEMO PREVIEW · MONTH TO DATE]\n" +
        await readClaimScoreboard(db, month);
      if (message.length > 1000) return reply("demo_unavailable", 503);
      const delivery = await sendGroupMeReply(bot, message);
      return reply(
        delivery.reply_status,
        delivery.reply_status === "sent" ? 200 : 502,
      );
    }

    const result = await sendShiftEmail(
      {
        id: crypto.randomUUID(),
        destination: recipient,
        subject: "ShiftSpace coverage reminder",
        message:
          "Coverage is still open for your sample shift. Open hours: 2:00 PM–4:00 PM Pacific time.",
        demo: true,
      },
      sender!,
      resendKey!,
    );
    return reply(result, result === "sent" ? 200 : 502);
  } catch {
    console.error("ShiftSpace demo could not complete", action);
    return reply("demo_unavailable", 503);
  }
});
