import type { SupabaseClient } from "npm:@supabase/supabase-js@2.117.2";
import { sendGroupMeReply } from "./groupme.ts";

export async function deliverShiftNotifications(
  db: SupabaseClient,
  claimId?: string,
) {
  const group = Deno.env.get("GROUPME_GROUP_ID");
  const bot = Deno.env.get("Test_ShiftBot_ID")?.trim();
  if (Deno.env.get("GROUPME_WEBHOOK_ENABLED") !== "true" || !group) return;

  let query = db.from("shift_notifications").select("id")
    .eq("reply_status", "pending").order("created_at").limit(10);
  if (claimId) query = query.eq("claim_id", claimId);
  const { data: pending, error } = await query.abortSignal(
    AbortSignal.timeout(3_000),
  );
  if (error) throw error;

  for (const { id } of pending) {
    if (Deno.env.get("GROUPME_WEBHOOK_ENABLED") !== "true") return;
    // A committed reservation keeps cron and the claim request from posting twice.
    const { data: reserved, error: reservationError } = await db.from(
      "shift_notifications",
    )
      .update({
        reply_status: "uncertain",
        failure_reason: "groupme_delivery_unconfirmed",
      })
      .eq("id", id).eq("reply_status", "pending").select("message")
      .abortSignal(AbortSignal.timeout(3_000))
      .maybeSingle();
    if (reservationError) throw reservationError;
    if (!reserved) continue;
    const delivery = await sendGroupMeReply(bot, reserved.message);
    const { error: saveError } = await db.from("shift_notifications").update(
      delivery,
    )
      .eq("id", id).eq("reply_status", "uncertain").abortSignal(
        AbortSignal.timeout(3_000),
      );
    if (saveError) throw saveError;
  }
}
