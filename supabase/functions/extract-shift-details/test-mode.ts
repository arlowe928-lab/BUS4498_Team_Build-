import Anthropic from "npm:@anthropic-ai/sdk@0.131.0";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.117.2";
import { buildInstructions, extractShift, pacificToday } from "./extraction.ts";
import { callModel, type Effort, type Usage } from "./model-call.ts";
import { validateShiftRecord } from "../validate-shift-record/validation.ts";
import { mentionsShiftSpace } from "../_shared/trigger.ts";

// Test mode (permission-rules.md rule 10): read a message with the real AI
// and the real rules, then answer. It saves nothing, sends nothing, and
// changes nothing. Only a signed-in manager or supervisor can run it,
// because each run is a paid AI call.
export const testModels = [
  "claude-sonnet-5-5",
  "claude-haiku-5-5",
  "claude-opus-5-5",
];
const efforts: Effort[] = ["low", "medium", "high"];
export const testStatuses = [
  "listed",
  "needs_fix",
  "rejected",
  "held",
  "ignored",
];

export async function runTestMode(
  input: Record<string, unknown>,
  token: string,
  database: SupabaseClient,
  claude: Anthropic,
  defaults: { model: string; effort: Effort },
  headers: Record<string, string>,
): Promise<Response> {
  const started = performance.now();
  const answer = (code: number, body: Record<string, unknown>) =>
    Response.json({ dry_run: true, ...body }, { status: code, headers });

  const { data, error } = await database.auth.getUser(token);
  const role = data?.user?.app_metadata?.shiftspace_role;
  if (error || !data?.user) {
    return answer(401, { ok: false, status: "sign_in_required", reasons: [] });
  }
  if (role !== "manager" && role !== "supervisor") {
    return answer(403, { ok: false, status: "access_required", reasons: [] });
  }

  const model = input.model ?? defaults.model;
  const effort = input.effort ?? defaults.effort;
  if (typeof model !== "string" || !testModels.includes(model)) {
    return answer(400, { ok: false, status: "invalid_model", reasons: [] });
  }
  if (typeof effort !== "string" || !efforts.includes(effort as Effort)) {
    return answer(400, { ok: false, status: "invalid_effort", reasons: [] });
  }
  if (typeof input.text !== "string" || input.text.length > 2_000) {
    return answer(400, { ok: false, status: "invalid_message", reasons: [] });
  }
  const senderName = typeof input.sender_name === "string" &&
      input.sender_name.length <= 100
    ? input.sender_name
    : null;
  const usage: Usage = { input_tokens: 0, output_tokens: 0 };
  const done = (status: string, reasons: unknown[], extra = {}) =>
    answer(200, {
      ok: true,
      status,
      reasons,
      ms: Math.round(performance.now() - started),
      usage: { model, effort, ...usage },
      ...extra,
    });

  // A live message without "shift space" (or a close typo) never reaches
  // the AI, so the test answers the same way without calling it.
  if (!mentionsShiftSpace(input.text)) return done("ignored", ["no_trigger"]);

  const now = new Date();
  const instructions = buildInstructions(pacificToday(now));
  let calls = 0;
  const outcome = await extractShift(input.text, Date.now() + 25_000, {
    senderName,
    // Same 3-call cap as a live message, without touching the live budget.
    reserveCall: () => Promise.resolve(++calls <= 3),
    readModel: (text, signal) =>
      callModel(claude, {
        model,
        effort: effort as Effort,
        instructions,
        text,
        signal,
        usage,
      }),
    isTimeout: (error) => error instanceof Anthropic.APIConnectionTimeoutError,
  });

  if (outcome.status === "held") return done("held", [outcome.reason]);
  if (outcome.status === "invalid") return done("rejected", [outcome.reason]);
  const check = validateShiftRecord(outcome.details, now);
  return check.isValid
    ? done("listed", [], { record: check.verifiedRecord })
    : done("needs_fix", check.failedFields, { details: outcome.details });
}
