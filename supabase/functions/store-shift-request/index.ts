import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { sendGroupMeReply } from "../_shared/groupme.ts";
import { getServerKey, matchesServerKey } from "../_shared/server-key.ts";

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
const duplicateReply = "This shift is already listed in ShiftSpace.";
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, apikey",
  "cache-control": "no-store",
};

type Reference = { group_id: string; message_id: string };
type StorageResult = {
  storage_status:
    | "stored"
    | "duplicate"
    | "rejected"
    | "failed"
    | "source_missing";
  stored_shift_id: string | null;
};

function reply(statusCode: number, status: string, fields = {}) {
  return Response.json({ ok: statusCode < 400, status, ...fields }, {
    status: statusCode,
    headers,
  });
}

function isDatabaseTimeout(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  if (!error || typeof error !== "object") return false;

  const databaseError = error as { code?: string; message?: string };
  return databaseError.code === "PGRST003" ||
    (databaseError.code === "57014" &&
      /timeout/i.test(databaseError.message ?? ""));
}

async function storeShift(
  client: NonNullable<typeof database>,
  reference: Reference,
) {
  const deadline = Date.now() + 28_000;
  let failure = "database_timeout";
  for (let attempt = 0; attempt < 3; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;

    const signal = AbortSignal.timeout(Math.min(remaining, 10_000));
    try {
      const { data, error } = await client.rpc("store_verified_shift", {
        p_group_id: reference.group_id,
        p_message_id: reference.message_id,
      }).abortSignal(signal).single<StorageResult>();
      if (error) throw error;
      return data;
    } catch (error) {
      if (!isDatabaseTimeout(error, signal)) {
        failure = "database_insert_failed";
        break;
      }
    }
  }

  console.error("Shift storage failed", failure);
  try {
    const { error } = await client.from("shift_storage_results").upsert(
      { ...reference, status: "failed", failure_reason: failure },
      { onConflict: "group_id,message_id", ignoreDuplicates: true },
    ).abortSignal(AbortSignal.timeout(2_000));
    if (error) console.error("Shift storage failure could not be recorded");
  } catch {
    console.error("Shift storage failure could not be recorded");
  }
  return null;
}

async function postStorageReply(
  client: NonNullable<typeof database>,
  reference: Reference,
  status: "stored" | "duplicate",
  shiftId: string,
) {
  try {
    // A committed reservation is required before any outbound attempt. An
    // interrupted attempt stays uncertain so it cannot send a second post.
    const { data: claimed, error: claimError } = await client.from(
      "shift_storage_results",
    )
      .update({
        reply_status: "uncertain",
        failure_reason: "groupme_delivery_unconfirmed",
      })
      .match(reference)
      .eq("status", status)
      .eq("reply_status", "pending")
      .select("message_id")
      .abortSignal(AbortSignal.timeout(3_000));
    if (claimError) throw claimError;
    if (claimed.length === 0) return;

    let message = duplicateReply;
    if (status === "stored") {
      const { data, error } = await client.from("shift_requests").select(
        "first_name",
      )
        .eq("shift_id", shiftId).abortSignal(AbortSignal.timeout(2_000))
        .maybeSingle();
      if (error) console.warn("Stored shift greeting name could not be loaded");
      const firstName = data?.first_name?.trim() ?? "";
      const greeting = /^[\p{L}][\p{L}\p{M} .’'-]{0,49}$/u.test(firstName)
        ? "Hi! " + firstName + ", your"
        : "Hi! Your";
      message = greeting + " shift has successfully launched into space 🚀!";
    }
    const delivery = await sendGroupMeReply(botId, message);
    if (delivery.failure_reason) {
      console.error("Shift storage reply failed", delivery.failure_reason);
    }
    const { error } = await client.from("shift_storage_results")
      .update(delivery)
      .match(reference)
      .eq("reply_status", "uncertain")
      .abortSignal(AbortSignal.timeout(3_000));
    if (error) throw error;
  } catch {
    console.error("Shift storage reply state could not be recorded");
  }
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
  if (!database || !expectedGroup) return reply(503, "unavailable");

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
  const result = await storeShift(database, reference);
  if (!result || result.storage_status === "failed") {
    return reply(503, "storage_failed");
  }
  if (result.storage_status === "source_missing") {
    return reply(409, "source_missing");
  }
  if (
    (result.storage_status === "stored" ||
      result.storage_status === "duplicate") &&
    result.stored_shift_id
  ) {
    EdgeRuntime.waitUntil(
      postStorageReply(
        database,
        reference,
        result.storage_status,
        result.stored_shift_id,
      ),
    );
  }
  return reply(200, result.storage_status, {
    shift_id: result.stored_shift_id,
  });
});
