import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { getServerKey } from "../_shared/server-key.ts";

const PACIFIC = "America/Los_Angeles";
const READ_BUDGET_MS = 9_000;
const PAGE_SIZE = 500;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, x-shiftspace-session",
  "Cache-Control": "no-store",
};

type Issue = {
  issue_key: string;
  kind: "invalid_shift" | "load_failed";
  shift_id: string | null;
  last_seen_at: string;
};

function json(status: number, payload: object): Response {
  return Response.json(payload, { status, headers: CORS });
}

function monthBounds(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PACIFIC,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return {
    from: new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10),
    until: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10),
  };
}

function defer(work: PromiseLike<void>) {
  const pending = Promise.resolve(work).catch(() => {
    console.error("Shift dashboard issue log could not be saved");
  });
  const runtime = (globalThis as typeof globalThis & {
    EdgeRuntime?: { waitUntil(promise: Promise<void>): void };
  }).EdgeRuntime;
  runtime?.waitUntil(pending);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: CORS });
  }
  if (request.method !== "GET") {
    return json(405, { error: "method_not_allowed" });
  }

  const token = request.headers.get("x-shiftspace-session");
  if (!token) return json(401, { error: "sign_in_required" });

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const serverKey = getServerKey();
  if (!projectUrl || !serverKey) {
    console.error("Shift dashboard server configuration is missing");
    return json(503, { error: "dashboard_unavailable" });
  }

  const deadline = performance.now() + READ_BUDGET_MS;
  const authDeadline = AbortSignal.timeout(READ_BUDGET_MS);
  const auth = createClient(projectUrl, serverKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal: authDeadline }),
    },
  }).auth;
  const { data: { user }, error: authError } = await auth.getUser(token);
  if (authError) {
    if (authDeadline.aborted || (authError.status ?? 500) >= 500) {
      return json(503, { error: "dashboard_unavailable" });
    }
    return json(401, { error: "sign_in_required" });
  }

  const role = user?.app_metadata.shiftspace_role;
  if (role !== "employee" && role !== "supervisor" && role !== "manager") {
    return json(403, { error: "access_required" });
  }

  const db = createClient(projectUrl, serverKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const now = new Date();
  const { from, until } = monthBounds(now);
  const reviewer = role === "manager" || role === "supervisor";
  const clockFormat = /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?$/;
  const allowedReasons = ["school", "personal", "family", "other"];

  async function readDashboard(signal: AbortSignal) {
    const shifts = [];
    const flags: Issue[] = [];
    for (let offset = 0;; offset += PAGE_SIZE) {
      const { data, error } = await db.from("shift_requests")
        .select(
          "shift_id, first_name, last_initial, shift_date, start_time, end_time, coverage_reason, status, created_at",
        )
        .eq("status", "open").gte("shift_date", from).lt("shift_date", until)
        .order("shift_date").order("start_time").order("shift_id")
        .range(offset, offset + PAGE_SIZE - 1).abortSignal(signal);
      if (error) return { error };
      for (const row of data) {
        if (
          !row.shift_id || !row.first_name?.trim() ||
          Array.from(row.last_initial?.trim() ?? "").length !== 1 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(row.shift_date) ||
          row.shift_date < from || row.shift_date >= until ||
          !clockFormat.test(row.start_time) ||
          !clockFormat.test(row.end_time) ||
          row.end_time <= row.start_time ||
          !allowedReasons.includes(row.coverage_reason) ||
          row.status !== "open" || !Number.isFinite(Date.parse(row.created_at))
        ) {
          flags.push({
            issue_key: `invalid:${row.shift_id}`,
            kind: "invalid_shift",
            shift_id: row.shift_id ?? null,
            last_seen_at: now.toISOString(),
          });
          continue;
        }
        shifts.push({
          date: row.shift_date,
          start: row.start_time.slice(0, 5),
          end: row.end_time.slice(0, 5),
          requester: `${row.first_name.trim()} ${row.last_initial.trim()}.`,
          ...(role === "manager" ? { reason: row.coverage_reason } : {}),
        });
      }
      if (data.length < PAGE_SIZE) break;
    }

    if (!reviewer) return { shifts, flags, issues: [] };
    const { data: issues, error } = await db.from("shift_dashboard_issues")
      .select("issue_key, kind, shift_id, last_seen_at")
      .order("last_seen_at", { ascending: false }).limit(20).abortSignal(
        signal,
      );
    return error ? { error, flags } : { shifts, flags, issues };
  }

  function recordIssues(issues: Issue[]) {
    if (issues.length === 0) return;
    console.error(
      "Shift dashboard flagged issues",
      issues.map((issue) => issue.kind),
    );
    defer(
      db.from("shift_dashboard_issues").upsert(issues)
        .abortSignal(AbortSignal.timeout(3_000)).then(({ error }) => {
          if (error) throw error;
        }),
    );
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const remaining = deadline - performance.now();
    if (remaining < 1) break;
    const signal = AbortSignal.timeout(Math.floor(remaining / (3 - attempt)));
    const result = await readDashboard(signal);
    if (!result.error) {
      recordIssues(result.flags);
      const current = new Map(
        result.flags.map((flag) => [flag.issue_key, flag]),
      );
      for (const issue of result.issues) {
        if (!current.has(issue.issue_key)) current.set(issue.issue_key, issue);
      }
      return json(200, {
        month: from,
        shifts: result.shifts,
        ...(reviewer
          ? { issues: Array.from(current.values()).slice(0, 20) }
          : {}),
      });
    }
    const { code, message } = result.error;
    const timedOut = signal.aborted || code === "PGRST003" ||
      (code === "57014" && /timeout/i.test(message));
    if (!timedOut || attempt === 2) {
      recordIssues(result.flags ?? []);
      break;
    }
  }

  recordIssues([{
    issue_key: "dashboard-load",
    kind: "load_failed",
    shift_id: null,
    last_seen_at: now.toISOString(),
  }]);
  return json(503, { error: "dashboard_unavailable" });
});
