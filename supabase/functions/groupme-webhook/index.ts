import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { createHandler } from "./handler.ts";

function getServerKey(): string | undefined {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      const defaultKey: unknown = JSON.parse(keys)?.default;
      if (typeof defaultKey === "string" && defaultKey) return defaultKey;
    } catch {
      console.error("Supabase server key configuration is invalid");
      return undefined;
    }
  }

  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
}

const url = Deno.env.get("SUPABASE_URL");
const serverKey = getServerKey();
const database = url && serverKey
  ? createClient(url, serverKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  : undefined;

Deno.serve(createHandler({
  callbackSecret: Deno.env.get("GROUPME_WEBHOOK_SECRET"),
  groupId: Deno.env.get("GROUPME_GROUP_ID"),
  enabled: Deno.env.get("GROUPME_WEBHOOK_ENABLED") === "true",
  saveReceipt: database && (async (receipt) => {
    const { data, error } = await database.from("groupme_webhook_receipts")
      .upsert(receipt, {
        onConflict: "group_id,message_id",
        ignoreDuplicates: true,
      })
      .select("message_id")
      .abortSignal(AbortSignal.timeout(5_000));

    if (error) throw error;
    return data.length === 1;
  }),
}));
