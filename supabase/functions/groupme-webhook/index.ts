import { getServerKey } from "../_shared/server-key.ts";
import { createHandler } from "./handler.ts";

const url = Deno.env.get("SUPABASE_URL");
const serverKey = getServerKey();

Deno.serve(createHandler({
  callbackSecret: Deno.env.get("GROUPME_WEBHOOK_SECRET"),
  groupId: Deno.env.get("GROUPME_GROUP_ID"),
  enabled: Deno.env.get("GROUPME_WEBHOOK_ENABLED") === "true",
  saveReceipt: url && serverKey
    ? async (receipt, messageText, senderName) => {
      const response = await fetch(
        new URL("/functions/v1/extract-shift-details", url),
        {
          method: "POST",
          headers: { "content-type": "application/json", apikey: serverKey },
          body: JSON.stringify({
            ...receipt,
            text: messageText,
            sender_name: senderName,
          }),
          signal: AbortSignal.timeout(30_000),
        },
      );
      if (!response.ok) throw new Error("Shift extraction request failed");

      const result = await response.json();
      if (result.status === "accepted") return true;
      if (result.status === "duplicate") return false;
      throw new Error("Unexpected shift extraction response");
    }
    : undefined,
}));
