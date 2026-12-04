import type { SupabaseClient } from "npm:@supabase/supabase-js@2.117.2";
import { sendGroupMeReply } from "../_shared/groupme.ts";

type MessageReference = { group_id: string; message_id: string };

export function requestReplyText(status: string, reason: string): string {
  if (status === "invalid" && reason === "past_shift_date") {
    return "ShiftSpace can't list coverage for a shift dated before today (Pacific time). Please try again with today's date or a future date.";
  }
  if (status === "invalid" && reason === "outside_working_hours") {
    return "ShiftSpace couldn't list this request. Shifts must be Monday through Friday, between 6:30 AM and 7:30 PM Pacific time. Please resend your request with a weekday and hours within that window.";
  }
  if (status === "invalid") {
    return "This request was rejected because it lists more than one shift. Please send one message per shift.\n" +
      "Use this format: ShiftSpace: [first name] [last initial] needs coverage on " +
      "[MM/DD/YYYY] from [hh:mm am/pm] to [hh:mm am/pm] for [reason category].";
  }
  switch (reason) {
    case "multiple_shifts":
      return "This request is on hold because it lists more than one shift. Please send one shift per message.";
    case "instruction_attempt":
      return "This request is on hold because it includes instructions unrelated to shift coverage. Please send just the shift details.";
    case "inference_limit_reached":
      return "ShiftSpace reached its processing limit for this request. The request is on hold for the Manager.";
    case "inference_budget_unavailable":
    case "processing_interrupted":
      return "ShiftSpace couldn’t finish processing this request. It is on hold for the Manager.";
    default:
      return "ShiftSpace couldn’t read the shift details from this request. It is on hold for the Manager.";
  }
}

export async function postRequestReply(
  client: SupabaseClient,
  reference: MessageReference,
  botId: string | undefined,
): Promise<void> {
  try {
    // Reserve delivery before calling GroupMe. A lost response also leaves
    // the reply uncertain for review instead of sending it a second time.
    const { data: claimed, error: claimError } = await client
      .from("shift_extractions")
      .update({
        hold_reply_status: "uncertain",
        hold_reply_failure_reason: "groupme_delivery_unconfirmed",
      })
      .match(reference)
      .in("status", ["held", "invalid"])
      .eq("hold_reply_status", "pending")
      .select("status,reason")
      .abortSignal(AbortSignal.timeout(3_000));
    if (claimError) throw claimError;
    const holding = claimed[0];
    if (!holding) return;

    const delivery = await sendGroupMeReply(
      botId,
      requestReplyText(holding.status, holding.reason),
    );
    if (delivery.failure_reason) {
      console.error(
        "Shift extraction reply failed",
        delivery.failure_reason,
      );
    }
    const { error } = await client.from("shift_extractions")
      .update({
        hold_reply_status: delivery.reply_status,
        hold_reply_failure_reason: delivery.failure_reason,
      })
      .match(reference)
      .eq("hold_reply_status", "uncertain")
      .abortSignal(AbortSignal.timeout(3_000));
    if (error) throw error;
  } catch {
    console.error("Shift extraction reply state could not be recorded");
  }
}
