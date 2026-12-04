import Anthropic from "npm:@anthropic-ai/sdk@0.131.0";
import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { getServerKey, matchesServerKey } from "../_shared/server-key.ts";
import { buildInstructions, extractShift, pacificToday } from "./extraction.ts";
import { callModel } from "./model-call.ts";
import { postRequestReply } from "./request-reply.ts";
import { runTestMode, testModels, testStatuses } from "./test-mode.ts";
import { mentionsShiftSpace } from "../_shared/trigger.ts";

const serverKey = getServerKey();
const url = Deno.env.get("SUPABASE_URL");
const model = "claude-sonnet-5-5";
// Reading one short message needs little thinking. Low effort keeps replies
// fast and leaves the 400-token cap for the JSON.
const effort = "low";
const apiKey = Deno.env.get("Claude_API_Key")?.trim();
const expectedGroup = Deno.env.get("GROUPME_GROUP_ID");
const enabled = Deno.env.get("GROUPME_WEBHOOK_ENABLED") === "true";
const botId = Deno.env.get("Test_ShiftBot_ID")?.trim();
const database = url && serverKey
  ? createClient(url, serverKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  : undefined;
const claude = apiKey ? new Anthropic({ apiKey, maxRetries: 0 }) : undefined;
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, apikey, x-shiftspace-session",
  "cache-control": "no-store",
};

function reply(statusCode: number, status: string) {
  return Response.json({ ok: statusCode < 400, status }, {
    status: statusCode,
    headers,
  });
}

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

Deno.serve(async (request) => {
  const started = Date.now();
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }
  if (request.method === "GET") {
    return Response.json({
      ok: true,
      ready: Boolean(database && claude && expectedGroup && enabled),
      message: "Shift extraction. Test mode: POST with x-shiftspace-session " +
        `(manager or supervisor) and {"dry_run": true, "text": "..."}; ` +
        `optional "model" (${testModels.join(", ")}) and "effort".`,
      statuses: testStatuses,
    }, { headers });
  }
  if (request.method !== "POST") return reply(405, "method_not_allowed");

  // Test mode: a signed-in manager or supervisor runs a message through the
  // real AI and rules. Nothing is saved or sent.
  const session = request.headers.get("x-shiftspace-session");
  if (session) {
    if (!database || !claude) return reply(503, "unavailable");
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return reply(400, "invalid_json");
    }
    if (!body || typeof body !== "object" || Array.isArray(body) ||
      (body as Record<string, unknown>).dry_run !== true) {
      return reply(400, "dry_run_required");
    }
    return runTestMode(
      body as Record<string, unknown>,
      session,
      database,
      claude,
      { model, effort },
      headers,
    );
  }
  if (!matchesServerKey(request, serverKey)) return reply(401, "unauthorized");
  if (!enabled) return reply(503, "paused");
  if (!database || !claude || !expectedGroup || !url || !serverKey) {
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

  // Choosing a model or effort is only allowed in test mode.
  if (
    input.dry_run !== undefined || input.model !== undefined ||
    input.effort !== undefined
  ) {
    return reply(400, "invalid_message");
  }

  if (
    input.group_id !== expectedGroup || typeof input.message_id !== "string" ||
    !idPattern.test(input.message_id) || typeof input.text !== "string" ||
    !mentionsShiftSpace(input.text)
  ) {
    return reply(400, "invalid_message");
  }

  const receipt = { p_group_id: expectedGroup, p_message_id: input.message_id };
  const formatReference = {
    group_id: expectedGroup,
    message_id: input.message_id,
  };
  try {
    const startedRun = await database.rpc("start_shift_extraction", {
      ...receipt,
      p_model: model,
      p_sender_user_id: typeof input.sender_user_id === "string" &&
          idPattern.test(input.sender_user_id)
        ? input.sender_user_id
        : null,
    })
      .abortSignal(AbortSignal.timeout(2_000));
    if (startedRun.error) throw startedRun.error;
    if (startedRun.data !== true) {
      EdgeRuntime.waitUntil(postRequestReply(database, formatReference, botId));
      return reply(200, "duplicate");
    }

    const senderName = typeof input.sender_name === "string" &&
        input.sender_name.length <= 100
      ? input.sender_name
      : null;
    const instructions = buildInstructions(pacificToday(new Date()));
    const outcome = await extractShift(input.text, started + 25_000, {
      senderName,
      reserveCall: async (signal) => {
        const { data, error } = await database.rpc(
          "reserve_shift_extraction_call",
          receipt,
        ).abortSignal(signal);
        if (error) throw error;
        return data === true;
      },
      readModel: (text, signal) =>
        callModel(claude, { model, effort, instructions, text, signal }),
      isTimeout: (error) =>
        error instanceof Anthropic.APIConnectionTimeoutError,
    });

    const finish = () =>
      database.from("shift_extractions")
        .update({ ...outcome, finished_at: new Date().toISOString() })
        .eq("group_id", receipt.p_group_id)
        .eq("message_id", receipt.p_message_id)
        .eq("status", "processing")
        .abortSignal(
          AbortSignal.timeout(
            Math.min(2_000, Math.max(1, started + 29_000 - Date.now())),
          ),
        );
    const result = await finish();
    if (result.error && Date.now() < started + 29_000) {
      const retry = await finish();
      if (retry.error) throw retry.error;
    } else if (result.error) {
      throw result.error;
    }

    if (outcome.status === "ready_for_validation") {
      EdgeRuntime.waitUntil((async () => {
        let failure = "validation_unavailable";
        for (let attempt = 0; attempt < 2; attempt++) {
          failure = "validation_unavailable";
          const timeout = AbortSignal.timeout(5_000);
          try {
            const response = await fetch(
              new URL("/functions/v1/validate-shift-record", url),
              {
                method: "POST",
                headers: {
                  "content-type": "application/json",
                  apikey: serverKey,
                },
                body: JSON.stringify(formatReference),
                signal: timeout,
              },
            );
            void response.body?.cancel().catch(() => {});
            if (response.ok) return;
            if (response.status !== 504) break;
          } catch {
            if (!timeout.aborted) break;
          }
          failure = "validation_timeout";
        }

        console.error("Shift format validation handoff failed", failure);
        try {
          const { error } = await database.from("shift_format_checks").upsert(
            { ...formatReference, failure_reason: failure },
            { onConflict: "group_id,message_id", ignoreDuplicates: true },
          ).abortSignal(AbortSignal.timeout(5_000));
          if (error) {
            console.error(
              "Shift format validation failure could not be recorded",
            );
          }
        } catch {
          console.error(
            "Shift format validation failure could not be recorded",
          );
        }
      })());
    } else {
      EdgeRuntime.waitUntil(postRequestReply(database, formatReference, botId));
    }

    console.info("Shift extraction", outcome.status, outcome.reason ?? "");
    return reply(200, "accepted");
  } catch {
    console.error("Shift extraction could not be saved");
    return reply(503, "unavailable");
  }
});
