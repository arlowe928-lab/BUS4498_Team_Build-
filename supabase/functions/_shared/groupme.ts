type Delivery =
  | { reply_status: "sent"; failure_reason: null }
  | { reply_status: "failed" | "uncertain"; failure_reason: string };

const rejectedTemporarily = new Set([420, 429]);

function getRetryDelay(value: string | null, now: number): number {
  if (!value) return 500;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : 500;
}

export async function sendGroupMeReply(
  botId: string | undefined,
  text: string,
  {
    send = fetch,
    now = Date.now,
    pause = (ms: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, ms)),
  } = {},
): Promise<Delivery> {
  if (!botId) {
    return { reply_status: "failed", failure_reason: "groupme_bot_missing" };
  }

  const deadline = now() + 10_000;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const remaining = deadline - now();
    if (remaining <= 0) break;
    let response: Response;
    try {
      response = await send("https://api.groupme.com/v3/bots/post", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bot_id: botId, text }),
        signal: AbortSignal.timeout(remaining),
        redirect: "error",
      });
    } catch {
      return {
        reply_status: "uncertain",
        failure_reason: "groupme_delivery_unknown",
      };
    }

    const delay = getRetryDelay(response.headers.get("retry-after"), now());
    void response.body?.cancel().catch(() => {});
    if (response.status === 201) {
      return { reply_status: "sent", failure_reason: null };
    }
    if (!rejectedTemporarily.has(response.status)) {
      if (
        response.status >= 400 && response.status < 500 &&
        response.status !== 408
      ) {
        return { reply_status: "failed", failure_reason: "groupme_rejected" };
      }
      return {
        reply_status: "uncertain",
        failure_reason: "groupme_delivery_unknown",
      };
    }
    if (attempt === 3 || now() + delay >= deadline) break;
    await pause(delay);
  }

  return { reply_status: "failed", failure_reason: "groupme_rate_limit" };
}
