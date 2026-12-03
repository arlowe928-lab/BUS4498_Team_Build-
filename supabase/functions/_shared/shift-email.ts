import type { SupabaseClient } from "npm:@supabase/supabase-js@2.117.2";

type ShiftEmail = {
  id: string;
  destination: string;
  subject: string;
  message: string;
};
type DeliveryStatus = "sent" | "failed" | "uncertain";

const logoUrl =
  "https://arlowe928-lab.github.io/BUS4498_Team_Build-/assets/shiftspace-logo.png";

function emailParagraph(text: string): string {
  const escaped = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replace(/\r?\n/g, "<br>");
  return `<p style="margin:0 0 16px">${escaped}</p>`;
}

export async function sendShiftEmail(
  email: ShiftEmail,
  sender: string,
  apiKey: string,
  send = fetch,
): Promise<DeliveryStatus> {
  const reminder = email.subject === "ShiftSpace coverage reminder";
  const intro = reminder
    ? "Hi there! 🌙 Here's a quick reminder as your shift gets closer."
    : "Good news from ShiftSpace! 🚀";
  const signOff = reminder
    ? "Thanks for keeping your team in the loop. ✨"
    : "Thanks for helping your team stay in orbit. 🪐";
  const paragraphs = [intro, email.message, signOff + "\n— ShiftSpace"];
  const footer =
    `<img src="${logoUrl}" width="56" height="56" alt="ShiftSpace logo" style="display:block;border:0">`;
  const body = JSON.stringify({
    from: sender,
    to: [email.destination],
    subject: (reminder ? "🌙 " : "🚀 ") + email.subject,
    text: paragraphs.join("\n\n"),
    html: `<div style="font-family:Arial,sans-serif;line-height:1.5">${
      paragraphs
        .map(emailParagraph).join("")
    }${footer}</div>`,
  });
  const deadline = Date.now() + 10_000;
  for (let attempt = 0; attempt < 3; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;

    let response: Response;
    try {
      response = await send("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
          "idempotency-key": `shiftspace-email/${email.id}`,
        },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(remaining),
      });
    } catch {
      return "uncertain";
    }

    const retryAfter = response.headers.get("retry-after");
    void response.body?.cancel().catch(() => {});
    if (response.ok) return "sent";
    if (
      response.status === 409 || response.status === 408 ||
      response.status >= 500
    ) {
      return "uncertain";
    }
    if (response.status !== 429) return "failed";

    const seconds = retryAfter === null ? 1 : Number(retryAfter);
    const delay = Number.isFinite(seconds)
      ? Math.max(0, seconds * 1_000)
      : Math.max(0, Date.parse(retryAfter!) - Date.now()) || 1_000;
    if (attempt === 2 || Date.now() + delay >= deadline) break;
    await new Promise<void>((resolve) => setTimeout(resolve, delay));
  }
  return "failed";
}

export async function deliverShiftEmails(db: SupabaseClient, claimId?: string) {
  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  const sender = Deno.env.get("SHIFTSPACE_NOTIFICATION_EMAIL_FROM")?.trim();
  if (
    !apiKey || !sender || Deno.env.get("GROUPME_WEBHOOK_ENABLED") !== "true"
  ) return;

  const { data, error } = await db.rpc("reserve_shift_emails", {
    p_claim: claimId ?? null,
  }).abortSignal(AbortSignal.timeout(3_000));
  if (error) throw error;
  if (!Array.isArray(data)) {
    throw new Error("Unexpected shift email reservation");
  }
  for (const email of data as ShiftEmail[]) {
    const status = await sendShiftEmail(email, sender, apiKey);
    const { error: updateError } = await db.from("shift_email_notifications")
      .update({ status }).eq("id", email.id).eq("status", "uncertain")
      .abortSignal(AbortSignal.timeout(3_000));
    if (updateError) {
      console.error("Shift email status could not be saved");
    }
  }
}
