import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { getServerKey, matchesServerKey } from "../_shared/server-key.ts";
import { sendGroupMeReply } from "../_shared/groupme.ts";
import { formatErrorReply, validateShiftRecord } from "./validation.ts";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

const serverKey = getServerKey();
const url = Deno.env.get("SUPABASE_URL");
const expectedGroup = Deno.env.get("GROUPME_GROUP_ID");
const enabled = Deno.env.get("GROUPME_WEBHOOK_ENABLED") === "true";
const botId = Deno.env.get("Test_ShiftBot_ID")?.trim();
const database = url && serverKey
  ? createClient(url, serverKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  : undefined;
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, apikey",
  "cache-control": "no-store",
};

function reply(statusCode: number, status: string, fields = {}) {
  return Response.json({ ok: statusCode < 400, status, ...fields }, {
    status: statusCode,
    headers,
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (request.method === "GET") {
    return Response.json({
      ok: true,
      ready: Boolean(database && expectedGroup && botId && enabled),
    }, { headers });
  }
  if (request.method !== "POST") return reply(405, "method_not_allowed");
  if (!matchesServerKey(request, serverKey)) return reply(401, "unauthorized");
  if (!enabled) return reply(503, "paused");
  if (!database || !expectedGroup || !url || !serverKey) {
    return reply(503, "unavailable");
  }

  let input: Record<string, unknown>;
  try {
    const value: unknown = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return reply(400, "invalid_message");
    }
    input = value as Record<string, unknown>;
  } catch {
    return reply(400, "invalid_json");
  }
  if (
    input.group_id !== expectedGroup || typeof input.message_id !== "string" ||
    !idPattern.test(input.message_id)
  ) {
    return reply(400, "invalid_message");
  }

  const reference = { group_id: expectedGroup, message_id: input.message_id };
  const deadline = AbortSignal.timeout(5_000);
  try {
    const { data: extracted, error: readError } = await database.from(
      "shift_extractions",
    )
      .select("details")
      .match(reference)
      .eq("status", "ready_for_validation")
      .abortSignal(deadline)
      .maybeSingle();
    if (readError) throw readError;
    if (
      !extracted?.details || typeof extracted.details !== "object" ||
      Array.isArray(extracted.details)
    ) {
      return reply(409, "extraction_unavailable");
    }

    const now = new Date();
    const result = validateShiftRecord(extracted.details, now);
    const { data: inserted, error: insertError } = await database.from(
      "shift_format_checks",
    )
      .upsert({
        ...reference,
        checked_at: now.toISOString(),
        is_valid: result.isValid,
        failed_fields: result.failedFields,
        verified_record: result.verifiedRecord,
        reply_status: result.isValid ? "not_required" : "uncertain",
        failure_reason: result.isValid ? null : "groupme_delivery_unconfirmed",
      }, { onConflict: "group_id,message_id", ignoreDuplicates: true })
      .select("message_id")
      .abortSignal(deadline);
    if (insertError) throw insertError;

    // Only the request that inserted the format check may send a reply.
    if (inserted.length === 0) return reply(200, "duplicate");

    if (result.isValid) {
      EdgeRuntime.waitUntil((async () => {
        try {
          const response = await fetch(
            new URL("/functions/v1/store-shift-request", url),
            {
              method: "POST",
              headers: {
                "content-type": "application/json",
                apikey: serverKey,
              },
              body: JSON.stringify(reference),
              signal: AbortSignal.timeout(32_000),
            },
          );
          void response.body?.cancel().catch(() => {});
          if (response.ok) return;
        } catch {
          // The storage outcome below is also used for an unreachable endpoint.
        }

        console.error("Verified shift could not be handed off to storage");
        try {
          const { error } = await database.from("shift_storage_results").upsert(
            {
              ...reference,
              status: "failed",
              failure_reason: "storage_handoff_failed",
            },
            { onConflict: "group_id,message_id", ignoreDuplicates: true },
          ).abortSignal(AbortSignal.timeout(3_000));
          if (error) {
            console.error(
              "Shift storage handoff failure could not be recorded",
            );
          }
        } catch {
          console.error("Shift storage handoff failure could not be recorded");
        }
      })());
      return reply(200, "verified", result);
    }

    EdgeRuntime.waitUntil((async () => {
      try {
        const delivery = await sendGroupMeReply(
          botId,
          formatErrorReply(result.failedFields),
        );
        if (delivery.failure_reason) {
          console.error("Shift format reply failed", delivery.failure_reason);
        }
        const { error } = await database.from("shift_format_checks")
          .update(delivery)
          .match(reference)
          .eq("reply_status", "uncertain")
          .abortSignal(AbortSignal.timeout(5_000));
        if (error) {
          console.error("Shift format reply delivery could not be recorded");
        }
      } catch {
        console.error("Shift format reply delivery could not be recorded");
      }
    })());
    return reply(200, "invalid", result);
  } catch {
    console.error("Shift format validation could not be saved");
    return deadline.aborted
      ? reply(504, "validation_timeout")
      : reply(503, "validation_unavailable");
  }
});
