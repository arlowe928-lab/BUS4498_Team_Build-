import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { getServerKey } from "../_shared/server-key.ts";
import { deliverShiftNotifications } from "../_shared/shift-notifications.ts";
import { deliverShiftEmails } from "../_shared/shift-email.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "apikey, content-type, x-shiftspace-session",
  "cache-control": "no-store",
};
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/;
const successful = new Set([
  "claimed",
  "roster_missing",
  "schedule_missing",
  "reminder_updated",
  "rejected",
  "cancelled",
  "updated",
]);
const reviewerRoles = new Set(["manager", "supervisor"]);

Deno.serve(async (request) => {
  const started = performance.now();
  let dryRun = false;
  function reply(code: number, status: string) {
    return Response.json({
      ok: code < 400,
      status,
      ...(dryRun
        ? {
          dry_run: true,
          reasons: [status],
          ms: Math.round(performance.now() - started),
          usage: { model: null, input_tokens: 0, output_tokens: 0 },
        }
        : {}),
    }, { status: code, headers });
  }

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  const url = Deno.env.get("SUPABASE_URL");
  const key = getServerKey();
  const enabled = Deno.env.get("GROUPME_WEBHOOK_ENABLED") === "true";
  if (request.method === "GET") {
    return Response.json({
      ok: true,
      ready: Boolean(url && key && enabled),
      message: "Shift claim service",
      statuses: [
        "claimed",
        "roster_missing",
        "schedule_missing",
        "inactive",
        "name_mismatch",
        "own_shift",
        "schedule_conflict",
        "unavailable",
        "already_started",
        "cancelled",
        "not_yours",
        "has_claims",
        "reason_required",
        "updated",
        "unchanged",
        "duplicate",
        "outside_working_hours",
        "in_the_past",
        "time_order",
      ],
    }, { headers });
  }
  if (request.method !== "POST") return reply(405, "method_not_allowed");
  const token = request.headers.get("x-shiftspace-session");
  if (!token) return reply(401, "sign_in_required");
  if (!url || !key) return reply(503, "claim_failed");
  if (!enabled) return reply(503, "paused");

  let input: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return reply(400, "invalid_input");
    }
    input = value as Record<string, unknown>;
  } catch {
    return reply(400, "invalid_input");
  }
  dryRun = input.dry_run === true;
  if (input.model !== undefined) return reply(400, "invalid_input");
  const reject = input.action === "reject";
  const review = input.action === "review" || reject;
  const reminder = input.action === "reminder";
  const cancel = input.action === "cancel";
  const edit = input.action === "edit";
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
      ? reply(503, "claim_failed")
      : reply(401, "sign_in_required");
  }
  const role = user?.app_metadata.shiftspace_role;
  if (!user || (role !== "employee" && !reviewerRoles.has(role))) {
    return reply(403, "access_required");
  }
  if (
    (review && role !== "manager") || (reminder && !reviewerRoles.has(role))
  ) return reply(403, "access_required");

  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  if (edit) {
    // The person who posted an unclaimed shift, or a manager, changes its
    // date, times, or reason. The database applies the same rules as a new
    // request and decides who may.
    const shift = typeof input.shift_id === "string" ? input.shift_id : "";
    const date = typeof input.date === "string" ? input.date : "";
    const start = typeof input.start === "string" ? input.start : "";
    const end = typeof input.end === "string" ? input.end : "";
    const reason = typeof input.reason === "string" ? input.reason : "";
    const hhmm = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (
      !uuid.test(shift) || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !hhmm.test(start) || !hhmm.test(end) ||
      !["school", "personal", "family", "other"].includes(reason)
    ) return reply(400, "invalid_input");
    const { data, error } = await db.rpc("edit_shift", {
      p_actor: user.id,
      p_shift: shift,
      p_date: date,
      p_start: start,
      p_end: end,
      p_reason: reason,
      p_dry_run: dryRun,
    }).abortSignal(AbortSignal.timeout(6_000));
    if (error) {
      // An impossible date like 2027-02-30 is refused by the database.
      return error.code === "22008" || error.code === "22007"
        ? reply(400, "invalid_input")
        : reply(503, "claim_failed");
    }
    const result = String(data);
    if (result === "updated" && !dryRun) {
      EdgeRuntime.waitUntil(
        deliverShiftNotifications(db).catch(() => {
          console.error("A shift update post could not be sent");
        }),
      );
    }
    return reply(
      result === "updated"
        ? 200
        : result === "access_required"
        ? 403
        : result === "invalid_input"
        ? 400
        : 409,
      result,
    );
  }

  if (cancel) {
    // The person who posted cancels their unclaimed shift, or a manager
    // removes one. The database decides who may; nothing is deleted.
    const shift = typeof input.shift_id === "string" ? input.shift_id : "";
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (!uuid.test(shift) || reason.length > 300) {
      return reply(400, "invalid_input");
    }
    const { data, error } = await db.rpc("cancel_shift", {
      p_actor: user.id,
      p_shift: shift,
      p_reason: reason || null,
      p_dry_run: dryRun,
    }).abortSignal(AbortSignal.timeout(6_000));
    if (error) return reply(503, "claim_failed");
    const result = String(data);
    if (result === "cancelled" && !dryRun) {
      EdgeRuntime.waitUntil(
        deliverShiftNotifications(db).catch(() => {
          console.error("A shift cancellation post could not be sent");
        }),
      );
    }
    return reply(
      result === "cancelled"
        ? 200
        : result === "access_required"
        ? 403
        : result === "invalid_input"
        ? 400
        : 409,
      result,
    );
  }

  if (reminder) {
    const hours = input.hours;
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (
      typeof hours !== "number" || !Number.isSafeInteger(hours) || hours < 1 ||
      hours > 2_147_483_647 || !reason || reason.length > 500
    ) return reply(400, "invalid_input");
    if (dryRun) return reply(200, "reminder_updated");
    const { error } = await db.from("shift_reminder_settings").update({
      hours_before: hours,
      reason,
      changed_by: user.id,
      changed_at: new Date().toISOString(),
    }).eq("singleton", true).abortSignal(AbortSignal.timeout(4_000));
    return error ? reply(503, "claim_failed") : reply(200, "reminder_updated");
  }

  const id = typeof input.id === "string" ? input.id : "";
  const shift = typeof input.shift_id === "string" ? input.shift_id : "";
  const first = typeof input.first_name === "string"
    ? input.first_name.trim()
    : "";
  const initial = typeof input.last_initial === "string"
    ? input.last_initial.trim()
    : "";
  const start = typeof input.start === "string" ? input.start : "";
  const end = typeof input.end === "string" ? input.end : "";
  let status = "invalid_input";
  if (
    uuid.test(id) && (review || (
      uuid.test(shift) && first.length > 0 && first.length <= 80 &&
      Array.from(initial).length === 1 && clock.test(start) && clock.test(end)
    ))
  ) {
    status = "claim_failed";
    const deadline = started + 9_000;
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - performance.now();
      if (remaining < 1) break;
      const signal = AbortSignal.timeout(Math.floor(remaining / (2 - attempt)));
      const { data, error } = await db.rpc("claim_shift", {
        p_actor: user.id,
        p_id: id,
        p_shift: review ? null : shift,
        p_first: review ? null : first,
        p_initial: review ? null : initial,
        p_start: review ? null : start,
        p_end: review ? null : end,
        p_review: review,
        p_dry_run: dryRun,
        p_reject: reject,
      }).abortSignal(signal);
      if (!error) {
        status = String(data);
        break;
      }
      // PGRST003 specifically reports a database connection pool timeout.
      // The same attempt ID can safely replay an uncertain committed response.
      if (error.code !== "PGRST003") break;
    }
  }

  if (!dryRun && status === "claimed") {
    EdgeRuntime.waitUntil(
      Promise.allSettled([
        deliverShiftNotifications(db, id),
        deliverShiftEmails(db, id),
      ])
        .then((results) => {
          if (results.some((result) => result.status === "rejected")) {
            console.error("A shift claim notification could not be processed");
          }
        }),
    );
  }
  if (
    !dryRun &&
    (status === "claim_failed" || status === "invalid_input" ||
      status === "name_mismatch")
  ) {
    EdgeRuntime.waitUntil(
      Promise.resolve(
        db.from("shift_dashboard_issues").upsert({
          issue_key: `claim:${uuid.test(shift) ? shift : "unknown"}:${status}`,
          kind: "claim_issue",
          shift_id: uuid.test(shift) ? shift : null,
          last_seen_at: new Date().toISOString(),
        }).abortSignal(AbortSignal.timeout(3_000)),
      ).then(({ error }) => {
        if (error) console.error("Shift claim issue could not be logged");
      }),
    );
  }

  return reply(
    successful.has(status)
      ? 200
      : status === "claim_failed"
      ? 503
      : status === "access_required"
      ? 403
      : status === "invalid_input"
      ? 400
      : 409,
    status,
  );
});
