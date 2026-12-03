import { createHash, timingSafeEqual } from "node:crypto";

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

export function matchesServerKey(
  request: Request,
  expected: string | undefined,
): boolean {
  const provided = request.headers.get("apikey");
  if (!provided || !expected) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(provided), digest(expected));
}
