import { createHash, timingSafeEqual } from "node:crypto";
import { mentionsShiftSpace } from "../_shared/trigger.ts";

type Receipt = {
  group_id: string;
  message_id: string;
  sender_user_id?: string;
};

type Options = {
  callbackSecret: string | undefined;
  groupId: string | undefined;
  enabled: boolean;
  saveReceipt?: (
    receipt: Receipt,
    messageText: string,
    senderName: string | null,
  ) => Promise<boolean>;
};

const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const secretPattern = /^[A-Za-z0-9_-]{32,128}$/;
const maxBodyBytes = 64 * 1024;
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "cache-control": "no-store",
};

function matchesSecret(provided: string | null, expected: string): boolean {
  if (!provided || !secretPattern.test(provided)) return false;

  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(provided), digest(expected));
}

async function readMessage(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("Missing JSON body");

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let content = "";
  let bytesRead = 0;

  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytesRead += chunk.value.byteLength;
      if (bytesRead > maxBodyBytes) {
        await reader.cancel().catch(() => {});
        throw new RangeError("Request too large");
      }
      content += decoder.decode(chunk.value, { stream: true });
    }

    return JSON.parse(content + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

export function createHandler(options: Options) {
  const { callbackSecret, groupId, enabled, saveReceipt } = options;
  const configurationIssues: string[] = [];
  if (!callbackSecret || !secretPattern.test(callbackSecret)) {
    configurationIssues.push("GROUPME_WEBHOOK_SECRET is missing or invalid");
  }
  if (!groupId || !idPattern.test(groupId)) {
    configurationIssues.push("GROUPME_GROUP_ID is missing or invalid");
  }
  if (!saveReceipt) {
    configurationIssues.push("Supabase extraction connection is unavailable");
  }
  const configured = configurationIssues.length === 0;
  if (!enabled) {
    configurationIssues.push("GROUPME_WEBHOOK_ENABLED is not set to true");
  }
  if (configurationIssues.length > 0) {
    console.warn(
      "GroupMe webhook configuration:",
      configurationIssues.join(", "),
    );
  }
  const reply = (statusCode: number, body: Record<string, unknown>) =>
    Response.json(body, { status: statusCode, headers });

  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }

    if (request.method === "GET") {
      return reply(200, { ok: true, ready: configured && enabled });
    }

    if (request.method !== "POST") {
      return Response.json(
        { ok: false, status: "method_not_allowed" },
        { status: 405, headers: { ...headers, allow: "GET, POST, OPTIONS" } },
      );
    }

    if (!configured || !callbackSecret || !groupId || !saveReceipt) {
      return reply(503, { ok: false, status: "unavailable" });
    }

    const keys = new URL(request.url).searchParams.getAll("key");
    if (keys.length !== 1 || !matchesSecret(keys[0], callbackSecret)) {
      return reply(401, { ok: false, status: "unauthorized" });
    }

    let message: unknown;
    try {
      message = await readMessage(request);
    } catch (error) {
      return error instanceof RangeError
        ? reply(413, { ok: false, status: "too_large" })
        : reply(400, { ok: false, status: "invalid_json" });
    }

    if (!message || typeof message !== "object" || Array.isArray(message)) {
      return reply(400, { ok: false, status: "invalid_message" });
    }

    const event = message as Record<string, unknown>;
    if (
      event.group_id !== groupId || event.sender_type !== "user" ||
      event.system !== false || typeof event.text !== "string" ||
      !mentionsShiftSpace(event.text)
    ) {
      return reply(200, { ok: true, status: "ignored" });
    }

    if (typeof event.id !== "string" || !idPattern.test(event.id)) {
      return reply(400, { ok: false, status: "invalid_message" });
    }

    if (event.dry_run === true) {
      return reply(200, { ok: true, status: "accepted", dry_run: true });
    }

    if (!enabled) {
      return reply(503, { ok: false, status: "paused" });
    }

    const senderName = typeof event.name === "string" &&
        event.name.length <= 100
      ? event.name
      : null;
    try {
      const inserted = await saveReceipt({
        group_id: groupId,
        message_id: event.id,
        ...(typeof event.sender_id === "string" &&
            idPattern.test(event.sender_id) &&
            (event.user_id === undefined || event.user_id === event.sender_id)
          ? { sender_user_id: event.sender_id }
          : {}),
      }, event.text, senderName);
      const status = inserted ? "accepted" : "duplicate";
      console.info("GroupMe callback", status);
      return reply(200, { ok: true, status });
    } catch {
      console.error("GroupMe callback extraction handoff failed");
      return reply(503, { ok: false, status: "unavailable" });
    }
  };
}
