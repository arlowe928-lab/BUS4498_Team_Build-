export function getServerKey(): string | undefined {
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
